// A video attached to an AI request. Every model that reads pictures gets still frames of it on
// contact sheets, each frame labelled with its time; a model that takes video gets the file itself.
import { localizedError } from './i18n';

export const maxVideoBytes = 200 * 1024 * 1024;
// The file itself travels inside the request, so only a short clip does.
export const maxNativeVideoBytes = 20 * 1024 * 1024;

const columns = 3, rows = 3, cellWidth = 512;
export const framesPerSheet = columns * rows;
const maxSheets = 4;

const nativeTypes = { mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/mov', mpeg: 'video/mpeg', mpg: 'video/mpeg' };
export const videoName = /\.(mp4|m4v|webm|mov|mpe?g|ogv|mkv)$/i;

/** The type under which the file itself can be sent, or null. */
export const nativeVideoType = (name, size) => size <= maxNativeVideoBytes
  ? nativeTypes[/\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase()] ?? null : null;

const once = (target, type, failure = 'error') => new Promise((resolve, reject) => {
  const timer = setTimeout(() => { done(); reject(new Error('timeout')); }, 20000);
  const good = () => { done(); resolve(); };
  const bad = () => { done(); reject(new Error(failure)); };
  function done() {
    clearTimeout(timer);
    target.removeEventListener(type, good);
    target.removeEventListener(failure, bad);
  }
  target.addEventListener(type, good);
  target.addEventListener(failure, bad);
});

async function withVideo(blob, work) {
  const video = document.createElement('video');
  const url = URL.createObjectURL(blob);
  try {
    video.muted = true;
    video.preload = 'auto';
    const loaded = once(video, 'loadeddata');
    video.src = url;
    await loaded;
    // A recorded WebM may not say how long it is until it has been read to its end.
    if (!Number.isFinite(video.duration)) {
      const known = once(video, 'durationchange');
      video.currentTime = 1e7;
      await known;
      video.currentTime = 0;
    }
    if (!video.videoWidth || !Number.isFinite(video.duration)) throw new Error('empty');
    return await work(video);
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

async function seek(video, time) {
  if (Math.abs(video.currentTime - time) < 0.001) return;
  const seeked = once(video, 'seeked');
  video.currentTime = time;
  await seeked;
}

const clock = (seconds) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

// About two frames a second for a short clip, spread evenly over a long one.
const frameCount = (duration, sheets) => Math.min(sheets * framesPerSheet, Math.max(6, Math.ceil(duration * 2)));

/** Length, size and a small first picture; throws if the browser cannot play the file. */
export async function probeVideo(blob, name) {
  try {
    return await withVideo(blob, async (video) => {
      const { duration, videoWidth: width, videoHeight: height } = video;
      await seek(video, Math.min(1, duration / 3));
      const poster = document.createElement('canvas');
      poster.width = 160;
      poster.height = Math.max(1, Math.round(160 * height / width));
      poster.getContext('2d').drawImage(video, 0, 0, poster.width, poster.height);
      return { duration, width, height, poster: poster.toDataURL('image/webp', 0.8) };
    });
  } catch {
    throw localizedError('A videó nem nyitható meg ebben a böngészőben: {0}', name);
  }
}

/** Frames of the video in order, on at most `sheets` pictures. */
export async function videoSheets(blob, name, sheets) {
  try {
    return await withVideo(blob, async (video) => {
      const { duration, videoWidth, videoHeight } = video;
      const count = frameCount(duration, Math.min(maxSheets, sheets));
      // The middle of equal parts, with the very first and last moment among them.
      const times = Array.from({ length: count }, (_, index) => Math.min(duration - 0.05, index * duration / (count - 1)));
      const wide = videoWidth >= videoHeight;
      const width = wide ? cellWidth : Math.round(cellWidth * 0.62);
      const height = Math.round(width * videoHeight / videoWidth);
      const pictures = [];
      for (let from = 0; from < count; from += framesPerSheet) {
        const shown = times.slice(from, from + framesPerSheet);
        const canvas = document.createElement('canvas');
        canvas.width = width * Math.min(columns, shown.length);
        canvas.height = height * Math.ceil(shown.length / columns);
        const context = canvas.getContext('2d');
        context.font = 'bold 18px sans-serif';
        context.textBaseline = 'top';
        for (const [index, time] of shown.entries()) {
          await seek(video, Math.max(0, time));
          const x = index % columns * width, y = Math.floor(index / columns) * height;
          context.drawImage(video, x, y, width, height);
          const label = clock(Math.max(0, time));
          context.fillStyle = '#000c';
          context.fillRect(x, y, context.measureText(label).width + 12, 26);
          context.fillStyle = '#fff';
          context.fillText(label, x + 6, y + 4);
          context.strokeStyle = '#fff';
          context.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
        }
        pictures.push(canvas.toDataURL('image/jpeg', 0.82));
      }
      return { pictures, frames: count };
    });
  } catch {
    throw localizedError('A videó nem nyitható meg ebben a böngészőben: {0}', name);
  }
}
