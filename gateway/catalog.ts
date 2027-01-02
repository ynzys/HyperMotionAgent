import type { Model, Modality, ProviderId } from '../shared/gateway.ts';
import { apiJson, type Fetcher } from './network.ts';
import { isGatewayProvider, providerRegistry, registeredProvider } from '../shared/provider-registry.ts';

export const providerLabels: Record<ProviderId, string> = Object.fromEntries(providerRegistry.filter(provider => isGatewayProvider(provider.id)).map(provider => [provider.id, provider.label]));
export const providerIds = Object.keys(providerLabels) as ProviderId[];
export function modelKey(provider: ProviderId, modelId: string) { return `${provider}:${modelId}`; }
export function validModelId(id: unknown): asserts id is string {
  if (typeof id !== 'string' || id.length > 180 || !/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(id) || id.split('/').some(p => !p || p === '.' || p === '..')) throw new Error('Invalid model ID');
}
function builtin(provider: ProviderId, modelId: string, label: string, modality: Modality, mode: string): Model {
  const capability = modality === 'audio' ? mode === 'text-to-speech' ? 'speech' : 'music' : modality;
  return { id: modelKey(provider, modelId), provider, modelId, label, modality, mode, capability, source: 'builtin' };
}
/** Offline choices, not evidence of account entitlement or successful generation. */
export const builtinModels: Model[] = [
  { ...builtin('codex', 'image-generation', 'Codex Image', 'image', 'text-to-image'), supportsImageReference: true },
  builtin('volcengine', 'doubao-seedream-5-5-261028', 'Seedream 5.5', 'image', 'text-to-image'),
  builtin('volcengine', 'doubao-seedance-2-6-261215', 'Seedance 2.6', 'video', 'text-to-video'),
  builtin('volcengine', 'doubao-seed-audio-1-5-261128', 'Seed Audio 1.5 · Music and speech', 'audio', 'text-to-audio'),
  { ...builtin('volcengine', 'doubao-seed-audio-1-5-261128', 'Seed Audio 1.5 · Speech', 'audio', 'text-to-speech'), id: 'volcengine:doubao-seed-audio-1-5-261128:speech' },
  builtin('qwen', 'qwen-image-3.5', 'Qwen Image 3.5', 'image', 'text-to-image'),
  builtin('qwen', 'wan3.0-video', 'Wan 3.0 Video', 'video', 'text-to-video'),
  builtin('qwen', 'qwen-audio-3.1-tts-next', 'Qwen Audio 3.1 · Music and audio', 'audio', 'text-to-audio'),
  builtin('qwen', 'qwen-audio-3.1-tts-flash', 'Qwen Audio 3.1 TTS Flash', 'audio', 'text-to-speech'),
  builtin('minimax-media', 'MiniMax-H3-Image', 'MiniMax H3 Image', 'image', 'text-to-image'),
  builtin('minimax-media', 'MiniMax-H3', 'MiniMax H3 Video', 'video', 'text-to-video'),
  builtin('minimax-media', 'speech-2.8-hd', 'MiniMax Speech 2.8 HD', 'audio', 'text-to-speech'),
  builtin('minimax-media', 'music-3.0', 'MiniMax Music 3.0 (existing users)', 'audio', 'text-to-audio'),
  builtin('gemini-media', 'gemini-nano-banana-3', 'Gemini Nano Banana 3', 'image', 'text-to-image'),
  builtin('gemini-media', 'gemini-omni-1.2-flash', 'Gemini Omni 1.2 Flash', 'video', 'text-to-video'),
  builtin('gemini-media', 'lyria-4', 'Lyria 4', 'audio', 'text-to-audio'),
  builtin('gemini-media', 'gemini-3.8-flash-tts', 'Gemini 3.8 Flash TTS', 'audio', 'text-to-speech'),
  { ...builtin('edge-tts', 'edge-speech', 'Edge Neural Speech', 'audio', 'text-to-speech'), description: 'Online speech synthesis using Microsoft Edge Read Aloud voices' },
  builtin('atlascloud', 'google/nano-banana-2/text-to-image', 'Nano Banana 2', 'image', 'text-to-image'),
  builtin('atlascloud', 'bytedance/seedance-2.0/text-to-video', 'Seedance 2.0', 'video', 'text-to-video'),
  builtin('atlascloud', 'suno/chirp-v4', 'Suno v4', 'audio', 'text-to-audio'),
  builtin('fal', 'fal-ai/flux/schnell', 'FLUX Schnell', 'image', 'text-to-image'),
  builtin('fal', 'fal-ai/wan/v2.2-a14b/text-to-video', 'Wan 2.2', 'video', 'text-to-video'),
  builtin('fal', 'fal-ai/kokoro/american-english', 'Kokoro', 'audio', 'text-to-speech'),
  builtin('opendesign', 'elevenlabs-v3', 'ElevenLabs Voice', 'audio', 'text-to-speech'),
  builtin('opendesign', 'byteplus-tts-2', 'BytePlus Voice', 'audio', 'text-to-speech'),
  { ...builtin('local-audio', 'ambient-music', 'Ambient Music', 'audio', 'text-to-audio'), description: 'Offline synthesized instrumental background music' },
];
/** Prefer explicit output/task metadata; never infer image output from image input. */
export function classifyModel(category: string, output?: string): { modality: Modality; mode: string } | null {
  const text = category.toLowerCase().replace(/_/g, '-');
  if (/to-text|transcri|speech-recognition|training|embedding|caption|detection|segmentation/.test(text)) return null;
  for (const modality of ['image', 'video', 'audio'] as Modality[]) {
    const match = text.match(new RegExp(`(?:text|image|video|audio)-to-${modality}`));
    if (match) return { modality, mode: match[0] };
  }
  if (/text-to-speech|text-to-music|music-generation|sound-effect/.test(text)) return { modality: 'audio', mode: /speech/.test(text) ? 'text-to-speech' : 'text-to-audio' };
  if (output && ['image', 'video', 'audio'].includes(output.toLowerCase())) return { modality: output.toLowerCase() as Modality, mode: `text-to-${output.toLowerCase()}` };
  return null;
}
export function normalizeModels(provider: 'atlascloud' | 'fal' | 'wavespeed', rows: any[]): Model[] {
  return rows.flatMap(row => {
    if (row?.deprecated || row?.removed || row?.metadata?.status === 'deprecated') return [];
    const id = provider === 'atlascloud' ? row?.model : provider === 'wavespeed' ? row?.model_id : row?.endpoint_id ?? row?.id;
    try { validModelId(id); } catch { return []; }
    const metadata = row?.metadata ?? row;
    const category = [metadata.category, row.type, ...(Array.isArray(row.categories) ? row.categories : []), ...(Array.isArray(row.tags) ? row.tags : []), id].filter(Boolean).join(' ');
    const outputTag = row?.discovery?.tags?.find((s: unknown) => typeof s === 'string' && s.startsWith('output:'))?.slice(7);
    const classified = classifyModel(category, outputTag ?? row.output_type ?? row.type);
    if (!classified) return [];
    return [{ id: modelKey(provider, id), provider, modelId: id, label: String(row.displayName ?? metadata.display_name ?? metadata.title ?? row.name ?? id).slice(0, 180),
      ...classified, source: 'live' as const, description: String(row.profile ?? metadata.description ?? '').slice(0, 500) }];
  });
}
export async function discoverModels(provider: 'atlascloud' | 'fal', query: string, fetcher: Fetcher): Promise<Model[]> {
  // Catalogues are public. Listing a model must never mark the user's key as verified.
  const definition = registeredProvider(provider)!, baseUrl = definition.catalogueBaseUrl ?? definition.baseUrl;
  if (provider === 'atlascloud') {
    const body = await apiJson(fetcher, baseUrl + '/api/v1/models');
    if (!Array.isArray(body.data)) throw new Error('Atlas catalogue format changed');
    return normalizeModels(provider, body.data);
  }
  const models: Model[] = [];
  let cursor = '';
  for (let page = 0; page < 3; page++) {
    const params = new URLSearchParams({ limit: '100', status: 'active' });
    if (query) params.set('q', query);
    if (cursor) params.set('cursor', cursor);
    const body = await apiJson(fetcher, `${baseUrl}/v1/models?${params}`);
    if (!Array.isArray(body.models)) throw new Error('fal catalogue format changed');
    models.push(...normalizeModels(provider, body.models));
    if (!body.next_cursor) break;
    cursor = String(body.next_cursor);
  }
  return models;
}
