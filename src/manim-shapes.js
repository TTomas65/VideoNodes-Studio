// The configurable blocks of the block library: each turns the chosen options into block code.
const quoted = (value) => JSON.stringify(value);
const number = (value) => Number(Number(value).toFixed(3));
const linesOf = (value) => value.split('\n').map((line) => line.trim()).filter(Boolean);

const fit = (name) => `if ${name}.width > config.frame_width - 1:
    ${name}.scale_to_fit_width(config.frame_width - 1)
if ${name}.height > config.frame_height - 1:
    ${name}.scale_to_fit_height(config.frame_height - 1)`;

// ── pointing and highlighting ──
/** `angle` is where the arrow points, counterclockwise from the right, in degrees. */
export const arrowCode = ({ angle, color, length, thickness }) => `angle = ${number(angle)} * DEGREES
direction = np.array([np.cos(angle), np.sin(angle), 0])
arrow = Arrow(-direction * ${number(length / 2)}, direction * ${number(length / 2)}, buff=0, color=${quoted(color)}, stroke_width=${number(thickness)})
self.play(GrowArrow(arrow))
self.play(arrow.animate.shift(0.25 * direction), rate_func=there_and_back)
self.wait(1)
`;

const fillArguments = ({ filled, fill, fillOpacity }) =>
  filled ? `, fill_color=${quoted(fill)}, fill_opacity=${number(fillOpacity)}` : ', fill_opacity=0';

export function frameCode(options) {
  const { width, height, radius, thickness, color } = options;
  const corner = Math.min(radius, width / 2, height / 2);
  const shape = corner > 0 ? `RoundedRectangle(corner_radius=${number(corner)}, ` : 'Rectangle(';
  return `box = ${shape}width=${number(width)}, height=${number(height)}, color=${quoted(color)}, stroke_width=${number(thickness)}${fillArguments(options)})
self.play(${options.filled ? 'FadeIn(box, scale=0.9)' : 'Create(box)'})
self.play(Indicate(box, scale_factor=1.1, color=${quoted(color)}))
self.wait(1)
`;
}

export const ellipseCode = (options) => `ring = Ellipse(width=${number(options.width)}, height=${number(options.height)}, color=${quoted(options.color)}, stroke_width=${number(options.thickness)}${fillArguments(options)})
self.play(Create(ring), run_time=1.2)
self.wait(1.8)
`;

export const underlineCode = ({ length, thickness, color, style }) => {
  const half = number(length / 2);
  const line = style === 'wavy'
    ? `line = VMobject(color=${quoted(color)}, stroke_width=${number(thickness)})
line.set_points_as_corners([np.array([x, 0.12 * np.sin(x * 2 * PI / 0.8), 0]) for x in np.linspace(${-half}, ${half}, 200)])`
    : `line = Line(${-half} * RIGHT, ${half} * RIGHT, color=${quoted(color)}, stroke_width=${number(thickness)})`;
  const second = style === 'double' ? '\nline = VGroup(line, line.copy().shift(0.18 * DOWN))' : '';
  return `${line}${second}
self.play(Create(line), run_time=1)
self.wait(2)
`;
};

export const braceDirections = { down: 'DOWN', up: 'UP', left: 'LEFT', right: 'RIGHT' };

export function braceCode({ length, color, direction, label }) {
  const side = braceDirections[direction] ?? 'DOWN';
  const across = direction === 'down' || direction === 'up';
  const half = number(length / 2);
  const ends = across ? `${-half} * RIGHT, ${half} * RIGHT` : `${half} * UP, ${-half} * UP`;
  const text = linesOf(label);
  return `side = Line(${ends})
brace = Brace(side, direction=${side}, color=${quoted(color)})
${text.length ? `label = Text(${quoted(text.join(' '))}, font_size=36, color=${quoted(color)}).next_to(brace, ${side})
group = VGroup(brace, label).move_to(ORIGIN)
${fit('group')}
self.play(GrowFromCenter(brace), FadeIn(label))` : `brace.move_to(ORIGIN)
self.play(GrowFromCenter(brace))`}
self.wait(2)
`;
}

export function markCode({ kind, size, thickness, color }) {
  const half = number(size / 2);
  const strokes = kind === 'cross'
    ? [[[-half, half], [half, -half]], [[half, half], [-half, -half]]]
    : [[[-half, 0], [-half / 3, -half * 0.65], [half, half * 0.65]]];
  return `strokes = ${JSON.stringify(strokes.map((points) => points.map((point) => point.map(number))))}
mark = VGroup(*[VMobject(color=${quoted(color)}, stroke_width=${number(thickness)}).set_points_as_corners(
    [np.array([x, y, 0]) for x, y in points]) for points in strokes])
for stroke in mark:
    self.play(Create(stroke), run_time=0.5)
self.play(Indicate(mark, scale_factor=1.15, color=${quoted(color)}))
self.wait(1)
`;
}

// ── flat and solid shapes ──
const regular = (sides, turn = 90) => Array.from({ length: sides }, (_, index) => {
  const angle = (turn + index * 360 / sides) * Math.PI / 180;
  return [Math.cos(angle), Math.sin(angle)];
});

/** Outlines within [-1, 1]; `sharp: false` marks a curve drawn as many short sides. */
export const flatShapes = {
  circle: { label: 'Kör', points: regular(96), sharp: false },
  ellipse: { label: 'Ellipszis', points: regular(96).map(([x, y]) => [x * 1.4, y * 0.9]), sharp: false },
  square: { label: 'Négyzet', points: [[1, 1], [-1, 1], [-1, -1], [1, -1]] },
  rectangle: { label: 'Téglalap', points: [[1.5, 0.9], [-1.5, 0.9], [-1.5, -0.9], [1.5, -0.9]] },
  triangle: { label: 'Háromszög', points: regular(3).map(([x, y]) => [x * 1.15, y * 1.15 - 0.25]) },
  rightTriangle: { label: 'Derékszögű háromszög', points: [[-1.2, 0.9], [-1.2, -0.9], [1.2, -0.9]] },
  rhombus: { label: 'Rombusz', points: [[0, 1.2], [-0.8, 0], [0, -1.2], [0.8, 0]] },
  parallelogram: { label: 'Paralelogramma', points: [[1.5, 0.8], [-0.7, 0.8], [-1.5, -0.8], [0.7, -0.8]] },
  trapezoid: { label: 'Trapéz', points: [[0.8, 0.8], [-0.8, 0.8], [-1.5, -0.8], [1.5, -0.8]] },
  pentagon: { label: 'Ötszög', points: regular(5) },
  hexagon: { label: 'Hatszög', points: regular(6, 0) },
  star: { label: 'Csillag', points: regular(10).map(([x, y], index) => index % 2 ? [x * 0.45, y * 0.45] : [x * 1.15, y * 1.15]) },
};

export const solidShapes = {
  cube: { label: 'Kocka' },
  cuboid: { label: 'Téglatest' },
  sphere: { label: 'Gömb' },
  cylinder: { label: 'Henger' },
  cone: { label: 'Kúp' },
  torus: { label: 'Tórusz' },
  pyramid: { label: 'Négyzet alapú gúla' },
  tetrahedron: { label: 'Tetraéder' },
  octahedron: { label: 'Oktaéder' },
  prism: { label: 'Háromszög alapú hasáb' },
  hexPrism: { label: 'Hatszög alapú hasáb' },
};

export const shapeStyles = { edges: 'Csak élek', faces: 'Színes felület', checker: 'Kockarácsos felület' };

export function flatShapeCode({ shape, style, opacity, color, second, edge, size }) {
  const { points } = flatShapes[shape] ?? flatShapes.square;
  const corners = JSON.stringify(points.map((point) => point.map((value) => number(value * size))));
  const paint = style === 'faces' ? `, fill_color=${quoted(color)}, fill_opacity=${number(opacity)}` : ', fill_opacity=0';
  const outline = `outline = Polygon(*[[x, y, 0] for x, y in corners], color=${quoted(edge)}, stroke_width=5${paint})`;
  if (style !== 'checker') {
    return `corners = ${corners}
${outline}
self.play(Create(outline), run_time=1.5)
self.wait(2.5)
`;
  }
  // Each grid cell is cut to the outline, so the pattern ends exactly at the sides.
  return `corners = ${corners}

def cut(polygon, axis, limit, keep):
    result = []
    for a, b in zip(polygon, polygon[1:] + polygon[:1]):
        inside, next_inside = keep * (a[axis] - limit) >= 0, keep * (b[axis] - limit) >= 0
        if inside:
            result.append(a)
        if inside != next_inside:
            t = (limit - a[axis]) / (b[axis] - a[axis])
            result.append([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
    return result

xs, ys = [x for x, y in corners], [y for x, y in corners]
step = max(max(xs) - min(xs), max(ys) - min(ys)) / 8
cells = VGroup()
for i in range(8):
    for j in range(8):
        left, bottom = min(xs) + i * step, min(ys) + j * step
        piece = corners
        for axis, limit, keep in ((0, left, 1), (0, left + step, -1), (1, bottom, 1), (1, bottom + step, -1)):
            piece = cut(piece, axis, limit, keep) if piece else piece
        if len(piece) > 2:
            cells.add(Polygon(*[[x, y, 0] for x, y in piece], stroke_width=0,
                              fill_color=${quoted(color)} if (i + j) % 2 == 0 else ${quoted(second)}, fill_opacity=${number(opacity)}))
${outline}
self.play(FadeIn(cells), Create(outline), run_time=1.5)
self.wait(2.5)
`;
}

// Every solid is a list of flat faces: curved ones as a mesh of small quadrangles (`rows` is
// its second dimension), coarser when only the edges are drawn. `caps` closes its flat ends.
const solidFaces = {
  cube: () => ({ faces: `faces = box(1.4, 1.4, 1.4)` }),
  cuboid: () => ({ faces: `faces = box(2.2, 1.3, 1.0)` }),
  sphere: (wire) => ({ rows: wire ? 10 : 14, faces: `faces = mesh(lambda u, v: [1.8 * np.sin(v) * np.cos(u), 1.8 * np.sin(v) * np.sin(u), 1.8 * np.cos(v)], (0, TAU, ${wire ? 16 : 28}), (0, PI, ${wire ? 10 : 14}))` }),
  cylinder: (wire) => ({ rows: wire ? 1 : 6, caps: ['ring(1.3, -1.5, n)', 'ring(1.3, 1.5, n)'],
    faces: `n = ${wire ? 20 : 32}
faces = mesh(lambda u, v: [1.3 * np.cos(u), 1.3 * np.sin(u), v], (0, TAU, n), (-1.5, 1.5, ${wire ? 1 : 6}))` }),
  cone: (wire) => ({ rows: wire ? 1 : 6, caps: ['ring(1.6, -1.5, n)'],
    faces: `n = ${wire ? 20 : 32}
faces = mesh(lambda u, v: [1.6 * (1 - v) * np.cos(u), 1.6 * (1 - v) * np.sin(u), 3 * v - 1.5], (0, TAU, n), (0, 1, ${wire ? 1 : 6}))` }),
  torus: (wire) => ({ rows: wire ? 8 : 14, faces: `faces = mesh(lambda u, v: [(1.6 + 0.6 * np.cos(v)) * np.cos(u), (1.6 + 0.6 * np.cos(v)) * np.sin(u), 0.6 * np.sin(v)], (0, TAU, ${wire ? 20 : 32}), (0, TAU, ${wire ? 8 : 14}))` }),
  pyramid: () => ({ faces: `base = [[1.5, 1.5, -1.2], [-1.5, 1.5, -1.2], [-1.5, -1.5, -1.2], [1.5, -1.5, -1.2]]
faces = [base] + [[base[k], base[(k + 1) % 4], [0, 0, 1.5]] for k in range(4)]` }),
  tetrahedron: () => ({ faces: `p = [[1.4 * x, 1.4 * y, 1.4 * z] for x, y, z in ((1, 1, 1), (1, -1, -1), (-1, 1, -1), (-1, -1, 1))]
faces = [[p[0], p[1], p[2]], [p[0], p[3], p[1]], [p[0], p[2], p[3]], [p[1], p[3], p[2]]]` }),
  octahedron: () => ({ faces: `r = 2.1
faces = [[[a * r, 0, 0], [0, b * r, 0], [0, 0, c * r]] for a in (1, -1) for b in (1, -1) for c in (1, -1)]` }),
  prism: () => ({ faces: `faces = prism(3, 1.7, 1.5)` }),
  hexPrism: () => ({ faces: `faces = prism(6, 1.5, 1.4)` }),
};

const solidHelpers = `def box(a, b, c):
    p = lambda x, y, z: [x * a, y * b, z * c]
    return [[p(-1, -1, s), p(1, -1, s), p(1, 1, s), p(-1, 1, s)] for s in (-1, 1)] + [
        [p(-1, s, -1), p(1, s, -1), p(1, s, 1), p(-1, s, 1)] for s in (-1, 1)] + [
        [p(s, -1, -1), p(s, 1, -1), p(s, 1, 1), p(s, -1, 1)] for s in (-1, 1)]

def ring(r, z, n):
    return [[r * np.cos(a), r * np.sin(a), z] for a in np.linspace(0, TAU, n, endpoint=False)]

def prism(n, r, h):
    low, high = ring(r, -h, n), ring(r, h, n)
    return [low, high] + [[low[k], low[(k + 1) % n], high[(k + 1) % n], high[k]] for k in range(n)]

def mesh(f, us, vs):
    u, v = np.linspace(*us[:2], us[2] + 1), np.linspace(*vs[:2], vs[2] + 1)
    return [[f(u[i], v[j]), f(u[i + 1], v[j]), f(u[i + 1], v[j + 1]), f(u[i], v[j + 1])]
            for i in range(us[2]) for j in range(vs[2])]`;

// Flat sides are divided up for the check pattern; a curved mesh already is.
const tiles = `def tiles(face, n=4):
    p = [np.array(point, dtype=float) for point in face]
    if len(p) == 4:
        at = lambda s, t: (p[0] * (1 - s) + p[1] * s) * (1 - t) + (p[3] * (1 - s) + p[2] * s) * t
        return [((i + j) % 2, [at(i / n, j / n), at((i + 1) / n, j / n), at((i + 1) / n, (j + 1) / n), at(i / n, (j + 1) / n)])
                for i in range(n) for j in range(n)]
    if len(p) == 3:
        at = lambda i, j: p[0] + (p[1] - p[0]) * i / n + (p[2] - p[0]) * j / n
        up = [(0, [at(i, j), at(i + 1, j), at(i, j + 1)]) for i in range(n) for j in range(n - i)]
        down = [(1, [at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]) for i in range(n) for j in range(n - i - 1)]
        return up + down
    centre = sum(p) / len(p)
    pieces = []
    for k in range(len(p)):
        a, b = p[k], p[(k + 1) % len(p)]
        near_a, near_b = (a + centre) / 2, (b + centre) / 2
        pieces += [(k % 2, [a, b, near_b, near_a]), ((k + 1) % 2, [near_a, near_b, centre])]
    return pieces`;

export function solidShapeCode({ shape, style, opacity, color, second, edge, size, rotate }) {
  const wire = style === 'edges';
  const { faces, rows, caps = [] } = (solidFaces[shape] ?? solidFaces.cube)(wire);
  const polygon = (points, fill, stroke) => `Polygon(*[np.array(point) * ${number(size)} for point in ${points}], fill_color=${fill}, fill_opacity=${wire ? 0 : number(opacity)}, color=${quoted(edge)}, stroke_width=${stroke})`;
  const both = `${quoted(color)} if shade == 0 else ${quoted(second)}`;
  const ends = caps.join(', ');
  let body;
  if (style === 'checker' && rows) {
    body = `solid = VGroup()
for index, face in enumerate(faces):
    # Columns and rows of the mesh give the check pattern.
    shade = (index % ${rows} + index // ${rows}) % 2
    solid.add(${polygon('face', both, 0.5)})${ends && `\nsolid.add(*[${polygon('face', quoted(second), 0.5)} for face in [${ends}]])`}`;
  } else if (style === 'checker') {
    body = `${tiles}

solid = VGroup()
for side in faces:
    for shade, face in tiles(side):
        solid.add(${polygon('face', both, 0.5)})`;
  } else {
    body = `${ends && `faces += [${ends}]\n`}solid = VGroup(*[${polygon('face', quoted(color), wire ? 2.5 : rows ? 0.8 : 3)} for face in faces])`;
  }
  return `${solidHelpers}

self.set_camera_orientation(phi=68 * DEGREES, theta=-50 * DEGREES)
${faces}
${body}
self.play(FadeIn(solid), run_time=1.2)
${rotate ? `self.begin_ambient_camera_rotation(rate=0.5)
self.wait(5)` : 'self.wait(3)'}
`;
}
