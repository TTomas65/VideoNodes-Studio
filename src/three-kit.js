// What a block's code gets to work with, besides Three.js itself. It runs in the worker.
import * as THREE from 'three188';
import { RoundedBoxGeometry } from 'three188/addons/geometries/RoundedBoxGeometry.js';

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

// ── easing ──
function bezier(x1, y1, x2, y2) {
  const at = (a, b, s) => 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * b + s ** 3;
  return (p) => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    let low = 0;
    let high = 1;
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2;
      if (at(x1, x2, middle) < p) low = middle;
      else high = middle;
    }
    return at(y1, y2, (low + high) / 2);
  };
}

function bounce(a) {
  const n = 7.5625;
  const d = 2.75;
  if (a < 1 / d) return n * a * a;
  if (a < 2 / d) return n * (a - 1.5 / d) ** 2 + 0.75;
  if (a < 2.5 / d) return n * (a - 2.25 / d) ** 2 + 0.9375;
  return n * (a - 2.625 / d) ** 2 + 0.984375;
}

export const ease = {
  linear: (p) => p,
  inQuad: (p) => p * p,
  outQuad: (p) => 1 - (1 - p) ** 2,
  inOutQuad: (p) => p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2,
  inCubic: (p) => p ** 3,
  outCubic: (p) => 1 - (1 - p) ** 3,
  inOutCubic: (p) => p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2,
  outQuart: (p) => 1 - (1 - p) ** 4,
  inExpo: (p) => p <= 0 ? 0 : 2 ** (10 * p - 10),
  outExpo: (p) => p >= 1 ? 1 : 1 - 2 ** (-10 * p),
  outBack: (p) => 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2,
  inBack: (p) => 2.70158 * p ** 3 - 1.70158 * p * p,
  outElastic: (p) => p <= 0 ? 0 : p >= 1 ? 1 : 2 ** (-10 * p) * Math.sin((p * 10 - 0.75) * (2 * Math.PI) / 3) + 1,
  outBounce: bounce,
  // The four curves motion designers reach for: arrive, leave, travel, and overshoot.
  enter: bezier(0.16, 1, 0.3, 1),
  exit: bezier(0.7, 0, 0.84, 0),
  move: bezier(0.65, 0, 0.35, 1),
  overshoot: bezier(0.34, 1.56, 0.64, 1),
};

export function seeded(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state = state + 0x6d2b79f5 | 0;
    let value = Math.imul(state ^ state >>> 15, 1 | state);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

// ── materials ──
const presets = {
  plastic: { color: '#3b82f6', roughness: 0.35, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.2 },
  matte: { color: '#d8dbe2', roughness: 0.85, metalness: 0 },
  ceramic: { color: '#f4f1ea', roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 },
  rubber: { color: '#23252b', roughness: 0.75, metalness: 0, sheen: 0.4, sheenColor: '#6b7280' },
  velvet: { color: '#5b21b6', roughness: 0.9, sheen: 1, sheenColor: '#c4b5fd', sheenRoughness: 0.35 },
  carPaint: { color: '#c1121f', metalness: 0.55, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.04 },
  chrome: { color: '#ffffff', metalness: 1, roughness: 0.04 },
  silver: { color: '#e6e7ec', metalness: 1, roughness: 0.2 },
  gold: { color: '#ffcc66', metalness: 1, roughness: 0.18 },
  roseGold: { color: '#f2b5a3', metalness: 1, roughness: 0.2 },
  copper: { color: '#f29a6e', metalness: 1, roughness: 0.25 },
  bronze: { color: '#c89158', metalness: 1, roughness: 0.32 },
  brushed: { color: '#d5d8de', metalness: 1, roughness: 0.38, anisotropy: 0.85 },
  darkMetal: { color: '#3a3f4a', metalness: 1, roughness: 0.3 },
  glass: { color: '#ffffff', metalness: 0, roughness: 0.03, transmission: 1, thickness: 0.8, ior: 1.5, specularIntensity: 1, clearcoat: 1,
    clearcoatRoughness: 0.02, envMapIntensity: 1.5 },
  frosted: { color: '#ffffff', metalness: 0, roughness: 0.42, transmission: 1, thickness: 1.2, ior: 1.45, envMapIntensity: 1.2 },
  crystal: { color: '#ffffff', metalness: 0, roughness: 0, transmission: 1, thickness: 1.6, ior: 2, dispersion: 5, envMapIntensity: 1.6 },
  iridescent: { color: '#8f9bd6', metalness: 0.85, roughness: 0.16, iridescence: 1, iridescenceIOR: 1.8,
    iridescenceThicknessMinimum: 250, iridescenceThicknessMaximum: 700, envMapIntensity: 1.3 },
  neon: { color: '#0b0d12', emissive: '#22d3ee', emissiveIntensity: 2.4, roughness: 0.4 },
  hologram: { color: '#000000', emissive: '#38bdf8', emissiveIntensity: 1.2, transparent: true, opacity: 0.4, side: THREE.DoubleSide,
    depthWrite: false },
};
export const materialNames = Object.keys(presets);

/** A physical material from a preset. `color` also tints glass and crystal, and sets the light of neon and hologram. */
export function material(name = 'plastic', overrides = {}) {
  const preset = presets[name];
  if (!preset) throw new Error(`Unknown material "${name}". Use one of: ${materialNames.join(', ')}`);
  const settings = { ...preset, ...overrides };
  if (overrides.color !== undefined) {
    if (preset.transmission) Object.assign(settings, { color: '#ffffff', attenuationColor: new THREE.Color(overrides.color), attenuationDistance: overrides.attenuationDistance ?? 1.4 });
    else if (name === 'neon' || name === 'hologram') Object.assign(settings, { color: preset.color, emissive: overrides.emissive ?? overrides.color });
  }
  return new THREE.MeshPhysicalMaterial(settings);
}

const toMaterial = (value, fallback, color) => {
  if (value?.isMaterial) return value;
  return material(value ?? fallback, color === undefined ? {} : { color });
};

// ── shapes ──
function roundedRect(width, height, radius, shape = new THREE.Shape()) {
  const r = clamp(radius, 0, Math.min(width, height) / 2);
  const [x, y] = [-width / 2, -height / 2];
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.absarc(x + width - r, y + r, r, -Math.PI / 2, 0);
  shape.lineTo(x + width, y + height - r);
  shape.absarc(x + width - r, y + height - r, r, 0, Math.PI / 2);
  shape.lineTo(x + r, y + height);
  shape.absarc(x + r, y + height - r, r, Math.PI / 2, Math.PI);
  shape.lineTo(x, y + r);
  shape.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return shape;
}

function extruded(shape, depth, bevel) {
  const edge = Math.min(bevel, depth / 2 - 1e-3);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-3, depth - 2 * Math.max(0, edge)), bevelEnabled: edge > 0,
    bevelThickness: edge, bevelSize: edge, bevelOffset: -edge, bevelSegments: 4, curveSegments: 12 });
  geometry.center();
  return geometry;
}

// ── 3D and flat text ──
// A variable font may draw a letter with a contour that crosses itself, which cannot be filled:
// the small loops are cut off where the two edges meet.
function withoutLoops(points) {
  const area = (list) => Math.abs(THREE.ShapeUtils.area(list));
  const crossing = (a, b, c, d) => {
    const denominator = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    if (Math.abs(denominator) < 1e-12) return null;
    const p = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / denominator;
    const q = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / denominator;
    return p > 1e-6 && p < 1 - 1e-6 && q > 1e-6 && q < 1 - 1e-6 ? new THREE.Vector2(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p) : null;
  };
  let list = points.filter((point, index) => point.distanceToSquared(points[(index + 1) % points.length]) > 1e-12);
  search: for (let round = 0; round < 24; round++) {
    const count = list.length;
    for (let i = 0; i < count - 2; i++) {
      for (let j = i + 2; j < count - (i === 0 ? 1 : 0); j++) {
        const at = crossing(list[i], list[i + 1], list[j], list[(j + 1) % count]);
        if (!at) continue;
        const inner = [at, ...list.slice(i + 1, j + 1)];
        const outer = [...list.slice(0, i + 1), at, ...list.slice(j + 1)];
        list = area(inner) > area(outer) ? inner : outer;
        continue search;
      }
    }
    break;
  }
  return list;
}

const within = (polygon, point) => {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};

// A glyph as shapes with holes: a contour inside another one and wound the other way is a hole.
function glyphShapes(glyph, scale) {
  const paths = [];
  let path = null;
  for (const { command, args } of glyph.path.commands) {
    const p = args.map((value) => value * scale);
    if (command === 'moveTo') {
      path = new THREE.Path();
      paths.push(path);
      path.moveTo(p[0], p[1]);
    } else if (!path) continue;
    else if (command === 'lineTo') path.lineTo(p[0], p[1]);
    else if (command === 'quadraticCurveTo') path.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else if (command === 'bezierCurveTo') path.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5]);
  }
  const outlines = paths.map((item) => {
    const points = withoutLoops(item.getPoints(8));
    return { points, area: points.length > 2 ? THREE.ShapeUtils.area(points) : 0 };
  }).filter(({ area }) => Math.abs(area) > 1e-9).sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
  const shapes = [];
  outlines.forEach((outline, index) => {
    const parent = outlines.slice(0, index).findLast((other) => within(other.points, outline.points[0]));
    if (parent?.shape && Math.sign(parent.area) !== Math.sign(outline.area)) parent.shape.holes.push(new THREE.Path(outline.points));
    else {
      outline.shape = new THREE.Shape(outline.points);
      shapes.push(outline.shape);
    }
  });
  return shapes;
}

function capHeight(font) {
  return (font.capHeight > 0 ? font.capHeight : font.unitsPerEm * 0.7);
}

/** `context` gives the fonts, the pictures and how many pixels one unit of the frame covers. */
export function createKit(context) {
  const { root, fonts, images, disposables, frame } = context;
  const own = (item) => { disposables.add(item); return item; };

  function text3d(string, {
    size = 1, depth, bevel, font, weight = 800, material: look = 'chrome', color, align = 'center',
    letterSpacing = 0, lineHeight = 1.35, maxWidth = frame.width * 0.9,
  } = {}) {
    const face = fonts.outline(font ?? context.font, weight);
    const scale = size / capHeight(face);
    const thickness = depth ?? size * 0.28;
    const edge = bevel ?? size * 0.028;
    const surface = own(toMaterial(look, 'chrome', color));
    const group = new THREE.Group();
    const letters = [];
    const lines = String(string).split('\n');
    const cache = new Map();
    const widths = lines.map((line, row) => {
      const run = face.layout(line);
      const width = run.positions.reduce((sum, position) => sum + position.xAdvance * scale + letterSpacing * size, 0) - letterSpacing * size;
      const y = ((lines.length - 1) / 2 - row) * size * lineHeight - size / 2;
      let x = align === 'left' ? 0 : align === 'right' ? -width : -width / 2;
      run.glyphs.forEach((glyph, index) => {
        const position = run.positions[index];
        if (glyph.path.commands.length) {
          let made = cache.get(glyph.id);
          if (!made) {
            const shapes = glyphShapes(glyph, scale);
            if (shapes.length) {
              const geometry = own(new THREE.ExtrudeGeometry(shapes, { depth: thickness, bevelEnabled: edge > 0, bevelThickness: edge,
                bevelSize: edge * 0.75, bevelOffset: 0, bevelSegments: 4, curveSegments: 8 }));
              geometry.computeBoundingBox();
              const center = geometry.boundingBox.getCenter(new THREE.Vector3());
              geometry.translate(-center.x, -center.y, -center.z);
              made = { geometry, center };
              cache.set(glyph.id, made);
            }
          }
          if (made) {
            const mesh = new THREE.Mesh(made.geometry, surface);
            mesh.position.set(x + position.xOffset * scale + made.center.x, y + position.yOffset * scale + made.center.y, 0);
            mesh.userData.home = mesh.position.clone();
            mesh.userData.line = row;
            letters.push(mesh);
            group.add(mesh);
          }
        }
        x += position.xAdvance * scale + letterSpacing * size;
      });
      return width;
    });
    const width = Math.max(0, ...widths);
    const fit = maxWidth && width > maxWidth ? maxWidth / width : 1;
    group.scale.setScalar(fit);
    Object.assign(group, { letters, material: surface, width: width * fit, height: (size + (lines.length - 1) * size * lineHeight) * fit });
    return group;
  }

  function label(string, {
    size = 0.42, color = '#ffffff', font, weight = 600, align = 'center', maxWidth = frame.width * 0.9, lineHeight = 1.35,
    background, padding, radius, shadow = false, glow, letterSpacing = 0, uppercase = false,
  } = {}) {
    const family = fonts.css(font ?? context.font);
    const density = Math.min(260, context.density * 1.6);
    const canvas = new OffscreenCanvas(4, 4);
    const pen = canvas.getContext('2d');
    // `size` is the height of a capital letter; the font size follows from it.
    const pixels = size * density / 0.72;
    const pad = padding ?? (background ? size * 0.65 : size * 0.3);
    const texture = own(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    const surface = own(new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), surface);
    let shown = null;

    function draw(next) {
      const value = String(next);
      if (value === shown) return mesh;
      shown = value;
      const setup = () => {
        pen.font = `${weight} ${pixels}px ${family}`;
        pen.letterSpacing = `${letterSpacing * pixels}px`;
      };
      setup();
      const limit = maxWidth * density - pad * density * 2;
      const lines = [];
      for (const paragraph of (uppercase ? value.toUpperCase() : value).split('\n')) {
        let line = '';
        for (const word of paragraph.split(' ')) {
          const joined = line ? `${line} ${word}` : word;
          if (line && pen.measureText(joined).width > limit) {
            lines.push(line);
            line = word;
          } else line = joined;
        }
        lines.push(line);
      }
      const widest = Math.max(1, ...lines.map((line) => pen.measureText(line).width));
      const step = pixels * lineHeight;
      const width = Math.ceil(widest + pad * density * 2);
      const height = Math.ceil(step * lines.length + pad * density * 2);
      if (canvas.width !== width || canvas.height !== height) {
        // A texture cannot change its size; a new one takes its place.
        canvas.width = width;
        canvas.height = height;
        texture.dispose();
        mesh.geometry.dispose();
        mesh.geometry = own(new THREE.PlaneGeometry(width / density, height / density));
      } else pen.clearRect(0, 0, width, height);
      setup();
      if (background) {
        pen.fillStyle = background;
        pen.beginPath();
        pen.roundRect(0, 0, width, height, (radius ?? size * 0.5) * density);
        pen.fill();
      }
      pen.textBaseline = 'middle';
      pen.textAlign = align;
      pen.fillStyle = color;
      if (glow) Object.assign(pen, { shadowColor: glow === true ? color : glow, shadowBlur: pixels * 0.45 });
      else if (shadow) Object.assign(pen, { shadowColor: 'rgba(0,0,0,0.55)', shadowBlur: pixels * 0.22, shadowOffsetY: pixels * 0.06 });
      const x = align === 'left' ? pad * density : align === 'right' ? width - pad * density : width / 2;
      lines.forEach((line, index) => pen.fillText(line, x, pad * density + step * (index + 0.52)));
      pen.shadowColor = 'transparent';
      texture.needsUpdate = true;
      mesh.width = width / density;
      mesh.height = height / density;
      return mesh;
    }

    mesh.renderOrder = 10;
    mesh.setText = draw;
    return draw(string);
  }

  function picture(id, { width = 4, height, radius = 0.18, fit = 'cover', lit = false, placeholder = 'IMAGE', material: look } = {}) {
    const image = images.get(id);
    const ratio = image ? image.width / image.height : 16 / 10;
    const tall = height ?? width / ratio;
    const density = Math.min(512, context.density * 1.5);
    const canvas = new OffscreenCanvas(Math.max(2, Math.min(2048, Math.round(width * density))), Math.max(2, Math.min(2048, Math.round(tall * density))));
    const pen = canvas.getContext('2d');
    pen.beginPath();
    pen.roundRect(0, 0, canvas.width, canvas.height, radius / width * canvas.width);
    pen.clip();
    if (image) {
      const scale = (fit === 'contain' ? Math.min : Math.max)(canvas.width / image.width, canvas.height / image.height);
      const [w, h] = [image.width * scale, image.height * scale];
      pen.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    } else {
      const fill = pen.createLinearGradient(0, 0, canvas.width, canvas.height);
      fill.addColorStop(0, '#6366f1');
      fill.addColorStop(0.55, '#a855f7');
      fill.addColorStop(1, '#ec4899');
      pen.fillStyle = fill;
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.fillStyle = '#ffffffd0';
      pen.font = `700 ${Math.round(canvas.width / 10)}px ${fonts.css(context.font)}`;
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText(placeholder, canvas.width / 2, canvas.height / 2);
    }
    const texture = own(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const surface = own(look ?? (lit ? new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: 0.4 })
      : new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false })));
    if (look) Object.assign(surface, { map: texture, transparent: true, needsUpdate: true });
    const mesh = new THREE.Mesh(own(new THREE.PlaneGeometry(width, tall)), surface);
    Object.assign(mesh, { width, height: tall });
    return mesh;
  }

  function roundedBox(width = 1, height = 1, depth = 1, radius = 0.12, look = 'plastic', color) {
    const geometry = own(new RoundedBoxGeometry(width, height, depth, 5, Math.min(radius, width / 2, height / 2, depth / 2)));
    return new THREE.Mesh(geometry, own(toMaterial(look, 'plastic', color)));
  }

  function panel({ width = 5, height = 3, depth = 0.16, radius = 0.35, bevel = 0.04, material: look = 'frosted', color } = {}) {
    const mesh = new THREE.Mesh(own(extruded(roundedRect(width, height, radius), depth, bevel)), own(toMaterial(look, 'frosted', color)));
    Object.assign(mesh, { width, height, depth });
    return mesh;
  }

  function star({ outer = 1, inner = 0.46, points = 5, depth = 0.3, material: look = 'gold', color } = {}) {
    const shape = new THREE.Shape();
    for (let i = 0; i < points * 2; i++) {
      const angle = Math.PI / 2 + i * Math.PI / points;
      const radius = i % 2 ? inner : outer;
      shape[i ? 'lineTo' : 'moveTo'](Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    shape.closePath();
    return new THREE.Mesh(own(extruded(shape, depth, depth * 0.25)), own(toMaterial(look, 'gold', color)));
  }

  function phone({ screen = '', width = 3, material: look = 'darkMetal', color, placeholder = 'APP' } = {}) {
    const height = width * 2.08;
    const group = new THREE.Group();
    const body = panel({ width, height, depth: width * 0.09, radius: width * 0.16, bevel: width * 0.022, material: look, color });
    const display = picture(screen, { width: width * 0.9, height: height - width * 0.1, radius: width * 0.11, placeholder });
    display.position.z = width * 0.046 + 0.005;
    const notch = roundedBox(width * 0.3, width * 0.075, width * 0.012, width * 0.035, new THREE.MeshBasicMaterial({ color: '#050608' }));
    notch.position.set(0, height / 2 - width * 0.13, width * 0.052 + 0.006);
    group.add(body, display, notch);
    Object.assign(group, { width, height, screen: display });
    return group;
  }

  /** A curve that draws itself: mesh.draw(0..1). */
  function tube(points, { radius = 0.06, segments = 160, material: look = 'neon', color, closed = false, tension = 0.5 } = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => Array.isArray(p) ? new THREE.Vector3(...p) : p), closed, 'catmullrom', tension);
    const geometry = own(new THREE.TubeGeometry(curve, segments, radius, 12, closed));
    const mesh = new THREE.Mesh(geometry, own(toMaterial(look, 'neon', color)));
    const total = geometry.index.count;
    mesh.curve = curve;
    mesh.draw = (p) => geometry.setDrawRange(0, Math.floor(total * clamp(p) / 72) * 72);
    return mesh;
  }

  /**
   * Many copies of one shape, placed again at every frame: `place(dummy, i, t, r)` sets the
   * position, rotation and scale of copy `i`; `r` are four fixed random numbers of that copy.
   */
  function swarm(count, geometry, look, place, { seed = 7, colors } = {}) {
    const total = Math.round(clamp(count, 1, 3000));
    const mesh = new THREE.InstancedMesh(own(geometry), own(toMaterial(look, 'plastic')), total);
    const random = seeded(seed);
    const items = Array.from({ length: total }, () => [random(), random(), random(), random()]);
    const dummy = new THREE.Object3D();
    if (colors?.length) items.forEach((r, i) => mesh.setColorAt(i, new THREE.Color(colors[Math.floor(r[3] * colors.length) % colors.length])));
    mesh.update = (t) => {
      items.forEach((r, i) => {
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(1);
        place(dummy, i, t, r);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    mesh.update(0);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** A soft shadow under the objects, on an otherwise invisible floor at height `y`. */
  function contactShadow({ y = -3, size = 14, opacity = 0.45, blur = 2.4, height = 5 } = {}) {
    const shadow = { y, size, opacity, blur, height };
    context.shadows.push(shadow);
    return shadow;
  }

  function gradient(colors = ['#6366f1', '#ec4899'], { angle = 90 } = {}) {
    const canvas = new OffscreenCanvas(512, 512);
    const pen = canvas.getContext('2d');
    const a = angle * Math.PI / 180;
    const [dx, dy] = [Math.cos(a) * 256, Math.sin(a) * 256];
    const fill = pen.createLinearGradient(256 - dx, 256 - dy, 256 + dx, 256 + dy);
    colors.forEach((color, index) => fill.addColorStop(colors.length > 1 ? index / (colors.length - 1) : 0, color));
    pen.fillStyle = fill;
    pen.fillRect(0, 0, 512, 512);
    const texture = own(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  /** Shrinks an object that is wider or taller than allowed. */
  function fit(object, maxWidth = frame.width * 0.9, maxHeight = frame.height * 0.9) {
    const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
    const scale = Math.min(1, maxWidth / (size.x || 1), maxHeight / (size.y || 1));
    object.scale.multiplyScalar(scale);
    return object;
  }

  const kit = {
    ease,
    bezier,
    clamp,
    mix: (a, b, p) => a + (b - a) * p,
    /** How far a movement that starts at `start` and lasts `length` seconds is at time `t`: 0..1, eased. */
    prog(t, start, length = 0.6, curve = 'enter') {
      const shape = typeof curve === 'function' ? curve : ease[curve] ?? ease.enter;
      return shape(clamp((t - start) / Math.max(1e-4, length)));
    },
    /** A damped spring from 0 to 1 that starts at `start`. */
    spring(t, start = 0, { stiffness = 170, damping = 16 } = {}) {
      const s = t - start;
      if (s <= 0) return 0;
      const w = Math.sqrt(stiffness);
      const zeta = Math.min(0.999, damping / (2 * w));
      const wd = w * Math.sqrt(1 - zeta * zeta);
      return 1 - Math.exp(-zeta * w * s) * (Math.cos(wd * s) + zeta * w / wd * Math.sin(wd * s));
    },
    stagger: (index, each = 0.06) => index * each,
    float: (t, { speed = 1, amplitude = 0.15, phase = 0 } = {}) => Math.sin(t * speed * 2 + phase) * amplitude,
    random: (seed = 1) => seeded(Math.round(seed * 1000)),
    color: (value) => new THREE.Color(value),
    material: (name, overrides) => own(material(name, overrides)),
    text3d,
    label,
    picture,
    texture(id) {
      const image = images.get(id);
      if (!image) return null;
      const canvas = new OffscreenCanvas(image.width, image.height);
      canvas.getContext('2d').drawImage(image, 0, 0);
      const texture = own(new THREE.CanvasTexture(canvas));
      texture.colorSpace = THREE.SRGBColorSpace;
      return texture;
    },
    roundedBox,
    panel,
    star,
    phone,
    tube,
    swarm,
    contactShadow,
    gradient,
    fit,
    roundedRect,
    add: (...objects) => { root.add(...objects); return objects[0]; },
  };
  return kit;
}
