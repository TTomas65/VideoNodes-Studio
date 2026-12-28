// The example timelines of the load dialog: three one-minute films in English, built with the
// same generators as the block library.
import { bulletsCode, captionDefaults, lowerCode, textBoxCode, titleCode } from './manim-captions';
import { calloutCode, extensionDefaults, neuralCode, processCode, progressCode, spotlightCode } from './manim-extensions';
import { derivationCode, formulaCode, formulaDefaults } from './manim-formulas';
import { graphCode, graphDefaults, riemannCode, tangentCode } from './manim-graphs';
import { pictureCode, pictureDefaults } from './manim-picture';
import { braceCode, flatShapeCode, solidShapeCode, underlineCode } from './manim-shapes';

const block = (name, track, start, duration, code, place = {}) => ({ name, track, start, duration, code, ...place });

const title = (text, options) => titleCode(text, { ...captionDefaults.title, ...options });
const lower = (text, options) => lowerCode(text, { ...captionDefaults.lower, ...options });
const textbox = (text, options) => textBoxCode(text, { ...captionDefaults.textbox, ...options });
const bullets = (text, options) => bulletsCode(text, { ...captionDefaults.bullets, ...options });
const formula = (latex, options) => formulaCode(latex, { ...formulaDefaults.formula, ...options });
const extension = (id, build, options) => build({ ...extensionDefaults[id], ...options });

const neuralNetwork = () => [
  block('Title', 0, 0, 5.5, title('Inside a Neural Network', { size: 72, effect: 'gather', hold: 2 })),
  block('Tagline', 1, 2.5, 3, lower('How a machine learns to see patterns', { hold: 1 })),

  block('Key ideas', 0, 5.5, 8, bullets('Data goes in\nLayers find the patterns\nWeights are adjusted\nAn answer comes out',
    { marker: 'dot', size: 46, hold: 2.5 })),

  block('Training loop', 0, 13.5, 8, extension('process', processCode,
    { text: 'Collect data\nTrain the model\nTest it\nPredict', pause: 0.5 })),
  block('Loop caption', 1, 15, 6.5, lower('The same loop runs millions of times', { position: 'bottom', hold: 3 }), { y: -0.08 }),

  block('Network in 3D', 0, 21.5, 16, extension('neural', neuralCode,
    { layers: '5x5, 4x4, 3x3, 1x4', title: 'Signals travel layer by layer', passes: 2, language: 'en' })),

  block('Sigmoid formula', 0, 37.5, 9, formula('\\sigma(x) = \\frac{1}{1 + e^{-x}}',
    { effect: 'write', size: 1.6, boxed: true, hold: 4.5 }), { x: -0.25, scale: 0.75 }),
  block('Sigmoid curve', 1, 38.5, 8, graphCode({ ...graphDefaults.graph, sample: 'custom', expr: '1 / (1 + exp(-x))', from: -6, to: 6,
    label: false, area: true, grid: true, color: '#f472b6', areaColor: '#f472b6' }), { x: 0.24, scale: 0.55 }),
  block('Activation caption', 2, 39, 7, textbox('The activation function decides\nhow strongly a neuron fires',
    { align: 'center', hold: 4, size: 34 }), { y: 0.36 }),

  block('Accuracy ring', 0, 46.5, 7, extension('progress', progressCode,
    { value: 97, label: 'Accuracy on new pictures', seconds: 3 }), { x: -0.2, scale: 0.85 }),
  block('Callout', 1, 49, 4.5, extension('callout', calloutCode,
    { text: 'Learned, not programmed!', direction: 'left' }), { x: 0.24 }),

  block('Closing title', 0, 53.5, 6.5, title('Now you know the idea', { size: 68, effect: 'pop', hold: 3, underlineColor: '#fbbf24' })),
];

const calculus = () => [
  block('Title', 0, 0, 5, title('Calculus in Motion', { size: 76, effect: 'wave', hold: 2 })),

  block('Moving tangent', 1, 5, 9, tangentCode({ sample: 'cubic', expr: 'x^3 / 3 - x', from: -2.5, to: 2.3, color: '#58c4dd',
    line: '#facc15', point: '#ff4d4d', slope: true, normal: false, triangle: true, seconds: 6 })),
  block('Tangent caption', 0, 5.5, 8, lower('The derivative is the slope of the tangent', { hold: 5 })),

  block('Riemann sums', 1, 14, 10, riemannCode({ expr: '0.2 * x^2 + 0.5', from: 0, to: 5, method: 'center', count: 4,
    refinements: 4, color: '#3b82f6', second: '#22c55e', line: '#facc15', sum: true })),
  block('Riemann caption', 0, 15, 8.5, lower('More rectangles, a better area', { hold: 5.5, accent: '#22c55e' })),

  block('Derivation of x squared', 0, 24, 12, derivationCode([
    { latex: "f'(x) = \\lim_{h \\to 0} \\frac{(x+h)^2 - x^2}{h}", note: 'Start from the definition' },
    { latex: "f'(x) = \\lim_{h \\to 0} \\frac{2xh + h^2}{h}", note: 'Expand the square' },
    { latex: "f'(x) = \\lim_{h \\to 0} (2x + h)", note: 'Cancel h' },
    { latex: "f'(x) = 2x", note: 'Take the limit' },
  ], { ...formulaDefaults.derivation, pause: 0.95 })),

  block('Fundamental theorem', 0, 36, 7, formula('\\int_a^b f(x)\\,dx = F(b) - F(a)',
    { effect: 'gather', size: 1.7, boxed: true, hold: 3 })),
  block('Theorem title', 1, 36, 7, title('The fundamental theorem', { size: 46, effect: 'slideUp', hold: 4, underline: false }),
    { y: -0.3 }),
  block('Brace', 2, 39, 4, braceCode({ length: 8, color: '#58c4dd', direction: 'down', label: 'area = change of F' }), { y: 0.24 }),

  block('Ripple surface', 1, 43, 10, graphCode({ ...graphDefaults.graph, kind: 'surface', expr: 'sin(2 * sqrt(x^2 + y^2))',
    color: '#58c4dd', second: '#7c3aed', range: 3, detail: 30, axes: true, rotate: true })),
  block('Surface caption', 0, 44, 8.5, lower('Two variables make a surface', { hold: 5.5, accent: '#a78bfa' })),

  block('Closing title', 0, 53, 7, title('Mathematics that moves', { size: 68, effect: 'typewriter', hold: 3, underlineColor: '#22c55e' })),
];

// The picture of the showcase is drawn here, so the examples need no extra file.
let poster = null;
export function showcasePicture() {
  if (poster) return poster;
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width: 1280, height: 720 });
  const g = canvas.getContext('2d');
  const fill = (stops, y0, y1) => {
    const gradient = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach((color, at) => gradient.addColorStop(at / (stops.length - 1), color));
    return gradient;
  };
  g.fillStyle = fill(['#0b1026', '#3b1c6e', '#c2417f', '#fb923c'], 0, 460);
  g.fillRect(0, 0, 1280, 460);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(255, 255, 255, ${0.25 + (i % 5) / 8})`;
    g.fillRect((i * 733) % 1280, (i * 311) % 250, i % 9 ? 2 : 3, i % 9 ? 2 : 3);
  }
  g.fillStyle = fill(['#fef08a', '#fb7185'], 170, 460);
  g.beginPath();
  g.arc(640, 390, 190, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c2417f';
  for (let i = 0; i < 6; i++) g.fillRect(420, 340 + i * 24, 440, 3 + i * 1.6);
  for (const [color, base, height, step] of [['#4c1d95', 470, 190, 213], ['#1e1b4b', 500, 130, 160]]) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, base);
    for (let x = 0, i = 0; x <= 1280 + step; x += step / 2, i++) g.lineTo(x, base - (i % 2 ? height * (0.55 + (i * 7 % 10) / 22) : 20));
    g.lineTo(1280, 720);
    g.lineTo(0, 720);
    g.fill();
  }
  g.fillStyle = fill(['#1e1b4b', '#020617'], 500, 720);
  g.fillRect(0, 500, 1280, 220);
  g.strokeStyle = '#22d3ee';
  g.lineWidth = 2;
  g.beginPath();
  for (let i = -16; i <= 16; i++) { g.moveTo(640 + i * 28, 500); g.lineTo(640 + i * 190, 720); }
  for (let i = 0, y = 500; y < 720; i++, y += 8 + i * 6) { g.moveTo(0, y); g.lineTo(1280, y); }
  g.stroke();
  poster = { id: 'img-5a0c4e01.jpg', name: 'sunset.jpg', data: canvas.toDataURL('image/jpeg', 0.9) };
  return poster;
}

const picture = (options) => pictureCode(showcasePicture(), { ...pictureDefaults, ...options });
const solid = (shape, color, second) => solidShapeCode({ shape, style: 'checker', opacity: 0.95, color, second, edge: '#ffffff', size: 1.1,
  rotate: true });
const flat = (shape, color, second) => flatShapeCode({ shape, style: 'checker', opacity: 0.95, color, second, edge: '#ffffff', size: 1.8 });

const showcase = () => [
  block('Title', 0, 0, 5, title('Pictures and Shapes', { size: 76, effect: 'flip', hold: 2, underlineColor: '#f472b6' })),

  block('Picture from shards', 1, 5, 8, picture({ size: 0.82, enter: 'shatter', enterTime: 2.2, hold: 3.8, exit: 'mosaic',
    exitTime: 1.8, border: true })),
  block('Picture caption', 0, 7, 4.5, lower('Show any picture with an effect', { hold: 2 })),

  block('Picture in space', 1, 13, 9, picture({ size: 0.62, enter: 'flipY', enterTime: 1.6, hold: 5.4, exit: 'spin',
    exitTime: 1.4, border: true }), { x: -0.17, rotateY: 32, rotateX: 6 }),
  block('Tilt notes', 0, 14.5, 7, bullets('Tilt it in 3D\nTurn it around\nMove it anywhere', { marker: 'dot', hold: 3, size: 38 }),
    { x: 0.3, scale: 0.85 }),

  block('Cube', 0, 22, 7.5, solid('cube', '#2563eb', '#60a5fa'), { x: -0.3, scale: 0.75 }),
  block('Torus', 1, 22.5, 7, solid('torus', '#db2777', '#f9a8d4'), { scale: 0.75 }),
  block('Octahedron', 2, 23, 6.5, solid('octahedron', '#059669', '#6ee7b7'), { x: 0.3, scale: 0.75 }),
  block('Solids caption', 3, 23.5, 6, lower('Solid shapes that rotate', { hold: 3 })),

  block('Hexagon', 0, 29.5, 6, flat('hexagon', '#7c3aed', '#c4b5fd'), { x: -0.24, scale: 0.8 }),
  block('Star', 1, 30, 5.5, flat('star', '#f59e0b', '#fde68a'), { x: 0.24, scale: 0.8 }),
  block('Wavy underline', 2, 31.5, 4, underlineCode({ length: 9, thickness: 8, color: '#22d3ee', style: 'wavy' }), { y: 0.36 }),

  block('Trefoil knot', 1, 35.5, 9, graphCode({ ...graphDefaults.graph, kind: 'space', x: 'sin(t) + 2 * sin(2 * t)',
    y: 'cos(t) - 2 * cos(2 * t)', z: '-sin(3 * t)', from: 0, to: 2, color: '#facc15', thickness: 8, axes: true, rotate: true })),
  block('Knot caption', 0, 36.5, 7.5, lower('Draw curves through space', { hold: 4.5, accent: '#facc15' })),

  block('Workflow', 0, 44.5, 8, extension('process', processCode,
    { text: 'Pick a block\nSet it up\nArrange it\nExport', color: '#7c3aed', pause: 0.6 })),
  block('Spotlight', 1, 50, 2.5, extension('spotlight', spotlightCode,
    { shape: 'box', x: 5.3, y: 0, width: 3.2, height: 1.8, dark: 0.55, seconds: 0.6 })),

  block('Ready bar', 0, 52.5, 7.5, extension('progress', progressCode,
    { style: 'bar', value: 100, label: 'Ready to share', color: '#f472b6', seconds: 3 })),
  block('Closing title', 1, 56, 4, title('Make yours!', { size: 72, effect: 'drop', hold: 1.5, underline: false }), { y: -0.28 }),
];

export const manimExampleTimelines = [
  { key: 'neural', name: 'Inside a Neural Network', blocks: neuralNetwork },
  { key: 'calculus', name: 'Calculus in Motion', blocks: calculus },
  { key: 'showcase', name: 'Pictures and Shapes in 3D', blocks: showcase, images: () => [showcasePicture()] },
];

/** A timeline as the card loads it: its blocks and the pictures they open. */
export function exampleTimeline(key) {
  const { blocks, images } = manimExampleTimelines.find((item) => item.key === key);
  return { blocks: blocks(), ...(images && { images: images() }) };
}
