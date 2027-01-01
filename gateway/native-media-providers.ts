import { setTimeout as delay } from 'node:timers/promises';
import type { ProviderAdapter, ProviderContext } from './providers.ts';
import type { GenerationJob } from '../shared/gateway.ts';
import { apiJson, MAX_MEDIA_BYTES, ProviderError } from './network.ts';

type Json = Record<string, any>;
type Auth = 'bearer' | 'google';
const parameters = (job: GenerationJob) => ({ ...job.model.defaults, ...job.parameters });
function headers(context: ProviderContext, auth: Auth = 'bearer') {
  return auth === 'google' ? { 'x-goog-api-key': context.key, 'Content-Type': 'application/json' }
    : { Authorization: `Bearer ${context.key}`, 'Content-Type': 'application/json' };
}
function join(origin: string | undefined, path: string) {
  if (!origin) throw new Error('Provider API URL is required');
  return origin.replace(/\/$/, '') + path;
}
async function json(context: ProviderContext, origin: string | undefined, path: string, body?: Json, method = 'POST', auth: Auth = 'bearer', extraHeaders: Record<string, string> = {}) {
  const result = await apiJson(context.fetcher, join(origin, path), { method, headers: { ...headers(context, auth), ...extraHeaders }, ...(body ? { body: JSON.stringify(body) } : {}), signal: context.signal });
  assertEnvelope(result);
  return result;
}
async function longPost(context: ProviderContext, origin: string | undefined, path: string, body: Json, requestHeaders: HeadersInit, timeout: number) {
  const response = await context.fetcher(join(origin, path), { method: 'POST', headers: requestHeaders, body: JSON.stringify(body), redirect: 'error',
    signal: AbortSignal.any([context.signal, AbortSignal.timeout(timeout)]) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new ProviderError(`Provider HTTP ${response.status}${response.status === 401 || response.status === 403 ? ': credentials or permissions rejected' : ''}`, response.status);
  }
  return response;
}
async function longJson(context: ProviderContext, origin: string | undefined, path: string, body: Json, auth: Auth = 'bearer', timeout = 300_000) {
  const response = await longPost(context, origin, path, body, headers(context, auth), timeout);
  const raw = await response.text();
  if (raw.length > 300 * 1024 * 1024) throw new Error('Provider response exceeds 300 MB');
  const result = parseJson(raw);
  assertEnvelope(result);
  return result;
}
function parseJson(raw: string): Json {
  try { return JSON.parse(raw); } catch { throw new Error('Provider returned invalid JSON'); }
}
function assertEnvelope(result: Json) {
  const code = result.base_resp?.status_code ?? result.error?.code;
  if (code !== undefined && code !== 0 && code !== '0') throw new ProviderError(`Provider application error ${String(code)}`);
}
function firstString(...values: unknown[]) { return values.find((value): value is string => typeof value === 'string' && value.length > 0); }
function outputUrls(value: any, modality: string): string[] {
  if (typeof value === 'string') return /^https:\/\//.test(value) || value.startsWith('data:') ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(item => outputUrls(item, modality)).slice(0, 8);
  if (!value || typeof value !== 'object') return [];
  const direct = firstString(value.url, value.uri, value.image_url, value.video_url, value.audio_url, value.file_url,
    modality === 'image' ? value.b64_json : undefined, value.data?.url, value.data?.uri);
  if (direct) {
    if (/^[A-Za-z0-9+/=\s]+$/.test(direct) && direct.length > 64) return [`data:${modality === 'image' ? 'image/png' : modality === 'video' ? 'video/mp4' : 'audio/mpeg'};base64,${direct}`];
    return [direct];
  }
  for (const key of ['data', 'output', 'outputs', 'results', 'images', 'image_urls', 'image', 'videos', 'audios', 'audio', 'music', 'content', 'choices', 'message', 'parts', 'task', 'output_image', 'output_audio', 'output_video', 'video', 'generatedImages', 'generatedVideos']) {
    if (value[key] !== undefined) {
      const urls = outputUrls(value[key], modality);
      if (urls.length) return urls;
    }
  }
  return [];
}
function requireOutputs(result: Json, modality: string) {
  const outputs = outputUrls(result, modality);
  if (!outputs.length) throw new Error(`Provider returned no ${modality} output`);
  return outputs;
}
function availableOutputs(result: Json, modality: string) {
  const found = outputUrls(result, modality);
  return found.length ? found : undefined;
}
function operationId(body: Json) {
  return firstString(body.id, body.task_id, body.taskId, body.data?.task_id, body.output?.task_id, body.request_id);
}
function status(body: Json) { return String(body.status ?? body.task_status ?? body.output?.task_status ?? body.data?.status ?? body.task?.status ?? '').toLowerCase(); }
async function poll(context: ProviderContext, id: string, read: (id: string) => Promise<Json>, modality: string) {
  for (;;) {
    await delay(context.pollMs ?? 2500, undefined, { signal: context.signal });
    const result = await read(id);
    const current = status(result);
    if (['succeeded', 'success', 'completed', 'complete', 'done', 'successfully_finished'].includes(current)) return requireOutputs(result, modality);
    if (['failed', 'failure', 'error', 'cancelled', 'canceled', 'expired'].includes(current)) throw new ProviderError(`Provider task ${current}`);
    await context.progress('generating', id);
  }
}
async function submitAndPoll(context: ProviderContext, submit: () => Promise<Json>, read: (id: string) => Promise<Json>, modality: string) {
  await context.progress('submitting');
  const accepted = await submit();
  const id = operationId(accepted);
  if (!id) return requireOutputs(accepted, modality);
  await context.progress('submitted', id);
  const immediate = availableOutputs(accepted, modality);
  if (immediate) return immediate;
  return poll(context, id, read, modality);
}

const volcengineOrigin = '/api/v3';
const volcengineMedia: ProviderAdapter = {
  async generate(job, context) {
    const options = parameters(job);
    if (job.modality === 'image') {
      await context.progress('submitting');
      const result = await longJson(context, context.baseUrl, volcengineOrigin + '/images/generations', { ...options, model: job.model.modelId, prompt: job.prompt });
      return requireOutputs(result, 'image');
    }
    if (job.modality === 'audio') {
      await context.progress('submitting');
      const result = await longJson(context, context.baseUrl, volcengineOrigin + '/contents/generations',
        { ...options, model: job.model.modelId, content: [{ type: 'text', text: job.prompt }] }, 'bearer', 600_000);
      if (typeof result.id === 'string') await context.progress('submitted', result.id);
      return requireOutputs(result.content?.audios, 'audio');
    }
    const resultPath = volcengineOrigin + '/contents/generations/tasks';
    return submitAndPoll(context,
      () => json(context, context.baseUrl, resultPath, { ...options, model: job.model.modelId, content: [{ type: 'text', text: job.prompt }] }),
      id => json(context, context.baseUrl, resultPath + '/' + encodeURIComponent(id), undefined, 'GET'), job.modality);
  },
};

const qwenAudioPath = '/api/v1/services/audio/tts/SpeechSynthesizer';

async function qwenSpeech(context: ProviderContext, body: Json) {
  await context.progress('submitting');
  const response = await longPost(context, context.baseUrl, qwenAudioPath, body,
    { ...headers(context), 'X-DashScope-SSE': 'enable' }, 300_000);
  if (!response.body || !/^text\/event-stream(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel();
    throw new ProviderError('Qwen Cloud did not return a speech event stream');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const audio: Buffer[] = [];
  let mediaSize = 0;
  let responseSize = 0;
  let pending = '';
  try {
    await context.progress('generating');
    for (;;) {
      const { done, value } = await reader.read();
      if (done) throw new ProviderError('Qwen Cloud speech stream ended before synthesis completed');
      responseSize += value.byteLength;
      if (responseSize > 2 * MAX_MEDIA_BYTES) throw new ProviderError('Qwen Cloud speech response is too large');
      const lines = (pending + decoder.decode(value, { stream: true })).split('\n');
      pending = lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const result = parseJson(line.slice(5));
        if (result?.code || result?.error) throw new ProviderError('Qwen Cloud speech synthesis failed');
        const output = result?.output;
        const encoded = output?.audio?.data;
        if (output?.type === 'sentence-synthesis' && typeof encoded === 'string' && encoded) {
          const chunk = Buffer.from(encoded, 'base64');
          mediaSize += chunk.length;
          if (mediaSize > MAX_MEDIA_BYTES) throw new ProviderError('Generated media exceeds 256 MB');
          audio.push(chunk);
        }
        if (output?.finish_reason === 'stop') {
          if (!mediaSize) throw new ProviderError('Qwen Cloud returned no speech audio');
          return Buffer.concat(audio, mediaSize);
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

const qwenMedia: ProviderAdapter = {
  async generate(job, context) {
    const options = parameters(job);
    if (job.modality === 'image') {
      await context.progress('submitting');
      const result = await longJson(context, context.baseUrl, '/compatible-mode/v1/images/generations',
        { model: job.model.modelId, prompt: job.prompt, response_format: 'url', ...options }, 'bearer', 600_000);
      return requireOutputs(result, 'image');
    }
    if (job.modality === 'audio') {
      if (job.model.mode === 'text-to-speech') {
        const input = { text: job.prompt, voice: options.voice ?? 'longanhuan_v3.1', format: options.format ?? 'wav', sample_rate: options.sample_rate ?? 24000, ...options };
        return [await qwenSpeech(context, { model: job.model.modelId, input })];
      }
      await context.progress('submitting');
      const result = await longJson(context, context.baseUrl, qwenAudioPath, {
        model: job.model.modelId,
        input: { text_prompt: job.prompt, format: options.format ?? 'wav', ...options },
      }, 'bearer', 300_000);
      if (typeof result.request_id === 'string') await context.progress('submitted', result.request_id);
      const audioUrl = firstString(result.output?.audio?.url);
      if (!audioUrl) return requireOutputs(result, 'audio');
      const url = URL.parse(audioUrl);
      if (url?.protocol === 'http:' && !url.port && !url.username && !url.password) {
        // Use TLS for signed Qwen audio links while preserving the path and signature.
        url.protocol = 'https:';
        return [url.href];
      }
      return [audioUrl];
    }
    const taskPath = '/api/v1/tasks';
    return submitAndPoll(context,
      () => json(context, context.baseUrl, '/api/v1/services/aigc/video-generation/video-synthesis',
        { model: job.model.modelId, input: { prompt: job.prompt }, parameters: options }, 'POST', 'bearer', { 'X-DashScope-Async': 'enable' }),
      id => json(context, context.baseUrl, taskPath + '/' + encodeURIComponent(id), undefined, 'GET'), 'video');
  },
};

const minimaxMedia: ProviderAdapter = {
  async generate(job, context) {
    const options = parameters(job);
    if (job.modality === 'image') {
      await context.progress('submitting');
      const path = job.model.modelId.startsWith('MiniMax-H3-Image') ? '/v1/images/generations' : '/v1/image_generation';
      const result = await longJson(context, context.baseUrl, path,
        { model: job.model.modelId, prompt: job.prompt, response_format: 'url', ...options }, 'bearer', 600_000);
      return requireOutputs(result, 'image');
    }
    if (job.modality === 'audio' && job.model.mode === 'text-to-speech') {
      await context.progress('submitting');
      const result = await longJson(context, context.baseUrl, '/v1/t2a_v2', {
        model: job.model.modelId, text: job.prompt, voice_setting: options.voice_setting ?? { voice_id: options.voice_id ?? 'English_expressive_narrator', speed: options.speed ?? 1 },
        audio_setting: options.audio_setting ?? { format: 'mp3', sample_rate: 32000, bitrate: 128000, channel: 1 }, output_format: 'hex', ...options,
      }, 'bearer', 120_000);
      const encoded = firstString(result.data?.audio, result.audio, result.output?.audio);
      if (encoded && /^[A-Fa-f0-9]+$/.test(encoded) && encoded.length % 2 === 0) return [Buffer.from(encoded, 'hex')];
      return requireOutputs(result, 'audio');
    }
    if (job.modality === 'audio') {
      await context.progress('submitting');
      const result = await longJson(context, context.baseUrl, '/v1/music_generation', {
        model: job.model.modelId, prompt: job.prompt, output_format: 'hex', is_instrumental: options.is_instrumental ?? true, ...options,
      }, 'bearer', 600_000);
      const encoded = firstString(result.data?.audio);
      if (encoded && /^[A-Fa-f0-9]+$/.test(encoded) && encoded.length % 2 === 0) return [Buffer.from(encoded, 'hex')];
      return requireOutputs(result, 'audio');
    }
    const submitPath = job.modality === 'video' ? '/v2/video_generation' : '/v1/music_generation';
    const queryPath = job.modality === 'video' ? '/v2/query/video_generation/' : '/v1/query/music_generation?task_id=';
    return submitAndPoll(context,
      () => json(context, context.baseUrl, submitPath, job.modality === 'video'
        ? { model: job.model.modelId, content: [{ type: 'text', text: job.prompt }], resolution: options.resolution ?? '768P', duration: options.duration ?? 6, ratio: options.ratio ?? '16:9', generate_audio: options.generate_audio ?? true }
        : { model: job.model.modelId, prompt: job.prompt, ...options }),
      id => json(context, context.baseUrl, queryPath + encodeURIComponent(id), undefined, 'GET'), job.modality);
  },
};

function geminiParts(result: Json, modality: string) {
  const buffers: Buffer[] = [];
  const pcmAsWav = (pcm: Buffer, sampleRate: number) => {
    const header = Buffer.alloc(44);
    header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8);
    header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28); header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
  };
  const visit = (value: unknown) => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== 'object') return;
    const part = value as Json, inline = part.inlineData ?? part.inline_data;
    if (inline && typeof inline.data === 'string') {
      const bytes = Buffer.from(inline.data, 'base64'), mime = String(inline.mimeType ?? inline.mime_type ?? '');
      buffers.push(mime.includes('pcm') || mime.includes('L16') ? pcmAsWav(bytes, Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000)) : bytes);
    } else if (typeof part.data === 'string' && (part.mime_type || part.mimeType || part.type === 'audio' || part.type === 'image' || part.type === 'video')) {
      const bytes = Buffer.from(part.data, 'base64'), mime = String(part.mime_type ?? part.mimeType ?? '');
      buffers.push(mime.includes('pcm') || mime.includes('L16') ? pcmAsWav(bytes, Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000)) : bytes);
    }
    else Object.values(part).forEach(visit);
  };
  visit(result);
  if (buffers.length) return buffers;
  return requireOutputs(result, modality).map(url => url.startsWith('data:') ? Buffer.from(url.split(',')[1], 'base64') : url);
}
const geminiMedia: ProviderAdapter = {
  async generate(job, context) {
    const options = parameters(job);
    if (job.modality === 'video' || job.modality === 'audio' && job.model.mode === 'text-to-audio') {
      const videoConfig = job.modality === 'video' ? { task: 'text_to_video', aspect_ratio: options.aspect_ratio ?? '16:9', duration: options.duration ?? 8, resolution: options.resolution ?? '720p' } : undefined;
      const generationConfig = job.modality === 'video' ? { video_config: videoConfig } : undefined;
      const responseFormat = job.modality === 'video'
        ? { type: 'video', aspect_ratio: options.aspect_ratio ?? '16:9', resolution: options.resolution ?? '720p' }
        : undefined;
      const result = await longJson(context, context.baseUrl, '/v1beta/interactions', {
        model: job.model.modelId, input: job.prompt, ...(responseFormat ? { response_format: responseFormat } : {}),
      }, 'google', 600_000);
      return geminiParts(result, job.modality);
    }
    if (job.modality === 'audio') {
      const result = await json(context, context.baseUrl, '/v1beta/interactions', {
        model: job.model.modelId,
        input: [{ type: 'user_input', content: [{ type: 'text', text: job.prompt }] }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: options.speech_config ?? [{ voice: options.voice ?? 'Kore' }] },
      }, 'POST', 'google');
      return geminiParts(result, 'audio');
    }
    await context.progress('submitting');
    const result = await longJson(context, context.baseUrl, '/v1beta/interactions', { model: job.model.modelId, input: job.prompt }, 'google', 600_000);
    return geminiParts(result, job.modality);
  },
};

export { geminiMedia, minimaxMedia, qwenMedia, volcengineMedia };
