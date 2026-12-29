// Extra blocks of the block library. None is shown until the user loads it from the store;
// which ones are loaded is remembered by this browser.
import { useSyncExternalStore } from 'react';

/** `group` is the heading of the block library a loaded extension appears under. */
export const manimExtensions = {
  spotlight: { group: 'shape', name: 'Reflektorfény', description: 'Elsötétíti a képet, és csak a kiemelt részt hagyja világosan.' },
  callout: { group: 'shape', name: 'Szövegbuborék', description: 'Magyarázó buborék a kiemelendő pont felé mutató csúccsal.' },
  process: { group: 'shape', name: 'Folyamatábra', description: 'Lépések dobozokban, nyilakkal összekötve, egymás után megjelenve.' },
  progress: { group: 'shape', name: 'Százalékmutató', description: 'Felpörgő százalék gyűrűvel vagy sávval, felirattal.' },
  neural: { group: 'space', name: 'Neurális mátrixhálózat', description: 'A mesterséges intelligencia hálózata 3D-ben: neuronmátrixok, kapcsolatok és végigfutó jelek.' },
};

const key = 'videonodes-manim-extensions';
const listeners = new Set();
const read = () => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } };
let loaded = null;
const current = () => loaded ??= read();

export function setManimExtension(id, on) {
  const ids = current().split(' ').filter((item) => item in manimExtensions && item !== id);
  loaded = (on ? [...ids, id] : ids).join(' ');
  try { localStorage.setItem(key, loaded); } catch { /* kept until the page is closed */ }
  for (const listener of listeners) listener();
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The ids of the loaded extensions, in the order they were loaded. */
export const useManimExtensions = () => useSyncExternalStore(subscribe, current).split(' ').filter((id) => id in manimExtensions);

export const extensionDefaults = {
  spotlight: { shape: 'circle', x: 0, y: 0, width: 3.5, height: 3.5, dark: 0.75, ring: true, ringColor: '#facc15', seconds: 3 },
  callout: { text: null, direction: 'down', color: '#1e3a8a', border: '#93c5fd', textColor: '#ffffff', size: 34 },
  process: { text: null, direction: 'right', color: '#2563eb', textColor: '#ffffff', arrow: '#facc15', numbered: true, pause: 0.6 },
  progress: { style: 'ring', value: 75, label: null, color: '#22c55e', track: '#334155', textColor: '#ffffff', thickness: 22, seconds: 2.5 },
  neural: {
    layers: '5x5, 4x4, 3x3, 1x4', node: 'sphere', nodeColor: '#38bdf8', activeColor: '#fbbf24', lineColor: '#64748b',
    signalColor: '#f472b6', density: 0.3, plates: true, labels: true, title: null, passes: 3, rotate: true,
  },
};

export const spotlightShapes = { circle: 'Ellipszis', box: 'Téglalap' };
export const calloutDirections = { down: 'Lefelé', up: 'Felfelé', left: 'Balra', right: 'Jobbra' };
export const processDirections = { right: 'Vízszintesen', down: 'Függőlegesen' };
export const progressStyles = { ring: 'Gyűrű', bar: 'Sáv' };
export const neuronShapes = { sphere: 'Gömb', cube: 'Kocka' };

const py = (value) => JSON.stringify(value);
const num = (value) => String(Math.round(value * 1000) / 1000);
const flag = (value) => value ? 'True' : 'False';
const lines = (text) => String(text).split('\n').map((line) => line.trim()).filter(Boolean);

// `stay` leaves the end out, for a block that leaves with an exit effect of its own.
export const spotlightCode = ({ shape, x, y, width, height, dark, ring, ringColor, seconds, stay }) => {
  const hole = shape === 'circle' ? 'Ellipse(width=w, height=h)' : 'RoundedRectangle(width=w, height=h, corner_radius=min(0.3, w / 2, h / 2))';
  return `centre = np.array([${num(x)}, ${num(y)}, 0.0])

def hole(k):
    w, h = ${num(width)} * k, ${num(height)} * k
    return ${hole}.move_to(centre)

def shade(k, seen):
    screen = Rectangle(width=40, height=30)
    cover = Cutout(screen, hole(k), fill_color=BLACK, fill_opacity=${num(dark)} * seen, stroke_width=0)
    return VGroup(cover${ring ? `, hole(k).set_stroke(${py(ringColor)}, width=7, opacity=seen)` : ''})

light = shade(4, 0)
self.add(light)
self.play(UpdateFromAlphaFunc(light, lambda mob, a: mob.become(shade(4 - 3 * a, a))), run_time=1.2)
self.wait(${num(seconds)})
${stay ? '' : 'self.play(FadeOut(light), run_time=0.6)\n'}`;
};

export function calloutCode({ text, direction, color, border, textColor, size, stay }) {
  const side = { down: 'DOWN', up: 'UP', left: 'LEFT', right: 'RIGHT' }[direction] ?? 'DOWN';
  return `label = Text(${py(lines(text).join('\n'))}, font_size=${num(size)}, color=${py(textColor)})
half_w, half_h, r = label.width / 2 + 0.45, label.height / 2 + 0.35, 0.3
side = ${side}
# one outline, counterclockwise: four rounded corners, and the tip on the chosen side
outline = []
for k, (normal, corner) in enumerate([(RIGHT, (1, 1)), (UP, (-1, 1)), (LEFT, (-1, -1)), (DOWN, (1, -1))]):
    if np.allclose(normal, side):
        along = np.array([-normal[1], normal[0], 0])
        edge = normal * (half_w if normal[0] else half_h)
        outline += [edge - along * 0.3, edge + normal * 0.75, edge + along * 0.3]
    centre = np.array([corner[0] * (half_w - r), corner[1] * (half_h - r), 0])
    for angle in np.linspace(k * PI / 2, (k + 1) * PI / 2, 9):
        outline.append(centre + r * np.array([np.cos(angle), np.sin(angle), 0]))
edge = side * (half_w if side[0] else half_h)
bubble = VMobject(fill_color=${py(color)}, fill_opacity=0.95, stroke_color=${py(border)}, stroke_width=5)
bubble.set_points_as_corners(outline + outline[:1])
group = VGroup(bubble, label)
self.play(GrowFromPoint(group, edge + side * 0.8), run_time=0.8, rate_func=ease_out_back)
self.wait(2.5)
${stay ? '' : 'self.play(FadeOut(group, shift=side * 0.4), run_time=0.6)\n'}`;
}

export function processCode({ text, direction, color, textColor, arrow, numbered, pause }) {
  const steps = lines(text).slice(0, 8).map((line, index) => numbered ? `${index + 1}. ${line}` : line);
  const down = direction === 'down';
  return `steps = ${py(steps)}
labels = [Text(step, font_size=30, color=${py(textColor)}) for step in steps]
width = max(label.width for label in labels) + 0.6
height = max(label.height for label in labels) + 0.55
boxes = VGroup(*[VGroup(RoundedRectangle(width=width, height=height, corner_radius=0.2, fill_color=${py(color)}, fill_opacity=0.9, stroke_color=WHITE, stroke_width=2), label)
                 for label in labels]).arrange(${down ? 'DOWN' : 'RIGHT'}, buff=0.85)
arrows = VGroup(*[Arrow(a.get_${down ? 'bottom' : 'right'}(), b.get_${down ? 'top' : 'left'}(), buff=0.08, color=${py(arrow)}, stroke_width=7)
                  for a, b in zip(boxes[:-1], boxes[1:])])
chart = VGroup(boxes, arrows)
if chart.width > config.frame_width - 0.8:
    chart.scale_to_fit_width(config.frame_width - 0.8)
if chart.height > config.frame_height - 0.8:
    chart.scale_to_fit_height(config.frame_height - 0.8)
for i, box in enumerate(boxes):
    if i:
        self.play(GrowArrow(arrows[i - 1]), run_time=0.45)
    self.play(FadeIn(box, scale=0.6), run_time=0.55)
    self.wait(${num(pause)})
self.wait(1.5)
`;
}

export function progressCode({ style, value, label, color, track, textColor, thickness, seconds }) {
  const number = `def count(v):
    return Text(f"{round(v)}%", font_size=64, color=${py(textColor)})`;
  const name = lines(label).join(' ');
  const caption = name ? `name = Text(${py(name)}, font_size=34, color=${py(textColor)}).next_to(back, DOWN, buff=0.4)
self.play(FadeIn(name), run_time=0.4)` : '';
  if (style === 'bar') {
    return `${number}

back = Line(4.5 * LEFT, 4.5 * RIGHT, color=${py(track)}, stroke_width=${num(thickness * 2)})
bar = VMobject(color=${py(color)}, stroke_width=${num(thickness * 2)})
figure = count(0).next_to(back, UP, buff=0.45)

def fill(v):
    bar.become(Line(4.5 * LEFT, 4.5 * LEFT + RIGHT * max(0.001, 9 * v / 100), color=${py(color)}, stroke_width=${num(thickness * 2)}))
    figure.become(count(v).next_to(back, UP, buff=0.45))

fill(0)
self.play(FadeIn(back, bar, figure), run_time=0.4)
${caption}
self.play(UpdateFromAlphaFunc(VGroup(bar, figure), lambda _, a: fill(${num(value)} * a)), run_time=${num(seconds)}, rate_func=smooth)
self.wait(1.8)
`;
  }
  return `${number}

back = Circle(radius=2, color=${py(track)}, stroke_width=${num(thickness)})
ring = VMobject()
figure = count(0)

def fill(v):
    ring.become(Arc(radius=2, start_angle=PI / 2, angle=-TAU * max(0.001, v / 100), color=${py(color)}, stroke_width=${num(thickness)}))
    figure.become(count(v))

fill(0)
self.play(FadeIn(back, ring, figure), run_time=0.4)
${caption}
self.play(UpdateFromAlphaFunc(VGroup(ring, figure), lambda _, a: fill(${num(value)} * a)), run_time=${num(seconds)}, rate_func=smooth)
self.wait(1.8)
`;
}

export const maxNeurons = 130;

/** "5x5, 4x4, 1x4" as rows × columns per layer, within what can still be drawn smoothly. */
export function neuralLayers(text) {
  const layers = String(text).split(/[,;\n]+/).map((part) => {
    const size = /^\s*(\d+)(?:\s*[x×*]\s*(\d+))?\s*$/i.exec(part);
    if (!size) return null;
    const [rows, columns] = size[2] ? [Number(size[1]), Number(size[2])] : [1, Number(size[1])];
    return rows && columns ? [Math.min(6, rows), Math.min(8, columns)] : null;
  });
  if (!layers.every(Boolean) || layers.length < 2 || layers.length > 7) return null;
  // More neurons than this take too long to compute.
  return layers.reduce((sum, [rows, columns]) => sum + rows * columns, 0) <= maxNeurons ? layers : null;
}

export function neuralCode(options) {
  const { node, nodeColor, activeColor, lineColor, signalColor, density, plates, labels, title, passes, rotate } = options;
  const layers = neuralLayers(options.layers);
  const heading = lines(title).join(' ');
  return `# Layers as rows × columns of neurons; change them freely.
LAYERS = ${JSON.stringify(layers)}
DENSITY = ${num(density)}
NODE, ACTIVE = ManimColor(${py(nodeColor)}), ManimColor(${py(activeColor)})
self.set_camera_orientation(phi=74 * DEGREES, theta=-58 * DEGREES, zoom=1.1)
chance = np.random.default_rng(7)
# layers stand one behind the other along x, each a matrix in the y-z plane
gap = min(3.2, 9.5 / (len(LAYERS) - 1))
pitch = min(0.85, 4.2 / max(max(size) for size in LAYERS))
places = []
for i, (rows, columns) in enumerate(LAYERS):
    x = (i - (len(LAYERS) - 1) / 2) * gap
    places.append([np.array([x, (c - (columns - 1) / 2) * pitch, ((rows - 1) / 2 - r) * pitch])
                   for r in range(rows) for c in range(columns)])

def neuron(at):
    ${node === 'cube'
    ? 'return Cube(side_length=pitch * 0.45, fill_color=NODE, fill_opacity=1, stroke_width=1, stroke_color=WHITE).move_to(at)'
    : 'return Dot3D(at, radius=pitch * 0.24, color=NODE, resolution=(10, 10))'}

nodes = [VGroup(*[neuron(at) for at in layer]) for layer in places]
links = []
for left, right in zip(places[:-1], places[1:]):
    pairs = [(a, b) for a in range(len(left)) for b in range(len(right))]
    keep = min(len(pairs), max(len(right), round(len(pairs) * DENSITY)), 70)
    chosen = [pairs[k] for k in chance.choice(len(pairs), keep, replace=False)]
    links.append([(left[a], right[b], a, b) for a, b in chosen])
wires = [VGroup(*[Line(a, b, color=${py(lineColor)}, stroke_width=1.6, stroke_opacity=0.45) for a, b, _, _ in group]) for group in links]
${plates ? `frames = VGroup()
for (rows, columns), layer in zip(LAYERS, places):
    x, h, w = layer[0][0], rows * pitch / 2 + 0.08, columns * pitch / 2 + 0.08
    frames.add(Polygon([x, -w, -h], [x, w, -h], [x, w, h], [x, -w, h], stroke_color=NODE, stroke_width=2, stroke_opacity=0.6, fill_color=NODE, fill_opacity=0.08))
` : ''}${heading ? `title = Text(${py(heading)}, font_size=34).to_edge(UP, buff=0.35)
self.add_fixed_in_frame_mobjects(title)
` : ''}${labels ? `names = ["Bemenet / Input"] + ["Rejtett / Hidden"] * (len(LAYERS) - 2) + ["Kimenet / Output"]
legend = Text("  →  ".join(f"{name.split(' / ')[LANGUAGE]} {r}×{c}" for name, (r, c) in zip(names, LAYERS)), font_size=22, color=GREY_A)
if legend.width > config.frame_width - 0.6:
    legend.scale_to_fit_width(config.frame_width - 0.6)
self.add_fixed_in_frame_mobjects(legend.to_edge(DOWN, buff=0.3))
` : ''}${rotate ? 'self.begin_ambient_camera_rotation(rate=0.09)\n' : ''}${plates ? 'self.play(FadeIn(frames), run_time=0.6)\n' : ''}self.play(LaggedStart(*[FadeIn(layer, scale=0.5) for layer in nodes], lag_ratio=0.25), run_time=1.4)
self.play(LaggedStart(*[Create(group) for group in wires], lag_ratio=0.3), run_time=1.6)

def light(i, chosen, seconds=0.3):
    return [nodes[i][k].animate.set_color(ACTIVE if k in chosen else NODE) for k in range(len(places[i]))]

# signals run through the network, lighting the neurons they reach
for round_ in range(${Math.round(passes)}):
    lit = set(chance.choice(len(places[0]), max(1, len(places[0]) // 3), replace=False).tolist())
    self.play(*light(0, lit), run_time=0.3)
    for i, group in enumerate(links):
        sent = [(a, b, start, end) for start, end, a, b in group if a in lit]
        if not sent:
            sent = [(a, b, start, end) for start, end, a, b in group][:3]
        sent = [sent[k] for k in chance.permutation(len(sent))[:14]]
        sparks = VGroup(*[Dot3D(start, radius=pitch * 0.11, color=${py(signalColor)}, resolution=(6, 6)) for _, _, start, _ in sent])
        self.add(sparks)
        self.play(*[spark.animate.move_to(end) for spark, (_, _, _, end) in zip(sparks, sent)], run_time=0.7, rate_func=linear)
        self.remove(sparks)
        lit = {b for _, b, _, _ in sent}
        self.play(*light(i + 1, lit), run_time=0.25)
    winner = int(chance.choice(sorted(lit)))
    self.play(Indicate(nodes[-1][winner], scale_factor=1.9, color=ACTIVE), run_time=0.7)
    self.play(*[neuron.animate.set_color(NODE) for layer in nodes for neuron in layer], run_time=0.3)
self.wait(1)
`.replace('LANGUAGE', options.language === 'en' ? '1' : '0');
}
