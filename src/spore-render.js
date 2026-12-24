import { seededRandom } from './background-random.js';
import { sporeFragment, sporeVertex } from './spore-shaders.js';

const tau = 2 * Math.PI;
const radians = Math.PI / 180;
const maximumGrains = 150_000;
const maximumSoftwareGrains = 8_000;
const modes = { flow: 0, pulse: 1, vortex: 2, bud: 3 };
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (lo, hi, x) => {
  const u = clamp((x - lo) / (hi - lo));
  return u * u * (3 - 2 * u);
};
const rotate = (x, y, angle) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];

function randomBuffer(count, seed) {
  const random = seededRandom(seed);
  return Float32Array.from({ length: count * 4 }, random);
}

function rgb(hex) {
  const color = parseInt(hex.slice(1), 16);
  return [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255];
}

function prepareFrame(settings, width, height, elapsed) {
  const time = settings.phase + (settings.animated ? Math.max(0, elapsed) * settings.speed : 0);
  const motion = modes[settings.motion];
  const sheet = settings.shape === 'sheet';
  const angle = settings.lightAngle * radians;
  const light = [Math.cos(angle) * .81, Math.sin(angle) * .81, .5864];
  const drift = settings.drift * (sheet ? .45 : 1);
  const yaw = settings.orbit * radians + Math.sin(time * .36) * drift;
  const tilt = settings.elevation * radians + Math.cos(time * .51) * drift * .2;
  const roll = settings.roll * radians;
  return { settings, time, motion, sheet, light, yaw, tilt, roll, width, height, aspect: width / height,
    phase: tau * ((Math.round(settings.seed) * .61803398875) % 1),
    zoom: settings.size / 100, centerX: settings.centerX / 100, centerY: settings.centerY / 100,
    dark: rgb(settings.colors[1]), crust: rgb(settings.colors[2]), rim: rgb(settings.colors[3]),
  };
}

const grainPixels = ({ height, settings }, count) => height * .0068 * settings.grain * Math.sqrt(55_000 / count);

function paintAir(ctx, frame, dust) {
  const { width, height, light, time, settings, centerX, centerY, phase } = frame;
  const { colors, beam, beamWidth } = settings;
  ctx.fillStyle = colors[0];
  ctx.fillRect(0, 0, width, height);

  const span = Math.hypot(width, height);
  const originX = centerX * width + light[0] * height * .31;
  const originY = centerY * height - light[1] * height * .31;
  if (beam > 0) {
    ctx.save();
    ctx.translate(originX, originY);
    ctx.rotate(Math.atan2(-light[1], light[0]));
    const spread = height * .43 * beamWidth;
    const glow = ctx.createLinearGradient(0, -spread, 0, spread);
    glow.addColorStop(0, colors[3] + '00');
    glow.addColorStop(.31, colors[3] + '18');
    glow.addColorStop(.51, colors[3] + '34');
    glow.addColorStop(.75, colors[3] + '10');
    glow.addColorStop(1, colors[3] + '00');
    ctx.globalAlpha *= Math.min(1, beam * .66);
    ctx.fillStyle = glow;
    ctx.fillRect(-span, -spread, span * 2, spread * 2);
    ctx.restore();

    ctx.save();
    const ambient = ctx.createRadialGradient(originX, originY, 0, originX, originY, height * .9);
    ambient.addColorStop(0, colors[3] + '4a');
    ambient.addColorStop(.37, colors[3] + '19');
    ambient.addColorStop(1, colors[3] + '00');
    ctx.globalAlpha *= Math.min(1, beam);
    ctx.fillStyle = ambient;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  ctx.save();
  const opacity = ctx.globalAlpha;
  ctx.fillStyle = colors[3];
  const count = Math.min(dust.length / 4, Math.round(220 * settings.dust));
  for (let i = 0; i < count * 4; i += 4) {
    const z = dust[i + 2];
    const x = width * (dust[i] + .049 * Math.sin(time * .16 + z * tau + phase));
    const y = height * (dust[i + 1] + .052 * Math.cos(time * .12 + dust[i + 3] * tau));
    const distance = Math.abs((x - originX) * light[1] + (y - originY) * light[0]);
    const illuminated = clamp(1 - distance / (height * beamWidth * .42));
    const size = height * (.00085 + .006 * z ** 5);
    ctx.globalAlpha = opacity * (.040 + illuminated * beam * .30) * (1.0 - z * .59);
    if (size < .8) ctx.fillRect(x, y, size * 2, size * 2);
    else {
      ctx.beginPath();
      ctx.arc(x, y, size, 0, tau);
      ctx.fill();
    }
  }
  ctx.restore();
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function createProgram(gl, grains) {
  const shaders = [compile(gl, gl.VERTEX_SHADER, sporeVertex), compile(gl, gl.FRAGMENT_SHADER, sporeFragment)];
  const program = shaders.every(Boolean) ? gl.createProgram() : null;
  if (program) {
    for (const shader of shaders) gl.attachShader(program, shader);
    gl.linkProgram(program);
  }
  for (const shader of shaders) if (shader) gl.deleteShader(shader);
  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (program) gl.deleteProgram(program);
    return null;
  }
  const particles = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, particles);
  gl.bufferData(gl.ARRAY_BUFFER, grains, gl.STATIC_DRAW);
  const location = gl.getAttribLocation(program, 'aGrain');
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);
  gl.clearColor(0, 0, 0, 0);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const names = ['Clock', 'Shape', 'Motion', 'View', 'Style', 'Center', 'LightDirection', 'Dark', 'Crust', 'Rim', 'Lighting'];
  return Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, 'u' + name)]));
}

function webglPainter(grains) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, stencil: false, premultipliedAlpha: true });
  if (!gl) return null;
  let uniform = createProgram(gl, grains);
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); uniform = null; });
  canvas.addEventListener('webglcontextrestored', () => { uniform = createProgram(gl, grains); });

  return (ctx, frame) => {
    if (!uniform || gl.isContextLost()) return false;
    const { width, height, aspect, settings } = frame;
    const scale = Math.min(1, Math.sqrt(3_200_000 / (width * height)), 4096 / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) return false;
    // Scale down the draw count for gallery thumbnails without changing
    // apparent density. Each prefix of the point buffer samples the whole form.
    const detail = Math.min(1, h / 420);
    const count = Math.max(1, Math.round(settings.count * detail));
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform4f(uniform.Clock, frame.time, frame.phase, frame.sheet ? 1 : 0, frame.motion);
    gl.uniform4f(uniform.Shape, settings.amplitude, settings.frequency, settings.thickness, aspect);
    gl.uniform4f(uniform.Motion, settings.flow, settings.turbulence, settings.twist, settings.pulse);
    gl.uniform4f(uniform.View, frame.yaw, frame.tilt, frame.roll, frame.zoom);
    gl.uniform4f(uniform.Style, grainPixels(frame, count) * scale, settings.release, settings.crust, settings.angle * radians);
    gl.uniform2f(uniform.Center, frame.centerX * 2 - 1, 1 - frame.centerY * 2);
    gl.uniform3fv(uniform.LightDirection, frame.light);
    gl.uniform3fv(uniform.Dark, frame.dark);
    gl.uniform3fv(uniform.Crust, frame.crust);
    gl.uniform3fv(uniform.Rim, frame.rim);
    gl.uniform3f(uniform.Lighting, settings.light, settings.gloss, settings.scatter);
    gl.drawArrays(gl.POINTS, 0, count);
    ctx.drawImage(canvas, 0, 0, width, height);
    return true;
  };
}

function softwarePoints(frame, grains, count) {
  // Use the same wave phases on a smaller point set when WebGL 2 is absent.
  const { settings: s, width, height, aspect, time, phase, motion, sheet, light } = frame;
  const f = s.frequency, heading = s.angle * radians;
  const travel = time * s.flow, beat = .5 + .5 * Math.sin(time * 1.52 + phase);
  const twist = s.twist * (motion === 2 ? 1.8 : 1);
  const pulse = s.pulse * (motion === 1 ? 1.65 : .55);
  const size = grainPixels(frame, count) * frame.zoom * .79;
  const particles = [];
  function project(x, y, z) {
    [x, z] = rotate(x, z, frame.yaw);
    [y, z] = rotate(y, z, frame.tilt);
    [x, y] = rotate(x, y, frame.roll);
    return [x, y, z];
  }

  for (let i = 0; i < count * 4; i += 4) {
    const u = grains[i], v = grains[i + 1], depth = grains[i + 2], rough = grains[i + 3];
    const layer = depth ** 1.45;
    const bud = motion === 3 ? beat : 0;
    const lift = (s.release > 0 ? smooth(1 - Math.max(.001, s.release * .53), 1, rough) : 0)
      * Math.max(0, Math.sin(time * (motion === 3 ? 1.83 : 1.35) + rough * tau + phase)) ** 5;
    let p, normal, patch;
    if (sheet) {
      const x = (2 * u - 1) * Math.max(1.7, 1.46 * aspect), z = (2 * v - 1) * 2.22;
      const [u0, v0] = rotate(x, z, heading);
      const a = f * (2.15 * v0 + .7 * u0) - travel * 1.55 + phase + twist * .55 * Math.sin(f * 1.25 * u0 + travel * .71 + phase);
      const b = f * (1.85 * u0 - 1.13 * v0) + travel * .85 - .7 * phase;
      const c = f * (4.15 * v0 + 2.07 * u0) - travel * 2.15;
      const crest = Math.sin(a);
      const wave = crest * .56 + Math.sin(b) * .28 + Math.sin(c) * (.05 + .10 * s.turbulence) + Math.max(0, crest) ** 6 * bud * .32;
      const amp = s.amplitude * (1 + pulse * .46 * Math.sin(time * 1.52 + u0 * .8));
      const y = amp * wave - layer * .44 * s.thickness;
      const [dx, dz] = rotate(.061 * Math.sin(b) * twist, .18 * Math.cos(a) * s.amplitude, -heading);
      p = [x + dx, y, z + dz];
      const slope = rotate(amp * f * (.392 * Math.cos(a) + .518 * Math.cos(b)), amp * f * (1.204 * Math.cos(a) - .316 * Math.cos(b)), -heading);
      const length = Math.hypot(...slope, 1);
      normal = [-slope[0] / length, 1 / length, -slope[1] / length];
      patch = .53 + .34 * Math.sin(a + .5 * Math.sin(b)) - .13 * Math.cos(c);
    } else {
      const y = v * 2 - 1, ring = Math.sqrt(Math.max(0, 1 - y * y));
      const x = ring * Math.cos(u * tau), z = ring * Math.sin(u * tau);
      const [u0, v0] = rotate(x, z, heading);
      const a = f * (4.4 * u0 + 3.2 * y - 2.9 * v0) - travel + phase;
      const b = f * (3.25 * v0 - 4.2 * y + 1.1 * u0) + travel * .88 - phase;
      const c = f * (8.1 * v0 + 4.5 * y - 3.7 * u0) + travel * 1.22;
      const lobe = Math.max(0, .35 * Math.cos(travel * .54 + phase) * x + .8 * y + .48 * Math.sin(travel * .54 + phase) * z) ** 9;
      const mound = .29 * Math.sin(a + .55 * Math.sin(b)) + .20 * Math.cos(b) + .108 * s.turbulence * Math.sin(c) + lobe * (.21 + .83 * bud ** 2);
      const radius = 1 + .64 * s.amplitude * mound + pulse * .11 * Math.sin(time * 1.52 + y * 2) - layer * .19 * s.thickness;
      const [nx, nz] = rotate(x, z, twist * (1.03 * y + .32 * Math.sin(travel + y * 2.6 + phase)));
      normal = [nx, y, nz];
      p = [nx * radius + .16 * s.amplitude * Math.cos(b),
        y * radius + .17 * s.amplitude * Math.cos(a * .81 + v0 * 2.3),
        nz * radius + .16 * s.amplitude * Math.sin(a)];
      patch = .51 + .25 * Math.sin(1.05 * a + .8 * Math.cos(c * .54)) + .18 * Math.cos(.83 * b + Math.sin(a));
    }
    const liftDistance = lift * (motion === 3 ? .68 : .36);
    const [x, y, z] = project(p[0] + normal[0] * liftDistance + lift * .14 * Math.sin(travel + u * 9),
      p[1] + normal[1] * liftDistance + lift * .22, p[2] + normal[2] * liftDistance);
    const viewNormal = project(...normal);
    const magnification = 4.5 / Math.max(1.5, 4.5 - z);
    const px = frame.centerX * width + height * .34 * frame.zoom * x * magnification;
    const py = frame.centerY * height - height * .34 * frame.zoom * y * magnification;
    const r = Math.max(.55, size * magnification * (.73 + .50 * rough) * .5);
    if (px + r < 0 || px - r > width || py + r < 0 || py - r > height) continue;
    const crust = smooth(.60 - s.crust * .58, .77 - s.crust * .58, patch + .20 * (rough - .5) - .22 * layer)
      * smooth(0, .13, s.crust);
    const exposed = Math.max(0, viewNormal.reduce((sum, vec, index) => sum + vec * light[index], 0));
    const illumination = (.45 + .62 * exposed + .16 * rough) * s.light * (1 - .5 * layer);
    const shine = (s.gloss * .09 + s.scatter * .08) * (exposed + .2) * rough ** 4;
    const color = frame.dark.map((base, index) => Math.round(25 * clamp(
      (base + (frame.crust[index] - base) * Math.min(1, crust + lift * .7)) * illumination + frame.rim[index] * shine,
    )) * 10);
    particles.push({ px, py, z, r, color });
  }
  return particles.sort((a, b) => a.z - b.z);
}

function paintSoftware(ctx, frame, grains, sprites) {
  const count = Math.max(600, Math.round(maximumSoftwareGrains * frame.settings.count / maximumGrains));
  const points = softwarePoints(frame, grains, count);
  const rgb = (color) => `rgb(${color.join(',')})`;
  // Quantized colors keep the cache small and preserve round, shaded grains
  // without creating a radial gradient per particle on every frame.
  for (const { px, py, r, color } of points) {
    if (r < .9) {
      ctx.fillStyle = rgb(color);
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
      continue;
    }
    const key = color.join(':');
    let sprite = sprites.get(key);
    if (!sprite) {
      if (sprites.size >= 720) sprites.delete(sprites.keys().next().value);
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 24;
      const ink = sprite.getContext('2d');
      const shade = ink.createRadialGradient(8, 7, .5, 12, 12, 11.6);
      shade.addColorStop(0, rgb(color.map(v => Math.min(255, v * 1.18 + 34))));
      shade.addColorStop(.58, rgb(color));
      shade.addColorStop(1, rgb(color.map(v => Math.floor(v * .61))));
      ink.fillStyle = shade;
      ink.beginPath();
      ink.arc(12, 12, 11.6, 0, tau);
      ink.fill();
      sprites.set(key, sprite);
    }
    ctx.drawImage(sprite, px - r, py - r, r * 2, r * 2);
  }
}

export function makeSporePainter() {
  let grains, dust, paintGpu;
  const sprites = new Map();
  return (ctx, width, height, settings, time) => {
    if (width <= 0 || height <= 0) return;
    grains ??= randomBuffer(maximumGrains, 73616);
    dust ??= randomBuffer(360, 1341);
    if (paintGpu === undefined) {
      try { paintGpu = webglPainter(grains); } catch { paintGpu = null; }
    }
    const frame = prepareFrame(settings, width, height, Number.isFinite(time) ? time : 0);
    paintAir(ctx, frame, dust);
    if (!paintGpu?.(ctx, frame)) paintSoftware(ctx, frame, grains, sprites);
  };
}
