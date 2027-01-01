// Turns the sound code of the AI Three.js card into WAV files, in a worker, and keeps them.
import { localizedError, t } from './i18n';
import { createSoundWorker } from './sound-worker-host';
import { soundRate } from './sound-kit';

const workTimeout = 20000;
const keptSounds = 60;

let worker = null;
let jobs = new Map();
let sequence = 0;
// Codes that never finished: asking again would only hang the worker again.
const endless = new Set();
const rendered = new Map();
const files = new Map();

const tooLong = () => localizedError('A hang kódja túl sokáig fut. Ellenőrizd, nincs-e benne végtelen ciklus.');

function stop(error) {
  worker?.terminate();
  worker = null;
  for (const job of jobs.values()) {
    clearTimeout(job.timer);
    job.reject(error);
  }
  jobs = new Map();
}

function run(code, values, duration) {
  if (endless.has(code)) return Promise.reject(tooLong());
  if (!worker) {
    worker = createSoundWorker();
    worker.onerror = (event) => stop(new Error(event.message || t('A hang elkészítése nem sikerült.')));
    worker.onmessage = ({ data }) => {
      const job = jobs.get(data.id);
      if (!job) return;
      if (data.started) {
        job.timer = setTimeout(() => {
          endless.add(job.code);
          stop(tooLong());
        }, workTimeout);
        return;
      }
      clearTimeout(job.timer);
      jobs.delete(data.id);
      job.resolve(data.result);
    };
  }
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject, code });
    worker.postMessage({ id, code, values, duration });
  });
}

export function wavBlob(left, right) {
  const view = new DataView(new ArrayBuffer(44 + left.length * 4));
  const word = (at, text) => { for (let i = 0; i < 4; i++) view.setUint8(at + i, text.charCodeAt(i)); };
  word(0, 'RIFF');
  view.setUint32(4, view.byteLength - 8, true);
  word(8, 'WAVE');
  word(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, soundRate, true);
  view.setUint32(28, soundRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  word(36, 'data');
  view.setUint32(40, left.length * 4, true);
  for (let i = 0; i < left.length; i++) {
    view.setInt16(44 + i * 4, Math.round(Math.max(-1, Math.min(1, left[i])) * 32767), true);
    view.setInt16(46 + i * 4, Math.round(Math.max(-1, Math.min(1, right[i])) * 32767), true);
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}

const soundKey = ({ code, values, duration }) => JSON.stringify([code, values ?? null, Number(duration.toFixed(4))]);

/** The WAV of a sound's code, the controls it declares, how loud it gets, and its error if it has one. */
export function renderSound(sound) {
  const key = soundKey(sound);
  let found = rendered.get(key);
  if (!found) {
    found = run(sound.code, sound.values ?? null, sound.duration)
      .then(({ left, right, peak, controls, error }) => ({ blob: wavBlob(left, right), peak, controls, error }));
    rendered.set(key, found);
    found.catch(() => rendered.delete(key));
    if (rendered.size > keptSounds) rendered.delete(rendered.keys().next().value);
  }
  return found;
}

export const soundErrorText = ({ type, message, line }) =>
  `${type}: ${message}${line ? ` (${t('{0}. sor', line)})` : ''}`;

// FNV-1a: tells the files of two different sounds apart.
export const soundHash = (text) => {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value >>> 0).toString(36);
};

/** The file of a synthesised sound: the same object for the same sound, rendered when first read. */
export function synthFile(sound) {
  const key = soundKey(sound);
  let file = files.get(key);
  if (!file) {
    const { code, values, duration, name } = sound;
    file = { id: `synth-${soundHash(key)}-${key.length}`, name, load: async () => {
      const result = await renderSound({ code, values, duration });
      if (result.error) throw localizedError('Hiba a(z) „{0}” hang kódjában: {1}', name, soundErrorText(result.error));
      return result.blob;
    } };
    files.set(key, file);
    if (files.size > 400) files.delete(files.keys().next().value);
  }
  return file;
}

/** The length of a sound file in seconds. */
export async function soundFileSeconds(blob) {
  const context = new OfflineAudioContext(1, 1, soundRate);
  return (await context.decodeAudioData(await blob.arrayBuffer())).duration;
}
