// A vizualizáció nem élő hangból dolgozik: minden képkockához előre kiszámolt
// spektrum tartozik, így az előnézet, a tekerés és az export ugyanazt mutatja.
import { readLayerFile } from './layer-media';

export const analysisRate = 30;
export const analysisBands = 64;
const sampleRate = 24000;
const fftSize = 2048;
const lowest = 40;
const highest = 11000;
const range = 48;

function fft(real, imaginary) {
  const size = real.length;
  for (let i = 1, j = 0; i < size; i++) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imaginary[i], imaginary[j]] = [imaginary[j], imaginary[i]];
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = -2 * Math.PI / length;
    const stepReal = Math.cos(angle), stepImaginary = Math.sin(angle);
    for (let start = 0; start < size; start += length) {
      let wr = 1, wi = 0;
      for (let k = 0; k < length / 2; k++) {
        const a = start + k, b = a + length / 2;
        const vr = real[b] * wr - imaginary[b] * wi;
        const vi = real[b] * wi + imaginary[b] * wr;
        real[b] = real[a] - vr;
        imaginary[b] = imaginary[a] - vi;
        real[a] += vr;
        imaginary[a] += vi;
        [wr, wi] = [wr * stepReal - wi * stepImaginary, wr * stepImaginary + wi * stepReal];
      }
    }
  }
}

export async function analyzeSamples(samples, rate = sampleRate) {
  const hop = rate / analysisRate;
  const frames = Math.max(1, Math.ceil(samples.length / hop));
  const window = Float32Array.from({ length: fftSize }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (fftSize - 1)));
  const edges = Array.from({ length: analysisBands + 1 }, (_, i) =>
    lowest * (highest / lowest) ** (i / analysisBands) / rate * fftSize);
  const decibels = new Float32Array(frames * analysisBands);
  const real = new Float32Array(fftSize), imaginary = new Float32Array(fftSize), power = new Float32Array(fftSize / 2);
  for (let frame = 0; frame < frames; frame++) {
    const start = Math.round((frame + .5) * hop) - fftSize / 2;
    for (let i = 0; i < fftSize; i++) real[i] = (samples[start + i] ?? 0) * window[i];
    imaginary.fill(0);
    fft(real, imaginary);
    for (let i = 0; i < power.length; i++) power[i] = (real[i] ** 2 + imaginary[i] ** 2) / (fftSize * fftSize / 16);
    for (let band = 0; band < analysisBands; band++) {
      const from = edges[band], to = edges[band + 1];
      let value;
      if (to - from < 1) {
        const at = (from + to) / 2, low = Math.floor(at);
        value = power[low] + (power[low + 1] - power[low]) * (at - low);
      } else {
        value = 0;
        for (let bin = Math.floor(from); bin < Math.min(power.length, Math.ceil(to)); bin++) value = Math.max(value, power[bin]);
      }
      // A magas hangok gyengébbek, enyhe kiemeléssel látszanak arányosan.
      const tilt = 3 * Math.log2(Math.max(1, (from + to) / 2 * rate / fftSize / 200));
      decibels[frame * analysisBands + band] = 10 * Math.log10(value + 1e-12) + tilt;
    }
    if (frame % 600 === 599) await new Promise((resolve) => setTimeout(resolve));
  }
  const sorted = Float32Array.from(decibels).sort();
  const reference = Math.max(-55, sorted[Math.floor(sorted.length * .995)]);
  const bands = new Uint8Array(decibels.length);
  for (let i = 0; i < decibels.length; i++) {
    bands[i] = Math.round(Math.max(0, Math.min(1, (decibels[i] - reference + range) / range)) * 255);
  }
  return { frames, bands };
}

async function analyzeFile(file) {
  const context = new OfflineAudioContext(1, 1, sampleRate);
  const audio = await context.decodeAudioData(await (await readLayerFile(file)).arrayBuffer());
  const mono = new Float32Array(audio.length);
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) mono[i] += samples[i] / audio.numberOfChannels;
  }
  return analyzeSamples(mono, audio.sampleRate);
}

const ready = new Map();
const pending = new Map();
const embedded = new WeakMap();

export function encodeAnalysis({ bands }) {
  let text = '';
  for (let i = 0; i < bands.length; i += 0x8000) text += String.fromCharCode(...bands.subarray(i, i + 0x8000));
  return btoa(text);
}

export function visualAnalysis(data) {
  if (data?.analysis) {
    if (!embedded.has(data)) {
      const bands = Uint8Array.from(atob(data.analysis), (letter) => letter.charCodeAt(0));
      embedded.set(data, { frames: bands.length / analysisBands, bands });
    }
    return embedded.get(data);
  }
  return ready.get(data?.file?.id);
}

export async function loadVisualAnalysis(data) {
  const current = visualAnalysis(data);
  if (current || !data?.file) return current;
  const { id } = data.file;
  if (!pending.has(id)) {
    pending.set(id, analyzeFile(data.file).then((analysis) => {
      ready.set(id, analysis);
      return analysis;
    }).finally(() => pending.delete(id)));
  }
  return pending.get(id);
}

// Hang nélkül is legyen mit mutatni a mintaképeken és a szerkesztőben.
let sample;
export function sampleAnalysis() {
  if (sample) return sample;
  const frames = 8 * analysisRate;
  const bands = new Uint8Array(frames * analysisBands);
  for (let frame = 0; frame < frames; frame++) {
    const time = frame / analysisRate;
    const beat = Math.exp(-((time * 2) % 1) * 4);
    for (let band = 0; band < analysisBands; band++) {
      const u = band / (analysisBands - 1);
      const value = .5 - u * .22 + beat * Math.max(0, .5 - u * 1.3)
        + .2 * Math.sin(u * 17 + time * 3.1) * Math.sin(u * 7 - time * 2.3)
        + .12 * Math.sin(u * 43 + time * 7.3);
      bands[frame * analysisBands + band] = Math.round(Math.max(.04, Math.min(1, value)) * 255);
    }
  }
  return sample = { frames, bands };
}

export function sampleLevels(analysis, time, count, { sensitivity = 100, smoothing = 50, gain = 1 } = {}, fall = 0) {
  const levels = new Float32Array(count);
  if (!analysis) return levels;
  const { frames, bands } = analysis;
  const position = time * analysisRate - .5;
  const at = (frame, band) => frame < 0 || frame >= frames ? 0 : bands[frame * analysisBands + band] / 255;
  const base = Math.floor(position), mix = position - base;
  const decay = smoothing / 100 * .86;
  const history = fall ? 30 : decay > .02 ? Math.min(24, Math.ceil(Math.log(.04) / Math.log(decay))) : 0;
  const values = new Float32Array(analysisBands);
  for (let band = 0; band < analysisBands; band++) {
    let value = at(Math.max(0, base), band) * (1 - mix) + at(base + 1, band) * mix;
    for (let back = 1; back <= history; back++) {
      const past = at(base - back + 1, band);
      value = Math.max(value, fall ? past - back * fall : past * decay ** back);
    }
    values[band] = value;
  }
  const power = gain * sensitivity / 100;
  for (let i = 0; i < count; i++) {
    const from = i / count * analysisBands, to = (i + 1) / count * analysisBands;
    let value = 0;
    if (to - from <= 1) {
      const center = Math.max(0, Math.min(analysisBands - 1, (from + to) / 2 - .5));
      const low = Math.floor(center);
      value = values[low] + (values[Math.min(analysisBands - 1, low + 1)] - values[low]) * (center - low);
    } else {
      for (let band = Math.floor(from); band < Math.ceil(to); band++) value = Math.max(value, values[band]);
    }
    levels[i] = Math.min(1, value ** 1.5 * power);
  }
  return levels;
}
