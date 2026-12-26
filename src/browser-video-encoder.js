import { writeMuxedVideo } from './render-output';

// WebCodecs accepts the canvas directly. The muxer applies backpressure instead of accumulating raw frames.
export async function tryBrowserEncoder({ canvas, draw, frameCount, needsFrame, settings, report, prepareFrame, signal }) {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return null;
  const { VideoSample, VideoSampleSource, canEncodeVideo } = await import('mediabunny');
  const { width, height } = canvas;
  const mp4 = settings.format === 'mp4';
  const codec = mp4 ? 'avc' : 'vp9';
  const bitsPerPixel = { 26: .075, 20: .15, 15: .29 }[settings.crf] ?? .15;
  const bitrate = Math.round(width * height * settings.fps * bitsPerPixel * (mp4 ? 1 : .8));
  const config = { codec, bitrate, hardwareAcceleration: 'prefer-hardware', latencyMode: 'quality' };
  if (!await canEncodeVideo(codec, { width, height, bitrate, hardwareAcceleration: config.hardwareAcceleration }).catch(() => false)) return null;
  let drawing = false;
  let encoding = false;
  let sample;
  try {
    return await writeMuxedVideo(settings.format, async (output) => {
      const source = new VideoSampleSource(config);
      output.addVideoTrack(source, { frameRate: settings.fps });
      await output.start();
      for (let index = 0; index < frameCount; index++) {
        signal?.throwIfAborted();
        if (!index || needsFrame(index)) {
          drawing = true;
          await prepareFrame(async () => {
            await draw.prepare?.(index / settings.fps);
            const rendered = draw(index / settings.fps) || canvas;
            sample?.close();
            sample = new VideoSample(rendered, { timestamp: index / settings.fps, duration: 1 / settings.fps });
          });
          drawing = false;
        }
        sample.setTimestamp(index / settings.fps);
        encoding = true;
        await source.add(sample);
        encoding = false;
        if (index % 4 === 0 || index + 1 === frameCount) report({ phase: 'Böngészős videókódolás', progress: 7 + 90 * (index + 1) / frameCount,
          prepared: index + 1, encoded: index + 1 });
      }
    });
  } catch (issue) {
    signal?.throwIfAborted();
    if (drawing || !encoding || ['QuotaExceededError', 'NotAllowedError'].includes(issue.name)) throw issue;
    return null; // Driver rejected the actual encode. Restart via FFmpeg with the requested quality.
  } finally { sample?.close(); }
}
