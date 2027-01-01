import { backgroundPattern } from './background-patterns';
import { activeBackgroundExtension } from './background-extension';
import { halftoneEngine } from './halftone-settings';
import { message } from './i18n';
import { getCompositorEngine } from './gpu-compositor';

export function supportsFloatTargets(gl, webgl2) {
  const extension = webgl2 ? gl.getExtension('EXT_color_buffer_float')
    : gl.getExtension('OES_texture_float') && gl.getExtension('WEBGL_color_buffer_float');
  return Boolean(extension && gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0);
}

function webglContext(kind, strict) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2;
  const options = { failIfMajorPerformanceCaveat: strict };
  return canvas.getContext(kind, options) ?? (kind === 'webgl' ? canvas.getContext('experimental-webgl', options) : null);
}

function probeWebGl(kind) {
  let gl;
  try {
    gl = webglContext(kind, true);
    const limited = !gl;
    gl ??= webglContext(kind, false);
    if (!gl || gl.isContextLost()) return { status: 'off' };
    gl.clearColor(1, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const pixel = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (pixel[0] !== 255 || gl.getError() !== gl.NO_ERROR) return { status: 'off' };
    return { status: limited ? 'limited' : 'on',
      detail: limited ? 'A böngésző teljesítménykorlátot jelez a WebGL-nél.' : undefined,
      floatTextures: supportsFloatTargets(gl, kind === 'webgl2') };
  } catch {
    return { status: 'off' };
  } finally {
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

export const supports = (probe) => probe?.status === 'on' || probe?.status === 'limited';

export function probeBrowser() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2;
  const video = document.createElement('video');
  const canvas2d = Boolean(canvas.getContext('2d'));
  let jpeg = false;
  try {
    jpeg = canvas2d && typeof canvas.toBlob === 'function' && canvas.toDataURL('image/jpeg').startsWith('data:image/jpeg');
  } catch {
    // Privacy settings can deny image readback while permitting a Canvas 2D context.
  }
  return {
    webgl: probeWebGl('webgl'),
    webgl2: probeWebGl('webgl2'),
    webgpu: { status: 'waiting' },
    canvas2d,
    jpeg,
    wasm: globalThis.WebAssembly?.validate(Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0)) === true,
    worker: typeof Worker === 'function',
    webCodecs: typeof VideoEncoder === 'function' && typeof VideoFrame === 'function',
    audioMix: typeof AudioContext === 'function',
    audioWaveform: typeof OfflineAudioContext === 'function',
    mp4: Boolean(video.canPlayType('video/mp4; codecs="avc1.42E028"')),
    webm: Boolean(video.canPlayType('video/webm; codecs="vp9"')),
  };
}

export async function probeWebGpu() {
  if (!globalThis.isSecureContext) return { status: 'off', detail: 'A WebGPU biztonságos környezetet igényel (HTTPS vagy localhost).' };
  if (!navigator.gpu) return { status: 'off', detail: 'A böngészőben a WebGPU API nem érhető el.' };
  const engine = await getCompositorEngine(true);
  if (!engine?.usable) return { status: 'off', detail: 'A WebGPU-eszközön a próbaművelet sikertelen.' };
  return { status: engine.fallback ? 'limited' : 'on', shaderF16: engine.shaderF16, detail: engine.fallback
    ? 'A WebGPU tartalék adapterrel fut.' : 'A WebGPU képkocka-összeállító készen áll.' };
}

export const vantaWebGl = (caps) => supports(caps.webgl2) ? caps.webgl2 : caps.webgl;
const unavailable = (title, ...args) => ({ blocking: true, notice: message(title, ...args) });
const canvasIssue = () => unavailable('A kártya képi megjelenítéséhez Canvas 2D szükséges.');

export function backgroundCapabilityIssue(data, caps) {
  if (data?.underlay) return backgroundCapabilityIssue(data.underlay, caps);
  if (!caps || data?.mode !== 'pattern') return null;
  const extension = activeBackgroundExtension(data);
  if (extension) {
    if (extension.definition.engine === halftoneEngine && !supports(vantaWebGl(caps))) {
      return unavailable('Az animált halftone formák rajzolásához WebGL szükséges.');
    }
    return null;
  }
  const pattern = backgroundPattern(data.pattern);
  if (pattern.family !== 'vanta' || pattern.id === 'vanta-topology') return null;
  const gl = vantaWebGl(caps);
  if (!supports(gl)) return unavailable('A(z) {0} effekt működéséhez WebGL szükséges.', message(pattern.label));
  if (pattern.id === 'vanta-birds' && !gl.floatTextures) {
    return { notice: message('A Madárraj GPU-s módjához lebegőpontos WebGL-textúrák szükségesek.') };
  }
  return gl.status === 'limited'
    ? { notice: message('A(z) {0} effekt WebGL-je korlátozott gyorsítással fut.', message(pattern.label)) }
    : null;
}

export function renderCapabilityIssue(settings, caps, audio = false) {
  if (!caps) return null;
  if (!caps.canvas2d) return canvasIssue();
  const native = settings?.encoder !== 'ffmpeg' && caps.webCodecs;
  if ((!native || audio) && !caps.wasm) return unavailable('A böngészőben a videókódoláshoz WebAssembly szükséges.');
  if (!caps.worker && ((!native && settings?.format === 'mp4') || audio)) {
    return unavailable('Az MP4 és a hangsáv kódolásához Worker támogatás szükséges.');
  }
  if (!native && settings?.format === 'mp4' && !caps.jpeg) return unavailable('Az MP4 rendereléséhez a böngészőnek JPEG képkockákat kell előállítania.');
  return null;
}

export function cardCapabilityIssue(type, data, caps, { videoFormat, renderAudio }) {
  if (!caps) return null;
  if (type === 'render') return renderCapabilityIssue(data, caps, renderAudio);
  if (type === 'audio' || type === 'sfx') {
    return !caps.audioWaveform || !caps.audioMix
      ? { notice: message('A teljes hangszerkesztéshez Web Audio szükséges. A hullámforma vagy a szintmérő korlátozott lehet.') }
      : null;
  }
  if (!caps.canvas2d) return canvasIssue();
  if (type === 'threejs' && (typeof OffscreenCanvas === 'undefined' || !supports(vantaWebGl(caps)))) return unavailable('Az AI Three.js kártyához WebGL és friss Chrome, Edge vagy Firefox szükséges.');
  if (type === 'manim' && !navigator.gpu) return unavailable('A ManimGX megjelenítéséhez WebGPU szükséges. Használj friss Chrome vagy Edge böngészőt.');
  if ((type === 'text3d' || type === 'ribbonText') && !supports(vantaWebGl(caps))) return unavailable('A valós idejű 3D szöveghez WebGL szükséges.');
  if (type === 'background') return backgroundCapabilityIssue(data, caps);
  if (type === 'video' && videoFormat && !caps[videoFormat]) {
    return { notice: message('A böngésző nem jelzi a(z) {0} kimenet lejátszásának támogatását.', videoFormat === 'mp4' ? 'MP4 / H.264' : 'WebM / VP9') };
  }
  return null;
}
