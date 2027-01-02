import test from 'node:test';
import { mediaBytes } from './media-fixtures.ts';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './fixtures.ts';
import { gatewayFor } from '../gateway/service.ts';
import { AssetLibrary } from '../gateway/asset-library.ts';
import { Phase1Service } from '../phase1.ts';
import { pluginRoot } from '../hyperframes.ts';
import { downloadMedia, providerOrigin } from '../gateway/network.ts';
import { providerAdapters } from '../gateway/providers.ts';
import { synthesizeEdgeSpeech } from '../gateway/edge-tts.ts';
import { ProviderConnections } from '../gateway/connections.ts';
import type { Fetcher } from '../gateway/network.ts';
import { withProviderTransport } from '../gateway/provider-transport.ts';
import { providerDirectory } from '../gateway/settings.ts';
import { distributionFiles } from '../scripts/distribution.ts';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=', 'base64');
const mp4 = await mediaBytes('video');
const audio = await mediaBytes('audio');
function service(store: any) { return new Phase1Service(store, pluginRoot, { origin: () => 'http://127.0.0.1:4173', nativeUrl: () => undefined,
  openProject: async () => {}, mutation: async task => task(), cancel: async () => {} }); }
async function finish(store: any, id: string) { const g = gatewayFor(store); await g.tick(); await Promise.all([...g.active.values()].map(task => task.done)); return g.getJob(id); }

test('public media tool reads guides, generates fal media once and binds job queries to their project', () => fixture(async store => {
  const api = service(store), gateway = gatewayFor(store); gateway.options.detect = async () => []; gateway.options.pollMs = 1;
  let submissions = 0;
  gateway.options.fetcher = (async (url, init = {}) => {
    assert.equal(new Headers(init.headers).get('Authorization'), 'Key test-fal-private');
    if (init.method === 'POST') { submissions++; assert.equal(JSON.parse(String(init.body)).prompt, 'cup'); return Response.json({ request_id: 'remote', status_url: 'https://queue.fal.run/request/status', response_url: 'https://queue.fal.run/request/result' }); }
    return Response.json(String(url).endsWith('status') ? { status: 'COMPLETED' } : { images: [{ url: 'https://cdn.example/image.png' }] });
  }) as Fetcher;
  gateway.options.download = async () => png;
  await gateway.configureProvider('fal', { apiKey: 'test-fal-private' });
  if (process.platform !== 'win32') assert.equal((await stat(path.join(gateway.root, 'secrets.json'))).mode & 0o777, 0o600);
  const inspect = await api.call('openmotion_media_use', { action: 'inspect' });
  assert.deepEqual(inspect.providers.map((p: any) => [p.id, p.enabled]), [
    ['atlascloud', false], ['fal', true], ['volcengine', false], ['qwen', false],
    ['minimax-media', false], ['gemini-media', false], ['edge-tts', true], ['opendesign', false], ['wavespeed', false], ['local-audio', true], ['account', false],
  ]);
  assert.doesNotMatch(JSON.stringify(inspect), /test-fal-private/);
  const reference = await api.call('openmotion_media_use', { action: 'reference', provider: 'fal' });
  assert.match(reference.content, /https:\/\/fal.ai\/docs\//);
  assert.equal(reference.workflow, 'production');
  assert.equal(reference.documentId, 'skills/openmotion-production/references/media-providers/fal.md');
  assert(inspect.references.every((ref: any) => ref.uri.startsWith('openmotion://workflow/production/')));
  const args = { action: 'generate', provider: 'fal', model: 'fal-ai/flux/schnell', projectId: store.projectId, requestId: 'same-task', modality: 'image', prompt: 'cup', parameters: { image_size: 'square_hd' } };
  const queued = await api.call('openmotion_media_use', args);
  assert.equal(queued.job.state, 'queued');
  assert.equal((await api.call('openmotion_media_use', args)).job.id, queued.job.id);
  await assert.rejects(api.call('openmotion_media_use', { ...args, prompt: 'different' }), /Idempotency/);
  const completed = await finish(store, queued.job.id); assert.equal(completed.state, 'completed', completed.error); assert.equal(submissions, 1);
  const result = await api.call('openmotion_media_use', { action: 'status', projectId: store.projectId, jobId: queued.job.id });
  assert.deepEqual(await readFile(path.join(store.projectDirectory, result.job.assets[0].path)), png);
  await assert.rejects(api.call('openmotion_media_use', { ...args, apiKey: 'must-not-accept' }), /unknown/);
  await assert.rejects(api.call('openmotion_media_use', { ...args, projectId: undefined }), /projectId/);
  await assert.rejects(api.call('openmotion_media_use', { action: 'status', projectId: crypto.randomUUID(), jobId: queued.job.id }), /PROJECT_NOT_FOUND/);
  await gateway.close();
}));

test('Local Audio discovers, validates and saves offline music through the public media and asset tools', () => fixture(async store => {
  const api = service(store), gateway = gatewayFor(store);
  gateway.options.detect = async () => [];
  gateway.options.fetcher = async () => assert.fail('Offline generation must not fetch media or a remote catalogue');
  try {
    const provider = (await providerDirectory(gateway)).providers.find(item => item.id === 'local-audio')!;
    assert.equal(provider.available, true);
    assert.equal(provider.credentialSource, 'none');
    assert.deepEqual(provider.kinds, ['music']);
    const guide = await api.call('openmotion_media_use', { action: 'reference', provider: 'local-audio' });
    assert.equal(guide.documentId, 'skills/openmotion-production/references/media-providers/local-audio.md');
    const expectedFiles = ['gateway/local-audio-worker.mjs', 'gateway/local-audio.ts', 'gateway/open-music/LICENSE', 'gateway/open-music/NOTICE.md',
      'gateway/open-music/arrangement.mjs', 'gateway/open-music/dsp.mjs', 'gateway/open-music/presets/bound-soul.mjs',
      'gateway/open-music/presets/dark-fantasy.mjs', 'gateway/open-music/presets/galactic.mjs',
      'gateway/open-music/presets/soviet-march.mjs', 'gateway/open-music/presets/symphony.mjs',
      'gateway/open-music/synth.mjs', 'gateway/open-music/theory.mjs', guide.documentId].sort();
    const packaged = await distributionFiles('phase1', file => expectedFiles.includes(file));
    assert.deepEqual(packaged, expectedFiles);
    const query = { action: 'models', provider: 'local-audio', refresh: true };
    const music = await api.call('openmotion_media_use', { ...query, capability: 'music' });
    assert.equal(music.setupRequired, false);
    assert.deepEqual(music.catalogs[0].models.map((item: any) => item.modelId), ['ambient-music']);
    assert.deepEqual(music.catalogs[0].models[0].generationOptions.fields.map((item: any) => item.key), ['composition_mode', 'style', 'duration']);
    const speech = await api.call('openmotion_media_use', { ...query, capability: 'speech' });
    assert.equal(speech.catalogs[0].total, 0);
    assert.equal(speech.setupRequired, true);
    const styles = music.catalogs[0].models[0].generationOptions.fields[1].choices.map((item: any) => item.value);
    assert.deepEqual(styles, ['galactic', 'dark-fantasy', 'bound-soul', 'symphony', 'soviet-march']);
    const input = { action: 'generate', modality: 'audio', capability: 'music', mode: 'text-to-audio', prompt: 'Instrumental opening', parameters: { style: 'galactic', duration: 18 } };
    const projectInput = { ...input, provider: 'local-audio', model: 'ambient-music', projectId: store.projectId, requestId: 'offline-track-project' };
    await assert.rejects(api.call('openmotion_media_use', { ...projectInput, parameters: { duration: 121 } }), /Invalid Duration/);
    await assert.rejects(api.call('openmotion_media_use', { ...projectInput, parameters: { style: 'unknown-style' } }), /Invalid Music style/);
    await assert.rejects(api.call('openmotion_media_use', { ...projectInput, parameters: { composition_mode: 'custom' } }), /composition must be an object/);
    await assert.rejects(api.call('openmotion_media_use', { ...projectInput, capability: 'speech', mode: 'text-to-speech' }), /does not match/);
    const { job } = await api.call('openmotion_media_use', projectInput);
    assert.equal((await api.call('openmotion_media_use', projectInput)).job.id, job.id);
    const completed = await finish(store, job.id);
    assert.equal(completed.state, 'completed', completed.error);
    assert.equal(completed.assets[0].mimeType, 'audio/wav');
    const bytes = await readFile(path.join(store.projectDirectory, completed.assets[0].path));
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.readUInt32LE(24), 44_100);
    assert.equal(bytes.readUInt16LE(22), 2);
    assert(bytes.readUInt32LE(40) > 0);
    assert(Math.abs(bytes.readUInt32LE(40) / (44_100 * 4) - 18) < 1.5);
    assert(bytes.subarray(44).some(value => value !== 0));
    const peak = bytes.subarray(44).reduce((max, _, index) =>
      index % 2 ? max : Math.max(max, Math.abs(bytes.readInt16LE(index + 44))), 0);
    assert(peak > 12_000 && peak < 32_767);
    const { job: libraryJob } = await api.call('openmotion_assets_use', { ...input, model: 'local-audio:ambient-music', requestId: 'offline-track-library' });
    const saved = await finish(store, libraryJob.id);
    assert.equal(saved.state, 'completed', saved.error);
    assert.equal(saved.projectId, undefined);
    const library = new AssetLibrary(store);
    const tracks = await library.list({ capability: 'music' });
    for (const result of [completed, saved]) {
      assert(tracks.assets.some(asset => asset.currentVersionId === result.libraryAssets?.[0]?.versionId));
      const { filename } = await library.resolve(result.libraryAssets![0]);
      assert.deepEqual(await readFile(filename), bytes);
    }
    await gateway.configureProvider('local-audio', { enabled: false });
    await assert.rejects(api.call('openmotion_media_use', { ...projectInput, requestId: 'offline-track-disabled' }), /unavailable/);
  } finally { await gateway.close(); }
}));

test('Local Audio renders every built-in OpenMusic composition to stereo WAV', async () => {
  for (const style of ['galactic', 'dark-fantasy', 'bound-soul', 'symphony', 'soviet-march']) {
    const [audio] = await providerAdapters['local-audio'].generate({
      modality: 'audio',
      model: { modelId: 'ambient-music', mode: 'text-to-audio', defaults: {} },
      parameters: { style, duration: 18 },
    } as any, { progress: async () => {}, signal: new AbortController().signal } as any);
    assert(Buffer.isBuffer(audio));
    assert.equal(audio.toString('ascii', 0, 4), 'RIFF');
    assert.equal(audio.readUInt32LE(24), 44_100);
    assert.equal(audio.readUInt16LE(22), 2);
    assert(audio.readUInt32LE(40) > 0);
    assert(Math.abs(audio.readUInt32LE(40) / (44_100 * 4) - 18) < 1.5);
  }
});

test('Local Audio renders a validated custom composition from structured parameters', async () => {
  const parameters = {
    composition_mode: 'custom',
    duration: 12,
    composition: {
      tempo: 96,
      chords: [
        { notes: ['C4', 'E4', 'G4', 'B4'], beats: 4 },
        { notes: ['F3', 'A3', 'C4', 'E4'], beats: 4 },
      ],
      melody: [{ note: 'E5', beats: 1, velocity: 0.6 }, { note: 'G5', beats: 1, velocity: 0.5 }],
      melodyInstrument: 'pluck', melodyGain: 0.4,
      instruments: [{ name: 'electric-piano', gain: 0.55 }, { name: 'soft-pad', gain: 0.25 }, { name: 'light-percussion', gain: 0.15 }],
      seed: 7,
    },
  };
  const [audio] = await providerAdapters['local-audio'].generate({
    modality: 'audio',
    model: { modelId: 'ambient-music', mode: 'text-to-audio', defaults: {} },
    parameters,
  } as any, { progress: async () => {}, signal: new AbortController().signal } as any);
  const [mutedMelody] = await providerAdapters['local-audio'].generate({
    modality: 'audio',
    model: { modelId: 'ambient-music', mode: 'text-to-audio', defaults: {} },
    parameters: { ...parameters, composition: { ...parameters.composition, melodyGain: 0 } },
  } as any, { progress: async () => {}, signal: new AbortController().signal } as any);
  assert.equal(audio.toString('ascii', 0, 4), 'RIFF');
  assert.equal(audio.readUInt32LE(24), 44_100);
  assert.equal(audio.readUInt16LE(22), 2);
  assert(audio.readUInt32LE(40) > 0);
  assert.notDeepEqual(audio, mutedMelody);
});

test('Local Audio cancels its worker-thread render when the generation job is cancelled', async () => {
  const controller = new AbortController();
  const generation = providerAdapters['local-audio'].generate({
    modality: 'audio',
    model: { modelId: 'ambient-music', mode: 'text-to-audio', defaults: {} },
    parameters: { style: 'galactic', duration: 120 },
  } as any, { progress: async () => {}, signal: controller.signal } as any);
  setTimeout(() => controller.abort(new Error('render cancelled')), 20);
  await assert.rejects(generation, /render cancelled/);
});

test('Microsoft Edge TTS exposes Chinese and English voices first and streams online speech as MP3', () => fixture(async store => {
  const gateway = gatewayFor(store);
  gateway.options.detect = async () => [];
  gateway.options.fetcher = async () => assert.fail('Edge TTS must use its speech WebSocket client, not media HTTP requests');
  const directory = await providerDirectory(gateway);
  const provider = directory.providers.find(item => item.id === 'edge-tts')!;
  assert.equal(provider.available, true);
  assert.equal(provider.configured, true);
  assert.equal(provider.credentialSource, 'none');
  assert.deepEqual(provider.kinds, ['speech']);
  const model = (await gateway.listModels({ provider: 'edge-tts' })).models[0];
  assert.equal(model.id, 'edge-tts:edge-speech');
  assert.deepEqual(model.generationOptions?.fields[0].choices?.slice(0, 2).map(option => option.value), ['zh-CN-XiaoxiaoNeural', 'zh-CN-YunxiNeural']);
  assert.equal(model.generationOptions?.fields[0].choices?.[6].value, 'en-US-AriaNeural');
  const guide = await service(store).call('openmotion_media_use', { action: 'reference', provider: 'edge-tts' });
  assert.equal(guide.documentId, 'skills/openmotion-production/references/media-providers/edge-tts.md');
  const expectedFiles = ['gateway/edge-tts.ts', guide.documentId];
  assert.deepEqual(await distributionFiles('phase1', file => expectedFiles.includes(file)), expectedFiles.sort());

  const stream = Readable.from([Buffer.from('edge-speech-mp3')]);
  const calls: unknown[] = [];
  const audio = await synthesizeEdgeSpeech({ prompt: 'Hello, world.', parameters: { voice: 'en-US-AriaNeural', rate: 1.1, pitch: 2 } } as any,
    { signal: new AbortController().signal, progress: async phase => { calls.push(phase); } } as any,
    (voice, rate, pitch) => { calls.push([voice, rate, pitch]); return { async *streamAudio(text: string) { calls.push(text); yield* stream; } } as any; });
  assert.deepEqual(audio, Buffer.from('edge-speech-mp3'));
  assert.deepEqual(calls[0], ['en-US-AriaNeural', '+10%', '+2Hz']);
  assert.equal(calls[1], 'submitting');
  assert.equal(calls[2], 'Hello, world.');
}));

test('Microsoft Edge TTS terminates its stream when a generation job is cancelled', async () => {
  const controller = new AbortController();
  let cancelCalled = false;
  let rejectNext!: (error: Error) => void;
  const generation = synthesizeEdgeSpeech({ prompt: 'Hello.', parameters: {} } as any,
    { signal: controller.signal, progress: async () => {} } as any,
    () => ({
      async *streamAudio() {
        await new Promise<never>((_resolve, reject) => { rejectNext = reject; });
      },
      cancel() {
        cancelCalled = true;
        rejectNext(new Error('WebSocket terminated'));
      },
    }));
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(new Error('speech generation cancelled'));
  await assert.rejects(generation, /speech generation cancelled/);
  assert.equal(cancelCalled, true);
});

test('built-in media providers submit authenticated requests through their registered adapters', async () => {
  const cases = [
    { provider: 'volcengine', model: 'doubao-seedream-5-5-261028', modality: 'image', mode: 'text-to-image', path: '/api/v3/images/generations', origin: 'https://ark.example', auth: 'Bearer key' },
    { provider: 'volcengine', model: 'doubao-seedance-2-6-261215', modality: 'video', mode: 'text-to-video', path: '/api/v3/contents/generations/tasks', origin: 'https://ark.example', auth: 'Bearer key' },
    { provider: 'volcengine', model: 'doubao-seed-audio-1-5-261128', modality: 'audio', mode: 'text-to-speech', path: '/api/v3/contents/generations', origin: 'https://ark.example', auth: 'Bearer key' },
    { provider: 'qwen', model: 'qwen-image-3.5', modality: 'image', mode: 'text-to-image', path: '/compatible-mode/v1/images/generations', origin: 'https://cn-beijing.maas.qwencloudapi.com', auth: 'Bearer key', parameters: { model: 'wrong-model', prompt: 'wrong-prompt', response_format: 'b64_json' } },
    { provider: 'qwen', model: 'wan3.0-video', modality: 'video', mode: 'text-to-video', path: '/api/v1/services/aigc/video-generation/video-synthesis', origin: 'https://cn-beijing.maas.qwencloudapi.com', auth: 'Bearer key' },
    { provider: 'qwen', model: 'qwen-audio-3.1-tts-next', modality: 'audio', mode: 'text-to-audio', path: '/api/v1/services/audio/tts/SpeechSynthesizer', origin: 'https://cn-beijing.maas.qwencloudapi.com', auth: 'Bearer key' },
    { provider: 'qwen', model: 'qwen-audio-3.1-tts-flash', modality: 'audio', mode: 'text-to-speech', path: '/api/v1/services/audio/tts/SpeechSynthesizer', origin: 'https://cn-beijing.maas.qwencloudapi.com', auth: 'Bearer key', parameters: { text: 'wrong-prompt', voice: 'alternate-voice' } },
    { provider: 'minimax-media', model: 'MiniMax-H3-Image', modality: 'image', mode: 'text-to-image', path: '/v1/images/generations', origin: 'https://api.minimaxi.com', auth: 'Bearer key', parameters: { model: 'wrong-model', prompt: 'wrong-prompt', response_format: 'b64_json' } },
    { provider: 'minimax-media', model: 'MiniMax-H3', modality: 'video', mode: 'text-to-video', path: '/v2/video_generation', origin: 'https://api.minimaxi.com', auth: 'Bearer key' },
    { provider: 'minimax-media', model: 'music-3.0', modality: 'audio', mode: 'text-to-audio', path: '/v1/music_generation', origin: 'https://api.minimaxi.com', auth: 'Bearer key', parameters: { model: 'wrong-model', prompt: 'wrong-prompt', output_format: 'url' } },
    { provider: 'minimax-media', model: 'speech-2.8-hd', modality: 'audio', mode: 'text-to-speech', path: '/v1/t2a_v2', origin: 'https://api.minimaxi.com', auth: 'Bearer key', parameters: { model: 'wrong-model', text: 'wrong-prompt', output_format: 'url' } },
    { provider: 'gemini-media', model: 'gemini-nano-banana-3', modality: 'image', mode: 'text-to-image', path: '/v1beta/interactions', origin: 'https://generativelanguage.googleapis.com', auth: null },
    { provider: 'gemini-media', model: 'gemini-omni-1.2-flash', modality: 'video', mode: 'text-to-video', path: '/v1beta/interactions', origin: 'https://generativelanguage.googleapis.com', auth: null, parameters: { duration: 5 } },
    { provider: 'gemini-media', model: 'lyria-4', modality: 'audio', mode: 'text-to-audio', path: '/v1beta/interactions', origin: 'https://generativelanguage.googleapis.com', auth: null },
    { provider: 'gemini-media', model: 'gemini-3.8-flash-tts', modality: 'audio', mode: 'text-to-speech', path: '/v1beta/interactions', origin: 'https://generativelanguage.googleapis.com', auth: null },
  ] as const;
  for (const entry of cases) {
    let calls = 0, submitted = false;
    const fetcher = (async (raw, init = {}) => {
      calls++;
      if (init.method === 'GET') {
        assert(submitted);
        return Response.json({ status: 'succeeded', task_status: 'SUCCEEDED', video_url: 'https://cdn.example/output.mp4', audio_url: 'https://cdn.example/output.mp3' });
      }
      assert.equal(new URL(String(raw)).pathname, entry.path);
      if (entry.auth) assert.equal(new Headers(init.headers).get('Authorization'), entry.auth);
      else assert.equal(new Headers(init.headers).get('x-goog-api-key'), 'key');
      const requestBody = JSON.parse(String(init.body));
      assert.equal(requestBody.model, entry.model);
      if (entry.provider === 'gemini-media' && entry.modality === 'video') {
        assert.equal(requestBody.response_format.duration, '5s');
        assert.deepEqual(requestBody.generation_config.video_config, { task: 'text_to_video' });
      }
      if (entry.provider === 'minimax-media' && entry.modality === 'image') {
        const body = requestBody;
        assert.equal(body.prompt, 'A red cup');
        assert.equal(body.response_format, 'url');
        return Response.json({ data: [{ url: 'https://cdn.example/minimax-h3-image.png' }] });
      }
      if (entry.provider === 'qwen' && entry.modality === 'image') {
        assert.equal(requestBody.prompt, 'A red cup');
        assert.equal(requestBody.response_format, 'url');
      }
      if (entry.provider === 'qwen' && entry.modality === 'video') {
        assert.equal(new Headers(init.headers).get('X-DashScope-Async'), 'enable');
        const body = JSON.parse(String(init.body)); assert.equal(body.input.prompt, 'A red cup'); assert.deepEqual(body.parameters, {});
      }
      if (entry.provider === 'qwen' && entry.mode === 'text-to-audio') assert.equal(requestBody.input.text_prompt, 'A red cup');
      if (entry.provider === 'qwen' && entry.mode === 'text-to-speech') {
        const input = requestBody.input;
        assert.equal(input.text, 'A red cup'); assert.equal(input.voice, 'alternate-voice'); assert.equal(input.sample_rate, 24000);
        return qwenSpeechResponse();
      }
      if (entry.provider === 'minimax-media' && entry.modality === 'audio' && entry.mode === 'text-to-speech') {
        assert.equal(requestBody.text, 'A red cup');
        assert.equal(requestBody.output_format, 'hex');
      }
      if (entry.provider === 'minimax-media' && entry.modality === 'audio' && entry.mode === 'text-to-audio') assert.equal(requestBody.prompt, 'A red cup');
      if (entry.provider === 'volcengine' && entry.modality === 'audio') return Response.json({ id: 'audio-response', content: { audios: ['data:audio/mp3;base64,' + audio.toString('base64')] } });
      submitted = true;
      if (entry.modality === 'video' && entry.provider !== 'gemini-media') return Response.json({ task_id: 'remote' });
      return Response.json({ url: 'https://cdn.example/output.png' });
    }) as Fetcher;
    const output = await providerAdapters[entry.provider].generate({
      id: 'job', model: { id: `${entry.provider}:${entry.model}`, provider: entry.provider, modelId: entry.model, label: entry.model,
        modality: entry.modality, mode: entry.mode, source: 'builtin' }, modality: entry.modality, prompt: 'A red cup', parameters: (entry as any).parameters ?? {},
      state: 'running', requestHash: 'hash', createdAt: 0, updatedAt: 0, phase: 'queued', assets: [],
    } as any, { key: 'key', baseUrl: entry.origin, fetcher, signal: new AbortController().signal, progress: async () => {} });
    assert.equal(output.length, 1);
    if (entry.provider === 'minimax-media' && entry.modality === 'image') {
      assert.equal(output[0], 'https://cdn.example/minimax-h3-image.png');
    }
    assert(calls >= 1);
  }
});

function qwenSpeechResponse(complete = true) {
  const midpoint = Math.floor(audio.length / 2);
  const chunks = [audio.subarray(0, midpoint), audio.subarray(midpoint)];
  const events = chunks.map(chunk => ({ output: { type: 'sentence-synthesis', audio: { data: chunk.toString('base64') } } }));
  const finalEvent = { output: { finish_reason: 'stop', audio: { url: 'http://cdn.example/voice.mp3?signature=example' } } };
  const encoded = new TextEncoder().encode([...events, ...(complete ? [finalEvent] : [])]
    .map(event => 'event:result\r\ndata:' + JSON.stringify(event) + '\r\n\r\n').join(''));
  return new Response(new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < encoded.length; offset += 19) controller.enqueue(encoded.subarray(offset, offset + 19));
      controller.close();
    },
  }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

test('public media tool imports Qwen Cloud and Volcengine speech through their native audio responses', () => fixture(async store => {
  const api = service(store), gateway = gatewayFor(store);
  gateway.options.detect = async () => [];
  let submissions = 0;
  let incompleteQwen = false;
  gateway.options.fetcher = (async (url, init) => {
    submissions++;
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer fixture-key');
    const endpoint = new URL(String(url));
    const body = JSON.parse(String(init?.body));
    if (endpoint.hostname === 'cn-beijing.maas.qwencloudapi.com') {
      assert.equal(endpoint.pathname, '/api/v1/services/audio/tts/SpeechSynthesizer');
      assert.equal(new Headers(init?.headers).get('X-DashScope-SSE'), 'enable');
      assert.equal(body.model, 'qwen-audio-3.1-tts-flash');
      assert.deepEqual(body.input, { text: '测试语音', voice: 'longanhuan_v3.1', format: 'mp3', sample_rate: 24000 });
      return qwenSpeechResponse(!incompleteQwen);
    }
    assert.equal(endpoint.pathname, '/api/v3/contents/generations');
    assert.deepEqual(body, { model: 'doubao-seed-audio-1-5-261128', content: [{ type: 'text', text: '测试语音' }] });
    return Response.json({ id: 'audio-response', content: { audios: ['data:audio/mp3;base64,' + audio.toString('base64')] } });
  }) as Fetcher;
  gateway.options.download = async (url, signal) => {
    assert(url.startsWith('data:audio/mp3;base64,'));
    return downloadMedia(url, signal);
  };
  const args = { action: 'generate', projectId: store.projectId, modality: 'audio', mode: 'text-to-speech', prompt: '测试语音' };
  try {
    await gateway.configureProvider('qwen', { apiKey: 'fixture-key' });
    await gateway.configureProvider('volcengine', { apiKey: 'fixture-key' });
    for (const request of [
      { ...args, provider: 'qwen', model: 'qwen-audio-3.1-tts-flash', requestId: 'qwen-speech', parameters: { format: 'mp3' } },
      { ...args, provider: 'volcengine', model: 'doubao-seed-audio-1-5-261128', requestId: 'volc-speech' },
    ]) {
      const initial = await api.call('openmotion_media_use', request);
      const completed = await finish(store, initial.job.id);
      assert.equal(completed.state, 'completed', completed.error);
      assert.deepEqual(await readFile(path.join(store.projectDirectory, completed.assets[0].path)), audio);
      assert.equal(completed.assets[0].mimeType, 'audio/mpeg');
      if (request.provider === 'qwen') {
        const library = new AssetLibrary(store);
        const libraryAssets = await library.list({ capability: 'speech' });
        assert(libraryAssets.assets.some(asset => asset.currentVersionId === completed.libraryAssets?.[0]?.versionId));
        assert.equal((await library.list({ capability: 'music' })).assets.some(asset => asset.currentVersionId === completed.libraryAssets?.[0]?.versionId), false);
      }
      assert.equal((await api.call('openmotion_media_use', request)).job.id, initial.job.id);
    }
    assert.equal(submissions, 2);

    incompleteQwen = true;
    const incomplete = await api.call('openmotion_media_use', { ...args, provider: 'qwen', model: 'qwen-audio-3.1-tts-flash', requestId: 'qwen-incomplete', parameters: { format: 'mp3' } });
    const failed = await finish(store, incomplete.job.id);
    assert.equal(failed.state, 'failed');
    assert.match(failed.error ?? '', /speech stream ended/);
    assert.deepEqual(failed.assets, []);
    assert.equal(submissions, 3);
  } finally {
    await gateway.close();
  }
}));

test('Qwen Cloud audio output downloads signed links over HTTPS and retains download validation', () => fixture(async store => {
  const api = service(store), gateway = gatewayFor(store);
  gateway.options.detect = async () => [];
  const signedPath = '/generated/clip%20one.mp3?Signature=a%2Bb%3D&Expires=1798190563';
  let outputUrl = 'http://media.example' + signedPath;
  let submissions = 0;
  let downloads = 0;
  gateway.options.fetcher = (async (url, init) => {
    assert.equal(String(url), 'https://cn-beijing.maas.qwencloudapi.com/api/v1/services/audio/tts/SpeechSynthesizer');
    assert.equal(init?.method, 'POST');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer fixture-key');
    assert.deepEqual(JSON.parse(String(init?.body)), {
      model: 'qwen-audio-3.1-tts-next',
      input: { text_prompt: 'Soft rain falling outside a quiet room', format: 'mp3' },
    });
    submissions++;
    return Response.json({ output: { audio: { url: outputUrl }, finish_reason: 'stop' } });
  }) as Fetcher;
  gateway.options.download = (url, signal) => downloadMedia(url, signal, 0, async (target, init) => {
    downloads++;
    assert.equal(String(target), 'https://media.example' + signedPath);
    assert.equal(new Headers(init?.headers).get('Authorization'), null);
    assert.equal(init?.redirect, 'manual');
    return new Response(new Uint8Array(audio));
  });
  const args = { action: 'generate', provider: 'qwen', model: 'qwen-audio-3.1-tts-next',
    projectId: store.projectId, requestId: 'qwen-audio-https', modality: 'audio', mode: 'text-to-audio',
    prompt: 'Soft rain falling outside a quiet room', parameters: { format: 'mp3' } };
  try {
    await gateway.configureProvider('qwen', { apiKey: 'fixture-key' });
    const before = await api.call('openmotion_media_use', args);
    const completed = await finish(store, before.job.id);
    assert.equal(completed.state, 'completed', completed.error);
    assert.deepEqual(await readFile(path.join(store.projectDirectory, completed.assets[0].path)), audio);
    assert.equal((await api.call('openmotion_media_use', args)).job.id, before.job.id);
    assert.equal(submissions, 1);
    assert.equal(downloads, 1);

    outputUrl = 'http://media.example:8080' + signedPath;
    const unsafe = await api.call('openmotion_media_use', { ...args, requestId: 'qwen-audio-unsafe-port' });
    const rejected = await finish(store, unsafe.job.id);
    assert.equal(rejected.state, 'failed');
    assert.match(rejected.error ?? '', /Generated media must use public HTTPS/);
    assert.equal(submissions, 2);
    assert.equal(downloads, 1);
  } finally {
    await gateway.close();
  }
}));

test('regional media provider origins normalize documented API path suffixes', () => fixture(async store => {
  const connections = new ProviderConnections(store);
  await connections.configure('volcengine', { apiKey: 'volcengine-key', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' });
  assert.equal(await connections.baseUrl('volcengine'), 'https://ark.cn-beijing.volces.com');
  await connections.configure('qwen', { apiKey: 'qwen-key', baseUrl: 'https://cn-beijing.maas.qwencloudapi.com/api/v1' });
  assert.equal(await connections.baseUrl('qwen'), 'https://cn-beijing.maas.qwencloudapi.com');
  await connections.configure('qwen', { baseUrl: 'https://cn-beijing.maas.qwencloudapi.com/compatible-mode/v1/' });
  assert.equal(await connections.baseUrl('qwen'), 'https://cn-beijing.maas.qwencloudapi.com');
  await connections.configure('minimax-media', { apiKey: 'minimax-key', baseUrl: 'https://api.minimaxi.com/v1' });
  assert.equal(await connections.baseUrl('minimax-media'), 'https://api.minimaxi.com');
}));

test('built-in provider connection tests read model catalogues without submitting generation', () => fixture(async store => {
  const gateway = gatewayFor(store), requests: Array<[string, string | undefined, string | undefined]> = [];
  gateway.options.fetcher = (async (url, init = {}) => {
    const headers = new Headers(init.headers);
    requests.push([String(url), init.method, headers.get('Authorization') ?? headers.get('x-goog-api-key') ?? undefined]);
    return Response.json(String(url).includes('generativelanguage.googleapis.com') ? { models: [{ name: 'models/gemini-test' }] } : { data: [{ id: 'available-model' }] });
  }) as Fetcher;
  const volcengine = await gateway.testProviderConnection('volcengine', { apiKey: 'volc-key', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' });
  const qwen = await gateway.testProviderConnection('qwen', { apiKey: 'qwen-key', baseUrl: 'https://cn-beijing.maas.qwencloudapi.com/api/v1' });
  const minimax = await gateway.testProviderConnection('minimax-media', { apiKey: 'minimax-key', baseUrl: 'https://api.minimaxi.com/v1' });
  const gemini = await gateway.testProviderConnection('gemini-media', { apiKey: 'gemini-key' });
  assert.deepEqual(volcengine, { ok: true, modelCount: 1 }); assert.deepEqual(qwen, { ok: true, modelCount: 1 });
  assert.deepEqual(minimax, { ok: true, modelCount: 1 }); assert.deepEqual(gemini, { ok: true, modelCount: 1 });
  assert.deepEqual(requests, [
    ['https://ark.cn-beijing.volces.com/api/v3/models', 'GET', 'Bearer volc-key'],
    ['https://cn-beijing.maas.qwencloudapi.com/compatible-mode/v1/models', 'GET', 'Bearer qwen-key'],
    ['https://api.minimaxi.com/v1/models', 'GET', 'Bearer minimax-key'],
    ['https://generativelanguage.googleapis.com/v1beta/models', 'GET', 'gemini-key'],
  ]);
  await gateway.close();
}));

test('provider proxy settings persist independently and are discoverable without keys', () => fixture(async store => {
  const gateway = gatewayFor(store);
  gateway.options.detect = async () => [];
  const api = service(store);
  const inspect = () => api.call('openmotion_media_use', { action: 'inspect' });
  const modes = async () => Object.fromEntries((await inspect()).providers
    .filter((provider: any) => provider.transportMode).map((provider: any) => [provider.id, provider.transportMode]));
  assert.deepEqual(await modes(), { 'gemini-media': 'system', qwen: 'direct', volcengine: 'direct', 'minimax-media': 'direct' });
  const proxyUrl = 'http://127.0.0.1:7890';
  await gateway.configureProvider('gemini-media', { apiKey: 'synthetic-secret', transportMode: 'proxy', proxyUrl });
  assert.equal((await modes())['gemini-media'], 'proxy');
  assert.equal((await modes()).qwen, 'direct');
  assert.equal((await providerDirectory(gateway)).providers.find(provider => provider.id === 'gemini-media')?.proxyUrl, proxyUrl);
  assert.doesNotMatch(JSON.stringify(await inspect()), /synthetic-secret/);
  await assert.rejects(gateway.configureProvider('gemini-media', { transportMode: 'proxy', proxyUrl: 'http://user:pass@127.0.0.1:7890' }), /without credentials/);
  await assert.rejects(gateway.configureProvider('fal', { transportMode: 'system' }), /not configurable/);
  await gateway.configureProvider('gemini-media', { transportMode: 'direct' });
  assert.equal((await gateway.config()).providers['gemini-media'].proxyUrl, '');
  await gateway.close();
}));

test('connection checks and jobs use a scoped CONNECT proxy for Gemini', t => fixture(async store => {
  const gateway = gatewayFor(store);
  gateway.options.detect = async () => [];
  const targets: string[] = [];
  const proxy = createServer();
  proxy.on('connect', (request, socket) => {
    targets.push(request.url!);
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  });
  const signal = AbortSignal.timeout(5000);
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const proxyUrl = 'http://127.0.0.1:' + (proxy.address() as { port: number }).port;
  const transport = { transportMode: 'proxy' as const, proxyUrl };
  t.mock.property(process, 'env', { ...process.env, https_proxy: proxyUrl, no_proxy: '' });
  try {
    await gateway.configureProvider('gemini-media', { apiKey: 'synthetic-secret' });
    await assert.rejects(gateway.testProviderConnection('gemini-media', {}), /via proxy/);
    await assert.rejects(gateway.testProviderConnection('gemini-media', transport), /via proxy/);
    assert.equal((await gateway.config()).providers['gemini-media'].transportMode, undefined);
    await gateway.configureProvider('gemini-media', transport);
    const job = await service(store).call('openmotion_media_use', { action: 'generate', provider: 'gemini-media',
      model: 'gemini-omni-1.2-flash', projectId: store.projectId, requestId: 'gemini-proxy', modality: 'video', prompt: 'A red cup' });
    const failed = await finish(store, job.job.id);
    assert.equal(failed.state, 'failed');
    assert.match(failed.error!, /via proxy/);
    assert.equal((await gateway.status()).providers.find(provider => provider.id === 'gemini-media')?.verification, 'unverified');
    await withProviderTransport(transport, undefined, async (_fetch, download) => {
      await assert.rejects(download('https://93.184.216.34/result.mp4', signal), /via proxy/);
      await assert.rejects(download('https://127.0.0.1/result.mp4', signal), /public HTTPS/);
    }, fetch);
    assert.deepEqual(targets, [
      'generativelanguage.googleapis.com:443', 'generativelanguage.googleapis.com:443',
      'generativelanguage.googleapis.com:443', '93.184.216.34:443',
    ]);
  } finally {
    await gateway.close();
    await new Promise<void>((resolve, reject) => proxy.close(error => error ? reject(error) : resolve()));
  }
}));

for (const kind of ['image', 'video', 'audio'] as const) test(`Cloud ${kind} preserves authentication, task identity and downloads into the project`, () => fixture(async store => {
  const api = service(store), gateway = gatewayFor(store); gateway.options.detect = async () => []; gateway.options.pollMs = 1;
  gateway.options.download = async () => kind === 'image' ? png : audio;
  const methods: string[] = [];
  gateway.options.fetcher = (async (url, init = {}) => {
    const target = String(url); assert(target.startsWith('https://cloud.example/api/v1/media/'));
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer test-cloud-private');
    methods.push(`${init.method ?? 'GET'} ${new URL(target).pathname}`);
    if (init.method === 'POST') {
      assert.match(new Headers(init.headers).get('Idempotency-Key')!, /^[a-f0-9-]{36}$/);
      const body = JSON.parse(String(init.body));
      if (kind === 'audio') { assert.equal(body.voice, 'voice-1'); assert.equal(body.parameters.text, 'hello'); assert.equal(body.parameters.speed, 1); }
      else assert.equal(body.prompt, 'hello');
      return Response.json({ task_id: 'cloud-task' }, { status: 202 });
    }
    if (target.endsWith('/content')) return new Response(mp4);
    return Response.json({ status: 'succeeded', assets: [{ url: 'https://cdn.example/output' }] });
  }) as Fetcher;
  await gateway.configureProvider('opendesign', { apiKey: 'test-cloud-private', baseUrl: 'https://cloud.example/v1' });
  const args = { action: 'generate', provider: 'opendesign', projectId: store.projectId, requestId: `cloud-${kind}`, model: kind === 'audio' ? 'elevenlabs-v3' : 'test-model', modality: kind,
    mode: kind === 'audio' ? 'text-to-speech' : `text-to-${kind}`, prompt: 'hello', parameters: kind === 'audio' ? { voice: 'voice-1', speed: 1 } : { duration: 5 } };
  const queued = await api.call('openmotion_media_use', args);
  const job = await finish(store, queued.job.id); assert.equal(job.state, 'completed', job.error);
  assert.equal(job.remoteId, 'cloud-task'); assert.equal(job.providerOrigin, 'https://cloud.example');
  assert.equal(methods.length, kind === 'video' ? 3 : 2);
  assert.equal((await api.call('openmotion_media_use', args)).job.id, job.id);
  assert.doesNotMatch(JSON.stringify(job), /test-cloud-private/);
  await gateway.close();
}));

test('Cloud discovery uses workspace credentials; origin changes stop queued calls and missing voice fails before charging', () => fixture(async store => {
  const gateway = gatewayFor(store); gateway.options.detect = async () => []; gateway.options.pollMs = 1;
  let calls = 0;
  gateway.options.fetcher = (async (_url, init = {}) => {
    calls++; assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer cloud-key');
    return Response.json({ models: [{ model: 'workspace-image', kind: 'image' }, { model: 'workspace-video', kind: 'video' }] });
  }) as Fetcher;
  await gateway.configureProvider('opendesign', { apiKey: 'cloud-key', baseUrl: 'https://cloud.example' });
  const models = await gateway.listModels({ provider: 'opendesign', refresh: true });
  assert(models.models.some(m => m.modelId === 'workspace-image')); assert.equal(calls, 1);
  const first = await gateway.submit({ projectId: store.projectId, model: 'opendesign:workspace-image', modality: 'image', prompt: 'cup' });
  await gateway.configureProvider('opendesign', { baseUrl: 'https://changed.example' });
  assert.match((await finish(store, first.id)).error!, /origin changed/); assert.equal(calls, 1);
  await assert.rejects(gateway.submit({ projectId: store.projectId, model: 'opendesign:elevenlabs-v3', modality: 'audio', prompt: 'hello' }), /Voice ID is required/);
  assert.equal(calls, 1);
  await gateway.configureProvider('opendesign', { apiKey: null });
  assert.equal((await gateway.status()).providers.find(p => p.id === 'opendesign')!.enabled, false);
  await gateway.close();
}));

test('custom Cloud origins reject credentials, private IPs, paths and non-HTTPS URLs', () => {
  assert.equal(providerOrigin('https://cloud.example/v1/'), 'https://cloud.example');
  for (const raw of ['http://cloud.example', 'https://localhost', 'https://127.0.0.1', 'https://[::1]', 'https://10.0.0.1', 'https://user:pass@cloud.example', 'https://cloud.example/path', 'https://cloud.example?key=secret']) assert.throws(() => providerOrigin(raw));
});

for (const provider of ['atlascloud', 'wavespeed'] as const) for (const kind of ['image', 'video', 'audio'] as const) {
  test(`${provider} ${kind} uses the public tool, one authenticated submit and project-owned output`, () => fixture(async store => {
    const api = service(store), gateway = gatewayFor(store); gateway.options.detect = async () => []; gateway.options.pollMs = 1;
    const model = kind === 'audio' ? 'minimax/speech-test' : `vendor/test-${kind}`;
    const expected = kind === 'image' ? png : kind === 'video' ? mp4 : audio;
    let submits = 0, polls = 0;
    gateway.options.download = async () => expected;
    gateway.options.fetcher = (async (raw, init = {}) => {
      const url = String(raw);
      assert.equal(new Headers(init.headers).get('Authorization'), `Bearer private-${provider}`);
      if (init.method === 'POST') {
        submits++;
        const body = JSON.parse(String(init.body));
        assert.equal(body[kind === 'audio' ? 'text' : 'prompt'], 'test input');
        assert.equal(body.voice_id, kind === 'audio' ? 'voice-test' : undefined);
        if (provider === 'atlascloud') {
          assert.equal(url, `https://api.atlascloud.ai/api/v1/model/generate${kind === 'image' ? 'Image' : kind === 'video' ? 'Video' : 'Audio'}`);
          assert.equal(body.model, model);
        } else {
          assert.equal(url, `https://api.wavespeed.ai/api/v3/${model}`);
          assert.equal(body.model, undefined);
        }
        return Response.json({ code: 200, data: { id: 'remote-test', status: 'created', urls: { get: 'https://untrusted.example/do-not-follow' } } });
      }
      assert.equal(url, provider === 'atlascloud' ? 'https://api.atlascloud.ai/api/v1/model/prediction/remote-test' : 'https://api.wavespeed.ai/api/v3/predictions/remote-test/result');
      return Response.json({ code: 200, data: ++polls === 1 ? { status: 'processing' } : { status: 'completed', outputs: ['https://cdn.example/output'] } });
    }) as Fetcher;
    await gateway.configureProvider(provider, { apiKey: `private-${provider}` });
    const inspected = await api.call('openmotion_media_use', { action: 'inspect' });
    assert.equal(inspected.providers.find((p: any) => p.id === provider).enabled, true);
    const guide = await api.call('openmotion_media_use', { action: 'reference', provider });
    assert.match(guide.content, new RegExp(provider === 'wavespeed' ? 'wavespeed.ai/docs/' : 'atlascloud.ai/docs/'));
    const request = { action: 'generate', provider, model, projectId: store.projectId, requestId: `${provider}-${kind}`, modality: kind,
      mode: kind === 'audio' ? 'text-to-speech' : `text-to-${kind}`, prompt: 'test input', parameters: kind === 'audio' ? { voice_id: 'voice-test' } : {} };
    const submitted = await api.call('openmotion_media_use', request);
    assert.equal((await api.call('openmotion_media_use', request)).job.id, submitted.job.id);
    const job = await finish(store, submitted.job.id);
    assert.equal(job.state, 'completed', job.error); assert.equal(job.remoteId, 'remote-test');
    assert.equal(submits, 1); assert.equal(polls, 2);
    assert.deepEqual(await readFile(path.join(store.projectDirectory, job.assets[0].path)), expected);
    assert.doesNotMatch(JSON.stringify(job), /private-/);
    await gateway.configureProvider(provider, { apiKey: null });
    assert.equal((await gateway.status()).providers.find(p => p.id === provider)!.enabled, false);
    await gateway.close();
  }));
}

test('WaveSpeed discovers authenticated media models and excludes text, training and 3D outputs', () => fixture(async store => {
  const api = service(store), gateway = gatewayFor(store); gateway.options.detect = async () => [];
  let calls = 0;
  gateway.options.fetcher = (async (url, init = {}) => {
    calls++; assert.equal(String(url), 'https://api.wavespeed.ai/api/v3/models');
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer wavespeed-discovery');
    return Response.json({ code: 200, data: [
      { model_id: 'vendor/image', name: 'Image test', type: 'text-to-image' },
      { model_id: 'vendor/video', type: 'image-to-video' },
      { model_id: 'vendor/voice', type: 'text-to-audio' },
      { model_id: 'vendor/caption', type: 'image-to-text' },
      { model_id: 'vendor/3d', type: 'image-to-3d' },
      { model_id: 'vendor/train', type: 'training' },
      { model_id: '../invalid', type: 'text-to-image' },
    ] });
  }) as Fetcher;
  assert.equal((await api.call('openmotion_media_use', { action: 'models', provider: 'wavespeed', refresh: true })).setupRequired, true);
  assert.equal(calls, 0);
  await gateway.configureProvider('wavespeed', { apiKey: 'wavespeed-discovery' });
  const result = await api.call('openmotion_media_use', { action: 'models', provider: 'wavespeed', refresh: true });
  assert.deepEqual(result.catalogs[0].models.map((m: any) => m.modality), ['image', 'video', 'audio']);
  assert.equal(calls, 1); assert.doesNotMatch(JSON.stringify(result), /wavespeed-discovery/);
  await gateway.close();
}));

test('WaveSpeed stops deleted tasks, rejects unsafe remote IDs and records auth rejection without paid retries', () => fixture(async store => {
  const gateway = gatewayFor(store); gateway.options.detect = async () => []; gateway.options.pollMs = 1;
  for (const outcome of ['deleted', 'unsafe-id', 'unauthorized'] as const) {
    let submits = 0;
    gateway.options.fetcher = (async (_url, init = {}) => {
      if (init.method === 'POST') {
        submits++;
        if (outcome === 'unauthorized') return new Response('private-provider-diagnostics', { status: 401 });
        return Response.json({ code: 200, data: { id: outcome === 'unsafe-id' ? '../outside' : 'safe-id', status: 'created' } });
      }
      return Response.json({ code: 200, data: { status: 'deleted' } });
    }) as Fetcher;
    await gateway.configureProvider('wavespeed', { apiKey: 'test-wavespeed-key' });
    const submitted = await gateway.submit({ projectId: store.projectId, model: 'wavespeed:vendor/image', modality: 'image', prompt: 'test' });
    const job = await finish(store, submitted.id);
    assert.equal(job.state, 'failed'); assert.equal(submits, 1); assert.deepEqual(job.assets, []);
    assert.match(job.error!, outcome === 'deleted' ? /deleted/ : outcome === 'unsafe-id' ? /prediction ID/ : /401/);
    assert.doesNotMatch(JSON.stringify(job), /test-wavespeed-key|private-provider-diagnostics/);
  }
  assert.equal((await gateway.status()).providers.find(p => p.id === 'wavespeed')!.verification, 'rejected');
  await gateway.close();
}));
