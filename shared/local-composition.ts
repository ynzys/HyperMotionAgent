export const localCompositionInstruments = ['electric-piano', 'soft-pad', 'pluck', 'flute', 'light-percussion'] as const;
export type LocalCompositionInstrument = typeof localCompositionInstruments[number];
export const localCompositionMelodyInstruments = ['electric-piano', 'soft-pad', 'pluck', 'flute'] as const;
export type LocalCompositionMelodyInstrument = typeof localCompositionMelodyInstruments[number];

export type LocalCompositionNote = number | string;
export type LocalCompositionChord = { notes: LocalCompositionNote[]; beats?: number };
export type LocalCompositionMelodyNote = { note: LocalCompositionNote; beats?: number; velocity?: number };
export type LocalComposition = {
  tempo: number;
  chords: LocalCompositionChord[];
  melody?: LocalCompositionMelodyNote[];
  melodyInstrument?: LocalCompositionMelodyInstrument;
  melodyGain?: number;
  instruments?: { name: LocalCompositionInstrument; gain?: number }[];
  seed?: number;
};

const notePattern = /^[A-Ga-g](?:#|b)?-?\d+$/;
const isNote = (value: unknown): value is LocalCompositionNote =>
  (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 127) ||
  (typeof value === 'string' && notePattern.test(value));

export function validateLocalComposition(value: unknown): LocalComposition {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('composition must be an object');
  const composition = value as Record<string, unknown>;
  if (typeof composition.tempo !== 'number' || !Number.isFinite(composition.tempo) || composition.tempo < 50 || composition.tempo > 160) {
    throw new Error('composition.tempo must be between 50 and 160');
  }
  if (!Array.isArray(composition.chords) || composition.chords.length < 1 || composition.chords.length > 32) {
    throw new Error('composition.chords must contain 1 to 32 chord events');
  }
  const chords = composition.chords.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`composition.chords[${index}] must be an object`);
    const chord = item as Record<string, unknown>;
    if (!Array.isArray(chord.notes) || chord.notes.length < 1 || chord.notes.length > 8 || chord.notes.some(note => !isNote(note))) {
      throw new Error(`composition.chords[${index}].notes must contain 1 to 8 MIDI notes or note names`);
    }
    if (chord.beats !== undefined && (typeof chord.beats !== 'number' || !Number.isFinite(chord.beats) || chord.beats <= 0 || chord.beats > 16)) {
      throw new Error(`composition.chords[${index}].beats must be between 0 and 16`);
    }
    return { notes: chord.notes as LocalCompositionNote[], ...(chord.beats === undefined ? {} : { beats: chord.beats as number }) };
  });
  let melody: LocalCompositionMelodyNote[] | undefined;
  if (composition.melody !== undefined) {
    if (!Array.isArray(composition.melody) || composition.melody.length > 256) throw new Error('composition.melody must contain at most 256 notes');
    melody = composition.melody.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`composition.melody[${index}] must be an object`);
      const note = item as Record<string, unknown>;
      if (!isNote(note.note)) throw new Error(`composition.melody[${index}].note must be a MIDI note or note name`);
      if (note.beats !== undefined && (typeof note.beats !== 'number' || !Number.isFinite(note.beats) || note.beats <= 0 || note.beats > 4)) throw new Error(`composition.melody[${index}].beats must be between 0 and 4`);
      if (note.velocity !== undefined && (typeof note.velocity !== 'number' || !Number.isFinite(note.velocity) || note.velocity < 0 || note.velocity > 1)) throw new Error(`composition.melody[${index}].velocity must be between 0 and 1`);
      return { note: note.note as LocalCompositionNote, ...(note.beats === undefined ? {} : { beats: note.beats as number }), ...(note.velocity === undefined ? {} : { velocity: note.velocity as number }) };
    });
  }
  let melodyInstrument: LocalCompositionMelodyInstrument | undefined;
  if (composition.melodyInstrument !== undefined) {
    if (!localCompositionMelodyInstruments.includes(composition.melodyInstrument as LocalCompositionMelodyInstrument)) throw new Error('composition.melodyInstrument is unsupported');
    melodyInstrument = composition.melodyInstrument as LocalCompositionMelodyInstrument;
  }
  let melodyGain: number | undefined;
  if (composition.melodyGain !== undefined) {
    if (typeof composition.melodyGain !== 'number' || !Number.isFinite(composition.melodyGain) || composition.melodyGain < 0 || composition.melodyGain > 1) throw new Error('composition.melodyGain must be between 0 and 1');
    melodyGain = composition.melodyGain;
  }
  let instruments: LocalComposition['instruments'];
  if (composition.instruments !== undefined) {
    if (!Array.isArray(composition.instruments) || composition.instruments.length < 1 || composition.instruments.length > 5) throw new Error('composition.instruments must contain 1 to 5 instruments');
    instruments = composition.instruments.map((item, index) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`composition.instruments[${index}] must be an object`);
      const instrument = item as Record<string, unknown>;
      if (!localCompositionInstruments.includes(instrument.name as LocalCompositionInstrument)) throw new Error(`composition.instruments[${index}].name is unsupported`);
      if (instrument.gain !== undefined && (typeof instrument.gain !== 'number' || !Number.isFinite(instrument.gain) || instrument.gain < 0 || instrument.gain > 1)) throw new Error(`composition.instruments[${index}].gain must be between 0 and 1`);
      return { name: instrument.name as LocalCompositionInstrument, ...(instrument.gain === undefined ? {} : { gain: instrument.gain as number }) };
    });
  }
  if (composition.seed !== undefined && (typeof composition.seed !== 'number' || !Number.isInteger(composition.seed) || composition.seed < 0 || composition.seed > 2 ** 31 - 1)) throw new Error('composition.seed must be a non-negative integer');
  return { tempo: composition.tempo, chords, ...(melody ? { melody } : {}), ...(melodyInstrument ? { melodyInstrument } : {}), ...(melodyGain === undefined ? {} : { melodyGain }), ...(instruments ? { instruments } : {}), ...(composition.seed === undefined ? {} : { seed: composition.seed as number }) };
}
