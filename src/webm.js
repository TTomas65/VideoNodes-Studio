import { writeMuxedVideo } from './render-output';

async function openWebmEngine() {
  const base = new URL(`${import.meta.env.BASE_URL}ffmpeg/vp9/`, document.baseURI);
  const { default: LibAV } = await import(/* @vite-ignore */ new URL('index.mjs', base).href);
  return LibAV.LibAV({ yesthreads: false });
}

export async function encodeOpus(audio, signal) {
  const engine = await openWebmEngine();
  let stop;
  // A terminated LibAV worker leaves its pending calls unanswered, so stop waiting for them.
  const stopped = new Promise((_, reject) => {
    stop = () => reject(signal.reason);
    signal?.addEventListener('abort', stop);
  });
  const output = 'sound.webm';
  const encode = async () => {
    await engine.mkreadaheadfile('sound.flac', audio);
    const result = await engine.ffmpeg('-hide_banner', '-loglevel', 'error', '-i', 'sound.flac',
      '-c:a', 'libopus', '-b:a', '128k', output);
    if (result !== 0) throw new Error('A WebM hangsáv kódolása sikertelen.');
    return new Blob([await engine.readFile(output)], { type: 'audio/webm' });
  };
  try {
    signal?.throwIfAborted();
    return await Promise.race([encode(), stopped]);
  } finally {
    signal?.removeEventListener('abort', stop);
    engine.terminate();
  }
}

export async function encodeWebm({ canvas, draw, frameCount, needsFrame, settings, report, prepareFrame, signal }) {
  signal?.throwIfAborted();
  // The libvpx build in ffmpeg.wasm fails on inter frames. Use LibAV.js's newer FFmpeg build for VP9.
  const engine = await openWebmEngine();
  const { width, height } = canvas;
  const { fps, crf } = settings;
  const timeBase = [1, fps];
  const rgba = engine.AV_PIX_FMT_RGBA;
  const yuv = engine.AV_PIX_FMT_YUV420P;
  const context = canvas.getContext('2d');

  try {
    signal?.throwIfAborted();
    const [, encoder, frame, packet] = await engine.ff_init_encoder('libvpx-vp9', {
      time_base: timeBase,
      ctx: { width, height, pix_fmt: yuv, bit_rate: 0, framerate_num: fps, framerate_den: 1, gop_size: fps * 2 },
      options: { crf: String(crf), deadline: 'realtime', 'cpu-used': crf === 26 ? '8' : '6', 'lag-in-frames': '0' },
    });
    const [, source, sink] = await engine.ff_init_filter_graph('scale=out_color_matrix=bt709,format=yuv420p',
      { type: engine.AVMEDIA_TYPE_VIDEO, width, height, pix_fmt: rgba, time_base: timeBase },
      { type: engine.AVMEDIA_TYPE_VIDEO, width, height, pix_fmt: yuv, time_base: timeBase });
    const { EncodedPacket, EncodedVideoPacketSource } = await import('mediabunny');
    const videoSource = new EncodedVideoPacketSource('vp9');
    return await writeMuxedVideo('webm', async (output) => {
      output.addVideoTrack(videoSource, { frameRate: fps });
      await output.start();
      let metadata = { decoderConfig: { codec: 'vp09.00.10.08', codedWidth: width, codedHeight: height } };
      let sceneFrame;
      for (let index = 0; index < frameCount; index += 1) {
        signal?.throwIfAborted();
        if (!index || needsFrame(index)) {
          if (sceneFrame) await engine.av_frame_free_js(sceneFrame);
          [sceneFrame] = await prepareFrame(async () => {
            await draw.prepare?.(index / fps);
            draw(index / fps);
            const { data } = context.getImageData(0, 0, width, height);
            return engine.ff_filter_multi(source, sink, frame, [{
              data: new Uint8Array(data.buffer), libavjsTransfer: [data.buffer],
              layout: [{ offset: 0, stride: width * 4 }], format: rgba, width, height,
              pts: index, time_base_num: 1, time_base_den: fps,
            }], { copyoutFrame: 'ptr' });
          });
          if (!sceneFrame) throw new Error('A VP9 képkocka előkészítése sikertelen.');
        }
        await engine.AVFrame_pts_s(sceneFrame, index);
        // LibAV.js consumes frame pointers passed to the encoder.
        const encodingFrame = await engine.av_frame_clone(sceneFrame);
        if (!encodingFrame) throw new Error('A VP9 képkocka másolása sikertelen.');
        const packets = await engine.ff_encode_multi(encoder, frame, packet, [encodingFrame], index === frameCount - 1);
        for (const encoded of packets) {
          const timestamp = (encoded.pts >>> 0) + (encoded.ptshi ?? 0) * 2 ** 32;
          const type = encoded.flags & engine.AV_PKT_FLAG_KEY ? 'key' : 'delta';
          await videoSource.add(new EncodedPacket(encoded.data, type, timestamp / fps, (encoded.duration || 1) / fps), metadata);
          metadata = undefined;
        }
        if (index % 3 === 0 || index === frameCount - 1) {
          report({ progress: 7 + ((index + 1) / frameCount) * 90, phase: 'WebM kódolása', prepared: index + 1, encoded: index + 1 });
        }
      }
      videoSource.close();
    });
  } finally {
    engine.terminate();
  }
}
