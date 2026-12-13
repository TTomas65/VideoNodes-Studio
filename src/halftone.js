import { seededRandom } from './background-random.js';
import { localizedError } from './i18n.js';
import { halftoneFragment } from './halftone-shader.js';
import { halftoneGradientStops, halftoneGrids, halftoneMaxRipples, halftoneModes, halftoneRippleLifetime, halftoneShapes } from './halftone-settings.js';

const referenceHeight = 720;
const vertices = new Float32Array([-1, -1, 3, -1, -1, 3]);
const modes = Object.keys(halftoneModes);
const shapes = Object.keys(halftoneShapes);
const grids = Object.keys(halftoneGrids);
const gradientModes = { off: 0, horizontal: 1, vertical: 2, field: 3 };
const palettes = new WeakMap();
let surface;

const rgb = (hex) => {
  const bits = Number.parseInt(hex.slice(1), 16);
  return [(bits >>> 16) / 255, ((bits >>> 8) & 255) / 255, (bits & 255) / 255];
};

function palette(settings) {
  const cached = palettes.get(settings);
  if (cached) return cached;
  const { invert, colorA, colorB, dividerColor } = settings;
  const stops = halftoneGradientStops(settings).slice().sort((a, b) => a.at - b.at);
  const ramp = new Float32Array(8 * 4);
  stops.forEach(({ color, at }, index) => ramp.set([...rgb(color), at / 100], index * 4));
  const value = { light: rgb(invert ? colorB : colorA), dark: rgb(invert ? colorA : colorB), divider: rgb(dividerColor), ramp, count: stops.length };
  palettes.set(settings, value);
  return value;
}

function createSurface(kind) {
  const canvas = document.createElement('canvas');
  const options = { alpha: false, antialias: false, depth: false, stencil: false };
  const gl = canvas.getContext(kind, options) ?? (kind === 'webgl' ? canvas.getContext('experimental-webgl', options) : null);
  if (!gl) return null;
  const webgl2 = kind === 'webgl2';
  const vertex = webgl2 ?
    '#version 300 es\nin vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }' :
    'attribute vec2 aPos; void main() { gl_Position = vec4(aPos, 0.0, 1.0); }';
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, halftoneFragment(webgl2)]]) {
    const stage = gl.createShader(type);
    gl.shaderSource(stage, source);
    gl.compileShader(stage);
    gl.attachShader(program, stage);
    gl.deleteShader(stage);
  }
  gl.bindAttribLocation(program, 0, 'aPos');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  const locations = new Map();
  const uniform = (name) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name);
  };
  const positions = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positions);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { surface = undefined; }, { once: true });
  return { canvas, gl, program, positions, uniform, ripples: new Float32Array(halftoneMaxRipples * 3) };
}

function pointerPosition(mode, time, pointer) {
  if (mode === 'preview') return pointer;
  if (mode === 'center') return { x: 0.5, y: 0.5 };
  if (mode === 'orbit') return { x: 0.5 + 0.34 * Math.cos(time * 0.8), y: 0.5 + 0.32 * Math.sin(time * 0.8) };
  return null;
}

function fillRipples(target, settings, time, interaction, width, height) {
  const waves = [];
  if (settings.autoRipples) {
    const index = Math.floor(time / settings.rippleInterval);
    for (let i = index; i >= 0 && waves.length < halftoneMaxRipples; i -= 1) {
      const age = time - i * settings.rippleInterval;
      if (age >= halftoneRippleLifetime) break;
      const random = seededRandom(i + 1);
      waves.push({ x: 0.08 + random() * 0.84, y: 0.08 + random() * 0.84, age });
    }
    waves.reverse();
  }
  if (settings.ripples && interaction) {
    for (const wave of interaction.waves) {
      const age = interaction.now - wave.start;
      if (age >= 0 && age < halftoneRippleLifetime) waves.push({ ...wave, age });
    }
  }
  const active = waves.slice(-halftoneMaxRipples);
  active.forEach(({ x, y, age }, index) => target.set([x * width, y * height, age], index * 3));
  return active.length;
}

export function paintHalftone(ctx, width, height, settings, seconds, interaction) {
  if (surface === undefined) surface = createSurface('webgl2') ?? createSurface('webgl');
  if (!surface || surface.gl.isContextLost()) throw localizedError('Az animált halftone formák rajzolásához WebGL szükséges.');
  const { canvas, gl, program, positions, uniform, ripples } = surface;
  const w = Math.max(1, Math.round(width * settings.quality));
  const h = Math.max(1, Math.round(height * settings.quality));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) {
    throw localizedError('A halftone háttérhez csökkentsd a belső rajzolási felbontást.');
  }
  const scale = Math.min(w, h) / referenceHeight;
  const frameScale = Math.min(width, height) / referenceHeight;
  const frameWidth = width / frameScale;
  const frameHeight = height / frameScale;
  const time = seconds * settings.speed;
  const pointer = pointerPosition(settings.pointerMode, time, interaction?.pointer);
  const colors = palette(settings);

  gl.viewport(0, 0, w, h);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, positions);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.uniform2f(uniform('uRes'), w, h);
  gl.uniform2f(uniform('uFrame'), frameWidth, frameHeight);
  gl.uniform2f(uniform('uPan'), settings.panX, settings.panY);
  gl.uniform2f(uniform('uMouse'), pointer ? pointer.x * frameWidth : -1e5, pointer ? pointer.y * frameHeight : -1e5);
  gl.uniform3fv(uniform('uColorA'), colors.light);
  gl.uniform3fv(uniform('uColorB'), colors.dark);
  gl.uniform3fv(uniform('uDividerColor'), colors.divider);
  gl.uniform4fv(uniform('uStops[0]'), colors.ramp);
  gl.uniform1i(uniform('uRippleCount'), fillRipples(ripples, settings, seconds, interaction, frameWidth, frameHeight));
  gl.uniform3fv(uniform('uRipples[0]'), ripples);
  for (const [key, value] of Object.entries({
    uMode: modes.indexOf(settings.mode), uShape: shapes.indexOf(settings.shape), uGrid: grids.indexOf(settings.grid),
    uInvertSize: Number(settings.invertSize), uSplit: Number(settings.split), uRainbow: Number(settings.rainbow),
    uGradMode: gradientModes[settings.gradMode], uStopCount: colors.count,
  })) gl.uniform1i(uniform(key), value);
  for (const [key, value] of Object.entries({
    uScale: scale, uTime: time, uCell: settings.cellSize, uMinSize: settings.minSize, uMaxSize: settings.maxSize,
    uContrast: settings.contrast, uFreq: settings.freq, uWaveAmp: settings.waveAmp, uWaveFreq: settings.waveFreq,
    uWaveAngle: settings.waveAngle, uWaveSpeed: settings.waveSpeed, uZoomPulse: settings.zoomPulse, uRotation: settings.rotation,
    uRotSpeed: settings.rotSpeed, uRotByField: settings.rotByField, uTwist: settings.twist, uWarp: settings.warp,
    uMouseStrength: settings.mouseStrength, uMouseRadius: settings.mouseRadius, uSplitAngle: settings.splitAngle + settings.splitSway * Math.sin(time * 0.4),
    uSplitPos: settings.splitPos, uFalloff: settings.falloff, uDivider: settings.divider, uGradMix: settings.gradMix, uGradOffset: time * settings.gradSpeed % 2,
  })) gl.uniform1f(uniform(key), value);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.drawImage(canvas, 0, 0, width, height);
}
