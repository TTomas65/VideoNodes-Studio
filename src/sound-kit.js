// The little synthesiser the sound code of the AI Three.js card builds its effects and music with.
// It writes samples into a stereo buffer, so the same code gives the same sound everywhere.

export const soundRate = 48000;

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;

// A number, [[seconds, value], ...] points or a function of seconds. Pitches and cutoffs glide by
// ratio, as the ear hears them; the rest linearly.
function curve(value, fallback, glide = false) {
  if (typeof value === 'function') return (t) => finite(value(t), fallback);
  if (Array.isArray(value)) {
    const points = value.filter((point) => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]))
      .sort((a, b) => a[0] - b[0]);
    if (!points.length) return () => fallback;
    let at = 0;
    return (t) => {
      if (t <= points[0][0]) return points[0][1];
      if (at >= points.length - 1 || t < points[at][0]) at = 0;
      while (at < points.length - 2 && t > points[at + 1][0]) at++;
      const [from, to] = [points[at], points[at + 1] ?? points[at]];
      if (!to || t >= to[0]) return (to ?? from)[1];
      const p = (t - from[0]) / (to[0] - from[0]);
      return glide && from[1] > 0 && to[1] > 0 ? from[1] * (to[1] / from[1]) ** p : from[1] + (to[1] - from[1]) * p;
    };
  }
  const constant = finite(value, fallback);
  return () => constant;
}

// A level over one layer: points, a function, or attack, decay, sustain and release. A short
// rise and fall are always there, so that nothing clicks.
function envelope(spec, length) {
  if (Array.isArray(spec) || typeof spec === 'function') {
    const shape = curve(spec, 1);
    return (t) => shape(t) * Math.min(1, (length - t) / 0.004);
  }
  const level = typeof spec === 'number' ? spec : finite(spec?.peak, 1);
  const attack = Math.max(0.002, finite(spec?.attack, 0.005));
  const decay = Math.max(0, finite(spec?.decay, 0));
  const sustain = clamp(finite(spec?.sustain, 1), 0, 1);
  const release = clamp(finite(spec?.release, Math.min(0.08, length / 4)), 0.004, length);
  return (t) => {
    let value = t < attack ? t / attack : decay && t < attack + decay ? 1 - (1 - sustain) * (t - attack) / decay : decay ? sustain : 1;
    if (t > length - release) value *= Math.max(0, (length - t) / release);
    return value * level;
  };
}

// A second order filter whose cutoff may move; its numbers are renewed every 32 samples.
function biquad(samples, type, frequency, q, rate, begin = 0) {
  const cutoff = curve(frequency, 1000, true);
  const sharp = curve(q, 0.707);
  let b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    if (i % 32 === 0) {
      const t = begin + i / rate;
      const w = 2 * Math.PI * clamp(cutoff(t), 20, rate * 0.45) / rate;
      const alpha = Math.sin(w) / (2 * Math.max(0.1, sharp(t)));
      const cos = Math.cos(w);
      const a0 = 1 + alpha;
      if (type === 'highpass') [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
      else if (type === 'bandpass') [b0, b1, b2] = [alpha, 0, -alpha];
      else [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
      [b0, b1, b2, a1, a2] = [b0 / a0, b1 / a0, b2 / a0, -2 * cos / a0, (1 - alpha) / a0];
    }
    const x = samples[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    samples[i] = y;
  }
}

// Corrects the jumps of saw and square waves, which would otherwise ring with false tones.
function blep(phase, step) {
  if (phase < step) { const p = phase / step; return p + p - p * p - 1; }
  if (phase > 1 - step) { const p = (phase - 1) / step; return p * p + p + p + 1; }
  return 0;
}

const waves = {
  sine: (p) => Math.sin(2 * Math.PI * p),
  triangle: (p) => 1 - 4 * Math.abs(p - 0.5),
  square: (p, step) => (p < 0.5 ? 1 : -1) + blep(p, step) - blep((p + 0.5) % 1, step),
  sawtooth: (p, step) => 2 * p - 1 - blep(p, step),
};

const steps = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** The pitch of a note name such as "C#4" or "Bb2"; a number is a pitch already. */
export function noteFrequency(note) {
  if (typeof note === 'number') return note;
  const found = /^([a-g])([#b]?)(-?\d)$/i.exec(String(note).trim());
  if (!found) throw new Error(`Unknown note "${note}": write it like C4, F#3 or Bb2.`);
  const half = steps[found[1].toLowerCase()] + (found[2] === '#' ? 1 : found[2] === 'b' ? -1 : 0);
  return 440 * 2 ** ((half - 9 + (Number(found[3]) - 4) * 12) / 12);
}

export function createSoundKit({ duration, random, sampleRate = soundRate }) {
  const total = Math.max(1, Math.ceil(duration * sampleRate));
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  let budget = total * 400;

  // Samples of one layer, then its filter, level and place between the two sides.
  function layer(options, generate) {
    const start = clamp(finite(options.start, 0), 0, duration);
    const length = clamp(finite(options.duration, duration - start), 0, duration - start);
    const first = Math.round(start * sampleRate);
    const count = Math.min(total - first, Math.round(length * sampleRate));
    if (count <= 0) return;
    budget -= count;
    if (budget < 0) throw new Error('Too many layers: build the sound with fewer tones and noises.');
    const samples = new Float32Array(count);
    generate(samples);
    const { filter } = options;
    if (filter) biquad(samples, filter.type, filter.freq, filter.q, sampleRate);
    const level = envelope(options.gain, length);
    const pan = curve(options.pan, 0);
    let l = 1, r = 1;
    for (let i = 0; i < count; i++) {
      const t = i / sampleRate;
      if (i % 64 === 0) {
        const angle = (clamp(pan(t), -1, 1) + 1) * Math.PI / 4;
        [l, r] = [Math.cos(angle) * Math.SQRT2, Math.sin(angle) * Math.SQRT2];
      }
      const value = finite(samples[i] * level(t), 0);
      left[first + i] += value * l;
      right[first + i] += value * r;
    }
  }

  function tone(options = {}) {
    const wave = waves[options.wave] ?? waves.sine;
    const pitch = curve(options.freq, 440, true);
    const voices = clamp(Math.round(finite(options.voices, 1)), 1, 7);
    const spread = finite(options.spread, 12);
    const fm = options.fm && { ratio: finite(options.fm.ratio, 2), index: curve(options.fm.index, 1) };
    const shake = options.vibrato && { rate: finite(options.vibrato.rate, 5), depth: finite(options.vibrato.depth, 0.01) };
    layer(options, (samples) => {
      for (let voice = 0; voice < voices; voice++) {
        const detune = 2 ** ((finite(options.detune, 0) + (voices > 1 ? (voice / (voices - 1) - 0.5) * 2 * spread : 0)) / 1200);
        let phase = voices > 1 ? random() : 0;
        let modulator = 0;
        for (let i = 0; i < samples.length; i++) {
          const t = i / sampleRate;
          let frequency = pitch(t) * detune;
          if (shake) frequency *= 1 + shake.depth * Math.sin(2 * Math.PI * shake.rate * t);
          const step = clamp(frequency / sampleRate, 0, 0.45);
          let at = phase;
          if (fm) {
            modulator = (modulator + step * fm.ratio) % 1;
            at = (phase + fm.index(t) * Math.sin(2 * Math.PI * modulator) / (2 * Math.PI) + 16) % 1;
          }
          samples[i] += wave(at, step) / Math.sqrt(voices);
          phase = (phase + step) % 1;
        }
      }
    });
  }

  function noise(options = {}) {
    layer(options, (samples) => {
      let b0 = 0, b1 = 0, b2 = 0, brown = 0;
      for (let i = 0; i < samples.length; i++) {
        const white = random() * 2 - 1;
        if (options.color === 'pink') {
          b0 = 0.99765 * b0 + white * 0.099046;
          b1 = 0.963 * b1 + white * 0.2965164;
          b2 = 0.57 * b2 + white * 1.0526913;
          samples[i] = (b0 + b1 + b2 + white * 0.1848) * 0.2;
        } else if (options.color === 'brown') {
          brown = (brown + white * 0.02) / 1.02;
          samples[i] = brown * 3.5;
        } else samples[i] = white;
      }
    });
  }

  function note(notes, options = {}) {
    const list = Array.isArray(notes) ? notes : [notes];
    const strum = finite(options.strum, 0);
    list.forEach((name, index) => {
      const start = finite(options.start, 0) + index * strum;
      const level = finite(options.gain, 0.5) / Math.sqrt(list.length);
      tone({ ...options, start, freq: noteFrequency(name), duration: finite(options.duration, 0.5),
        gain: { peak: level, attack: finite(options.attack, 0.01), decay: finite(options.decay, 0.1),
          sustain: finite(options.sustain, 0.6), release: finite(options.release, 0.2) } });
    });
  }

  function drum(name, options = {}) {
    const { start = 0, pan } = options;
    const level = finite(options.gain, 0.8);
    if (name === 'kick') {
      tone({ start, pan, duration: 0.45, freq: [[0, 160], [0.08, 55], [0.45, 38]], gain: [[0, 0], [0.003, level], [0.15, level * 0.5], [0.45, 0]] });
    } else if (name === 'snare') {
      noise({ start, pan, duration: 0.22, filter: { type: 'highpass', freq: 1500 }, gain: [[0, level * 0.7], [0.06, level * 0.25], [0.22, 0]] });
      tone({ start, pan, duration: 0.12, wave: 'triangle', freq: [[0, 230], [0.12, 160]], gain: [[0, level * 0.6], [0.12, 0]] });
    } else if (name === 'hat') {
      noise({ start, pan, duration: 0.07, filter: { type: 'highpass', freq: 7500 }, gain: [[0, level * 0.4], [0.07, 0]] });
    } else if (name === 'clap') {
      for (const [index, late] of [0, 0.012, 0.025].entries()) {
        noise({ start: start + late, pan, duration: index === 2 ? 0.18 : 0.02, filter: { type: 'bandpass', freq: 1300, q: 1.2 },
          gain: [[0, level * 1.4], [index === 2 ? 0.18 : 0.02, 0]] });
      }
    } else if (name === 'tom') {
      tone({ start, pan, duration: 0.35, freq: [[0, 210], [0.35, 95]], gain: [[0, level], [0.35, 0]] });
    } else throw new Error(`Unknown drum "${name}": kick, snare, hat, clap or tom.`);
  }

  function sample(fn, options = {}) {
    if (typeof fn !== 'function') throw new Error('sound.sample needs a function of the time in seconds.');
    layer(options, (samples) => {
      for (let i = 0; i < samples.length; i++) samples[i] = finite(fn(i / sampleRate), 0);
    });
  }

  // ── effects over everything made so far ──
  const filter = (type, freq, q) => { for (const side of [left, right]) biquad(side, type, freq, q, sampleRate); };

  function delay({ time = 0.25, feedback = 0.35, mix = 0.3 } = {}) {
    const back = Math.max(1, Math.round(clamp(time, 0.01, 2) * sampleRate));
    const keep = clamp(feedback, 0, 0.9);
    for (const side of [left, right]) {
      const line = new Float32Array(back);
      for (let i = 0; i < total; i++) {
        const echo = line[i % back];
        line[i % back] = side[i] + echo * keep;
        side[i] += echo * mix;
      }
    }
  }

  function reverb({ mix = 0.25, decay = 1.2, damp = 0.35 } = {}) {
    const wet = clamp(mix, 0, 1);
    const tail = clamp(decay, 0.1, 6);
    [left, right].forEach((side, index) => {
      // Comb filters make the echoes dense, all-pass filters smear them.
      const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((size) => {
        const length = Math.round((size + index * 23) * sampleRate / 44100);
        return { line: new Float32Array(length), at: 0, low: 0, keep: 10 ** (-3 * length / sampleRate / tail) };
      });
      const passes = [556, 441, 341].map((size) => ({ line: new Float32Array(Math.round((size + index * 23) * sampleRate / 44100)), at: 0 }));
      for (let i = 0; i < total; i++) {
        let out = 0;
        for (const comb of combs) {
          const echo = comb.line[comb.at];
          comb.low = echo * (1 - damp) + comb.low * damp;
          comb.line[comb.at] = side[i] + comb.low * comb.keep;
          comb.at = (comb.at + 1) % comb.line.length;
          out += echo;
        }
        out /= 4;
        for (const pass of passes) {
          const held = pass.line[pass.at];
          pass.line[pass.at] = out + held * 0.5;
          out = held - out;
          pass.at = (pass.at + 1) % pass.line.length;
        }
        side[i] = side[i] * (1 - wet * 0.5) + out * wet;
      }
    });
  }

  function drive(amount = 2) {
    const push = clamp(amount, 1, 20);
    for (const side of [left, right]) for (let i = 0; i < total; i++) side[i] = Math.tanh(side[i] * push) / Math.tanh(push);
  }

  // Ends softly and never clips.
  function finish() {
    let peak = 0;
    const fade = Math.min(total, Math.round(sampleRate * 0.004));
    for (const side of [left, right]) {
      for (let i = 0; i < fade; i++) side[total - 1 - i] *= i / fade;
      for (let i = 0; i < total; i++) {
        if (!Number.isFinite(side[i])) side[i] = 0;
        peak = Math.max(peak, Math.abs(side[i]));
      }
    }
    if (peak > 0.97) {
      for (const side of [left, right]) for (let i = 0; i < total; i++) side[i] *= 0.97 / peak;
    }
    return { left, right, peak };
  }

  return { sound: { tone, noise, note, drum, sample, filter, delay, reverb, drive, frequency: noteFrequency }, finish };
}
