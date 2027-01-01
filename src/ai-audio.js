// Music and speech made by the audio models of OpenRouter. Sound effects need none of this: the
// AI Three.js card synthesises those from code, which every model can write.
import { fetchAi } from './ai-t3';
import { localizedError } from './i18n';

const api = 'https://openrouter.ai/api/v1';

const refused = (status) => localizedError('Az OpenRouter nem tudta teljesíteni a kérést ({0}).', status);

/** The public catalogue of the models that can make music or speak. */
export async function listAudioModels() {
  const [audio, speech] = await Promise.all([`${api}/models?output_modalities=audio`, `${api}/audio/speech/models`]
    .map(async (address) => {
      const response = await fetchAi(address);
      if (!response.ok) throw localizedError('Az OpenRouter modelllistáját nem sikerült beolvasni.');
      const { data } = await response.json();
      return Array.isArray(data) ? data : [];
    }));
  const accepted = (model) => {
    const output = model.output_modalities?.find((item) => item?.type === 'speech');
    return output?.supported_parameters ?? {};
  };
  return {
    // Of the models that answer in sound, the Lyria ones write music.
    music: audio.filter(({ id }) => id?.includes('lyria')).map(({ id, name }) => ({ id, name: name || id })),
    speech: speech.filter(({ id }) => id).map((model) => ({ id: model.id, name: model.name || model.id,
      voices: accepted(model).voice?.values ?? [], formats: accepted(model).response_format?.values ?? [] })),
  };
}

const ascii = (bytes, at, text) => [...text].every((char, index) => bytes[at + index] === char.charCodeAt(0));

// What kind of sound file the bytes are; raw samples have no mark of their own.
function soundType(bytes) {
  if (ascii(bytes, 0, 'RIFF')) return 'audio/wav';
  if (ascii(bytes, 0, 'ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (ascii(bytes, 0, 'OggS')) return 'audio/ogg';
  if (ascii(bytes, 0, 'fLaC')) return 'audio/flac';
  if (ascii(bytes, 4, 'ftyp')) return 'audio/mp4';
  return null;
}

function wavFromSamples(bytes, rate, channels) {
  const header = new DataView(new ArrayBuffer(44));
  const word = (at, text) => { for (let i = 0; i < 4; i++) header.setUint8(at + i, text.charCodeAt(i)); };
  word(0, 'RIFF');
  header.setUint32(4, 36 + bytes.length, true);
  word(8, 'WAVE');
  word(12, 'fmt ');
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, channels, true);
  header.setUint32(24, rate, true);
  header.setUint32(28, rate * channels * 2, true);
  header.setUint16(32, channels * 2, true);
  header.setUint16(34, 16, true);
  word(36, 'data');
  header.setUint32(40, bytes.length, true);
  return new Blob([header.buffer, bytes], { type: 'audio/wav' });
}

// Bytes as a playable file: a known format as it is, raw 16 bit samples with a header added.
function soundBlob(bytes, rate, channels) {
  if (!bytes.length) throw localizedError('Az AI üres választ adott.');
  const type = soundType(bytes);
  return type ? new Blob([bytes], { type }) : wavFromSamples(bytes, rate, channels);
}

const decode = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

// Each piece of a streamed answer is usually encoded on its own; some split one encoding instead.
function decodePieces(pieces) {
  if (!pieces.every((piece) => piece.length % 4 === 0)) return decode(pieces.join(''));
  const parts = pieces.map(decode);
  const bytes = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.length; }
  return bytes;
}

export async function requestOpenRouterSpeech({ token, model, voice, formats = [], text, signal }) {
  const format = ['mp3', 'wav'].find((item) => formats.includes(item)) ?? (formats.length ? 'pcm' : 'mp3');
  const response = await fetchAi(`${api}/audio/speech`, {
    method: 'POST',
    signal,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input: text, response_format: format, ...(voice && { voice }) }),
  });
  if (!response.ok) throw refused(response.status);
  const type = response.headers.get('content-type') ?? '';
  const rate = Number(/rate=(\d+)/.exec(type)?.[1]) || 24000;
  const channels = Number(/channels=(\d+)/.exec(type)?.[1]) || 1;
  return soundBlob(new Uint8Array(await response.arrayBuffer()), rate, channels);
}

export async function requestOpenRouterMusic({ token, model, prompt, signal }) {
  const response = await fetchAi(`${api}/chat/completions`, {
    method: 'POST',
    signal,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: true, modalities: ['text', 'audio'], messages: [{ role: 'user', content: prompt }] }),
  });
  if (!response.ok) throw refused(response.status);
  const pieces = [];
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { done, value = '' } = await reader.read();
      buffer += value;
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        let data;
        try { data = JSON.parse(line.slice(5)); } catch { continue; }
        if (data.error) throw refused(data.error.code ?? data.error.message);
        const piece = data.choices?.[0]?.delta?.audio?.data ?? data.choices?.[0]?.message?.audio?.data;
        if (piece) pieces.push(piece);
      }
      if (done) break;
    }
  } else {
    const piece = (await response.json()).choices?.[0]?.message?.audio?.data;
    if (piece) pieces.push(piece);
  }
  if (!pieces.length) throw localizedError('A zenemodell nem küldött hangot.');
  // Lyria's own raw output is 48 kHz stereo.
  return soundBlob(decodePieces(pieces), 48000, 2);
}
