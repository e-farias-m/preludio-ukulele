// chords.js — on-device chord recognition for Preludio Ukulele.
//
// A chord is matched by its pitch classes (note names, ignoring octave), so the
// result does not depend on which string a note came from. Matching is
// forgiving: a chord is accepted when most of its notes ring, so a student who
// dampens one string still gets credit. Nothing leaves the device.

(function () {
  'use strict';

  var OPEN_MIDI = [67, 60, 64, 69]; // G4, C4, E4, A4 (string 0..3)
  var LOW_MIDI = 60;
  var HIGH_MIDI = 76;
  var MIN_SCORE = 0.6;
  var EXTRA_PENALTY = 0.12;
  var RMS_FLOOR = 0.006;
  var tune = { share: 0.12 };

  function midiFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function chordPitchClasses(chord) {
    var seen = {};
    var list = [];
    chord.frets.forEach(function (fret, i) {
      if (fret < 0) return;
      var pc = (OPEN_MIDI[i] + fret) % 12;
      if (!seen[pc]) { seen[pc] = true; list.push(pc); }
    });
    return list;
  }

  function goertzel(x, sr, freq) {
    var w = 2 * Math.PI * freq / sr;
    var c = 2 * Math.cos(w);
    var s1 = 0, s2 = 0;
    for (var i = 0; i < x.length; i++) {
      var s0 = x[i] + c * s1 - s2;
      s2 = s1;
      s1 = s0;
    }
    return s1 * s1 + s2 * s2 - c * s1 * s2;
  }

  // Strength of each pitch class (strongest octave wins), 12 values.
  function pitchClassStrengths(samples, sr) {
    var strengths = new Array(12).fill(0);
    for (var m = LOW_MIDI; m <= HIGH_MIDI; m++) {
      var pc = m % 12;
      var p = goertzel(samples, sr, midiFreq(m));
      if (p > strengths[pc]) strengths[pc] = p;
    }
    return strengths;
  }

  function rms(samples) {
    var sum = 0;
    for (var i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
    return Math.sqrt(sum / Math.max(1, samples.length));
  }

  // Pitch classes that are clearly ringing in this frame.
  function presentPitchClasses(samples, sr) {
    if (rms(samples) < RMS_FLOOR) return [];
    var s = pitchClassStrengths(samples, sr);
    var mags = s.map(function (p) { return Math.sqrt(p); });
    var total = mags.reduce(function (a, b) { return a + b; }, 0);
    if (total <= 0) return [];
    var present = [];
    for (var pc = 0; pc < 12; pc++) if (mags[pc] / total >= tune.share) present.push(pc);
    return present;
  }

  // Best chord for a set of ringing pitch classes, or null if none is close enough.
  function matchChord(present, chords, preferName) {
    var best = null;
    Object.keys(chords).forEach(function (name) {
      var pcs = chordPitchClasses(chords[name]);
      var matched = pcs.filter(function (pc) { return present.indexOf(pc) >= 0; }).length;
      var extra = present.filter(function (pc) { return pcs.indexOf(pc) < 0; }).length;
      var score = matched / pcs.length;
      if (score < MIN_SCORE) return;
      var rank = score - EXTRA_PENALTY * extra + (name === preferName ? 0.001 : 0);
      if (!best || rank > best.rank) best = { name: name, score: score, rank: rank, extra: extra };
    });
    return best ? { name: best.name, score: best.score } : null;
  }

  // Score a chord against what was heard, for drill feedback.
  function scoreFor(chordName, present, chords) {
    var pcs = chordPitchClasses(chords[chordName]);
    var matched = pcs.filter(function (pc) { return present.indexOf(pc) >= 0; }).length;
    return matched / pcs.length;
  }

  var Chords = {
    chordPitchClasses: chordPitchClasses,
    pitchClassStrengths: pitchClassStrengths,
    presentPitchClasses: presentPitchClasses,
    matchChord: matchChord,
    scoreFor: scoreFor,
    minScore: MIN_SCORE,
    tune: tune
  };

  // Microphone listener: calls onFrame(present, heard) every interval ms, where
  // `heard` is the best chord name for that frame or null.
  Chords.listen = function (chords, onFrame, interval) {
    var ctx = null, stream = null, analyser = null, timer = null, buf = null, stopped = false;
    var C = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!C || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setTimeout(function () { onFrame(null, null, 'unsupported'); }, 0);
      return { stop: function () {} };
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      if (stopped) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s;
      ctx = new C();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      buf = new Float32Array(analyser.fftSize);
      ctx.createMediaStreamSource(stream).connect(analyser);
      timer = setInterval(function () {
        analyser.getFloatTimeDomainData(buf);
        var present = presentPitchClasses(buf, ctx.sampleRate);
        onFrame(present, present.length ? matchChord(present, chords) : null, 'ok');
      }, interval || 150);
    }).catch(function (err) {
      onFrame(null, null, (err && err.name) || 'denied');
    });
    return {
      stop: function () {
        stopped = true;
        if (timer) clearInterval(timer);
        if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
        if (ctx && ctx.close) ctx.close().catch(function () {});
      }
    };
  };

  if (typeof window !== 'undefined') window.Chords = Chords;
  if (typeof module !== 'undefined' && module.exports) module.exports = Chords;
})();
