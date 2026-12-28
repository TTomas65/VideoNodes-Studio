// The formula blocks of the block library, with their ready-made examples.
import { entrance } from './manim-captions';

const quoted = (value) => JSON.stringify(value);
const number = (value) => Number(Number(value).toFixed(3));

export const formulaSamples = {
  basel: { name: 'Bázeli összeg', latex: '\\sum_{n=1}^{\\infty} \\frac{1}{n^2} = \\frac{\\pi^2}{6}' },
  gauss: { name: 'Gauss-integrál', latex: '\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}' },
  quadratic: { name: 'Másodfokú megoldóképlet', latex: 'x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}' },
  pythagoras: { name: 'Pitagorasz-tétel', latex: 'a^2 + b^2 = c^2' },
  euler: { name: 'Euler-azonosság', latex: 'e^{i\\pi} + 1 = 0' },
  derivative: { name: 'A derivált definíciója', latex: "f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}" },
  newton: { name: 'Newton–Leibniz-tétel', latex: "\\int_a^b f(x)\\,dx = F(b) - F(a)" },
  binomial: { name: 'Binomiális tétel', latex: '(a+b)^n = \\sum_{k=0}^{n} \\binom{n}{k} a^{n-k} b^k' },
  trig: { name: 'Trigonometrikus azonosság', latex: '\\sin^2 \\alpha + \\cos^2 \\alpha = 1' },
  circle: { name: 'Kör területe és kerülete', latex: 'T = r^2 \\pi \\qquad K = 2 r \\pi' },
};

/** `note` is UI copy: it is translated when the example is shown. */
export const derivationSamples = {
  square: { name: 'Teljes négyzetté alakítás', steps: [
    ['x^2 + 6x + 5 = 0', 'Kiindulás'], ['(x+3)^2 - 4 = 0', 'Teljes négyzet'],
    ['(x+3)^2 = 4', 'Átrendezés'], ['x = -3 \\pm 2', 'Gyökvonás'],
  ] },
  linear: { name: 'Elsőfokú egyenlet', steps: [
    ['3x + 4 = 19', 'Kiindulás'], ['3x = 15', 'Mindkét oldalból 4'], ['x = 5', 'Osztás 3-mal'],
  ] },
  binomial: { name: 'Zárójelfelbontás', steps: [
    ['(a+b)^2', 'Kiindulás'], ['(a+b)(a+b)', 'A hatvány kiírása'], ['a^2 + ab + ba + b^2', 'Tagonkénti szorzás'],
    ['a^2 + 2ab + b^2', 'Összevonás'],
  ] },
  derivative: { name: 'x² deriváltja', steps: [
    ["f'(x) = \\lim_{h \\to 0} \\frac{(x+h)^2 - x^2}{h}", 'Definíció'], ["f'(x) = \\lim_{h \\to 0} \\frac{2xh + h^2}{h}", 'Kifejtés'],
    ["f'(x) = \\lim_{h \\to 0} (2x + h)", 'Egyszerűsítés'], ["f'(x) = 2x", 'Határérték'],
  ] },
  system: { name: 'Egyenletrendszer', steps: [
    ['x + y = 10, \\quad x - y = 4', 'Kiindulás'], ['2x = 14', 'Összeadás'], ['x = 7', 'Osztás 2-vel'], ['y = 3', 'Visszahelyettesítés'],
  ] },
};

export const formulaEffects = {
  write: 'Kézírás', fade: 'Áttűnés', slideLeft: 'Beúsztatás balról', slideUp: 'Beúsztatás alulról',
  flip: 'Betűnkénti befordulás', drop: 'Betűnkénti beesés', pop: 'Betűnkénti felpattanás', wave: 'Hullám', gather: 'Betűk összerepülése',
};

export const derivationModes = { replace: 'Helyben átalakul', stack: 'Lépések egymás alatt' };

/** Pieces of LaTeX that can be put into a field with a button. */
export const latexSnippets = [
  ['a/b', '\\frac{a}{b}'], ['√', '\\sqrt{x}'], ['xⁿ', '^{n}'], ['xₙ', '_{n}'], ['Σ', '\\sum_{n=1}^{N}'], ['∫', '\\int_{a}^{b}'],
  ['lim', '\\lim_{x \\to 0}'], ['π', '\\pi'], ['±', '\\pm'], ['·', '\\cdot'], ['≤', '\\le'], ['⇒', '\\Rightarrow'],
];

export const formulaDefaults = {
  formula: { sample: 'basel', color: '#ffffff', size: 1.5, effect: 'write', hold: 2, boxed: false, boxColor: '#facc15' },
  derivation: {
    sample: 'square', mode: 'replace', color: '#ffffff', resultColor: '#facc15', noteColor: '#9fb8e8', size: 1.4, pause: 1,
    boxed: true,
  },
};

const fit = (name, margin) => `if ${name}.width > config.frame_width - ${margin}:
    ${name}.scale_to_fit_width(config.frame_width - ${margin})
if ${name}.height > config.frame_height - ${margin}:
    ${name}.scale_to_fit_height(config.frame_height - ${margin})`;

export function formulaCode(latex, options = formulaDefaults.formula) {
  const { helper, reveal } = entrance(options.effect);
  const box = options.boxed ? `box = SurroundingRectangle(formula, color=${quoted(options.boxColor)}, buff=0.3, corner_radius=0.15)
` : '';
  return `${helper}formula = MathTex(${quoted(latex.trim())}, color=${quoted(options.color)}).scale(${number(options.size)})
${fit('formula', 1.5)}
${box}${reveal('formula')}
${box && 'self.play(Create(box))\n'}self.wait(${number(options.hold)})
`;
}

/** `steps` are { latex, note } pairs; empty notes are left out. */
export function derivationCode(steps, options = formulaDefaults.derivation) {
  const used = steps.filter(({ latex }) => latex.trim());
  const pairs = used.map(({ latex, note }) => `    (${quoted(latex.trim())}, ${quoted(note.trim())}),`).join('\n');
  const head = `steps = [
${pairs}
]
size = ${number(options.size)}
formulas = [MathTex(latex, color=${quoted(options.color)}).scale(size) for latex, _ in steps]
formulas[-1].set_color(${quoted(options.resultColor)})
notes = [Text(note, font_size=30, color=${quoted(options.noteColor)}) if note else VGroup() for _, note in steps]
`;
  const box = options.boxed
    ? `\nself.play(Create(SurroundingRectangle(formulas[-1], color=${quoted(options.resultColor)}, buff=0.25, corner_radius=0.12)))` : '';
  const pause = number(options.pause);
  if (options.mode === 'stack') {
    return `${head}rows = VGroup(*formulas).arrange(DOWN, buff=0.55)
for formula, note in zip(formulas, notes):
    if len(note.get_family()) > 1 or len(note.points):
        note.next_to(formula, RIGHT, buff=0.7)
everything = VGroup(rows, *notes).move_to(ORIGIN)
${fit('everything', 1)}
for formula, note in zip(formulas, notes):
    self.play(Write(formula), FadeIn(note), run_time=1.2)
    self.wait(${pause})${box}
self.wait(1.5)
`;
  }
  return `${head}for formula, note in zip(formulas, notes):
${fit('formula', 1.5).replace(/^/gm, '    ')}
    note.to_edge(DOWN, buff=1.4)
current, caption = formulas[0], notes[0]
self.play(Write(current), FadeIn(caption))
self.wait(${pause})
for formula, note in zip(formulas[1:], notes[1:]):
    self.play(TransformMatchingShapes(current, formula), FadeOut(caption), FadeIn(note), run_time=1.2)
    current, caption = formula, note
    self.wait(${pause})${box}
self.wait(1.5)
`;
}
