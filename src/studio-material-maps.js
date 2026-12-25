const tau = 2 * Math.PI;
const fract = (x) => x - Math.floor(x);
const clamp = (x) => Math.min(1, Math.max(0, x));
const wrap = (x, count) => (x % count + count) % count;
const smooth = (value) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const wave = (x) => .5 + .5 * Math.cos(tau * x);
const distance = (x) => Math.abs(x - Math.round(x));
const line = (x, width) => 1 - smooth(distance(x) / width);

function hash(x, y) {
  const bits = Math.imul(x ^ 881, 0x9e3779b1) ^ Math.imul(y ^ 751, 0x85ebca77);
  return ((Math.imul(bits ^ (bits >>> 15), 0x27d4eb2d) ^ (bits >>> 13)) >>> 0) / 4294967296;
}

function noise(u, v, nx, ny = nx) {
  const x = u * nx, y = v * ny;
  const left = wrap(Math.floor(x), nx), top = wrap(Math.floor(y), ny);
  const right = (left + 1) % nx, bottom = (top + 1) % ny;
  const a = smooth(fract(x)), b = smooth(fract(y));
  return mix(mix(hash(left, top), hash(right, top), a), mix(hash(left, bottom), hash(right, bottom), a), b);
}

function cells(u, v, nx, ny = nx) {
  const x = u * nx, y = v * ny;
  let near = Infinity, next = Infinity, seed = 0, dx = 0, dy = 0;
  for (let j = Math.floor(y) - 1; j <= Math.floor(y) + 1; j++) {
    for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
      const a = wrap(i, nx), b = wrap(j, ny);
      const sx = x - i - .23 - .54 * hash(a, b + 51);
      const sy = y - j - .23 - .54 * hash(a + 91, b);
      const d = sx * sx + sy * sy;
      if (d < near) { next = near; near = d; seed = hash(a, b); dx = sx; dy = sy; }
      else if (d < next) next = d;
    }
  }
  return { gap: Math.sqrt(next) - Math.sqrt(near), seed, dx, dy };
}

function panels(x, y, nx, ny, offset = 0) {
  const row = Math.floor(y * ny);
  const u = x * nx + row * offset;
  const edge = Math.min(distance(u), distance(y * ny));
  return [edge, hash(wrap(Math.floor(u), nx), wrap(row, ny)), fract(y * ny)];
}

function weave(x, y, count, skip = 1, open = 0) {
  const u = x * count, v = y * count;
  const along = wrap(Math.floor(u) + Math.floor(v), skip + 1) < skip;
  const cross = fract(along ? v : u), length = fract(along ? u : v);
  const rib = Math.sin(Math.PI * cross);
  const fibres = wave(cross * 5 + noise(x, y, 35) * .17);
  const alpha = open ? smooth((Math.max(rib, Math.sin(Math.PI * length)) - open) * 9) : 1;
  return [.19 + rib * (along ? .60 : .48) + fibres * .12, rib * .57 + fibres * .063, alpha];
}

function chevrons(x, y, scale) {
  const column = Math.floor(x * scale);
  const u = fract(x * scale);
  const v = y * scale * 2 + (column & 1 ? u : 1 - u);
  return [Math.min(distance(u), distance(v)), hash(wrap(column, scale), wrap(Math.floor(v), scale * 2))];
}

function factoryPattern(id, x, y, fine, macro) {
  switch (id) {
    case 'braid': return weave(x + y, y - x, 20, 3);
    case 'carbon': return weave(x, y, 44);
    case 'metalWeave': return weave(x, y, 18, 2);
    case 'canvas': return weave(x + y, y - x, 36);
    case 'burlap': return weave(x, y, 34, 1, .52);
    case 'openBurlap': return weave(x, y, 28, 1, .68);
    case 'perforation':
    case 'dimples': {
      const count = id === 'perforation' ? 21 : 47;
      const rows = id === 'perforation' ? 26 : 40;
      const v = y * rows;
      const row = Math.round(v);
      const u = x * count + (row & 1) * .5 + (id === 'dimples' ? .19 * Math.sin(row * Math.PI / 4) : 0);
      const d = Math.hypot(distance(u), v - row);
      const rim = smooth((d - .30) * 13);
      return [.27 + rim * .60 + .10 * fine, rim * .68, id === 'perforation' ? smooth((d - .32) * 38 + .5) : 1];
    }
    case 'wire':
    case 'wavyWire': {
      const bend = id === 'wavyWire' ? .14 : .026;
      const a = (x + y) * 10, b = (x - y) * 10;
      const strand = Math.max(line(a + bend * Math.sin(tau * b), .071), line(b + bend * Math.sin(tau * a), .071));
      return [.48 + .39 * strand + .08 * fine, .76 * strand, smooth((strand - .12) * 2)];
    }
    case 'blueRibs':
    case 'creamFlutes':
    case 'darkFlutes': {
      const scale = id === 'blueRibs' ? 12 : id === 'creamFlutes' ? 34 : 43;
      const rib = 1 - line(x * scale, id === 'blueRibs' ? .08 : .22);
      const wear = smooth((macro + fine * .32 - .62) * 3);
      return [.38 + .42 * rib + .18 * fine - wear * .28, .57 * rib + .15 * wear + .14 * fine];
    }
    case 'tread':
    case 'fiveBars': {
      const bars = id === 'fiveBars';
      const u = x * (bars ? 10 : 18), v = y * (bars ? 10 : 20);
      const a = fract(u) - .5, b = fract(v) - .5;
      const flip = (Math.floor(u) + Math.floor(v)) & 1;
      const long = bars ? (flip ? a : b) : (a + (flip ? b : -b)) * .707;
      const short = bars ? distance((flip ? b : a) * 5) * .12 : (a - (flip ? b : -b)) * .707;
      const raised = 1 - smooth((Math.hypot(long / .40, short / (bars ? .035 : .16)) - .68) * 2.4);
      return [.24 + .57 * raised + .16 * macro, .68 * raised + .18 * fine];
    }
    case 'agedBands':
    case 'slats':
    case 'welds': {
      const u = y * (id === 'slats' ? 24 : id === 'agedBands' ? 6 : 5) + (id === 'welds' ? x : 0);
      const seam = line(u + .007 * fine, .075);
      const weather = macro * .56 + fine * .44;
      return [.31 + .59 * weather + (id === 'welds' ? .19 : -.16) * seam,
        .18 * weather + (id === 'welds' ? .35 * seam : .34 * (1 - seam)) + (id === 'slats' ? .21 * fract(u) : 0)];
    }
    case 'gridSteel':
    case 'lapSteel':
    case 'beech': {
      const beech = id === 'beech', stagger = id !== 'gridSteel';
      const [edge, seed, row] = panels(x, y, beech ? 5 : 6, beech ? 24 : stagger ? 10 : 8, stagger ? .5 : 0);
      const joint = smooth(edge * 43);
      const fibres = noise(x, y, beech ? 13 : 72, beech ? 111 : 12);
      return [.26 + joint * (.28 + .24 * seed + .15 * fibres), joint * (.23 + .064 * seed + (stagger && !beech ? .24 * row : 0)) + .09 * fibres];
    }
    case 'tarnish': {
      const scale = smooth((macro + .24 * fine - .52) * 5);
      return [.15 + .72 * scale + .12 * fine, .53 * (1 - scale) * fine + .23 * macro, 1, .22 * (1 - scale)];
    }
    case 'crystal': {
      const { gap, seed, dx, dy } = cells(x, y, 37, 37);
      const ridge = smooth(gap * 6);
      const angle = Math.floor((Math.atan2(dy, dx) / tau + .5) * 5) / 5 * tau;
      const slope = dx * Math.cos(angle) + dy * Math.sin(angle);
      return [.68 + .22 * seed + .10 * ridge, .79 * slope + ridge * .24 + seed * .12];
    }
    case 'leather': {
      const { gap, seed } = cells(x + (macro - .5) * .017, y, 39, 43);
      const dome = smooth(gap * 4.2);
      return [.47 + .33 * dome + fine * .11 + seed * .095, .48 * dome + .08 * fine];
    }
    case 'velvet':
    case 'boucle': {
      const loops = id === 'boucle' ? wave(fine * 1.65 + y * 75) * .64 + fine * .36 : fine;
      return [.16 + .50 * macro + .30 * loops, .38 * loops + .20 * macro];
    }
    case 'triangles': {
      const u = x * 16, v = y * 20;
      const joint = smooth(Math.min(distance(u), distance(v), distance(u + v), distance(u - v)) * 30);
      return [.38 + .44 * joint + .17 * fine, .26 * joint + .18 * macro + .10 * fine];
    }
    case 'hexSteel': {
      const u = x * 10, v = y * 12;
      let a = Infinity, b = Infinity, tint = 0;
      for (let row = Math.floor(v) - 1; row <= Math.floor(v) + 1; row++) {
        for (let col = Math.floor(u) - 1; col <= Math.floor(u) + 1; col++) {
          const d = (u - col - (row & 1) * .5) ** 2 + ((v - row) * .866) ** 2;
          if (d < a) { b = a; a = d; tint = hash(wrap(col, 10), wrap(row, 12)); }
          else b = Math.min(b, d);
        }
      }
      const rim = smooth((b - a) * 13);
      return [.16 + rim * (.42 + .23 * tint + .12 * fine), .38 * rim + .12 * fine];
    }
    case 'chevron':
    case 'herringbone': {
      const marble = id === 'herringbone';
      const [edge, tint] = chevrons(marble ? x + y : x, marble ? y - x : y, marble ? 10 : 7);
      const rim = smooth(edge * 36);
      const veins = marble ? line(x * 3 + y * 5 + macro * 1.5, .15) : 0;
      return [mix(marble ? .90 : .71, .31 + .32 * tint + .24 * macro + .23 * veins, rim), .31 * rim + .11 * fine + .08 * veins];
    }
    case 'scallops': {
      const u = x * 12, v = y * 14;
      const row = Math.floor(v);
      const a = distance(u + (row & 1) * .5), b = fract(v);
      const arc = Math.sqrt(Math.max(0, .26 - a * a));
      const seam = 1 - smooth(Math.min(Math.abs(b - arc), Math.abs(b - arc - .75)) * 30);
      return [.66 + .11 * macro + .18 * seam, .32 * (1 - seam) + .06 * fine];
    }
    case 'mahogany': {
      const mirrored = distance(x * 4);
      const ring = wave(mirrored * 19 + 1.8 * wave(y * 2) + .6 * macro);
      const fibres = noise(x, y, 176, 12);
      return [.17 + .53 * ring + .25 * fibres, .16 * ring + .10 * fibres];
    }
    case 'chisel': {
      const { gap, seed, dx, dy } = cells(x, y, 36, 7);
      const groove = smooth(gap * 4.1);
      return [.34 + .4 * groove + .17 * seed, .65 * groove + .21 * dx - .035 * dy];
    }
    case 'granite': return [.26 + .57 * smooth(fine * 1.3) + .18 * macro, .18 * fine + .06 * macro];
    case 'basalt': return [.22 + .37 * fine + .22 * macro, .087 * fine + .055 * macro];
    case 'blast': return [.43 + .51 * fine, .46 * fine + .025 * macro];
    case 'burnished': return [.29 + .61 * macro + .10 * fine, .12 * macro + .11 * fine];
    default: throw new Error('Unknown studio material pattern');
  }
}

export function studioMaterialMaps(recipe, size) {
  const count = size * size;
  const heights = new Float32Array(count);
  const maps = Object.fromEntries(['baseColor', 'normal', 'height', 'roughness', 'metallic', 'ao']
    .map(key => [key, new Uint8ClampedArray(count * 4)]));
  const rgb = (hex) => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
  const dark = rgb(recipe.dark), light = rgb(recipe.light);
  const grey = (map, i, value) => {
    map[i] = map[i + 1] = map[i + 2] = clamp(value) * 255;
    map[i + 3] = 255;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = y * size + x, pos = index * 4;
      const u = (x + .5) / size, v = (y + .5) / size;
      const fine = .63 * noise(u, v, 124) + .37 * hash(x, y);
      const macro = .60 * noise(u, v, 9) + .40 * noise(u, v, 28);
      const [tone, height, alpha = 1, rough = 0] = factoryPattern(recipe.pattern, u, v, fine, macro);
      for (let channel = 0; channel < 3; channel++) maps.baseColor[pos + channel] = mix(dark[channel], light[channel], clamp(tone));
      maps.baseColor[pos + 3] = alpha * 255;
      heights[index] = height;
      grey(maps.height, pos, .24 + height * .60);
      grey(maps.roughness, pos, recipe.roughness + (fine - .5) * .16 + rough);
      grey(maps.metallic, pos, recipe.metallic ? recipe.metallic - .10 * (1 - tone) : 0);
      grey(maps.ao, pos, .78 + clamp(height) * .22);
    }
  }
  const strength = size / 160;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pos = (y * size + x) * 4;
      const dx = (heights[y * size + wrap(x - 1, size)] - heights[y * size + wrap(x + 1, size)]) * strength;
      const dy = (heights[wrap(y + 1, size) * size + x] - heights[wrap(y - 1, size) * size + x]) * strength;
      const length = Math.hypot(dx, dy, 1);
      maps.normal[pos] = 127.5 + 127 * dx / length;
      maps.normal[pos + 1] = 127.5 + 127 * dy / length;
      maps.normal[pos + 2] = 127.5 + 127 / length;
      maps.normal[pos + 3] = 255;
    }
  }
  return maps;
}
