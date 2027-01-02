import type { Model } from '../../../shared/gateway';
import { localMusicEndpoint, type GenerationOption } from '../../../shared/generation-options';
import { Popover } from '../components/ui/Popover';
import { Select } from '../components/ui/Select';
import { Slider } from '../components/ui/Slider';
import { RemixIcon } from '../icons/RemixIcons';
import { useI18n } from '../i18n/I18n';

export type ParameterDraft = { values: Record<string, unknown>; advanced: string };
export const emptyParameters: ParameterDraft = { values: {}, advanced: '{}' };
export const localCompositionExample = JSON.stringify({
  composition: {
    tempo: 96,
    chords: [
      { notes: ['C4', 'E4', 'G4', 'B4'], beats: 4 },
      { notes: ['G3', 'B3', 'D4', 'G4'], beats: 4 },
      { notes: ['A3', 'C4', 'E4', 'G4'], beats: 4 },
      { notes: ['F3', 'A3', 'C4', 'E4'], beats: 4 },
    ],
    melody: [{ note: 'E5', beats: 1, velocity: 0.65 }, { note: 'G5', beats: 1, velocity: 0.55 }, { note: 'A5', beats: 2, velocity: 0.6 }],
    melodyInstrument: 'electric-piano', melodyGain: 0.65,
    instruments: [{ name: 'electric-piano', gain: 0.55 }, { name: 'soft-pad', gain: 0.25 }, { name: 'light-percussion', gain: 0.15 }],
    seed: 7,
  },
}, null, 2);
export function resolvedParameterDraft(draft: ParameterDraft): ParameterDraft {
  return draft.values.composition_mode === 'custom' && draft.advanced.trim() === '{}'
    ? { ...draft, advanced: localCompositionExample }
    : draft;
}
export function requestParameters(draft: ParameterDraft): Record<string, unknown> {
  draft = resolvedParameterDraft(draft);
  const extra = JSON.parse(draft.advanced);
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) throw new Error('Model parameters must be a JSON object');
  // Quick controls are explicit overrides; deleting a quick override restores advanced/default values.
  return { ...extra, ...draft.values };
}
export function GenerationParameters({ model, draft, onChange }: { model: Model; draft: ParameterDraft; onChange: (draft: ParameterDraft) => void }) {
  const { t } = useI18n();
  let extra: Record<string, unknown> = {};
  try { extra = requestParameters({ ...draft, values: {} }); } catch { /* The raw editor remains editable; submission reports parse errors through Toast. */ }
  const fields = model.generationOptions?.fields ?? [];
  const input = (key: string) => draft.values[key] ?? extra[key] ?? model.defaults?.[key];
  const value = (field: GenerationOption) => input(field.key) ?? field.default;
  const customComposition = model.id === localMusicEndpoint && input('composition_mode') === 'custom';
  const visibleFields = customComposition ? fields.filter(field => field.key !== 'style') : fields;
  const advancedValue = customComposition && draft.advanced.trim() === '{}' ? localCompositionExample : draft.advanced;
  const label = (field: GenerationOption) => {
    const v = value(field), option = field.choices?.find(c => c.value === v);
    if (v === undefined) return t('Auto');
    if (typeof v === 'object') return t('Custom');
    if (typeof v === 'boolean') return t(v ? 'On' : 'Off');
    return t(option?.label ?? String(v));
  };
  const set = (field: GenerationOption, value: unknown) => {
    const values = { ...draft.values };
    if (value === undefined) delete values[field.key]; else values[field.key] = value;
    Object.assign(values, field.choices?.find(c => c.value === value)?.requires);
    onChange({ ...draft, values });
  };
  const summary = visibleFields.filter(f => f.kind !== 'text' && f.key !== 'seed' && f.presentation !== 'count' && value(f) !== undefined).slice(0, 3).map(label).join(' · ');
  const constraints = Object.assign({}, ...visibleFields.map(f => f.choices?.find(c => c.value === value(f))?.requires)) as Record<string, string | number>;
  const count = fields.find(f => f.presentation === 'count');
  return <div className="om-generation-settings">
    <Popover side="top" align="start" aria-label={t('Generation settings')} className="om-generation-popover" trigger={<button className="om-nav-item om-generation-summary"><RemixIcon name="equalizer-line" size={17} /><span>{summary || t('Generation settings')}</span><RemixIcon name="arrow-down-s-line" size={15} /></button>}>
      <div className="om-creation-row"><strong>{t('Generation settings')}</strong><button className="om-nav-item" onClick={() => onChange(emptyParameters)}>{t('Reset')}</button></div>
      <p className="om-eyebrow">{model.label}</p>
      {model.generationOptions?.delivery === 'prompt' && <p className="om-muted">{t('Creative preferences sent to Codex. The Agent chooses the final output settings.')}</p>}
      {!fields.length && <p className="om-muted">{t('This model uses provider-specific parameters. Add them in Advanced parameters.')}</p>}
      <div className="om-generation-fields">{visibleFields.map(field => <div className="om-generation-field" key={field.key}>
        <div className="om-creation-row"><label className="om-label" htmlFor={`generation-${field.key}`}>{t(field.label)}{field.required ? ' *' : ''}</label>{Object.hasOwn(draft.values, field.key) && <button className="om-nav-item" aria-label={t('Reset {name}', { name: t(field.label) })} onClick={() => set(field, undefined)}><RemixIcon name="refresh-line" size={14} /></button>}</div>
        {field.kind === 'choice' && (field.presentation === 'ratio' ? <div className="om-generation-ratios" role="group" aria-label={t(field.label)}>{field.choices?.map(option => {
          const match = option.label.match(/(\d+):(\d+)/), ratio = match ? Number(match[1]) / Number(match[2]) : 1;
          return <button key={String(option.value)} className="om-option-tile" disabled={constraints[field.key] !== undefined && constraints[field.key] !== option.value} aria-pressed={value(field) === option.value} onClick={() => set(field, option.value)}>{match ? <span className="om-ratio-outline" style={{ width: 22 * Math.min(ratio, 1), height: 22 / Math.max(ratio, 1) }} /> : <RemixIcon name="ruler-line" size={20} />}<span>{t(option.label)}</span></button>;
        })}</div> : <Select label={t(field.label)} value={value(field) === undefined ? '__auto' : String(value(field))} onCommit={v => set(field, v === '__auto' ? undefined : field.choices!.find(c => String(c.value) === v)!.value)} options={[{ value: '__auto', label: t('Model default') }, ...field.choices!.map(c => ({ value: String(c.value), label: t(c.label) }))]} />)}
        {field.kind === 'boolean' && <button className="om-switch" role="switch" aria-label={t(field.label)} aria-checked={Boolean(value(field))} onClick={() => set(field, !value(field))}><span /></button>}
        {field.kind === 'number' && <div className="om-generation-number"><label className="om-field"><input id={`generation-${field.key}`} aria-label={t(field.label)} type="number" min={field.min} max={field.max} step={field.step} placeholder={t('Auto')} value={typeof value(field) === 'number' ? value(field) as number : ''} onChange={e => set(field, e.target.value === '' ? undefined : Number(e.target.value))} /></label>{field.min !== undefined && field.max !== undefined && <Slider label={t(field.label)} min={field.min} max={field.max} step={field.step} value={Number(value(field) ?? field.min)} onCommit={v => set(field, v)} />}</div>}
        {field.kind === 'text' && <label className="om-field"><input id={`generation-${field.key}`} aria-label={t(field.label)} value={String(value(field) ?? '')} onChange={e => set(field, e.target.value || undefined)} /></label>}
      </div>)}</div>
      <details className="om-creation-options"><summary className="om-nav-item"><RemixIcon name="code-s-slash-line" size={15} />{t('Advanced parameters')}<RemixIcon name="arrow-down-s-line" size={14} /></summary><p className="om-muted">{t(customComposition ? 'Custom composition JSON example. Edit tempo, chords, melody and instruments.' : 'Provider JSON. Quick controls override matching fields.')}</p>{customComposition && <details className="om-local-composition-help"><summary className="om-text-link"><RemixIcon name="question-line" size={14} />{t('Explain composition parameters')}</summary><dl>
        <div><dt>{t('Start with the musical brief')}</dt><dd>{t('Choose a mood, use case, target duration and energy. For background music, keep the melody sparse, the rhythm steady and the accompaniment softer than the lead.')}</dd></div>
        <div><dt>{t('Build a clear section')}</dt><dd>{t('The chord list repeats in order until the requested duration. A four-chord loop gives a stable section. Use two chords for a simpler bed, or eight for a longer harmonic arc.')}</dd></div>
        <div><dt>{t('Keep chords connected')}</dt><dd>{t('Use nearby note registers from one chord to the next. Four-note voicings often sound full without crowding. Keep the lowest chord note around C3 to C4 for a light background texture.')}</dd></div>
        <div><dt>{t('Shape the melody')}</dt><dd>{t('Use a small set of chord tones as anchors, then add nearby scale notes as passing motion. Mix short notes with a few longer notes, and avoid large jumps unless they mark a phrase. Melody events play consecutively, so use longer note values for a more spacious line.')}</dd></div>
        <div><dt>{t('Choose a role for each instrument')}</dt><dd>{t('Use soft-pad for sustained harmony, electric-piano for warm chords or a gentle lead, pluck for clear rhythmic notes, flute for a singing lead, and light-percussion for a quiet pulse. The melody instrument is separate from chord instruments.')}</dd></div>
        <div><dt>{t('Balance levels')}</dt><dd>{t('Start with chord instrument gains around 0.15 to 0.45 and melodyGain around 0.35 to 0.65. Lower overlapping parts first. velocity shapes individual melody notes, while gain controls the whole instrument part.')}</dd></div>
        <div><dt>{t('Make a repeatable revision')}</dt><dd>{t('Keep the same seed while comparing one change at a time. First adjust tempo and chord lengths, then melody rhythm and notes, then instrument choice and gain.')}</dd></div>
        <div><dt><code>composition.tempo</code></dt><dd>{t('Tempo in beats per minute. Use a value from 50 to 160.')}</dd></div>
        <div><dt><code>composition.chords</code></dt><dd>{t('A list of chord events. Notes in each event sound together, and beats sets how long that chord lasts.')}</dd></div>
        <div><dt><code>composition.melody</code></dt><dd>{t('Optional list of single-note events. Each note uses beats for duration and velocity from 0 to 1 for loudness.')}</dd></div>
        <div><dt><code>composition.melodyInstrument</code></dt><dd>{t('Choose electric-piano, soft-pad, pluck or flute for the melody. Defaults to flute.')}</dd></div>
        <div><dt><code>composition.melodyGain</code></dt><dd>{t('Set melody loudness from 0 to 1. If omitted, the matching instrument gain is used when available, otherwise 0.75.')}</dd></div>
        <div><dt><code>composition.instruments</code></dt><dd>{t('Choose electric-piano, soft-pad, pluck, flute or light-percussion. Gain sets each instrument level from 0 to 1.')}</dd></div>
        <div><dt><code>composition.seed</code></dt><dd>{t('Optional non-negative whole number that keeps the generated variation repeatable.')}</dd></div>
        <div><dt>{t('Note and duration rules')}</dt><dd>{t('Write notes as names such as C4 or as MIDI numbers from 0 to 127. Each chord can contain 1 to 8 notes. Chord beats can be up to 16 and melody-note beats up to 4.')}</dd></div>
      </dl></details>}<label className="om-field"><textarea aria-label={t('Model parameters')} rows={customComposition ? 12 : 4} value={advancedValue} onChange={e => onChange({ ...draft, advanced: e.target.value })} /></label></details>
    </Popover>
    {count && <Popover side="top" align="end" aria-label={t('Output count')} trigger={<button className="om-nav-item"><RemixIcon name="stack-line" size={16} />×{label(count)}</button>}><label className="om-label">{t('Output count')}<div className="om-field"><input aria-label={t('Output count')} type="number" min={1} step={1} value={Number(value(count) ?? 1)} onChange={e => set(count, e.target.value === '' ? undefined : Number(e.target.value))} /></div></label></Popover>}
  </div>;
}
