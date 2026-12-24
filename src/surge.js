import { seededRandom } from './background-random.js';
import { surgeFragment, surgeVertex } from './surge-shaders.js';
import { surgeColors } from './surge-settings';
import { autoSurgePointer, manualSurgePointer } from './surge-pointer';

const cameras = {
  crest: { yaw: -.12, tilt: .06, roll: -.06, y: -.22, zoom: 1.16 },
  drift: { yaw: .63, tilt: .16, roll: .12, y: -.19, zoom: 1.08 },
  macro: { yaw: -.25, tilt: -.04, roll: .22, y: -.44, zoom: 1.74 },
  wide: { yaw: -.31, tilt: .27, roll: 0, y: -.12, zoom: .76 },
  overhead: { yaw: .22, tilt: 1.08, roll: -.17, y: -.16, zoom: .98 },
};
const tau = 2 * Math.PI;
const radians = Math.PI / 180;
const maxCount = 640000;
let grains, gpu;
let native, loadingNative;

export function loadSurge() {
  if (!globalThis.isSecureContext || !globalThis.navigator?.gpu) return Promise.resolve(null);
  loadingNative ??= import('./surge-webgpu').then(({ makeSurgeWebGpuRenderer }) => makeSurgeWebGpuRenderer())
    .then(renderer => { native = renderer; return renderer; }).catch(() => null);
  return loadingNative;
}

const rgb = (hex) => {
  const c = parseInt(hex.slice(1), 16);
  return [(c >>> 16) / 255, ((c >>> 8) & 255) / 255, (c & 255) / 255];
};
const clamp = (x) => Math.min(1, Math.max(0, x));
const rotate = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

function frameState(w, h, settings, elapsed, interaction) {
  const camera = cameras[settings.camera];
  const time = settings.phase + elapsed * settings.speed;
  const yaw = camera.yaw + settings.yaw * radians + .081 * Math.sin(.40 * time);
  const tilt = camera.tilt + .034 * Math.sin(.53 * time);
  const roll = camera.roll + settings.roll * radians;
  const angle = settings.direction * radians;
  const active = manualSurgePointer(settings, interaction) ?? autoSurgePointer(settings, elapsed);
  const pointer = active ? [active.x, active.y, settings.pointerRadius * .20, active.force] : [0, 0, 1, 0];
  return { settings, time, yaw, tilt, roll, y: camera.y, zoom: camera.zoom * settings.size, w, h, pointer,
    aspect: w / h, light: [.87 * Math.cos(angle), .87 * Math.sin(angle), -.493],
    dark: rgb(settings.shade), body: rgb(settings.body), rim: rgb(settings.rim) };
}

function makePointSurface() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, stencil: false });
  if (!gl) return null;
  let uniforms;
  function initialize() {
    const sources = [[gl.VERTEX_SHADER, surgeVertex], [gl.FRAGMENT_SHADER, surgeFragment]];
    const shaders = sources.map(([type, text]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      return shader;
    });
    const program = gl.createProgram();
    for (const shader of shaders) {
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, grains, gl.STATIC_DRAW);
    const attribute = gl.getAttribLocation(program, 'grain');
    gl.vertexAttribPointer(attribute, 4, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(attribute);
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return Object.fromEntries(['clock', 'view', 'frame', 'lighting', 'pan', 'pointer', 'light', 'dark', 'body', 'rim']
      .map(name => [name, gl.getUniformLocation(program, name)]));
  }
  uniforms = initialize();
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); uniforms = null; });
  canvas.addEventListener('webglcontextrestored', () => { uniforms = initialize(); });
  return (ctx, { w, h, aspect, settings: s, time, yaw, tilt, roll, y, zoom, light, dark, body, rim, pointer }) => {
    if (!uniforms || gl.isContextLost()) return false;
    const scale = Math.min(1, Math.sqrt(2300000 / (w * h)), 4096 / Math.max(w, h));
    const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) return false;
    const count = Math.max(1, Math.round(s.count * Math.min(1, (height / 500) ** 1.45)));
    const size = Math.max(1.05, height * .00405 * s.grain * Math.sqrt(360000 / count));
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform4f(uniforms.clock, time, s.amplitude, s.curl, s.spray);
    gl.uniform4f(uniforms.view, yaw, tilt, roll, zoom);
    gl.uniform4f(uniforms.frame, aspect, y, size, s.focus);
    gl.uniform4f(uniforms.lighting, s.light, s.shadow, s.glints, s.streak);
    gl.uniform2f(uniforms.pan, s.panX / 100, s.panY / 100);
    gl.uniform4fv(uniforms.pointer, pointer);
    gl.uniform3fv(uniforms.light, light);
    gl.uniform3fv(uniforms.dark, dark);
    gl.uniform3fv(uniforms.body, body);
    gl.uniform3fv(uniforms.rim, rim);
    gl.drawArrays(gl.POINTS, 0, count);
    ctx.drawImage(canvas, 0, 0, w, h);
    return true;
  };
}

function paintFallback(ctx, frame) {
  const { w, h, time, settings: s, yaw, tilt, roll, y: offsetY, zoom, light, body, dark, rim, pointer } = frame;
  const count = Math.round(s.count * .024);
  const points = [];
  for (let i = 0; i < count * 4; i += 4) {
    const u = grains[i], v = grains[i + 1], depth = grains[i + 2], rough = grains[i + 3];
    let z = -3.3 + 5.95 * v;
    const peakX = .94 - .32 * z + .28 * Math.sin(1.3 * z - .74 * time) + .11 * Math.cos(1.1 * time + .52 * z);
    const spray = rough >= .972;
    let x = spray ? peakX + .4 - .51 * depth : -4.3 + 8.8 * u + .047 * Math.sin(time * 1.5 + 2.5 * z + 17 * depth);
    const d = x - peakX;
    const width = d < 0 ? 2.48 : .96;
    const crest = Math.exp(-width * d * d);
    const peak = s.amplitude * (1.66 + .32 * Math.sin(.91 * z + .87 * time) + .19 * Math.cos(2.3 * z - .66 * time));
    const fold = 2.4 * x + 1.72 * z + .91 * time;
    const core = spray ? 0 : depth ** 3.8;
    let y = peak * crest + .27 * Math.sin(fold) + .09 * Math.sin(5.4 * x - 4.7 * z - 1.1 * time) - .68 - core * (.40 + 1.55 * crest);
    x += .21 * core * crest - s.curl * .52 * crest ** 3.2;
    const fraction = u + time * .62 + depth * .23;
    const age = fraction - Math.floor(fraction);
    if (spray) {
      x -= age * (.38 + 2.35 * depth) * s.spray;
      y += s.spray * (1.55 * Math.sin(age * 2.7) * (.3 + .7 * depth) + .37 * age);
    }
    [x, z] = rotate(x, z, yaw);
    [y, z] = rotate(y, z, tilt);
    [x, y] = rotate(x, y, roll);
    const scale = .39 * h * zoom * 4.7 / Math.max(1.4, 4.7 - z);
    let px = w * (.5 - s.panX / 200) + x * scale;
    let py = h * (.5 - offsetY / 2 + s.panY / 200) - y * scale;
    if (pointer[3] > 0) {
      const dx = (px - w * (.5 + pointer[0] / 2)) * 2 / h;
      const dy = (h * (.5 - pointer[1] / 2) - py) * 2 / h;
      const r = Math.hypot(dx, dy), weight = clamp(1 - r / pointer[2]);
      const push = h * .085 * pointer[3] * weight * weight;
      px += push * (dx - dy * .6) / Math.max(r, .01);
      py -= push * ((dy + dx * .6) / Math.max(r, .01) + .22);
    }
    if (px < -8 || px > w + 8 || py < -8 || py > h + 8) continue;
    const slope = -2 * width * d * crest * peak + .59 * Math.cos(fold);
    const sun = Math.max(0, (-slope * light[0] + light[1]) / Math.hypot(slope, 1));
    const exposure = clamp((.21 + .75 * sun ** .66) * (1 - s.shadow * clamp(crest * Math.max(0, slope * .74)) * .88) * (1 - .17 * core));
    const edge = sun ** 2.4 * clamp((crest - .48) * 2.0) * (1 - .54 * depth);
    const glintPhase = u * 39 + depth * 71;
    const glint = s.glints * (glintPhase - Math.floor(glintPhase)) ** 22 * (.08 + .27 * sun);
    const rgb = dark.map((base, k) => Math.round(255 * clamp(s.light * (.80 + rough * .31) *
      ((spray ? rim[k] * (.6 + .4 * depth) : (base + (body[k] - base) * exposure) * (1 - edge) + rim[k] * edge) + rim[k] * glint))));
    const r = Math.max(.7, h * .0067 * s.grain * zoom * (.52 + rough * .53) * Math.sqrt(8640 / count)
      * (1 + s.focus * Math.min(1, Math.abs(z - .6) * .46)));
    const alpha = spray ? s.spray * Math.sin(age * Math.PI) * .52 : 1;
    points.push({ px, py, z, r, rgb, alpha, elongation: 1 + s.streak * (spray ? .72 : .17) });
  }
  points.sort((a, b) => a.z - b.z);
  for (const point of points) {
    ctx.globalAlpha = point.alpha;
    ctx.fillStyle = `rgb(${point.rgb.join(',')})`;
    ctx.beginPath();
    ctx.ellipse(point.px, point.py, point.r * point.elongation, point.r, -.38, 0, tau);
    ctx.fill();
  }
}

export function paintSurge(ctx, w, h, options, elapsed, interaction) {
  if (w < 1 || h < 1) return;
  const settings = surgeColors(options);
  if (!loadingNative) void loadSurge();
  if (native?.paint(ctx, w, h, settings, elapsed, interaction)) return;
  if (!grains) {
    const random = seededRandom(916257);
    grains = Float32Array.from({ length: maxCount * 4 }, random);
  }
  if (gpu === undefined) {
    try { gpu = makePointSurface(); } catch { gpu = null; }
  }
  const frame = frameState(w, h, settings, elapsed, interaction);
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const glow = ctx.createRadialGradient(w * .32, h * .32, 0, w * .32, h * .32, Math.max(w, h) * .8);
  const ambient = `rgb(${rgb(settings.background)
    .map((channel, i) => Math.round(255 * clamp(channel * 1.16 + frame.body[i] * .26))).join(',')})`;
  glow.addColorStop(0, ambient);
  glow.addColorStop(1, settings.background);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  if (!gpu?.(ctx, frame)) paintFallback(ctx, frame);
  ctx.restore();
}
