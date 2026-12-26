// Rain on a window pane. Every drop is a pure function of the timeline position,
// so seeking, previews and exports all show the same water.

// Inserted into the layer effect shader, which already provides image(), random() and the shared uniforms.
export const rainShader = `
  uniform vec4 rainA, rainB, rainC;
  // water: xy = position inside the drop, z = coverage, w = drop radius
  vec4 water;
  float wet, ring;

  float hash(float a, float b) { return random(vec2(a, b) * 1.73 + 17.31); }

  void drop(vec2 d, float radius, float strength) {
    float len = length(d);
    float soft = clamp(1.6 / (radius * min(frame.x, frame.y)), .04, .6);
    float cover = (1. - smoothstep(1. - soft, 1. + soft * .25, len)) * strength;
    if (cover > water.z) water = vec4(d, cover, radius);
  }

  // Droplets that hit the glass, rest there for a while and evaporate.
  void droplets(vec2 q, float cell, float presence, float time, float seed) {
    vec2 id = floor(q / cell);
    float born = hash(id.x + seed, id.y);
    float clock = time * (.09 + born * .11) + hash(id.y, id.x + seed * 3.);
    float life = fract(clock), turn = floor(clock) + seed;
    if (hash(id.x + turn * 7., id.y - turn) > presence) return;
    vec2 jitter = vec2(hash(id.x + turn, id.y + 4.), hash(id.x - 9., id.y + turn));
    float radius = cell * (.13 + .24 * pow(hash(id.x + 2., id.y + turn * 5.), 2.));
    vec2 d = (q - (id + .5 + (jitter - .5) * .36) * cell) / radius;
    d *= 1. + .11 * sin(atan(d.y, d.x + .0001) * 3. + born * tau);
    float fade = 1. - smoothstep(.72, 1., life);
    drop(d, radius * fade, fade);
    if (rainC.z > 0. && life < .09) {
      float spread = life / .09;
      float circle = 1. - smoothstep(0., .3, abs(length(d) - (1. + spread * 1.5)));
      ring = max(ring, circle * (1. - spread) * rainC.z);
    }
  }

  // The path of a running drop depends only on the height, so its wet trail follows the same curve.
  float path(float y, float column, float width, float seed) {
    float a = hash(column, seed + 1.), b = hash(column, seed + 2.);
    return (column + .5) * width + width * rainB.y * (.19 * sin(y / width * (.9 + a) + a * tau)
      + .08 * sin(y / width * (2.7 + b * 2.) + b * tau) + .025 * sin(y / width * 9. + a * 17.));
  }

  // Drops heavy enough to slide: they stick, break loose and leave beads behind.
  void runners(vec2 q, float width, float presence, float time, float seed) {
    float column = floor(q.x / width);
    float a = hash(column, seed + 5.), b = hash(column, seed + 6.), c = hash(column, seed + 7.);
    float tall = frame.y / min(frame.x, frame.y);
    float trail = width * (.6 + rainB.x * 7.);
    float span = tall + trail + width * 2.;
    float clock = time * (.16 + a * .2) / span + b;
    float turn = floor(clock), phase = fract(clock);
    if (hash(column + turn * 13., seed) > presence) return;
    float stops = 3. + floor(c * 4.);
    // The derivative stays positive: the drop hesitates but never climbs back up.
    float travel = phase + .92 * sin(phase * tau * stops) / (tau * stops);
    float head = -tall * .5 - width + travel * span;
    float radius = width * (.11 + .075 * c);
    float dy = q.y - head;
    vec2 d = vec2(q.x - path(q.y, column, width, seed), dy) / radius;
    d.y *= dy < 0. ? .62 : .92;
    d.x *= 1. + .18 * clamp(-dy / radius, 0., 1.);
    drop(d, radius, 1.);
    float behind = -dy;
    if (behind <= 0. || behind >= trail || trail <= 0.) return;
    float fade = 1. - behind / trail;
    float offset = q.x - path(q.y, column, width, seed);
    wet = max(wet, (1. - smoothstep(radius * .35, radius * .95, abs(offset))) * sqrt(fade));
    float spacing = radius * 2.1;
    float bead = floor(q.y / spacing);
    float size = hash(bead, column + seed);
    if (size < .3) return;
    float small = radius * (.22 + .3 * size) * fade;
    float at = (bead + .5) * spacing;
    if (small > 0. && at < head - radius * 1.5) {
      drop(vec2(q.x - path(at, column, width, seed) - (size - .65) * radius * .7, q.y - at) / small, small, 1.);
    }
  }

  // Unbroken rivulets with swellings that travel downwards.
  void streams(vec2 q, float width, float presence, float time) {
    float column = floor(q.x / width);
    float a = hash(column, 41.), b = hash(column, 42.);
    if (hash(column, 43.) > presence) return;
    float swell = sin(q.y / width * 7. - time * (4. + a * 3.) + b * tau) * .5
      + sin(q.y / width * 17. - time * (7. + b * 4.)) * .24;
    float radius = width * (.07 + .05 * a) * (1. + swell * .65);
    float x = (q.x - path(q.y, column, width, 40.)) / radius;
    drop(vec2(x, cos(q.y / width * 7. - time * (4. + a * 3.) + b * tau) * .45 * (1. - min(1., abs(x)))), radius, 1.);
  }

  vec4 blurred(vec2 at, float radius) {
    if (radius <= 0.) return image(at);
    vec2 size = frame / min(frame.x, frame.y);
    float turn = random(floor(at * frame)) * tau;
    vec4 sum = vec4(0.);
    for (int i = 0; i < 24; i++) {
      float r = sqrt((float(i) + .5) / 24.);
      float angle = float(i) * 2.39996 + turn * .25;
      sum += image(at + vec2(cos(angle), sin(angle)) * r * radius / size);
    }
    return sum / 24.;
  }

  vec4 rain(vec2 p, float time) {
    water = vec4(0.); wet = 0.; ring = 0.;
    vec2 size = frame / min(frame.x, frame.y);
    float scale = mix(.5, 2.2, rainA.z);
    vec2 q = vec2(p.x - p.y * tan(rainB.z), p.y);
    float t = time * .35;
    if (rainA.w > 0.) {
      droplets(q, .052 * scale, rainA.w * .8, t, 3.);
      droplets(q + vec2(.37, .19), .029 * scale, rainA.w * .65, t, 11.);
    }
    if (rainA.x > .5) streams(q, .15 * scale, rainA.y * .85, t);
    if (rainA.y > 0.) {
      runners(q, .17 * scale, rainA.y * .9, t, 1.);
      runners(q + vec2(.071 * scale, 0.), .115 * scale, rainA.y * .7, t * 1.23, 23.);
    }
    float cover = water.z;
    vec2 d = water.xy;
    float len = min(1., length(d));
    // A drop is a small lens: it shows a sharp, upside-down piece of the scene around it.
    vec2 bend = -d * (.3 + len * len) * (water.w * 1.5 + .012) * rainC.w * 2.2;
    float mist = rainC.x * (1. - wet) * (1. - cover);
    vec4 pane = blurred(uv, rainB.w * .045 * (1. - wet * .85) + mist * .012);
    float cloud = .85 + .15 * sin(p.x * 5. + sin(p.y * 3.7)) * sin(p.y * 4.3 + 1.7);
    float grain = random(floor(uv * frame * .5));
    pane.rgb = mix(pane.rgb, tint * pane.a, mist * cloud * (.62 + grain * .08));
    // The thin film left in a trail refracts a little along its length.
    if (wet > 0.) pane = mix(pane, image(uv + vec2(sin(p.y * 90.) * .0025, .004) / size), wet * .65);
    vec4 color = pane;
    if (cover > 0.) {
      vec4 lens = image(uv + bend / size);
      float shade = smoothstep(.62, 1., len) * (.24 + .24 * clamp(d.y + .3, 0., 1.));
      lens.rgb *= 1.14 - shade;
      // Water gathers light from the whole sky, so the lower half of a drop is a touch brighter.
      lens.rgb = mix(lens.rgb, vec3(lens.a), .05 + .11 * smoothstep(-.3, .9, d.y) * (1. - shade));
      lens.rgb = mix(lens.rgb, lens.rgb * tint * 1.15, .22);
      float glint = 1. - smoothstep(.05, .34, length(d - vec2(-.3, -.46)));
      float caustic = smoothstep(.35, .72, len) * smoothstep(.2, .8, d.y) * (1. - smoothstep(.85, 1., len));
      lens.rgb = mix(lens.rgb, vec3(lens.a), clamp((glint * .95 + caustic * .42) * detail.z, 0., 1.));
      color = mix(pane, lens, cover);
    }
    color.rgb = mix(color.rgb, vec3(color.a), ring * .55);
    if (rainC.y > 0.) {
      float slot = floor(time * .12);
      float since = fract(time * .12) / .12 - hash(slot, 77.) * 5.;
      if (since > 0. && hash(slot, 78.) < .25 + rainC.y * .6) {
        float flash = exp(-since * 9.) + .75 * exp(-abs(since - .28) * 22.);
        float sky = 1. - uv.y * .55;
        color.rgb = mix(color.rgb, vec3(.86, .91, 1.) * color.a, clamp(flash * rainC.y * sky * .8, 0., .85));
      }
    }
    return color;
  }
`;

export const rainUniforms = ['rainA', 'rainB', 'rainC'];

export function setRainUniforms(gl, uniforms, options) {
  const part = (key) => options[key] / 100;
  gl.uniform4f(uniforms.rainA, options.rainMode === 'streams' ? 1 : 0, part('amount'), part('size'), part('droplets'));
  gl.uniform4f(uniforms.rainB, part('trail'), part('meander'), options.wind * Math.PI / 180, part('blur'));
  gl.uniform4f(uniforms.rainC, part('fog'), part('lightning'), part('splash'), part('refraction'));
}

const noise = (a, b) => {
  const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return value - Math.floor(value);
};

// The simpler picture for browsers without WebGL: lens-shaped drops and trails over a misted pane.
export function paintRainFallback(context, source, options, time) {
  const { width, height } = source;
  const unit = Math.min(width, height);
  const scale = .5 + options.size / 100 * 1.7;
  const lean = Math.tan(options.wind * Math.PI / 180);
  const t = time * .35;
  const pad = unit * options.blur / 100 * .06;
  context.drawImage(source, 0, 0);
  context.filter = `blur(${unit * options.blur / 100 * .025}px)`;
  // Overscan keeps the blurred edges from fading towards transparency.
  context.drawImage(source, -pad, -pad, width + pad * 2, height + pad * 2);
  context.filter = 'none';
  context.globalCompositeOperation = 'source-atop';
  context.globalAlpha = options.fog / 100 * .55;
  context.fillStyle = options.tint;
  context.fillRect(0, 0, width, height);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';

  function drop(x, y, rx, ry) {
    if (rx < .6) return;
    context.save();
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    context.clip();
    const zoom = 1 + options.refraction / 100 * 2.5;
    context.translate(x, y);
    context.scale(-1, -1);
    context.drawImage(source, x - rx * zoom, y - ry * zoom, rx * 2 * zoom, ry * 2 * zoom, -rx, -ry, rx * 2, ry * 2);
    context.restore();
    context.lineWidth = Math.max(.5, rx * .12);
    context.strokeStyle = '#0008';
    context.beginPath();
    context.ellipse(x, y, rx, ry, 0, 0, Math.PI);
    context.stroke();
    context.fillStyle = '#fff';
    context.globalAlpha = options.shine / 100;
    context.beginPath();
    context.ellipse(x - rx * .3, y - ry * .42, rx * .2, ry * .14, -.5, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  const cell = unit * .06 * scale;
  for (let row = 0; row * cell < height; row++) {
    for (let column = 0; column * cell < width; column++) {
      const seed = row * 521 + column;
      const clock = t * (.09 + noise(seed, 1) * .11) + noise(seed, 2);
      const turn = Math.floor(clock), life = clock - turn;
      if (noise(seed + turn * 7, 3) > options.droplets / 100 * .65) continue;
      const radius = cell * (.13 + .24 * noise(seed + turn, 4) ** 2) * Math.min(1, (1 - life) / .28);
      drop((column + .2 + .6 * noise(seed + turn, 5)) * cell, (row + .2 + .6 * noise(seed + turn, 6)) * cell, radius, radius);
    }
  }

  const lane = unit * .15 * scale;
  const slant = height * Math.abs(lean);
  const trail = lane * (.6 + options.trail / 100 * 7);
  const span = height + trail + lane * 2;
  for (let column = -Math.ceil(slant / lane); column * lane < width + slant; column++) {
    const a = noise(column, 11), b = noise(column, 12), c = noise(column, 13);
    const path = (y) => (column + .5) * lane + (y - height / 2) * lean + lane * options.meander / 100
      * (.19 * Math.sin(y / lane * (.9 + a) + a * 7) + .08 * Math.sin(y / lane * (2.7 + b * 2) + b * 7));
    const clock = t * (.16 + a * .2) * unit / span + b;
    const turn = Math.floor(clock), phase = clock - turn;
    const radius = lane * (.11 + .075 * c);
    if (options.rainMode === 'streams' && noise(column, 14) < options.amount / 100 * .85) {
      context.lineCap = 'round';
      for (const [color, part, shift] of [['#0004', 1.1, 0], ['#fff5', .35, -.3]]) {
        context.strokeStyle = color;
        context.lineWidth = radius * part;
        context.beginPath();
        for (let y = 0; y <= height + radius; y += radius) {
          const x = path(y) + radius * (shift + .2 * Math.sin(y / lane * 7 - t * 5 + b * 7));
          if (y) context.lineTo(x, y);
          else context.moveTo(x, y);
        }
        context.stroke();
      }
    }
    if (noise(column + turn * 13, 15) > options.amount / 100 * .9) continue;
    const stops = 3 + Math.floor(c * 4);
    const head = -lane + (phase + .92 * Math.sin(phase * Math.PI * 2 * stops) / (Math.PI * 2 * stops)) * span;
    for (let y = Math.floor(head / (radius * 2.1)) * radius * 2.1 - radius * 2.1; y > head - trail && y > 0; y -= radius * 2.1) {
      const fade = 1 - (head - y) / trail;
      const size = noise(Math.round(y / radius), column);
      if (size >= .3) drop(path(y) + (size - .65) * radius * .7, y, radius * (.22 + .3 * size) * fade, radius * (.22 + .3 * size) * fade);
    }
    drop(path(head), head, radius, radius * 1.3);
  }

  const since = (t * .12 / .35 % 1) / .12 - noise(Math.floor(time * .12), 77) * 5;
  if (options.lightning && since > 0 && since < 1) {
    context.globalCompositeOperation = 'source-atop';
    context.globalAlpha = Math.min(.85, Math.exp(-since * 9) * options.lightning / 100);
    context.fillStyle = '#dbe8ff';
    context.fillRect(0, 0, width, height);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }
}
