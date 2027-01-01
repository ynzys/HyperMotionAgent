import { Worker } from 'node:worker_threads';
import { localAudioDefaults, localMusicStyle } from '../shared/generation-options.ts';
import { validateLocalComposition } from '../shared/local-composition.ts';
import type { ProviderAdapter } from './providers.ts';

function renderMusic(style: string, duration: number, signal: AbortSignal, composition?: unknown): Promise<Buffer> {
  if (signal.aborted) return Promise.reject(signal.reason ?? new Error('Local music generation was cancelled'));

  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./local-audio-worker.mjs', import.meta.url), {
      workerData: { style, duration, composition },
    });
    let settled = false;

    const finish = (operation: () => void) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      operation();
      void worker.terminate();
    };
    const onAbort = () => finish(() => reject(signal.reason ?? new Error('Local music generation was cancelled')));
    signal.addEventListener('abort', onAbort, { once: true });

    worker.once('message', (message: { audio?: Uint8Array; error?: string }) => {
      if (message.audio) finish(() => resolve(Buffer.from(message.audio!)));
      else finish(() => reject(new Error(message.error ?? 'Local music rendering failed')));
    });
    worker.once('error', error => finish(() => reject(error)));
    worker.once('exit', code => {
      if (!settled) finish(() => reject(new Error(`Local music renderer exited before returning audio (code ${code})`)));
    });
  });
}

export const localAudio: ProviderAdapter = {
  async generate(job, context) {
    await context.progress('generating');
    if (job.modality === 'audio' && job.model.modelId === 'ambient-music' && job.model.mode === 'text-to-audio') {
      const options = { ...job.model.defaults, ...job.parameters };
      const composition = options.compositionMode === 'custom' || options.composition_mode === 'custom'
        ? validateLocalComposition(options.composition)
        : undefined;
      const style = localMusicStyle(options.style);
      const duration = Number(options.duration ?? localAudioDefaults.duration);
      return [await renderMusic(style, duration, context.signal, composition)];
    }
    throw new Error('Unsupported Local Audio model or generation mode');
  },
};
