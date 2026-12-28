// Image generation with the built-in image tool of the Codex program on this computer.
import { requestCliImage } from './ai-cli';
import { encodeImage, validateAiImageRequest } from './ai-image-transport';
import { localizedError } from './i18n';

export async function requestCliImages({ provider, model, effort, prompt, aspectRatio, format, references, context, web, signal }) {
  const description = validateAiImageRequest(prompt, aspectRatio, format, references);
  const timeout = AbortSignal.timeout(300000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const { images } = await requestCliImage(provider, {
      model, effort, references, web,
      system: 'You create images for a video editor. Use only your image generation tool, then answer with one short line.',
      prompt: [
        'Generate exactly one image with your image generation tool.',
        `Requested aspect ratio: ${aspectRatio}.`,
        references.length ? 'Use the attached images as visual references.' : '',
        `Image description:\n${description}`,
        context,
      ].filter(Boolean).join('\n\n'),
    }, requestSignal);
    const encoded = [];
    for (const bytes of images) {
      const image = await encodeImage(`data:image/png;base64,${bytes}`, format, aspectRatio, requestSignal);
      if (image) encoded.push(image);
    }
    if (!encoded.length) throw localizedError('A generált képet a böngésző nem tudta feldolgozni.');
    return encoded;
  } catch (issue) {
    if (timeout.aborted && !signal?.aborted) throw localizedError('A képgenerálás túllépte a várakozási időt.');
    throw issue;
  }
}
