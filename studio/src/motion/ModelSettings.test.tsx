// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ModelSettings } from './ModelSettings';
import { I18nProvider } from '../i18n/I18n';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ''; vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function type(label: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
function click(text: string) { const button = [...document.querySelectorAll('button')].find(button => button.textContent?.trim() === text)!; expect(button).toBeTruthy(); button.click(); }
async function mount(providerId?: string) {
  const host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root!.render(<I18nProvider initialLocale="en"><ModelSettings openAccount={() => {}} providerId={providerId} /></I18nProvider>));
}
const account = { id: 'account', label: 'OpenDesign', protocol: 'account', category: 'account', kinds: ['text', 'image'], configured: false, enabled: false, available: false };
it('offers offline music as a default from the built-in Local Audio provider without a key form', async () => {
  const provider = { ...account, id: 'local-audio', label: 'Local Audio', protocol: 'media', category: 'local', kinds: ['music'], configured: true, enabled: true, available: true };
  const model = { id: 'local-audio:ambient-music', provider: provider.id, modelId: 'ambient-music', label: 'Ambient Music', kind: 'music', modality: 'audio', enabled: true, source: 'builtin' };
  let defaults = {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') {
      expect(url).toBe('/motion-api/settings/default-model');
      expect(JSON.parse(String(init.body))).toEqual({ kind: 'music', model: model.id });
      defaults = { music: model.id };
    }
    return Response.json({ providers: [account, provider], models: [model], defaults });
  }));
  await mount('local-audio');
  expect(document.querySelector('.om-provider-heading h1')?.textContent).toBe('Local Audio');
  expect(document.querySelector('form')).toBeNull();
  expect(document.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true');
  expect(document.querySelector('.om-model-row')?.textContent).toContain('Ambient Music');
  await act(async () => click('Use model'));
  expect(document.querySelector('[aria-label="Use Ambient Music as default"]')?.textContent).toBe('Default');
});
it('offers online Edge TTS speech without an API key, model sync or endpoint form', async () => {
  const provider = { ...account, id: 'edge-tts', label: 'Microsoft Edge TTS', protocol: 'media', category: 'media', kinds: ['speech'], configured: true, enabled: true, available: true, credentialSource: 'none' };
  const model = { id: 'edge-tts:edge-speech', provider: provider.id, modelId: 'edge-speech', label: 'Edge Neural Speech', kind: 'speech', modality: 'audio', enabled: true, source: 'builtin' };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ providers: [account, provider], models: [model], defaults: {} })));
  await mount('edge-tts');
  expect(document.querySelector('.om-provider-heading h1')?.textContent).toBe('Microsoft Edge TTS');
  expect(document.querySelector('form')).toBeNull();
  expect(document.querySelector('[aria-label="Microsoft Edge TTS API key"]')).toBeNull();
  expect(document.body.textContent).toContain('Entered text is sent to Microsoft for synthesis.');
  expect(document.body.textContent).toContain('Edge Neural Speech');
  expect([...document.querySelectorAll('button')].some(button => button.textContent?.includes('Sync models'))).toBe(false);
});
it('hides text-only providers across search and direct links while preserving media and unclassified custom connections', async () => {
  const text = { ...account, id: 'text-only', label: 'Text only', protocol: 'openai', category: 'language', kinds: ['text'], configured: true, custom: false };
  const fetcher = vi.fn(async () => Response.json({ providers: [account, text,
    { ...text, id: 'media', label: 'Media models', kinds: ['text', 'image'] },
    { ...text, id: 'discovered-media', label: 'Discovered media' },
    { ...text, id: 'custom-new', label: 'New connection', custom: true },
    { ...text, id: 'custom-text', label: 'Custom text', custom: true }],
    models: [{ provider: 'custom-text', kind: 'text' }, { provider: 'discovered-media', kind: 'image' }], defaults: {} }));
  vi.stubGlobal('fetch', fetcher); await mount('text-only');
  const names = [...document.querySelectorAll('.om-provider-item-name')].map(node => node.firstChild?.textContent);
  expect(names).toEqual(['OpenDesign', 'Media models', 'Discovered media', 'New connection']);
  expect(document.querySelector('.om-provider-heading h1')?.textContent).toBe('OpenDesign');
  await act(async () => type('Search providers', 'Text only'));
  expect(document.querySelectorAll('.om-provider-item')).toHaveLength(0);
  expect(document.body.textContent).toContain('No matching providers');
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Clear filters"]')!.click());
  expect(document.querySelectorAll('.om-provider-item')).toHaveLength(4);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
for (const [id, label] of [['fal', 'fal.ai'], ['atlascloud', 'Atlas Cloud'], ['wavespeed', 'WaveSpeedAI']]) it(`saves and removes ${label} credentials without revealing the key or making a paid call`, async () => {
  let configured = false; const writes: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') { expect(url).toBe(`/motion-api/settings/providers/${id}`); const body = JSON.parse(String(init.body)); writes.push(body); configured = !!body.apiKey; return Response.json({}); }
    expect(url).toBe('/motion-api/settings/providers');
    return Response.json({ providers: [account, { id, label, protocol: 'media', category: 'multimodal', kinds: ['image', 'video', 'audio'], baseUrl: 'https://api.example', baseUrlEditable: false, configured, enabled: configured, available: configured, credentialSource: configured ? 'stored' : 'none' }], models: [], defaults: {} });
  }));
  await mount();
  expect(document.body.textContent).toContain('One account. Your models, together.');
  await act(async () => document.querySelectorAll<HTMLButtonElement>('.om-provider-item')[1].click());
  await act(async () => type(`${label} API key`, 'synthetic-private-key'));
  await act(async () => document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(writes).toEqual([{ apiKey: 'synthetic-private-key' }]);
  expect(document.querySelector<HTMLInputElement>(`[aria-label="${label} API key"]`)!.value).toBe('');
  expect(document.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true');
  expect(document.body.textContent).not.toContain('synthetic-private-key');
  await act(async () => click('Remove saved key'));
  expect(writes[1]).toEqual({ apiKey: null });
  expect(document.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('false');
});

it('tests Qwen Cloud credentials through its model-list endpoint without generating media', async () => {
  const qwen = { id: 'qwen', label: 'Qwen Cloud', protocol: 'media', category: 'multimodal', kinds: ['image', 'video', 'audio'], baseUrl: 'https://cn-beijing.maas.qwencloudapi.com', baseUrlEditable: true, configured: false, enabled: false, available: false, credentialSource: 'none' };
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/motion-api/settings/providers') return Response.json({ providers: [account, qwen], models: [], defaults: {} });
    expect(url).toBe('/motion-api/settings/providers/qwen/test'); expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ apiKey: 'synthetic-qwen-key', baseUrl: qwen.baseUrl, transportMode: 'direct', proxyUrl: '' });
    return Response.json({ ok: true, modelCount: 1 });
  });
  vi.stubGlobal('fetch', fetcher); await mount();
  await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.om-provider-item')].find(button => button.textContent?.includes('Qwen Cloud'))!.click());
  await act(async () => type('Qwen Cloud API key', 'synthetic-qwen-key'));
  await act(async () => click('Test connection'));
  expect(document.body.textContent).toContain('Connection test succeeded');
  expect(fetcher).toHaveBeenCalledTimes(3);
});

it('shows non-generating connection tests for MiniMax and Gemini', async () => {
  const minimax = { id: 'minimax-media', label: 'MiniMax Media', protocol: 'media', category: 'multimodal', kinds: ['image', 'video', 'audio'], baseUrl: 'https://api.minimaxi.com', baseUrlEditable: true, configured: false, enabled: false, available: false, credentialSource: 'none' };
  const gemini = { id: 'gemini-media', label: 'Google Gemini Media', protocol: 'media', category: 'multimodal', kinds: ['image', 'video', 'audio'], baseUrl: 'https://generativelanguage.googleapis.com', baseUrlEditable: false, configured: false, enabled: false, available: false, credentialSource: 'none' };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ providers: [account, minimax, gemini], models: [], defaults: {} })));
  await mount();
  for (const label of ['MiniMax Media', 'Google Gemini Media']) {
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.om-provider-item')].find(button => button.textContent?.includes(label))!.click());
    expect([...document.querySelectorAll('button')].some(button => button.textContent?.trim() === 'Test connection')).toBe(true);
  }
});

it('searches providers without mutating credentials and recovers from failed directory loading', async () => {
  let failed = true;
  const fetcher = vi.fn(async () => failed ? Response.json({ error: 'unavailable' }, { status: 503 }) : Response.json({ providers: [account], models: [], defaults: {} }));
  vi.stubGlobal('fetch', fetcher); await mount();
  expect(document.body.textContent).toContain('Could not load settings');
  failed = false; await act(async () => click('Retry'));
  await act(async () => type('Search providers', 'absent'));
  expect(document.body.textContent).toContain('No matching providers');
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Clear filters"]')!.click());
  expect(document.querySelectorAll('.om-provider-item')).toHaveLength(1);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
