const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/curriculum.js');
const R = require('../js/chords.js');
const A = require('../js/audio.js');

const SR = 44100;
const N = 4096;

function synth(chord, mutedString) {
  const x = new Float32Array(N);
  const base = [392, 261.63, 329.63, 440];
  chord.frets.forEach((fret, i) => {
    if (fret < 0 || i === mutedString) return;
    const y = A.pluckSamples(SR, base[i] * Math.pow(2, fret / 12), 0.6);
    for (let k = 0; k < N; k++) x[k] += y[Math.floor(0.05 * SR) + k] || 0;
  });
  return x;
}

test('plucked strings sound at equal-temperament pitch', () => {
  [392.00, 261.63, 329.63, 440.00].forEach(f => {
    const y = A.pluckSamples(SR, f, 2.0);
    const est = pitchByAutocorrelation(y, 0.2, 0.6, f * 0.9, f * 1.1);
    const cents = 1200 * Math.log2(est / f);
    assert.ok(Math.abs(cents) < 10, `${f} Hz off by ${cents.toFixed(1)} cents`);
  });
});

test('plucked strings decay', () => {
  const y = A.pluckSamples(SR, 392, 2.4);
  const early = rms(y, 0.05, 0.25);
  const late = rms(y, 1.6, 1.9);
  assert.ok(late < early * 0.2, 'tail should be much quieter than the attack');
});

test('every chord is recognised when played in full', () => {
  Object.keys(C.chords).forEach(name => {
    const heard = R.matchChord(R.presentPitchClasses(synth(C.chords[name], -1), SR), C.chords, name);
    assert.ok(heard && heard.name === name, `${name} heard as ${heard && heard.name}`);
  });
});

// A7 with its G string dampened sounds exactly like A major (C#, E, A), so it is
// ambiguous by pitch alone and is excluded here.
const AMBIGUOUS_WHEN_DAMPENED = ['A7'];

test('a chord with one string dampened is still recognised', () => {
  Object.keys(C.chords).filter(n => !AMBIGUOUS_WHEN_DAMPENED.includes(n)).forEach(name => {
    const played = C.chords[name].frets.findIndex(f => f >= 0);
    const heard = R.matchChord(R.presentPitchClasses(synth(C.chords[name], played), SR), C.chords, name);
    assert.ok(heard && heard.name === name, `${name} (muted string ${played}) heard as ${heard && heard.name}`);
  });
});

test('a different chord is never accepted in place of the one asked for', () => {
  Object.keys(C.chords).forEach(name => {
    const present = R.presentPitchClasses(synth(C.chords[name], -1), SR);
    Object.keys(C.chords).filter(o => o !== name).forEach(other => {
      const heard = R.matchChord(present, C.chords, other);
      assert.ok(!(heard && heard.name === other), `${name} accepted as ${other}`);
    });
  });
});

test('silence hears nothing', () => {
  assert.deepEqual(R.presentPitchClasses(new Float32Array(N), SR), []);
});

function rms(y, t0, t1) {
  let s = 0, n = 0;
  for (let i = Math.floor(t0 * SR); i < Math.floor(t1 * SR); i++) { s += y[i] * y[i]; n++; }
  return Math.sqrt(s / n);
}

function pitchByAutocorrelation(y, t0, t1, fmin, fmax) {
  const s = Math.floor(t0 * SR), e = Math.floor(t1 * SR);
  let best = -1, bestLag = 0;
  for (let lag = Math.floor(SR / fmax); lag <= Math.ceil(SR / fmin); lag++) {
    let c = 0, a = 0, b = 0;
    for (let i = s; i < e - lag; i++) { c += y[i] * y[i + lag]; a += y[i] * y[i]; b += y[i + lag] * y[i + lag]; }
    const r = c / Math.sqrt(a * b + 1e-12);
    if (r > best) { best = r; bestLag = lag; }
  }
  return SR / bestLag;
}
