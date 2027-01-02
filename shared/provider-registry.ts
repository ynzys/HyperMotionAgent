import presets from './provider-presets.json' with { type: 'json' };
import type { ProviderDefinition, TransportMode } from './provider-directory.ts';

export type ProviderRegistration = ProviderDefinition & {
  integration: 'media' | 'compatible' | 'agent' | 'account';
  keyEnvironment?: string;
  originEnvironment?: string;
  catalogueBaseUrl?: string;
  defaultTransportMode?: TransportMode;
  reference?: string;
};

const media = {
  atlascloud: { label: 'Atlas Cloud', baseUrl: 'https://api.atlascloud.ai', website: 'https://www.atlascloud.ai/console/api-keys', keyEnvironment: 'ATLASCLOUD_API_KEY' },
  fal: { label: 'fal.ai', baseUrl: 'https://queue.fal.run', catalogueBaseUrl: 'https://api.fal.ai', website: 'https://fal.ai/dashboard/keys', keyEnvironment: 'FAL_KEY' },
  volcengine: { label: 'Volcengine', baseUrl: 'https://ark.cn-beijing.volces.com', website: 'https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey', keyEnvironment: 'ARK_API_KEY', defaultTransportMode: 'direct', baseUrlEditable: true },
  qwen: { label: 'Qwen Cloud', baseUrl: 'https://cn-beijing.maas.qwencloudapi.com', website: 'https://docs.qwencloud.com/api-reference/preparation/api-key', keyEnvironment: 'DASHSCOPE_API_KEY', defaultTransportMode: 'direct', baseUrlEditable: true },
  'minimax-media': { label: 'MiniMax Media', baseUrl: 'https://api.minimaxi.com', website: 'https://platform.minimaxi.com/user-center/basic-information/interface-key', keyEnvironment: 'MINIMAX_API_KEY', defaultTransportMode: 'direct', baseUrlEditable: true },
  'gemini-media': { label: 'Google Gemini Media', baseUrl: 'https://generativelanguage.googleapis.com', website: 'https://aistudio.google.com/app/apikey', keyEnvironment: 'GEMINI_API_KEY', defaultTransportMode: 'system' },
  'edge-tts': { label: 'Microsoft Edge TTS', baseUrl: '', category: 'media', kinds: ['speech'] },
  opendesign: { label: 'OpenDesign Cloud', baseUrl: '', website: 'https://open-design.ai/cloud/dashboard', keyEnvironment: 'OPENDESIGN_API_KEY', originEnvironment: 'OPENDESIGN_MEDIA_ORIGIN', baseUrlEditable: true },
  wavespeed: { label: 'WaveSpeedAI', baseUrl: 'https://api.wavespeed.ai', website: 'https://wavespeed.ai/accesskey', keyEnvironment: 'WAVESPEED_API_KEY' },
  'local-audio': { label: 'Local Audio', baseUrl: '', category: 'local', kinds: ['music'] },
} satisfies Record<string, { label: string; baseUrl: string; website?: string; keyEnvironment?: string; category?: ProviderDefinition['category']; kinds?: ProviderDefinition['kinds'];
  defaultTransportMode?: TransportMode; baseUrlEditable?: boolean; catalogueBaseUrl?: string; originEnvironment?: string }>;
export type MediaProviderId = keyof typeof media;
export const mediaProviders = Object.keys(media) as MediaProviderId[];

/** Public metadata only; adapters and login sessions remain service-owned. */
export const providerRegistry: ProviderRegistration[] = [
  { id: 'codex', label: 'Codex', integration: 'agent', protocol: 'agent', category: 'local', kinds: ['image'], baseUrl: '', baseUrlEditable: false },
  ...mediaProviders.map((id): ProviderRegistration => ({ id, integration: 'media', protocol: 'media', category: 'multimodal', kinds: ['image', 'video', 'music', 'speech'],
    baseUrlEditable: false, ...media[id], reference: id, docs: `/motion-api/models/providers/${id}/reference` })),
  { id: 'account', label: 'OpenDesign', integration: 'account', protocol: 'account', category: 'account', kinds: ['text', 'image', 'video', 'music', 'speech'],
    baseUrl: '', baseUrlEditable: false, website: 'https://open-design.ai/cloud', reference: 'account' },
  ...(presets as ProviderDefinition[]).map((provider): ProviderRegistration => ({ ...provider, integration: 'compatible', baseUrlEditable: true, reference: 'compatible' })),
];
const byId = new Map(providerRegistry.map(provider => [provider.id, provider]));
export function registeredProvider(id: string) { return byId.get(id); }
export function isMediaProvider(id: string): id is MediaProviderId { return registeredProvider(id)?.integration === 'media'; }
export function isLocalMediaProvider(id: string) { return isMediaProvider(id) && registeredProvider(id)?.category === 'local'; }
export function isNoCredentialMediaProvider(id: string) { return isLocalMediaProvider(id) || id === 'edge-tts'; }
export function isGatewayProvider(id: string) { const integration = registeredProvider(id)?.integration; return integration === 'media' || integration === 'agent'; }
