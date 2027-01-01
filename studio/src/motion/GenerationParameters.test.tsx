// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { requestParameters } from './GenerationParameters';
import { GenerationParameters, localCompositionExample } from './GenerationParameters';
import { ResizablePane, readPaneWidth } from './ResizablePane';
import { localMusicEndpoint, generationOptions } from '../../../shared/generation-options';
import type { Model } from '../../../shared/gateway';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('../i18n/I18n', () => ({ useI18n: () => ({ t: (text: string) => text }) }));
vi.mock('../icons/RemixIcons', () => ({ RemixIcon: () => null, Check: () => null }));
it('merges advanced JSON and explicit typed controls, preserving native booleans and numbers', () => {
  expect(requestParameters({ advanced: '{"duration":8,"generate_audio":false,"seed":42}', values: { duration: 5 } })).toEqual({ duration: 5, generate_audio: false, seed: 42 });
  expect(() => requestParameters({ advanced: '[]', values: {} })).toThrow();
  expect(() => requestParameters({ advanced: '{', values: {} })).toThrow();
});
it('supplies a complete custom composition when the draft still contains an empty JSON object', () => {
  expect(requestParameters({ values: { composition_mode: 'custom' }, advanced: '{}' })).toEqual({ ...JSON.parse(localCompositionExample), composition_mode: 'custom' });
});
it('hides preset style in custom mode and shows the complete editable composition JSON', async () => {
  const model = { id: localMusicEndpoint, provider: 'local-audio', modelId: 'ambient-music', label: 'Ambient Music', modality: 'audio', mode: 'text-to-audio', defaults: {}, generationOptions: generationOptions({ provider: 'local-audio', modelId: 'ambient-music' } as Model) } as Model;
  const example = JSON.stringify({ composition: { tempo: 96, chords: [{ notes: ['C4', 'E4', 'G4', 'B4'], beats: 4 }], melody: [{ note: 'E5', beats: 1 }], instruments: [{ name: 'electric-piano', gain: 0.55 }], seed: 7 } }, null, 2);
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<GenerationParameters model={model} draft={{ values: { composition_mode: 'custom' }, advanced: example }} onChange={() => {}} />));
    await act(async () => container.querySelector<HTMLButtonElement>('.om-generation-summary')?.click());
    expect(document.body.textContent).toContain('Composition mode');
    expect(document.body.textContent).not.toContain('Music style');
    expect(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Model parameters"]')?.value).toContain('"tempo": 96');
    expect(document.body.textContent).toContain('Custom composition JSON example');
    expect(document.body.textContent).toContain('Explain composition parameters');
    expect(document.body.textContent).toContain('composition.chords');
  } finally { await act(async () => root.unmount()); container.remove(); }
});
it('resizes with keyboard, bounds the pane, remembers width and resets on double click', async () => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  const container = document.createElement('div'); document.body.append(container);
  Object.defineProperty(container, 'clientWidth', { value: 1400 });
  const root = createRoot(container);
  const render = () => root.render(<ResizablePane className="test-pane" storageKey="test-width" initial={460} min={340} max={800} edge="left" label="Resize creator"><div>Content</div></ResizablePane>);
  try {
    await act(async () => render());
    const separator = container.querySelector('[role="separator"]')!;
    await act(async () => separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
    expect(container.querySelector<HTMLElement>('.test-pane')!.style.width).toBe('476px');
    expect(localStorage.getItem('test-width')).toBe('476');
    await act(async () => separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })));
    expect(container.querySelector<HTMLElement>('.test-pane')!.style.width).toBe('800px');
    await act(async () => separator.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect(localStorage.getItem('test-width')).toBe('460');
    localStorage.setItem('test-width', 'Infinity'); expect(readPaneWidth('test-width', 460, 340, 800)).toBe(460);
  } finally { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); }
});
