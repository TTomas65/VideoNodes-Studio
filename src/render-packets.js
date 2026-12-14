import { ALL_FORMATS, BlobSource, EncodedAudioPacketSource, EncodedPacketSink, EncodedVideoPacketSource, Input } from 'mediabunny';
import { writeMuxedVideo } from './render-output';

const openInput = (blob) => new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });

async function copyPackets(track, source, offset = 0, onPacket) {
  const decoderConfig = await track.getDecoderConfig();
  const first = await track.getFirstTimestamp();
  let metadata = { decoderConfig };
  for await (const packet of new EncodedPacketSink(track).packets()) {
    const timestamp = Math.max(0, packet.timestamp - first) + offset;
    await source.add(packet.clone({ timestamp }), metadata);
    onPacket?.(timestamp);
    metadata = undefined;
  }
}

export async function appendAvcSegment(source, segment, offset) {
  const input = openInput(segment);
  try { await copyPackets(await input.getPrimaryVideoTrack(), source, offset); }
  finally { input.dispose(); }
}

export async function joinSoundtrack(picture, soundtrack, settings, report) {
  const videoInput = openInput(picture);
  const audioInput = openInput(soundtrack);
  try {
    const [video, audio] = await Promise.all([videoInput.getPrimaryVideoTrack(), audioInput.getPrimaryAudioTrack()]);
    const [videoCodec, audioCodec] = await Promise.all([video.getCodec(), audio.getCodec()]);
    const videoSource = new EncodedVideoPacketSource(videoCodec);
    const audioSource = new EncodedAudioPacketSource(audioCodec);
    return await writeMuxedVideo(settings.format, async (output) => {
      output.addVideoTrack(videoSource, { frameRate: settings.fps });
      output.addAudioTrack(audioSource);
      await output.start();
      const tracks = [
        copyPackets(video, videoSource, 0, report).then(() => videoSource.close()),
        copyPackets(audio, audioSource).then(() => audioSource.close()),
      ];
      try { await Promise.all(tracks); }
      catch (issue) {
        await output.cancel().catch(() => {});
        await Promise.allSettled(tracks);
        throw issue;
      }
    });
  } finally {
    videoInput.dispose();
    audioInput.dispose();
  }
}
