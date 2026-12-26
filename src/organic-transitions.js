const pathSteps = 24;
const directionIds = { center: 0, right: 1, left: 2, down: 3, up: 4 };
const clamp = (n) => Math.min(1, Math.max(0, n));
const smooth = (n) => { const t = clamp(n); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

const vertex = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * vec2(.5, -.5) + .5;
    gl_Position = vec4(position, 0., 1.);
  }
`;

const fragment = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
  #else
    precision mediump float;
  #endif
  varying vec2 uv;
  uniform sampler2D outgoing, incoming;
  uniform vec2 frameScale;
  uniform float progress, pixel;
  uniform int liquid, direction, pathSegments;
  uniform vec4 controls;
  uniform vec2 path[${pathSteps + 1}];

  float randomCell(vec2 p) {
    vec3 hash = fract(vec3(p.x, p.y, p.x) * .1031);
    hash += dot(hash, hash.yzx + 33.33);
    return fract((hash.x + hash.y) * hash.z);
  }
  float noise(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(randomCell(cell), randomCell(cell + vec2(1., 0.)), f.x),
      mix(randomCell(cell + vec2(0., 1.)), randomCell(cell + 1.), f.x), f.y);
  }
  float travel(vec2 p) {
    if (direction == 1) return p.x;
    if (direction == 2) return 1. - p.x;
    if (direction == 3) return p.y;
    if (direction == 4) return 1. - p.y;
    return length((p - .5) * frameScale) / length(frameScale * .5);
  }
  vec4 pigment() {
    float density = controls.x, scatter = controls.y, band = controls.z, glow = controls.w;
    vec2 lattice = vec2(1., 1.73205);
    vec2 grid = (uv - .5) * frameScale * density;
    vec2 first = mod(grid + lattice * .5, lattice) - lattice * .5;
    vec2 second = mod(grid, lattice) - lattice * .5;
    vec2 offset = dot(first, first) < dot(second, second) ? first : second;
    vec2 cell = grid - offset;
    vec2 center = cell / (frameScale * density) + .5;
    float seed = randomCell(floor(cell * 2. + .5));
    float clouds = mix(noise(cell * .08), noise(cell * .25), .4);
    float delay = mix(travel(center), clouds, scatter * .36) * (1. - band * .63);
    float phase = (progress - delay) / (band * .67);
    float mask = smoothstep(.20, .77, phase);
    vec4 from = texture2D(outgoing, uv), to = texture2D(incoming, uv);
    if (phase <= 0.) return from;
    if (phase >= 1.35) return to;

    float ink = smoothstep(0., .39, phase) * (1. - smoothstep(.7, 1.35, phase));
    ink *= smoothstep(0., .12, progress) * (1. - smoothstep(.89, 1., progress));
    float radius = mix(.13, .50, ink) * mix(.65, 1.08, seed);
    vec2 facet = abs(offset);
    float edge = max(facet.x, dot(facet, vec2(.5, .8660254)));
    float aa = clamp(pixel * density * .74, .014, .19);
    float grain = 1. - smoothstep(radius - aa, radius + aa, edge);
    float outline = grain * smoothstep(radius * .58, radius + aa, edge);
    vec2 shift = vec2(sin(seed * 26. + phase * 3.), cos(seed * 34. + phase * 6.));
    shift *= scatter * ink * (.013 + seed * .042) / frameScale;
    vec4 pigmentColor = mix(texture2D(outgoing, center + shift), texture2D(incoming, center - shift), mask);
    float flecks = ink * grain * (.54 + .46 * seed);
    pigmentColor.rgb = mix(pigmentColor.rgb, vec3(pigmentColor.a),
      glow * clamp((outline * .76 + seed * seed * .73) * ink, 0., .94));
    vec4 carried = mix(texture2D(outgoing, uv + shift * .44), texture2D(incoming, uv - shift * .44), mask);
    return mix(mix(mix(from, to, mask), carried, ink * .68), pigmentColor, flecks);
  }

  vec4 edgeSample(sampler2D image, vec2 at, vec2 blur) {
    vec4 center = texture2D(image, at);
    if (controls.w <= 0.) return center;
    return center * .42 + (texture2D(image, at + blur) + texture2D(image, at - blur)) * .19
      + (texture2D(image, at + blur.yx * vec2(-1., 1.)) + texture2D(image, at + blur.yx * vec2(1., -1.))) * .10;
  }
  vec4 fluid() {
    vec2 point = uv * frameScale;
    float width = controls.x, wobble = controls.y, refraction = controls.z, softness = controls.w;
    float ripples = noise(point * 7. + vec2(progress * 2.4, -progress)) - .5;
    vec2 closest = vec2(8.);
    float distanceSquared = 128.;
    for (int i = 0; i < ${pathSteps}; i++) {
      if (i >= pathSegments) break;
      vec2 a = path[i], tangent = path[i + 1] - a;
      float t = clamp(dot(point - a, tangent) / max(dot(tangent, tangent), .00001), 0., 1.);
      vec2 delta = point - (a + tangent * t);
      float candidate = dot(delta, delta);
      if (candidate < distanceSquared) { distanceSquared = candidate; closest = delta; }
    }
    float field = sqrt(distanceSquared) - max(.0001, width * (1. + ripples * wobble * .54));
    float feather = max(pixel, (.004 + softness * .037) * smoothstep(0., .12, progress));
    float revealed = 1. - smoothstep(-feather, feather, field);
    float ring = 1. - smoothstep(0., .037 + .065 * softness, abs(field));
    if (ring <= 0.) return revealed >= .5 ? texture2D(incoming, uv) : texture2D(outgoing, uv);

    vec2 normal = closest / max(length(closest), .00001);
    float settle = smoothstep(0., .08, progress) * (1. - smoothstep(.86, 1., progress));
    vec2 bend = normal * (refraction * ring * settle * .061) / frameScale;
    vec2 blur = (vec2(.65, .35) + abs(normal)) * (.033 * softness * ring * settle) / frameScale;
    vec4 color = mix(edgeSample(outgoing, uv + bend, blur), edgeSample(incoming, uv - bend * .62, blur), revealed);
    float sheen = refraction * settle * ring * max(0., dot(normal, vec2(-.45, -.89)));
    color.rgb = mix(color.rgb, vec3(color.a), sheen * .21);
    return color;
  }

  void main() { gl_FragColor = liquid == 1 ? fluid() : pigment(); }
`;

function pathPoint(mode, at) {
  const turn = at * Math.PI * 2;
  switch (mode) {
    case 'reverse': return [1.12 - 1.24 * at, .5 + .31 * Math.sin(turn)];
    case 'vertical': return [.5 + .33 * Math.sin(turn), 1.12 - 1.24 * at];
    case 'spiral': return [.5 + .53 * at * Math.cos(turn * 1.55), .5 + .54 * at * Math.sin(turn * 1.55)];
    case 'figureEight': return [.5 + .47 * Math.sin(turn), .5 + .39 * Math.sin(turn * 2)];
    default: return [-.12 + 1.24 * at, .5 + .31 * Math.sin(turn)];
  }
}

function liquidState(progress, options, scaleX, scaleY) {
  const trace = clamp(progress / .89) * pathSteps;
  const segments = Math.max(1, Math.ceil(trace));
  const points = new Float32Array((pathSteps + 1) * 2);
  for (let i = 0; i <= segments; i++) {
    const [x, y] = pathPoint(options.path, i / pathSteps);
    points[i * 2] = x * scaleX;
    points[i * 2 + 1] = y * scaleY;
  }
  // Keep the visited portion of the path fixed as its moving tip advances.
  const end = segments * 2;
  const tip = trace - (segments - 1);
  points[end] = mix(points[end - 2], points[end], tip);
  points[end + 1] = mix(points[end - 1], points[end + 1], tip);
  const spill = smooth((progress - options.spread / 100) / (1 - options.spread / 100));
  const width = options.width / 100 * smooth(progress / .24) + Math.hypot(scaleX, scaleY) * 1.16 * spill ** 1.6;
  return { points, segments, width };
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

const gpuStages = new Map();
function createStage(bucket) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  if (!gl) return null;
  const shaders = [compile(gl, gl.VERTEX_SHADER, vertex), compile(gl, gl.FRAGMENT_SHADER, fragment)];
  const program = gl.createProgram();
  if (shaders.every(Boolean)) {
    for (const shader of shaders) gl.attachShader(program, shader);
    gl.linkProgram(program);
  }
  shaders.forEach(shader => { if (shader) gl.deleteShader(shader); });
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
  canvas.addEventListener('webglcontextlost', event => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => gpuStages.delete(bucket));
  gl.useProgram(program);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.of(-1, -1, 1, -1, -1, 1, 1, 1), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const uniforms = Object.fromEntries(['outgoing', 'incoming', 'progress', 'frameScale', 'pixel', 'liquid', 'direction',
    'controls', 'pathSegments', 'path[0]'].map(name => [name, gl.getUniformLocation(program, name)]));
  const textures = ['outgoing', 'incoming'].map((name, i) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(uniforms[name], i);
    return { texture, width: 0, height: 0 };
  });
  return { canvas, gl, textures, uniforms, limit: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
}

function drawWithGPU(ctx, outgoing, incoming, progress, options, flow) {
  const { width, height } = outgoing;
  const bucket = Math.max(width, height) <= 256 ? 'thumbnail' : 'frame';
  if (!gpuStages.has(bucket)) gpuStages.set(bucket, createStage(bucket));
  const stage = gpuStages.get(bucket);
  if (!stage || stage.gl.isContextLost() || Math.max(width, height, incoming.width, incoming.height) > stage.limit) return false;
  const { canvas, gl, textures, uniforms: u } = stage;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
  const unit = Math.min(width, height);
  for (const [i, image] of [outgoing, incoming].entries()) {
    const store = textures[i];
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, store.texture);
    if (store.width === image.width && store.height === image.height) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      store.width = image.width;
      store.height = image.height;
    }
  }
  gl.uniform2f(u.frameScale, width / unit, height / unit);
  gl.uniform1f(u.pixel, 1 / unit);
  gl.uniform1f(u.progress, progress);
  gl.uniform1i(u.liquid, flow ? 1 : 0);
  if (flow) {
    gl.uniform4f(u.controls, flow.width, options.wobble / 100, options.refraction / 100, options.softness / 100);
    gl.uniform1i(u.pathSegments, flow.segments);
    gl.uniform2fv(u['path[0]'], flow.points);
  } else {
    gl.uniform4f(u.controls, options.density, options.scatter / 100, options.band / 100, options.glow / 100);
    gl.uniform1i(u.direction, directionIds[options.direction]);
  }
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  ctx.drawImage(canvas, 0, 0);
  return true;
}

const fallbackSurfaces = new Map();
function fallbackSurface(name, width, height) {
  if (!fallbackSurfaces.has(name)) fallbackSurfaces.set(name, document.createElement('canvas'));
  const canvas = fallbackSurfaces.get(name);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  return ctx;
}

function paintLiquidMask(ctx, flow, settings) {
  const unit = Math.min(ctx.canvas.width, ctx.canvas.height);
  ctx.save();
  ctx.lineWidth = Math.max(1, flow.width * unit * 2);
  ctx.lineCap = ctx.lineJoin = 'round';
  if (settings.softness) ctx.filter = `blur(${unit * settings.softness / 2800}px)`;
  ctx.beginPath();
  ctx.moveTo(flow.points[0] * unit, flow.points[1] * unit);
  for (let i = 1; i <= flow.segments; i++) {
    const jitter = Math.sin(i * 1.77) * unit * .00023 * settings.wobble;
    ctx.lineTo(flow.points[i * 2] * unit, flow.points[i * 2 + 1] * unit + jitter);
  }
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.restore();
}

function paintHexMask(ctx, progress, settings) {
  const { width, height } = ctx.canvas;
  const stride = Math.min(width, height) / Math.min(settings.density, 64);
  const rowHeight = stride * .8660254;
  const band = settings.band / 100;
  const direction = directionIds[settings.direction];
  ctx.fillStyle = '#fff';
  for (let y = -1; y <= Math.ceil(height / rowHeight) + 1; y++) {
    for (let x = -1; x <= Math.ceil(width / stride) + 1; x++) {
      const a = (x + (y & 1) * .5) * stride, b = y * rowHeight;
      const travel = [Math.hypot(a - width / 2, b - height / 2) / Math.hypot(width / 2, height / 2),
        a / width, 1 - a / width, b / height, 1 - b / height][direction];
      const seed = .5 + .5 * Math.sin(x * 13.47 + y * 72.71);
      const phase = (progress - mix(clamp(travel), seed, settings.scatter * .0036) * (1 - band * .63)) / (band * .67);
      if (phase <= 0) continue;
      const radius = stride * .59 * smooth(phase * 1.5);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const angle = Math.PI * (i / 3 - .5);
        ctx.lineTo(a + radius * Math.cos(angle), b + radius * Math.sin(angle));
      }
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawFallback(ctx, outgoing, incoming, progress, settings, flow) {
  const { width, height } = outgoing;
  const mask = fallbackSurface('mask', width, height);
  const layer = fallbackSurface('layer', width, height);
  if (flow) paintLiquidMask(mask, flow, settings);
  else paintHexMask(mask, progress, settings);
  ctx.clearRect(0, 0, width, height);
  layer.drawImage(outgoing, 0, 0);
  layer.save();
  layer.globalCompositeOperation = 'destination-out';
  layer.drawImage(mask.canvas, 0, 0);
  layer.restore();
  ctx.drawImage(layer.canvas, 0, 0);
  layer.clearRect(0, 0, width, height);
  layer.drawImage(incoming, 0, 0);
  layer.save();
  layer.globalCompositeOperation = 'destination-in';
  layer.drawImage(mask.canvas, 0, 0);
  layer.restore();
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(layer.canvas, 0, 0);
}

export function drawOrganicTransition(ctx, effect, outgoing, incoming, progress, settings) {
  const unit = Math.min(outgoing.width, outgoing.height);
  const flow = effect === 'liquidMask' ? liquidState(progress, settings, outgoing.width / unit, outgoing.height / unit) : null;
  if (!drawWithGPU(ctx, outgoing, incoming, progress, settings, flow)) {
    drawFallback(ctx, outgoing, incoming, progress, settings, flow);
  }
}
