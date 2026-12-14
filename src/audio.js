import { formatNumber, t } from './i18n.js';
import { accessBrowserStore } from './browser-store';
import { layerMediaStorageKey } from './layer-media';

const audioTypes = {
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg',
  oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', webm: 'audio/webm', weba: 'audio/webm',
  aif: 'audio/aiff', aiff: 'audio/aiff', caf: 'audio/x-caf', wma: 'audio/x-ms-wma',
};
const audioMime = /^audio\/[a-z0-9][a-z0-9.+-]*$/i;
const audioDataUrl = /^data:audio\/[a-z0-9][a-z0-9.+-]*;base64,[A-Za-z0-9+/]+={0,2}$/i;

export const audioFileAccept = ['audio/*', ...Object.keys(audioTypes).map((extension) => `.${extension}`)].join(',');
export const audioSeconds = (duration) => t('{0} mp', formatNumber(duration, { maximumFractionDigits: 3 }));

export function readAudioSettings(data) {
  if (data.file == null) return { file: null, duration: 0 };
  const { src, name, id } = data.file;
  if ((src == null ? typeof id !== 'string' || !id : typeof src !== 'string' || !audioDataUrl.test(src)) ||
      !Number.isFinite(data.duration) || data.duration <= 0 || !Number.isSafeInteger(Math.ceil(data.duration * 60))) {
    throw new Error('A projekt érvénytelen hangfájlt tartalmaz.');
  }
  return { file: { ...(src && { src }), id: typeof id === 'string' && id ? id : crypto.randomUUID(),
    name: typeof name === 'string' && name.trim() ? name.slice(0, 160) : t('Hangfájl') }, duration: data.duration };
}

function readDuration(blob, signal) {
  return new Promise((resolve, reject) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(blob);
    let seekedToEnd = false;
    const timeout = setTimeout(() => finish(new Error('A hangfájl hosszát nem sikerült beolvasni.')), 15000);
    function finish(error, duration) {
      clearTimeout(timeout);
      signal.removeEventListener('abort', onAbort);
      audio.removeEventListener('loadedmetadata', check);
      audio.removeEventListener('durationchange', check);
      audio.removeEventListener('seeked', check);
      audio.removeEventListener('error', onError);
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      if (error) reject(error);
      else resolve(duration);
    }
    const onAbort = () => finish(signal.reason);
    const onError = () => finish(new Error('A hangfájl nem olvasható ebben a böngészőben.'));
    function check() {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        finish(null, audio.duration);
      } else if (audio.readyState >= 1 && audio.duration === Infinity && !seekedToEnd) {
        // Some WebM recordings report the actual duration only after seeking.
        seekedToEnd = true;
        try { audio.currentTime = Number.MAX_SAFE_INTEGER; }
        catch { finish(new Error('A hangfájl hosszát nem sikerült beolvasni.')); }
      }
    }
    signal.addEventListener('abort', onAbort, { once: true });
    audio.addEventListener('loadedmetadata', check);
    audio.addEventListener('durationchange', check);
    audio.addEventListener('seeked', check);
    audio.addEventListener('error', onError);
    audio.preload = 'metadata';
    audio.src = url;
  });
}

export async function prepareAudio(file, signal) {
  signal.throwIfAborted();
  if (!file.size) throw new Error('A kiválasztott hangfájl üres.');
  const extension = file.name.split('.').at(-1).toLowerCase();
  const type = audioMime.test(file.type) ? file.type : Object.hasOwn(audioTypes, extension) ? audioTypes[extension] : null;
  if (!type) throw new Error('Válassz hangfájlt, például MP3, WAV vagy M4A formátumban.');
  const blob = file.slice(0, file.size, type);
  const duration = await readDuration(blob, signal);
  signal.throwIfAborted();
  const id = crypto.randomUUID();
  await accessBrowserStore('readwrite', (store) => { store.put(blob, layerMediaStorageKey(id)); });
  return { file: { id, name: file.name.slice(0, 160) }, duration };
}
