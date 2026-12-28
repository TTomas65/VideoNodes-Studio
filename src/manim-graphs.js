// The function blocks of the block library: graph (2D, surface or space curve), moving tangent
// and Riemann sums, each with ready-made examples.
const quoted = (value) => JSON.stringify(value);
const number = (value, fallback = 0) => {
  const parsed = value === '' ? NaN : Number(value);
  return Number.isFinite(parsed) ? Number(parsed.toFixed(3)) : fallback;
};

export const pythonExpression = (value) => value.trim().replace(/\^/g, '**')
  // "3x" and "2(x + 1)" mean a product, as on paper.
  .replace(/(?<![\w.])(\d+(?:\.\d+)?)\s*(?=[xyt](?![A-Za-z])|\(|(?:sin|cos|tan|exp|log|sqrt|abs|pi)\b)/g, '$1*')
  .replace(/(?<![\w.])(sin|cos|tan|arcsin|arccos|arctan|sinh|cosh|tanh|exp|log|log10|sqrt|abs|pi|e)(?![\w])/g, 'np.$1');

export const graphKinds = { curve: '2D: y = f(x)', surface: '3D felület: z = f(x, y)', space: '3D görbe: x(t), y(t), z(t)' };

export const graphSamples = {
  curve: {
    wave: { name: 'Növekvő hullám', expr: 'sin(x) * x', from: -5, to: 5 },
    parabola: { name: 'Parabola', expr: 'x^2 - 4', from: -4, to: 4 },
    cubic: { name: 'Harmadfokú', expr: 'x^3 - 3x', from: -3, to: 3 },
    bell: { name: 'Haranggörbe', expr: 'exp(-x^2 / 2)', from: -4, to: 4 },
    damped: { name: 'Csillapodó rezgés', expr: 'exp(-x / 4) * cos(3 * x)', from: 0, to: 10 },
    hyperbola: { name: 'Hiperbola', expr: '1 / x', from: -5, to: 5 },
    logarithm: { name: 'Logaritmus', expr: 'log(x)', from: 0.05, to: 10 },
    tangent: { name: 'Tangens', expr: 'tan(x)', from: -5, to: 5 },
  },
  surface: {
    eggs: { name: 'Tojástartó', expr: 'sin(x) * cos(y)' },
    ripple: { name: 'Vízhullám', expr: 'sin(2 * sqrt(x^2 + y^2))' },
    saddle: { name: 'Nyeregfelület', expr: '(x^2 - y^2) / 4' },
    paraboloid: { name: 'Paraboloid', expr: '(x^2 + y^2) / 4 - 2' },
    hill: { name: 'Harang alakú domb', expr: '3 * exp(-(x^2 + y^2) / 3) - 1' },
  },
  space: {
    helix: { name: 'Térbeli spirál', x: '2 * cos(t)', y: '2 * sin(t)', z: 't / 4', from: -4, to: 4 },
    cone: { name: 'Kúpos spirál', x: 't / 5 * cos(t)', y: 't / 5 * sin(t)', z: 't / 4 - 2', from: 0, to: 5 },
    trefoil: { name: 'Lóhere-csomó', x: 'sin(t) + 2 * sin(2 * t)', y: 'cos(t) - 2 * cos(2 * t)', z: '-sin(3 * t)', from: 0, to: 2 },
    lissajous: { name: 'Lissajous-görbe', x: '3 * sin(3 * t)', y: '3 * sin(2 * t)', z: '2 * sin(5 * t)', from: 0, to: 2 },
    toroidal: { name: 'Tóruszspirál', x: '(2.5 + cos(12 * t)) * cos(t)', y: '(2.5 + cos(12 * t)) * sin(t)', z: 'sin(12 * t)', from: 0, to: 2 },
  },
};

export const tangentSamples = {
  sine: { name: 'Szinusz', expr: 'sin(x)', from: -3.5, to: 3.5 },
  parabola: { name: 'Parabola', expr: 'x^2 / 2', from: -3, to: 3 },
  cubic: { name: 'Szélsőértékek', expr: 'x^3 / 3 - x', from: -2.5, to: 2.5 },
  bell: { name: 'Haranggörbe', expr: '3 * exp(-x^2 / 2)', from: -3, to: 3 },
  exponential: { name: 'Exponenciális', expr: 'exp(x / 2)', from: -3, to: 3 },
  wave: { name: 'Növekvő hullám', expr: 'x * sin(x) / 2', from: -5, to: 5 },
};

export const riemannSamples = {
  parabola: { name: 'Parabola alatti terület', expr: '0.2 * x^2 + 0.5', from: 0, to: 5 },
  sine: { name: 'Szinusz egy félperiódusa', expr: 'sin(x)', from: 0, to: 3.142 },
  signed: { name: 'Előjeles terület', expr: 'x^3 - 4x', from: -2.2, to: 2.2 },
  bell: { name: 'Haranggörbe', expr: 'exp(-x^2 / 2)', from: -3, to: 3 },
  root: { name: 'Négyzetgyök', expr: 'sqrt(x)', from: 0, to: 6 },
  reciprocal: { name: '1/x (logaritmus)', expr: '1 / x', from: 1, to: 5 },
};

export const riemannMethods = { left: 'Bal oldali', center: 'Középpontos', right: 'Jobb oldali' };

export const graphDefaults = {
  graph: {
    kind: 'curve', sample: 'wave', expr: 'sin(x) * x', x: '2 * cos(t)', y: '2 * sin(t)', z: 't / 4', from: -5, to: 5, range: 3,
    color: '#58c4dd', second: '#236b8e', thickness: 5, label: true, grid: false, area: false, areaColor: '#3b82f6',
    opacity: 0.9, detail: 30, axes: true, rotate: true,
  },
  tangent: {
    sample: 'sine', expr: 'sin(x)', from: -3.5, to: 3.5, color: '#58c4dd', line: '#facc15', point: '#ff4d4d',
    slope: true, normal: false, triangle: false, seconds: 5,
  },
  riemann: {
    sample: 'parabola', expr: '0.2 * x^2 + 0.5', from: 0, to: 5, method: 'left', count: 5, refinements: 3,
    color: '#3b82f6', second: '#22c55e', line: '#facc15', sum: true,
  },
};

const range = (from, to) => {
  const low = number(from, -5);
  const high = number(to, 5);
  return high > low ? [low, high] : [low, low + 1];
};

// f, its values over the range, and axes that hold them.
const plane = (expr, from, to, height = 5.5) => `def f(x):
    return ${pythonExpression(expr)}

xs = np.linspace(${from}, ${to}, 2001)
with np.errstate(all="ignore"):
    ys = np.array([f(x) for x in xs], dtype=float)
finite = ys[np.isfinite(ys)]
low, high = np.percentile(finite, [2, 98]) if finite.size else (-1, 1)
low, high = min(float(low), 0.0) - 0.5, max(float(high), 0.0) + 0.5
axes = Axes(x_range=[${from}, ${to}, max(1, round(${number(to - from)} / 10))], y_range=[low, high, max(1, round((high - low) / 8))],
            x_length=min(11, config.frame_width - 1.5), y_length=min(${height}, config.frame_height - 2))`;

// Draw only where f exists and fits the axes, one piece between each pair of breaks.
const curve = (color, thickness) => `inside = np.isfinite(ys) & (ys >= low) & (ys <= high)
pieces = [[]]
for x, y, ok in zip(xs, ys, inside):
    if ok and pieces[-1] and abs(y - pieces[-1][-1][1]) > (high - low) / 2:
        pieces.append([])
    if ok:
        pieces[-1].append((x, y))
    elif pieces[-1]:
        pieces.append([])
graph = VGroup(*[VMobject(color=${quoted(color)}, stroke_width=${number(thickness, 5)}).set_points_as_corners([axes.c2p(x, y) for x, y in piece])
                 for piece in pieces if len(piece) > 1])`;

const corner = (text, color) => `label = Text(${quoted(text)}, font_size=32, color=${quoted(color)}).to_corner(UR)`;

function flatGraph(options) {
  const { expr, color, thickness, label, grid, area, areaColor } = options;
  const [from, to] = range(options.from, options.to);
  return `${plane(expr, from, to, 6)}
${curve(color, thickness)}
${grid ? `lines = VGroup(*[Line(axes.c2p(x, low), axes.c2p(x, high), stroke_width=1, stroke_opacity=0.3) for x in np.arange(np.ceil(${from}), ${to} + 0.001, max(1, round(${number(to - from)} / 10)))],
               *[Line(axes.c2p(${from}, y), axes.c2p(${to}, y), stroke_width=1, stroke_opacity=0.3) for y in np.arange(np.ceil(low), high, max(1, round((high - low) / 8)))])
self.play(FadeIn(lines), run_time=0.6)
` : ''}self.play(Create(axes))
${area ? `fill = VGroup(*[Polygon(*[axes.c2p(x, 0) for x in (piece[0][0], piece[-1][0])][::-1], *[axes.c2p(x, y) for x, y in piece],
                      stroke_width=0, fill_color=${quoted(areaColor)}, fill_opacity=0.35) for piece in pieces if len(piece) > 1])
` : ''}${label ? `${corner(`f(x) = ${expr.trim()}`, color)}
self.play(Create(graph), FadeIn(label), run_time=2)` : 'self.play(Create(graph), run_time=2)'}
${area ? 'self.play(FadeIn(fill))\n' : ''}self.wait(2)
`;
}

const turning = (rotate) => rotate ? `self.begin_ambient_camera_rotation(rate=0.4)
self.wait(5)` : 'self.wait(3)';

function surfaceGraph(options) {
  const { expr, color, second, opacity, detail, axes, rotate } = options;
  const reach = number(options.range, 3);
  const cells = Math.round(number(detail, 30));
  return `def f(x, y):
    return ${pythonExpression(expr)}

self.set_camera_orientation(phi=65 * DEGREES, theta=-45 * DEGREES)
axes = ThreeDAxes(x_range=[${-reach - 1}, ${reach + 1}], y_range=[${-reach - 1}, ${reach + 1}], z_range=[-3, 3])
surface = Surface(lambda u, v: axes.c2p(u, v, np.clip(f(u, v), -3, 3)),
                  u_range=[${-reach}, ${reach}], v_range=[${-reach}, ${reach}], resolution=(${cells}, ${cells}),
                  fill_opacity=${number(opacity, 0.9)}, checkerboard_colors=[${quoted(color)}, ${quoted(second)}])
${axes ? 'self.add(axes)\n' : ''}self.play(Create(surface), run_time=2)
${turning(rotate)}
`;
}

function spaceGraph(options) {
  const { x, y, z, color, thickness, axes, rotate } = options;
  const [from, to] = range(options.from, options.to);
  return `def point(t):
    return np.array([${[x, y, z].map(pythonExpression).join(', ')}], dtype=float)

self.set_camera_orientation(phi=70 * DEGREES, theta=-60 * DEGREES)
axes = ThreeDAxes()
curve = ParametricFunction(point, t_range=[${from} * PI, ${to} * PI, 0.02], color=${quoted(color)}, stroke_width=${number(thickness, 5)})
${axes ? 'self.add(axes)\n' : ''}self.play(Create(curve), run_time=3)
${turning(rotate)}
`;
}

export const graphCode = (options) => ({ curve: flatGraph, surface: surfaceGraph, space: spaceGraph }[options.kind] ?? flatGraph)(options);

export function tangentCode(options) {
  const { expr, color, line, point, slope, normal, triangle, seconds } = options;
  const [from, to] = range(options.from, options.to);
  const length = number(seconds, 5);
  return `${plane(expr, from, to)}
${curve(color, 5)}
position = ValueTracker(${from})

def slope_at(x):
    return float((f(x + 1e-4) - f(x - 1e-4)) / 2e-4)

def touch(x):
    return axes.c2p(x, f(x))

def through(x, direction, color):
    step = axes.c2p(x + 1, f(x) + direction) - touch(x)
    step = step / np.linalg.norm(step)
    return Line(touch(x) - 1.6 * step, touch(x) + 1.6 * step, color=color, stroke_width=5)

# The ends are kept a little inside the range, where the slope can be measured.
x = lambda: float(np.clip(position.get_value(), ${from} + 1e-3, ${to} - 1e-3))
moving = [always_redraw(lambda: through(x(), slope_at(x()), ${quoted(line)}))]
${normal ? `def normal():
    k = slope_at(x())
    direction = axes.c2p(x() + 1, f(x()) + k) - touch(x())
    across = np.array([-direction[1], direction[0], 0]) / np.linalg.norm(direction)
    return Line(touch(x()) - across, touch(x()) + across, color=GREY, stroke_width=3)

moving.append(always_redraw(normal))
` : ''}${triangle ? `moving.append(always_redraw(lambda: Polygon(touch(x()), axes.c2p(x() + 1, f(x())), axes.c2p(x() + 1, f(x()) + slope_at(x())),
                                     color=${quoted(line)}, stroke_width=2, fill_color=${quoted(line)}, fill_opacity=0.25)))
` : ''}${slope ? `moving.append(always_redraw(lambda: Text(f"m = {slope_at(x()):+.2f}", font_size=34, color=${quoted(line)}).to_corner(UR)))
` : ''}moving.append(always_redraw(lambda: Dot(touch(x()), color=${quoted(point)}, radius=0.1)))
self.play(Create(axes), Create(graph))
self.add(*moving)
self.play(position.animate.set_value(${to}), run_time=${length}, rate_func=linear)
self.wait(1)
`;
}

export function riemannCode(options) {
  const { expr, method, color, second, line, sum } = options;
  const [from, to] = range(options.from, options.to);
  const count = Math.max(1, Math.round(number(options.count, 5)));
  const refinements = Math.max(0, Math.round(number(options.refinements, 3)));
  const sample = { left: 0, center: 0.5, right: 1 }[method] ?? 0;
  return `${plane(expr, from, to)}
${curve(line, 5)}

def bars(n):
    width = ${number(to - from)} / n
    group, total = VGroup(), 0.0
    shades = color_gradient([${quoted(color)}, ${quoted(second)}], n)
    for k in range(n):
        left = ${from} + k * width
        value = float(np.nan_to_num(f(left + ${sample} * width)))
        total += value * width
        top = float(np.clip(value, low, high))
        group.add(Polygon(axes.c2p(left, 0), axes.c2p(left + width, 0), axes.c2p(left + width, top), axes.c2p(left, top),
                          color=WHITE, stroke_width=1 if n < 40 else 0.4, fill_color=shades[k], fill_opacity=0.65))
    return group, total
${sum ? `
def caption(n, total):
    return Text(f"n = {n}    Σ ≈ {total:.3f}", font_size=34).to_edge(UP)
` : ''}
n = ${count}
current, total = bars(n)
self.play(Create(axes), Create(graph))
${sum ? `label = caption(n, total)
self.play(FadeIn(current), FadeIn(label))` : 'self.play(FadeIn(current))'}
self.wait(0.8)
for _ in range(${refinements}):
    n *= 2
    finer, total = bars(n)
${sum ? `    renamed = caption(n, total)
    self.play(ReplacementTransform(current, finer), FadeOut(label), FadeIn(renamed))
    label = renamed` : '    self.play(ReplacementTransform(current, finer))'}
    current = finer
    self.wait(0.5)
self.wait(1.5)
`;
}
