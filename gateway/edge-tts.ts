import { EdgeTTS } from 'node-edge-tts';
import { ProviderError, MAX_MEDIA_BYTES } from './network.ts';
import type { ProviderAdapter, ProviderContext } from './providers.ts';
import type { GenerationJob } from '../shared/gateway.ts';
import { edgeTtsVoices } from '../shared/generation-options.ts';

export type EdgeTtsClient = Pick<EdgeTTS, 'streamAudio'> & { cancel?: () => void };
export type EdgeTtsClientFactory = (voice: string, rate: string, pitch: string) => EdgeTtsClient;

class CancellableEdgeTTS extends EdgeTTS {
  private socket: { terminate: () => void } | undefined;
  private cancelled = false;

  override async _connectWebSocket() {
    const socket = await super._connectWebSocket();
    this.socket = socket;
    if (this.cancelled) socket.terminate();
    return socket;
  }

  cancel() {
    this.cancelled = true;
    this.socket?.terminate();
  }
}

export async function synthesizeEdgeSpeech(job: GenerationJob, context: ProviderContext, createClient: EdgeTtsClientFactory = (voice, rate, pitch) => new CancellableEdgeTTS({
  voice,
  lang: voice.slice(0, 5),
  outputFormat: 'audio-24khz-96kbitrate-mono-mp3',
  rate,
  pitch,
  timeout: 300_000,
})): Promise<Buffer> {
  const voice = typeof job.parameters.voice === 'string' ? job.parameters.voice : 'zh-CN-XiaoxiaoNeural';
  if (!edgeTtsVoices.some(option => option.value === voice)) throw new ProviderError('Choose a supported Edge TTS voice');
  const speed = typeof job.parameters.rate === 'number' ? Math.round((job.parameters.rate - 1) * 100) : 0;
  const rate = speed ? `${speed > 0 ? '+' : ''}${speed}%` : 'default';
  const pitchValue = typeof job.parameters.pitch === 'number' ? job.parameters.pitch : 0;
  const pitch = pitchValue ? `${pitchValue > 0 ? '+' : ''}${pitchValue}Hz` : 'default';
  const client = createClient(voice, rate, pitch);
  let totalBytes = 0;
  const chunks: Buffer[] = [];
  const iterator = client.streamAudio(job.prompt);
  let rejectOnAbort: ((reason: Error) => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => { rejectOnAbort = reject; });
  const abort = () => {
    client.cancel?.();
    rejectOnAbort?.(context.signal.reason instanceof Error ? context.signal.reason : new Error('Speech generation cancelled'));
  };
  context.signal.addEventListener('abort', abort, { once: true });
  try {
    if (context.signal.aborted) abort();
    await context.progress('submitting');
    for (;;) {
      const next = await Promise.race([iterator.next(), aborted]);
      if (next.done) break;
      if (!Buffer.isBuffer(next.value)) continue;
      totalBytes += next.value.length;
      if (totalBytes > MAX_MEDIA_BYTES) throw new ProviderError('Edge TTS audio exceeds the media size limit');
      chunks.push(next.value);
    }
    const audio = Buffer.concat(chunks);
    if (!audio.length) throw new ProviderError('Edge TTS returned no speech audio');
    return audio;
  } finally {
    context.signal.removeEventListener('abort', abort);
    await iterator.return?.();
  }
}

export const edgeTts: ProviderAdapter = {
  async generate(job, context) {
    if (job.modality !== 'audio' || job.model.mode !== 'text-to-speech') throw new ProviderError('Microsoft Edge TTS supports speech generation only');
    return [await synthesizeEdgeSpeech(job, context)];
  },
};
