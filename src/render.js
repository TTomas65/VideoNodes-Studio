import { FFmpeg } from '@ffmpeg/ffmpeg';
import { makeTimelineScene } from './scene';
import { getCompositorEngine } from './gpu-compositor';
import { formats, resolutions } from './project';
import { backgroundImageSources, backgroundLayers, loadImage, movingBackground } from './background';
import { backgroundPatternLoads } from './background-patterns';
import { captionFrameRanges, timelineBackgrounds, timelineCaptions } from './timeline';
import { readLayerFile } from './layer-media';
import { loadCaptionFonts } from './caption-fonts';
import { localizedError, message } from './i18n.js';

const ffmpeg = new FFmpeg();

async function loadEngine() {
  if (ffmpeg.loaded) return;
  const base = new URL(`${import.meta.env.BASE_URL}ffmpeg/`, document.baseURI);
  const chunks = await Promise.all(['ffmpeg-core.1', 'ffmpeg-core.2'].map(async (part) => {
    const response = await fetch(new URL(part, base));
    if (!response.ok) throw new Error('Az FFmpeg motor letöltése sikertelen.');
    return response.blob();
  }));
  const wasmURL = URL.createObjectURL(new Blob(chunks, { type: 'application/wasm' }));
  try {
    await ffmpeg.load({ coreURL: new URL('ffmpeg-core.js', base).href, wasmURL });
  } catch (error) {
    ffmpeg.terminate();
    throw error;
  } finally {
    URL.revokeObjectURL(wasmURL);
  }
}

const capture = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('A képkocka előállítása sikertelen.')), 'image/jpeg', 0.95);
});

export async function renderVideo(timeline, settings, report) {
  const started = performance.now();
  let preparedFrames = 0;
  let preparationMs = 0;
  async function prepareFrame(work) {
    const start = performance.now();
    const result = await work();
    preparationMs += performance.now() - start;
    preparedFrames += 1;
    return result;
  }

  const clips = timeline.audio.filter(({ start, end }) => end > start);
  const engines = { compositor: 'Canvas 2D', encoder: 'FFmpeg' };
  let blob = await renderPicture(timeline, settings, clips.length
    ? (status) => report({ ...status, progress: status.progress * .92 })
    : report, prepareFrame, engines, () => { preparedFrames = 0; preparationMs = 0; });
  if (clips.length && settings.format === 'mp4') {
    blob = await encodeSoundtrack(blob, clips, timeline, settings, report);
  } else if (clips.length) {
    const audio = await encodeSoundtrack(null, clips, timeline, settings, report);
    const { muxWebmAudio } = await import('./webm');
    report({ progress: 99, phase: 'WebM összeillesztése', prepared: timeline.frameCount, encoded: timeline.frameCount });
    blob = await muxWebmAudio(blob, audio);
  }
  return { blob, stats: {
    ...engines, format: settings.format, resolution: settings.resolution, fps: settings.fps,
    preparedFrames, preparationMs, outputFrames: timeline.frameCount, totalMs: performance.now() - started,
  } };
}

async function encodeSoundtrack(video, clips, timeline, settings, report) {
  const { format } = settings;
  const { duration, frameCount } = timeline;
  report({ progress: 91, phase: 'Hangsáv kódolása', prepared: frameCount, encoded: frameCount });
  const sources = [...new Set(clips.map(({ data }) => data.file))];
  const [, audio] = await Promise.all([loadEngine(), Promise.all(sources.map(readLayerFile))]);
  const mount = `/soundtrack-${crypto.randomUUID()}`;
  const videoName = `picture.${format}`;
  const output = `${mount}.${video ? format : 'flac'}`;
  const files = audio.map((data, index) => ({ name: `audio-${index}`, data }));
  const sampleRate = 48000;
  const inputs = files.flatMap(({ name }) => ['-i', `${mount}/${name}`]);
  const samples = (seconds) => Math.round(seconds * sampleRate);
  const filters = sources.map((file, index) => {
    const outputs = clips.flatMap(({ data }, id) => data.file === file ? [`[source${id}]`] : []);
    const split = outputs.length > 1 ? `,asplit=${outputs.length}` : '';
    return `[${index + (video ? 1 : 0)}:a:0]aresample=${sampleRate},aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=N/SR/TB${split}${outputs.join('')}`;
  });
  clips.forEach(({ start, end, offset, duration, fadeIn, fadeOut, loopDuration }, index) => {
    const length = Math.max(1, samples(end) - samples(start));
    const fades = [[fadeIn, 'in'], [fadeOut, 'out']].flatMap(([fade, type]) => fade
      ? [`afade=t=${type}:ss=${samples(fade.start)}:ns=${Math.max(1, samples(fade.length))},`] : []);
    const cycle = Math.max(1, samples(loopDuration ?? 0));
    const repeat = loopDuration && samples(offset + duration) > cycle
      ? `apad=whole_len=${cycle},atrim=end_sample=${cycle},aloop=loop=-1:size=${cycle},` : '';
    filters.push(`[source${index}]${fades.join('')}${repeat}atrim=start_sample=${samples(offset)}:end_sample=${samples(offset + duration)},asetpts=N/SR/TB,apad,atrim=end_sample=${length},adelay=${samples(start)}S:all=1[clip${index}]`);
  });
  const mixInputs = clips.map((_, index) => `[clip${index}]`).join('');
  const mix = clips.length > 1 ? `amix=inputs=${clips.length}:duration=longest:normalize=0,` : '';
  filters.push(`${mixInputs}${mix}apad,atrim=end_sample=${samples(duration)}[sound]`);
  // Use a lossless intermediate for the newer WebM engine's Opus encoder.
  const audioCodec = video ? ['-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart'] : ['-c:a', 'flac', '-sample_fmt', 's16'];
  let mounted = false;
  const progress = ({ time }) => {
    if (!Number.isFinite(time)) return;
    const fraction = Math.max(0, Math.min(1, time / (duration * 1e6)));
    report({ progress: 91 + fraction * 8, phase: 'Hangsáv kódolása', prepared: frameCount, encoded: frameCount });
  };
  try {
    await ffmpeg.createDir(mount);
    mounted = await ffmpeg.mount('WORKERFS', { blobs: video ? [{ name: videoName, data: video }, ...files] : files }, mount);
    if (!mounted) throw new Error('Az FFmpeg nem tudta megnyitni a hangfájlokat.');
    ffmpeg.on('progress', progress);
    const result = await ffmpeg.exec([
      '-stats_period', '0.15', ...(video ? ['-i', `${mount}/${videoName}`] : []), ...inputs,
      '-filter_complex', filters.join(';'), ...(video ? ['-map', '0:v:0', '-c:v', 'copy'] : []), '-map', '[sound]',
      ...audioCodec, '-t', String(duration), output,
    ]).catch((error) => {
      ffmpeg.terminate();
      throw error;
    });
    if (result !== 0) throw new Error('Az FFmpeg nem tudta elkészíteni a videó hangsávját.');
    return new Blob([await ffmpeg.readFile(output)], { type: video ? formats[format].mime : 'audio/flac' });
  } finally {
    ffmpeg.off('progress', progress);
    if (ffmpeg.loaded) await Promise.allSettled([
      (async () => {
        if (mounted) await ffmpeg.unmount(mount);
        await ffmpeg.deleteDir(mount);
      })(),
      ffmpeg.deleteFile(output),
    ]);
  }
}

async function renderPicture(timeline, settings, report, prepareFrame, engines, resetMeasurements) {
  const backgrounds = timelineBackgrounds(timeline).flatMap(backgroundLayers);
  const sources = backgroundImageSources(backgrounds);
  const [imageEntries, engine] = await Promise.all([
    Promise.all(sources.map(async (src) => [src, await loadImage(src)])),
    getCompositorEngine(),
    loadCaptionFonts(timelineCaptions(timeline)),
    ...backgroundPatternLoads(backgrounds),
  ]);
  const { width, height } = resolutions[settings.resolution];
  const { container, mime } = formats[settings.format];
  const outputFile = `present-fflow.${settings.format}`;
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const images = new Map(imageEntries);
  const direct = engine?.usable && settings.encoder !== 'ffmpeg'
    ? Object.assign(document.createElement('canvas'), { width, height }) : null;
  let draw = makeTimelineScene(canvas, timeline, images, { engine, display: direct });
  const { frameCount } = timeline;
  const frameRanges = timeline.scenes.flatMap((scene) => scene.composition || movingBackground(scene.background)
    ? [{ start: scene.start, end: scene.end }] : captionFrameRanges(scene, timeline.fps));
  for (const { transition } of timeline.scenes) {
    if (transition) frameRanges.push({ start: transition.start, end: transition.end + 1 });
  }
  const visualEnd = timeline.scenes.at(-1)?.end ?? 0;
  if (frameCount > visualEnd) frameRanges.push({ start: Math.max(0, visualEnd - 1), end: Math.max(1, visualEnd) });
  const needsFrame = (index) => frameRanges.some(({ start, end }) => start <= index && index < end);
  const finish = () => { engines.compositor = draw.backend(); draw.close(); };
  if (direct) {
    try {
      const { tryBrowserEncoder } = await import('./browser-video-encoder');
      const video = await tryBrowserEncoder({ canvas, draw, frameCount, needsFrame, settings, report, prepareFrame });
      if (video) { engines.encoder = 'WebCodecs'; finish(); return video; }
      draw.close();
      draw = makeTimelineScene(canvas, timeline, images, { engine });
      resetMeasurements();
    } catch (issue) { finish(); throw issue; }
  }
  if (settings.format === 'webm') {
    try {
      const { encodeWebm } = await import('./webm');
      return await encodeWebm({ canvas, draw, frameCount, needsFrame, settings, report, prepareFrame });
    } finally {
      finish();
    }
  }
  const captureFrames = Math.max(...frameRanges.map(({ end }) => end));
  const frames = [];
  const encoding = message('{0} kódolása', container);
  let inputMount;
  let mounted = false;
  let encoded = 0;
  const progress = ({ time }) => {
    if (!Number.isFinite(time)) return;
    encoded = Math.max(encoded, Math.min(frameCount, Math.floor(time * timeline.fps / 1e6 + 1e-4)));
    report({ progress: 53 + (encoded / frameCount) * 44, phase: encoding, prepared: frameCount, encoded });
  };

  try {
    await loadEngine();
    let lastFrame;
    for (let index = 0; index < captureFrames; index += 1) {
      if (needsFrame(index)) {
        lastFrame = await prepareFrame(async () => {
          if (draw.prepare) await draw.prepare(index / settings.fps);
          draw(index / settings.fps);
          return capture(canvas);
        });
      }
      frames.push(lastFrame);
      if (index % 4 === 0) report({ progress: 7 + 44 * (index + 1) / captureFrames, phase: 'Képkockák előállítása', prepared: index + 1 });
    }
    // WORKERFS reads the JPEG stream from a Blob without copying all frames into the FFmpeg heap.
    inputMount = `/frames-${crypto.randomUUID()}`;
    await ffmpeg.createDir(inputMount);
    mounted = await ffmpeg.mount('WORKERFS', { blobs: [{ name: 'frames.mjpg', data: new Blob(frames) }] }, inputMount);
    if (!mounted) throw new Error('Az FFmpeg nem tudta megnyitni a képkockákat.');
    frames.length = 0;
    report({ progress: 53, phase: encoding, prepared: frameCount });
    ffmpeg.on('progress', progress);
    const result = await ffmpeg.exec([
      '-stats_period', '0.15', '-f', 'image2pipe', '-framerate', String(settings.fps), '-vcodec', 'mjpeg', '-i', `${inputMount}/frames.mjpg`,
      '-vf', `tpad=stop_mode=clone:stop=${frameCount - captureFrames}`, '-frames:v', String(frameCount),
      '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String(settings.crf),
      '-pix_fmt', 'yuv420p', '-threads', '1', '-movflags', '+faststart', outputFile,
    ]).catch((error) => {
      ffmpeg.terminate();
      throw error;
    });
    if (result !== 0) throw localizedError('Az FFmpeg nem tudta elkészíteni a(z) {0} fájlt.', container);
    return new Blob([await ffmpeg.readFile(outputFile)], { type: mime });
  } finally {
    finish();
    ffmpeg.off('progress', progress);
    if (ffmpeg.loaded) await Promise.allSettled([
      inputMount && (async () => {
        if (mounted) await ffmpeg.unmount(inputMount);
        await ffmpeg.deleteDir(inputMount);
      })(),
      ffmpeg.deleteFile(outputFile),
    ]);
  }
}
