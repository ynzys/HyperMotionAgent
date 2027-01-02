import { parentPort, workerData } from 'node:worker_threads';
import { render as renderBoundSoul } from './open-music/presets/bound-soul.mjs';
import { render as renderDarkFantasy } from './open-music/presets/dark-fantasy.mjs';
import { render as renderGalactic } from './open-music/presets/galactic.mjs';
import { render as renderSovietMarch } from './open-music/presets/soviet-march.mjs';
import { render as renderSymphony } from './open-music/presets/symphony.mjs';
import { midiToFreq, noteToMidi } from './open-music/theory.mjs';
import { Studio } from './open-music/synth.mjs';

const sampleRate = 44_100;
const presetRenderers = {
  galactic: renderGalactic,
  'dark-fantasy': renderDarkFantasy,
  'bound-soul': renderBoundSoul,
  symphony: renderSymphony,
  'soviet-march': renderSovietMarch,
};

function noteToNumber(note) {
  return typeof note === 'number' ? note : noteToMidi(note);
}

function renderComposition(composition, duration) {
  const beat = 60 / composition.tempo;
  const studio = new Studio({ sampleRate, seconds: duration, seed: composition.seed ?? 7 });
  const instruments = composition.instruments ?? [{ name: 'electric-piano', gain: 0.55 }, { name: 'soft-pad', gain: 0.25 }, { name: 'light-percussion', gain: 0.15 }];
  const chords = composition.chords;
  let cursor = 0;
  let chordIndex = 0;
  while (cursor < duration) {
    const chord = chords[chordIndex % chords.length];
    const length = Math.min((chord.beats ?? 4) * beat, duration - cursor);
    const notes = chord.notes.map(noteToNumber);
    for (const instrument of instruments) {
      const gain = instrument.gain ?? 0.4;
      if (instrument.name === 'soft-pad') studio.pad(cursor, length * 0.92, notes.map(noteToNumber).map(midiToFreq), { gain: gain * 0.09, reverb: 0.28, delay: 0.03, midis: notes });
      if (instrument.name === 'electric-piano') for (const note of notes.slice(0, 4)) studio.electricPiano(cursor, length * 0.72, note, { gain: gain * 0.09, reverb: 0.16, delay: 0.03 });
      if (instrument.name === 'pluck') for (const note of notes.slice(0, 4)) studio.pluck(cursor, length * 0.45, midiToFreq(note + 12), { gain: gain * 0.045, pan: note % 2 ? 0.16 : -0.16, reverb: 0.14, delay: 0.05, midi: note + 12 });
      if (instrument.name === 'flute') studio.flute(cursor, length * 0.8, notes[notes.length - 1] + 12, { gain: gain * 0.06, reverb: 0.24 });
      if (instrument.name === 'light-percussion') {
        studio.kick(cursor, { gain: gain * 0.15, pitch: 43, decay: 11, reverb: 0 });
        if (length >= beat * 2) studio.kick(cursor + beat * 2, { gain: gain * 0.11, pitch: 43, decay: 11, reverb: 0 });
        studio.hat(cursor + beat, { gain: gain * 0.035, pan: 0.14, reverb: 0.02 });
        studio.hat(cursor + beat * 3, { gain: gain * 0.035, pan: -0.14, reverb: 0.02 });
      }
    }
    cursor += length;
    chordIndex += 1;
  }
  if (composition.melody?.length) {
    const melodyInstrument = composition.melodyInstrument ?? 'flute';
    const instrumentGain = composition.instruments?.find(instrument => instrument.name === melodyInstrument)?.gain;
    const melodyGain = composition.melodyGain ?? instrumentGain ?? 0.75;
    let at = 0;
    for (const event of composition.melody) {
      if (at >= duration) break;
      const note = noteToNumber(event.note);
      const length = Math.min((event.beats ?? 1) * beat, duration - at);
      const gain = 0.055 * (event.velocity ?? 0.75) * melodyGain / 0.75;
      if (melodyInstrument === 'electric-piano') studio.electricPiano(at, length * 0.82, note, { gain, reverb: 0.16, midi: note });
      if (melodyInstrument === 'soft-pad') studio.pad(at, length * 0.92, [midiToFreq(note)], { gain, reverb: 0.24, midis: [note] });
      if (melodyInstrument === 'pluck') studio.pluck(at, length * 0.82, midiToFreq(note), { gain, reverb: 0.14, midi: note });
      if (melodyInstrument === 'flute') studio.flute(at, length * 0.82, note, { gain, reverb: 0.2, midi: note });
      at += length;
    }
  }
  return studio.finish({ targetLufs: -16, fadeIn: 0.25, fadeOut: 1.5, delayWet: 0.18, reverbRoom: 0.72 });
}

function encodeWav(left, right) {
  const frameCount = Math.min(left.length, right.length);
  const bytesPerFrame = 4;
  const audio = Buffer.alloc(44 + frameCount * bytesPerFrame);
  audio.write('RIFF', 0);
  audio.writeUInt32LE(audio.length - 8, 4);
  audio.write('WAVEfmt ', 8);
  audio.writeUInt32LE(16, 16);
  audio.writeUInt16LE(1, 20);
  audio.writeUInt16LE(2, 22);
  audio.writeUInt32LE(sampleRate, 24);
  audio.writeUInt32LE(sampleRate * bytesPerFrame, 28);
  audio.writeUInt16LE(bytesPerFrame, 32);
  audio.writeUInt16LE(16, 34);
  audio.write('data', 36);
  audio.writeUInt32LE(frameCount * bytesPerFrame, 40);

  for (let frame = 0; frame < frameCount; frame++) {
    const leftSample = Math.max(-1, Math.min(1, left[frame]));
    const rightSample = Math.max(-1, Math.min(1, right[frame]));
    audio.writeInt16LE(Math.round(leftSample * 32767), 44 + frame * bytesPerFrame);
    audio.writeInt16LE(Math.round(rightSample * 32767), 46 + frame * bytesPerFrame);
  }

  return audio;
}

try {
  const { duration, style, composition } = workerData;
  const studio = composition ? renderComposition(composition, duration) : (() => {
    const renderPreset = presetRenderers[style];
    if (!renderPreset) throw new Error(`Unsupported OpenMusic preset: ${style}`);
    return renderPreset({ seconds: duration, sampleRate, seed: 7 });
  })();
  const { left, right } = studio.master;
  parentPort.postMessage({ audio: encodeWav(left, right) });
} catch (error) {
  parentPort.postMessage({ error: error instanceof Error ? error.message : String(error) });
}
