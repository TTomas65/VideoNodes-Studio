import { readLayerFile } from './layer-media';

export const motionProxyMaxSide = 960;

export async function makeMotionProxy(file, signal) {
  const { Input, BlobSource, ALL_FORMATS, Output, Mp4OutputFormat, WebMOutputFormat, BufferTarget, Conversion, canEncodeVideo } =
    await import('mediabunny');
  const blob = await readLayerFile(file, { signal });
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  let conversion;
  const cancel = () => { void conversion?.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const [width, height, alpha] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight(), track.canBeTransparent()]);
    const scale = motionProxyMaxSide / Math.max(width, height);
    if (scale >= 1) return null;
    const reducedWidth = Math.max(2, 2 * Math.round(width * scale / 2));
    const reducedHeight = Math.max(2, 2 * Math.round(height * scale / 2));
    const resized = { width: reducedWidth, height: reducedHeight, bitrate: 1500000 };
    const mp4 = !alpha && await canEncodeVideo('avc', resized);
    const codec = mp4 ? 'avc' : alpha ? 'vp9' : 'vp8';
    const target = new BufferTarget();
    const output = new Output({ target, format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat() });
    conversion = await Conversion.init({ input, output, tracks: 'primary', showWarnings: false,
      video: { ...resized, fit: 'fill', codec, alpha: alpha ? 'keep' : 'discard', keyFrameInterval: .5, hardwareAcceleration: 'prefer-hardware' },
      audio: { discard: true }, tags: {}, trim: { start: 0 } });
    signal.throwIfAborted();
    if (!conversion.isValid) throw new Error('Preview encoder unavailable');
    await conversion.execute();
    signal.throwIfAborted();
    return new Blob([target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
  } finally {
    signal.removeEventListener('abort', cancel);
    input.dispose();
  }
}
