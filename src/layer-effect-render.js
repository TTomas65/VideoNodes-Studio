import { paintRainFallback, rainShader, rainUniforms, setRainUniforms } from './layer-effect-rain';
import { layerEffectOptions, layerEffects } from './layer-effect-settings';

const vertexSource = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * vec2(.5, -.5) + .5;
    gl_Position = vec4(position, 0., 1.);
  }
`;

const fragmentSource = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
  #else
    precision mediump float;
  #endif
  varying vec2 uv;
  uniform sampler2D source;
  uniform vec2 frame, areaMix;
  uniform vec4 area, optics, detail;
  uniform vec3 tint;
  uniform int mode;
  const float tau = 6.28318530718;

  vec4 image(vec2 p) { return texture2D(source, clamp(p, 0., 1.)); }
  float random(vec2 p) {
    vec3 n = fract(vec3(p.x, p.y, p.x) * .1031);
    n += dot(n, n.yzx + 33.33);
    return fract((n.x + n.y) * n.z);
  }
  float edge(float distance, float feather) {
    return feather <= 0. ? step(0., distance) : smoothstep(0., feather, distance);
  }
  float coverage() {
    vec2 lower = area.xy - area.zw * .5, upper = area.xy + area.zw * .5;
    vec2 size = frame / min(frame.x, frame.y);
    vec2 feather = min(area.zw * .49, areaMix.y / size);
    float left = lower.x <= .00001 ? 1. : edge(uv.x - lower.x, feather.x);
    float top = lower.y <= .00001 ? 1. : edge(uv.y - lower.y, feather.y);
    float right = upper.x >= .99999 ? 1. : edge(upper.x - uv.x, feather.x);
    float bottom = upper.y >= .99999 ? 1. : edge(upper.y - uv.y, feather.y);
    return areaMix.x * left * top * right * bottom;
  }
  vec4 spectral(vec2 at, vec2 offset) {
    vec4 center = image(at);
    center.rb = min(vec2(image(at + offset).r, image(at - offset).b), vec2(center.a));
    return center;
  }
  vec4 haze(vec2 at, vec2 distance) {
    vec4 value = image(at) * .22;
    value += (image(at + distance * vec2(1., 0.)) + image(at - distance * vec2(1., 0.))
      + image(at + distance * vec2(0., 1.)) + image(at - distance * vec2(0., 1.))) * .12;
    value += (image(at + distance * .78) + image(at - distance * .78)
      + image(at + distance * vec2(-.78, .78)) + image(at + distance * vec2(.78, -.78))) * .075;
    return value;
  }
  float frostPatch(vec2 p, float time) {
    float folds = sin(p.y * 1.13 + time * .43);
    float cloud = .5 + .31 * sin(p.x * 1.41 + p.y * .87 - time * 1.4 + folds)
      + .19 * sin(p.y * 1.62 - p.x * .58 + time * .82);
    return smoothstep(.16, .84, cloud);
  }

  ${rainShader}

  void main() {
    vec4 original = image(uv);
    float blend = coverage();
    if (blend <= .00001) { gl_FragColor = original; return; }
    vec2 size = frame / min(frame.x, frame.y);
    vec2 p = (uv - .5) * size;
    float time = detail.w;
    vec2 axis = vec2(cos(optics.y), sin(optics.y));
    vec2 across = vec2(-axis.y, axis.x);
    vec4 color;
    if (mode == 0) {
      float phase = fract(dot(p, axis) * optics.x + time * .24);
      float bend = pow(phase, detail.x) - .5;
      vec2 at = uv + axis / size * bend * optics.z * .16;
      color = spectral(at, axis / size * optics.w * (.002 + abs(bend) * .012));
      float gleam = detail.y > 0. ? smoothstep(1. - detail.y, 1., phase) : 0.;
      color.rgb = mix(color.rgb, vec3(color.a), gleam * detail.z * .58);
    } else if (mode == 1) {
      vec2 cell = p * optics.x;
      float phase = time * .8;
      vec2 shift = cell;
      for (int i = 0; i < 4; i++) {
        float weight = 1. / float(i + 1);
        shift += vec2(sin(shift.y * 1.3 + phase + float(i)), cos(shift.x * 1.2 - phase * 1.13)) * weight;
      }
      vec2 wave = shift - cell;
      float film = clamp(.43 + .19 * sin(shift.x * 1.7 + shift.y * 1.36 - phase), 0., 1.);
      float ridge = pow(1. - abs(sin(shift.x + shift.y)), mix(12., 3., optics.w));
      vec2 at = uv + wave / size * optics.z * (.008 + optics.w * .021);
      color = image(at);
      color.rgb = mix(color.rgb, color.rgb * tint, film * optics.w * .40);
      color.rgb = mix(color.rgb, color.a * tint, ridge * detail.z * .44);
    } else if (mode == 2) {
      float phase = dot(p, across) * optics.x * tau - time * 1.7 + 1.2;
      float a = sin(phase), b = sin(phase * 2.73 + time * 2.3 + dot(p, axis) * 2.9);
      float wave = sign(a) * pow(abs(a), detail.x) + optics.w * .55 * sign(b) * pow(abs(b), detail.x * .8);
      color = image(uv + axis / size * wave * optics.z * .105);
    } else if (mode == 3) {
      vec2 pixel = floor(uv * frame * .39);
      float grain = random(pixel);
      vec2 scatter = vec2(grain - .5, random(pixel + 37.) - .5) * optics.w * .017;
      float flow = 0.;
      if (detail.x > 0.) flow = detail.x * (2. * frostPatch(vec2(dot(p, axis), dot(p, across)) * optics.x, time) - 1.);
      color = haze(uv + scatter / size, vec2(optics.z * .075 * (1. + flow * .72)) / size);
      float veil = clamp(detail.z * .56 + optics.w * grain * .18 + flow * .35, 0., .9);
      color.rgb = mix(color.rgb, tint * color.a, veil);
    } else if (mode == 4) {
      float facet = fract(dot(p, axis) * optics.x + time * .18) - .5;
      color = spectral(uv + axis / size * facet * optics.z * .12, across / size * optics.w * (.016 + abs(facet) * .039));
    } else if (mode == 6) {
      color = rain(p, time);
    } else {
      vec2 delta = (uv - area.xy) * size;
      float radius = length(delta);
      float wave = sin(radius * optics.x * tau - time * 2.6);
      vec2 displacement = delta / max(.023, radius) * wave * optics.z * .047;
      color = image(uv + displacement / size);
      color.rgb = mix(color.rgb, vec3(color.a), pow(max(0., wave), 6.) * detail.z * .30);
    }
    gl_FragColor = mix(original, color, blend);
  }
`;

const stages = new Map();
const tintChannels = (value = '#ffffff') => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
function makeStage(bucket) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false });
  if (!gl) return null;
  const program = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]].map(([type, code]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);
  shaders.forEach(shader => gl.deleteShader(shader));
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
  canvas.addEventListener('webglcontextlost', event => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => stages.delete(bucket));
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, Float32Array.of(-1, -1, 1, -1, -1, 1, 1, 1), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const uniforms = Object.fromEntries(['frame', 'areaMix', 'area', 'optics', 'detail', 'tint', 'mode', ...rainUniforms].map(name =>
    [name, gl.getUniformLocation(program, name)]));
  return { canvas, gl, uniforms, limit: gl.getParameter(gl.MAX_TEXTURE_SIZE), width: 0, height: 0 };
}

function shade(source, settings, options, time) {
  const { width, height } = source;
  const bucket = Math.max(width, height) <= 256 ? 'tile' : 'frame';
  if (!stages.has(bucket)) stages.set(bucket, makeStage(bucket));
  const stage = stages.get(bucket);
  if (!stage || stage.gl.isContextLost() || Math.max(width, height) > stage.limit) return null;
  const { canvas, gl, uniforms: u } = stage;
  if (stage.width !== width || stage.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    stage.width = width;
    stage.height = height;
  } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
  const { area, effect } = settings;
  gl.uniform2f(u.frame, width, height);
  gl.uniform2f(u.areaMix, area.opacity / 100, area.feather / 100);
  gl.uniform4f(u.area, area.x / 100, area.y / 100, area.width / 100, area.height / 100);
  gl.uniform1i(u.mode, layerEffects[effect].code);
  gl.uniform4f(u.optics, options.frequency ?? 1, (options.angle ?? 0) * Math.PI / 180,
    (options.refraction ?? options.amplitude ?? options.blur ?? 0) / 100,
    (options.thickness ?? options.dispersion ?? options.complexity ?? options.grain ?? 0) / 100);
  const shape = effect === 'frost' ? options.flow / 100 : options.sharpness ?? (options.bend ?? 100) / 100;
  gl.uniform4f(u.detail, shape, (options.edge ?? 0) / 100,
    (options.shine ?? options.veiling ?? 0) / 100, time);
  gl.uniform3fv(u.tint, tintChannels(options.tint).map(value => value / 255));
  if (effect === 'rain') setRainUniforms(gl, u, options);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return canvas;
}

const fallbackSurfaces = new Map();
function fallbackContext(name, width, height) {
  if (!fallbackSurfaces.has(name)) fallbackSurfaces.set(name, document.createElement('canvas'));
  const canvas = fallbackSurfaces.get(name);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, width, height);
  return context;
}

function featherMask(context, x, y, w, h, opacity, feather) {
  const { width, height } = context.canvas;
  context.save();
  context.globalAlpha = opacity;
  context.fillStyle = '#fff';
  context.fillRect(x, y, w, h);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'destination-in';
  for (const [left, span, limit, vertical] of [[x, w, width, false], [y, h, height, true]]) {
    const edge = Math.min(feather, span * .49);
    if (!edge) continue;
    const fade = context.createLinearGradient(vertical ? 0 : left, vertical ? left : 0,
      vertical ? 0 : left + span, vertical ? left + span : 0);
    fade.addColorStop(0, left <= 0 ? '#fff' : '#fff0');
    fade.addColorStop(edge / span, '#fff');
    fade.addColorStop(1 - edge / span, '#fff');
    fade.addColorStop(1, left + span >= limit ? '#fff' : '#fff0');
    context.fillStyle = fade;
    context.fillRect(0, 0, width, height);
  }
  context.restore();
}

function drawFrostPatches(context, options, time) {
  const { width, height } = context.canvas;
  const unit = Math.min(width, height);
  const w = Math.max(1, Math.round(width / unit * 48)), h = Math.max(1, Math.round(height / unit * 48));
  const patches = fallbackContext('frost-patches', w, h);
  const image = patches.createImageData(w, h);
  const [red, green, blue] = tintChannels(options.tint);
  const radians = options.angle * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  for (let y = 0; y < h; y++) {
    const py = (y / h - .5) * height / unit * options.frequency;
    for (let x = 0; x < w; x++) {
      const px = (x / w - .5) * width / unit * options.frequency;
      const u = px * cos + py * sin, v = -px * sin + py * cos;
      const cloud = .5 + .31 * Math.sin(u * 1.41 + v * .87 - time * 1.4 + Math.sin(v * 1.13 + time * .43))
        + .19 * Math.sin(v * 1.62 - u * .58 + time * .82);
      const fade = Math.max(0, Math.min(1, (cloud - .16) / .68));
      const alpha = fade * fade * (3 - 2 * fade) * options.flow;
      const i = (y * w + x) * 4;
      image.data[i] = red;
      image.data[i + 1] = green;
      image.data[i + 2] = blue;
      image.data[i + 3] = alpha;
    }
  }
  patches.putImageData(image, 0, 0);
  context.drawImage(patches.canvas, 0, 0, width, height);
}

function paintFallback(destination, source, settings, options, time) {
  const { width, height } = source;
  const { area } = settings;
  const unit = Math.min(width, height);
  const size = [width * area.width / 100, height * area.height / 100];
  const x = width * area.x / 100 - size[0] / 2, y = height * area.y / 100 - size[1] / 2;
  const context = fallbackContext('effect', width, height);
  context.save();
  context.beginPath();
  context.rect(x, y, ...size);
  context.clip();
  if (settings.effect === 'rain') {
    paintRainFallback(context, source, options, time);
  } else if (settings.effect === 'frost') {
    context.filter = `blur(${unit * options.blur / 3700}px)`;
    context.drawImage(source, 0, 0);
    context.filter = 'none';
    context.globalCompositeOperation = 'source-atop';
    context.globalAlpha = options.veiling * .003;
    context.fillStyle = options.tint;
    context.fillRect(x, y, ...size);
    if (options.flow) {
      context.globalAlpha = 1;
      drawFrostPatches(context, options, time);
    }
  } else {
    const step = Math.max(4, Math.ceil(unit / 90));
    const strength = unit * (options.refraction ?? options.amplitude ?? 0) / 1400;
    const angle = (options.angle ?? 0) * Math.PI / 180;
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    for (let row = Math.max(0, Math.floor(y)); row < Math.min(height, y + size[1]); row += step) {
      for (let column = Math.max(0, Math.floor(x)); column < Math.min(width, x + size[0]); column += step) {
        const qx = column / unit, qy = row / unit;
        let phase = (settings.effect === 'striped' || settings.effect === 'prism' ? qx * dx + qy * dy : -qx * dy + qy * dx) * options.frequency + time * .3;
        if (settings.effect === 'liquid') phase += Math.sin(qx * 9 + time) * .7;
        if (settings.effect === 'ripples') phase = Math.hypot((column - width * area.x / 100) / unit,
          (row - height * area.y / 100) / unit) * options.frequency - time;
        const wave = settings.effect === 'striped' ? phase - Math.floor(phase) - .5 : Math.sin(phase * Math.PI * 2);
        const w = Math.min(step, width - column), h = Math.min(step, height - row);
        const sx = Math.max(0, Math.min(width - w, column + wave * strength * dx));
        const sy = Math.max(0, Math.min(height - h, row + wave * strength * dy));
        context.drawImage(source, sx, sy, w, h, column, row, w, h);
      }
    }
  }
  context.restore();
  const mask = fallbackContext('mask', width, height);
  featherMask(mask, x, y, ...size, area.opacity / 100, unit * area.feather / 100);
  const composite = fallbackContext('composite', width, height);
  composite.drawImage(source, 0, 0);
  composite.save();
  composite.globalCompositeOperation = 'destination-out';
  composite.drawImage(mask.canvas, 0, 0);
  context.save();
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(mask.canvas, 0, 0);
  context.restore();
  composite.globalCompositeOperation = 'lighter';
  composite.drawImage(context.canvas, 0, 0);
  composite.restore();
  destination.drawImage(composite.canvas, 0, 0);
}

export function drawLayerEffect(context, source, settings, at = 0) {
  if (settings.area.opacity === 0) { context.drawImage(source, 0, 0); return; }
  const options = layerEffectOptions(settings);
  const animated = settings.effect === 'frost' ? settings.frostAnimated : settings.animated;
  if (!animated && settings.effect === 'frost') options.flow = 0;
  const time = animated ? at * (options.speed ?? 0) / 21 : 0;
  const result = shade(source, settings, options, time);
  if (result) context.drawImage(result, 0, 0);
  else paintFallback(context, source, settings, options, time);
}

export function paintLayerEffectSample(context) {
  const { width, height } = context.canvas;
  const unit = Math.min(width, height);
  const gradient = context.createLinearGradient(0, height, width, 0);
  gradient.addColorStop(0, '#11192c');
  gradient.addColorStop(.58, '#205671');
  gradient.addColorStop(1, '#3c2b64');
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  const light = context.createRadialGradient(width * .36, height * .60, 0, width * .36, height * .60, unit * .55);
  light.addColorStop(0, '#55e0da');
  light.addColorStop(.47, '#177388');
  light.addColorStop(1, '#17738800');
  context.fillStyle = light;
  context.fillRect(0, 0, width, height);
  context.save();
  context.lineWidth = Math.max(1, unit * .0035);
  for (let ring = 1; ring <= 11; ring++) {
    context.beginPath();
    context.ellipse(width * .39, height * .51, unit * ring * .047, unit * ring * .036, -.32, 0, Math.PI * 2);
    context.strokeStyle = ring % 3 === 0 ? '#defff6d0' : '#ace8e57a';
    context.stroke();
  }
  context.strokeStyle = '#ffc8a7cd';
  for (let line = 0; line < 9; line++) {
    context.beginPath();
    context.moveTo(width * (.52 + line * .079), height * 1.05);
    context.lineTo(width * (.82 + line * .079), -height * .05);
    context.stroke();
  }
  context.restore();
}
