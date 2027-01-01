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
import { writeMuxedVideo } from './render-output';
import { audioFadeCurves } from './audio-timeline';

const ffmpeg = new FFmpeg();

async function loadEngine(engine = ffmpeg) {
  if (engine.loaded) return;
  const base = new URL(`${import.meta.env.BASE_URL}ffmpeg/`, document.baseURI);
  const chunks = await Promise.all(['ffmpeg-core.1', 'ffmpeg-core.2'].map(async (part) => {
    const response = await fetch(new URL(part, base));
    if (!response.ok) throw new Error('Az FFmpeg motor letöltése sikertelen.');
    return response.blob();
  }));
  const wasmURL = URL.createObjectURL(new Blob(chunks, { type: 'application/wasm' }));
  try {
    await engine.load({ coreURL: new URL('ffmpeg-core.js', base).href, wasmURL });
  } catch (error) {
    engine.terminate();
    throw error;
  } finally {
    URL.revokeObjectURL(wasmURL);
  }
}

const capture = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('A képkocka előállítása sikertelen.')), 'image/jpeg', 0.95);
});

export async function renderVideo(timeline, settings, report, signal) {
  signal?.throwIfAborted();
  const started = performance.now();
  let preparedFrames = 0;
  let preparationMs = 0;
  // Terminating the worker rejects whatever FFmpeg is busy with, so stopping is immediate.
  const stop = () => ffmpeg.terminate();
  signal?.addEventListener('abort', stop);
  async function prepareFrame(work) {
    signal?.throwIfAborted();
    const start = performance.now();
    const result = await work();
    preparationMs += performance.now() - start;
    preparedFrames += 1;
    return result;
  }

  const clips = timeline.audio.filter(({ start, end }) => end > start);
  const engines = { compositor: 'Canvas 2D', encoder: 'FFmpeg' };
  let result;
  try {
    result = await renderPicture(timeline, settings, clips.length
      ? (status) => report({ ...status, progress: status.progress * .92 })
      : report, prepareFrame, engines, () => { preparedFrames = 0; preparationMs = 0; }, signal);
    if (clips.length) {
      const picture = result;
      try {
        signal?.throwIfAborted();
        ffmpeg.terminate();
        let soundtrack = await encodeSoundtrack(clips, timeline, settings, report, signal);
        signal?.throwIfAborted();
        if (settings.format === 'webm') {
          ffmpeg.terminate();
          const { encodeOpus } = await import('./webm');
          soundtrack = await encodeOpus(soundtrack, signal);
        }
        const { joinSoundtrack } = await import('./render-packets');
        let reported = -1;
        result = await joinSoundtrack(picture.blob, soundtrack, settings, (seconds) => {
          signal?.throwIfAborted();
          const step = Math.floor(seconds * 2);
          if (step === reported) return;
          reported = step;
          report({ progress: 97 + Math.min(1, seconds / timeline.duration) * 2, phase: 'Kép és hang összeillesztése',
            prepared: timeline.frameCount, encoded: timeline.frameCount });
        });
      } finally { await picture.dispose(); }
    }
  } catch (issue) {
    // A terminated engine reports its own errors; the caller only needs to know about the stop.
    signal?.throwIfAborted();
    throw issue;
  } finally {
    signal?.removeEventListener('abort', stop);
    // Release the WASM heap after each export, including failures.
    ffmpeg.terminate();
  }
  return { ...result, stats: {
    ...engines, format: settings.format, resolution: settings.resolution, fps: settings.fps,
    preparedFrames, preparationMs, outputFrames: timeline.frameCount, totalMs: performance.now() - started,
  } };
}

/** The AAC soundtrack of a set of clips, made by an engine of its own so that a running render is left alone. */
export async function encodeCardSoundtrack(clips, duration) {
  const engine = new FFmpeg();
  try {
    return await encodeSoundtrack(clips, { duration, frameCount: Math.ceil(duration * 30) }, { format: 'mp4' }, () => {}, undefined, engine);
  } finally { engine.terminate(); }
}

async function encodeSoundtrack(clips, timeline, settings, report, signal, engine = ffmpeg) {
  const mp4 = settings.format === 'mp4';
  const { duration, frameCount } = timeline;
  report({ progress: 91, phase: 'Hangsáv kódolása', prepared: frameCount, encoded: frameCount });
  const sources = [...new Set(clips.map(({ data }) => data.file))];
  const [, audio] = await Promise.all([loadEngine(engine), Promise.all(sources.map((file) => readLayerFile(file, { signal })))]);
  signal?.throwIfAborted();
  const mount = `/soundtrack-${crypto.randomUUID()}`;
  const output = `${mount}.${mp4 ? 'm4a' : 'flac'}`;
  const files = audio.map((data, index) => ({ name: `audio-${index}`, data }));
  const sampleRate = 48000;
  // Give each edit its own demuxer. Splitting one decoded source into distant
  // trims can leave audio queued in one branch while another catches up.
  const inputs = clips.flatMap(({ data }) => ['-i', `${mount}/${files[sources.indexOf(data.file)].name}`]);
  const samples = (seconds) => Math.round(seconds * sampleRate);
  const filters = [];
  clips.forEach(({ start, end, offset, duration, fadeIn, fadeOut, loopDuration, gain = 1 }, index) => {
    const length = Math.max(1, samples(end) - samples(start));
    const fades = [[fadeIn, 'in'], [fadeOut, 'out']].flatMap(([fade, type]) => fade
      ? [`afade=t=${type}:ss=${samples(fade.start)}:ns=${Math.max(1, samples(fade.length))}:curve=${audioFadeCurves[fade.curve ?? 'linear'].filter},`] : []);
    const cycle = Math.max(1, samples(loopDuration ?? 0));
    const repeat = loopDuration && samples(offset + duration) > cycle
      ? `apad=whole_len=${cycle},atrim=end_sample=${cycle},aloop=loop=-1:size=${cycle},` : '';
    const delay = samples(start);
    filters.push(`[${index}:a:0]aresample=${sampleRate},aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=N/SR/TB,${gain === 1 ? '' : `volume=${gain.toFixed(3)},`}${fades.join('')}${repeat}atrim=start_sample=${samples(offset)}:end_sample=${samples(offset + duration)},asetpts=N/SR/TB,apad,atrim=end_sample=${length}[${delay ? 'trim' : 'clip'}${index}]`);
    if (delay) {
      filters.push(`anullsrc=r=${sampleRate}:cl=stereo,atrim=end_sample=${delay},asetpts=N/SR/TB[silence${index}]`);
      filters.push(`[silence${index}][trim${index}]concat=n=2:v=0:a=1[clip${index}]`);
    }
  });
  const mixInputs = clips.map((_, index) => `[clip${index}]`).join('');
  const mix = clips.length > 1 ? `amix=inputs=${clips.length}:duration=longest:normalize=0,` : '';
  filters.push(`${mixInputs}${mix}apad,atrim=end_sample=${samples(duration)}[sound]`);
  const audioCodec = mp4 ? ['-c:a', 'aac', '-b:a', '160k'] : ['-c:a', 'flac', '-sample_fmt', 's16'];
  let mounted = false;
  const progress = ({ time }) => {
    if (!Number.isFinite(time)) return;
    const fraction = Math.max(0, Math.min(1, time / (duration * 1e6)));
    report({ progress: 91 + fraction * 6, phase: 'Hangsáv kódolása', prepared: frameCount, encoded: frameCount });
  };
  try {
    await engine.createDir(mount);
    mounted = await engine.mount('WORKERFS', { blobs: files }, mount);
    if (!mounted) throw new Error('Az FFmpeg nem tudta megnyitni a hangfájlokat.');
    engine.on('progress', progress);
    const result = await engine.exec([
      '-stats_period', '0.15', ...inputs,
      '-filter_complex', filters.join(';'), '-map', '[sound]',
      ...audioCodec, '-t', String(duration), output,
    ]).catch((error) => {
      engine.terminate();
      throw error;
    });
    if (result !== 0) throw new Error('Az FFmpeg nem tudta elkészíteni a videó hangsávját.');
    return new Blob([await engine.readFile(output)], { type: mp4 ? 'audio/mp4' : 'audio/flac' });
  } finally {
    engine.off('progress', progress);
    if (engine.loaded) await Promise.allSettled([
      (async () => {
        if (mounted) await engine.unmount(mount);
        await engine.deleteDir(mount);
      })(),
      engine.deleteFile(output),
    ]);
  }
}

async function renderPicture(timeline, settings, report, prepareFrame, engines, resetMeasurements, signal) {
  const backgrounds = timelineBackgrounds(timeline).flatMap(backgroundLayers);
  const sources = backgroundImageSources(backgrounds);
  const [imageEntries, engine] = await Promise.all([
    Promise.all(sources.map(async (src) => [src, await loadImage(src)])),
    getCompositorEngine(),
    loadCaptionFonts(timelineCaptions(timeline)),
    ...backgroundPatternLoads(backgrounds),
  ]);
  signal?.throwIfAborted();
  const { width, height } = resolutions[settings.resolution];
  const { container } = formats[settings.format];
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
  if (settings.encoder !== 'ffmpeg') {
    try {
      const { tryBrowserEncoder } = await import('./browser-video-encoder');
      const video = await tryBrowserEncoder({ canvas, draw, frameCount, needsFrame, settings, report, prepareFrame, signal });
      if (video) { engines.encoder = 'WebCodecs'; finish(); return video; }
      draw.close();
      draw = makeTimelineScene(canvas, timeline, images, { engine });
      resetMeasurements();
    } catch (issue) { finish(); throw issue; }
  }
  if (settings.format === 'webm') {
    try {
      const { encodeWebm } = await import('./webm');
      return await encodeWebm({ canvas, draw, frameCount, needsFrame, settings, report, prepareFrame, signal });
    } finally {
      finish();
    }
  }
  const encoding = message('{0} kódolása', container);
  try {
    await loadEngine();
    signal?.throwIfAborted();
    const [{ EncodedVideoPacketSource }, { appendAvcSegment }] = await Promise.all([
      import('mediabunny'), import('./render-packets'),
    ]);
    return await writeMuxedVideo('mp4', async (output) => {
      const source = new EncodedVideoPacketSource('avc');
      output.addVideoTrack(source, { frameRate: settings.fps });
      await output.start();
      let lastFrame;
      let frames = [];
      let bytes = 0;
      let encoded = 0;
      for (let index = 0; index < frameCount; index++) {
        signal?.throwIfAborted();
        if (!index || needsFrame(index)) {
          lastFrame = await prepareFrame(async () => {
            await draw.prepare?.(index / settings.fps);
            draw(index / settings.fps);
            return capture(canvas);
          });
        }
        frames.push(lastFrame);
        bytes += lastFrame.size;
        const prepared = index + 1;
        if (index % 8 === 0) report({ progress: 7 + (encoded / frameCount) * 90, phase: encoding, prepared, encoded });
        if (frames.length < settings.fps * 2 && bytes < 24 * 1024 ** 2 && prepared < frameCount) continue;
        const batch = new Blob(frames);
        frames = [];
        bytes = 0;
        const segment = await encodeAvcBatch(batch, settings, container);
        await appendAvcSegment(source, segment, encoded / settings.fps);
        encoded = prepared;
        report({ progress: 7 + (encoded / frameCount) * 90, phase: encoding, prepared, encoded });
      }
      source.close();
    });
  } finally { finish(); }
}

async function encodeAvcBatch(batch, settings, container) {
  const inputMount = '/frames';
  const outputFile = 'segment.mp4';
  let mounted = false;
  try {
    await ffmpeg.createDir(inputMount);
    mounted = await ffmpeg.mount('WORKERFS', { blobs: [{ name: 'frames.mjpg', data: batch }] }, inputMount);
    if (!mounted) throw new Error('Az FFmpeg nem tudta megnyitni a képkockákat.');
    const result = await ffmpeg.exec([
      '-f', 'image2pipe', '-framerate', String(settings.fps), '-vcodec', 'mjpeg', '-i', `${inputMount}/frames.mjpg`,
      '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', String(settings.crf),
      '-pix_fmt', 'yuv420p', '-threads', '1', outputFile,
    ]);
    if (result !== 0) throw localizedError('Az FFmpeg nem tudta elkészíteni a(z) {0} fájlt.', container);
    return new Blob([await ffmpeg.readFile(outputFile)], { type: 'video/mp4' });
  } finally {
    if (ffmpeg.loaded) await Promise.allSettled([
      (async () => {
        if (mounted) await ffmpeg.unmount(inputMount);
        await ffmpeg.deleteDir(inputMount);
      })(),
      ffmpeg.deleteFile(outputFile),
    ]);
  }
}
