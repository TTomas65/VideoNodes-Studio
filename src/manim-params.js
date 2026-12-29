// Finds what can be adjusted in hand-written or AI-written block code: colours, numbers,
// texts, switches and directions. Each parameter knows where it stands in the code, so a
// change replaces just that piece and leaves everything else as it was.
import { scanPython } from './manim-code';

export const maxParams = 80;

export const manimColors = {
  WHITE: '#ffffff', BLACK: '#000000', GRAY: '#888888', GREY: '#888888',
  GRAY_A: '#dddddd', GRAY_B: '#bbbbbb', GRAY_C: '#888888', GRAY_D: '#444444', GRAY_E: '#222222',
  GREY_A: '#dddddd', GREY_B: '#bbbbbb', GREY_C: '#888888', GREY_D: '#444444', GREY_E: '#222222',
  LIGHT_GRAY: '#bbbbbb', DARK_GRAY: '#444444',
  RED: '#fc6255', RED_A: '#f7a1a3', RED_B: '#ff8080', RED_C: '#fc6255', RED_D: '#e65a4c', RED_E: '#cf5044',
  BLUE: '#58c4dd', BLUE_A: '#c7e9f1', BLUE_B: '#9cdceb', BLUE_C: '#58c4dd', BLUE_D: '#29abca', BLUE_E: '#236b8e',
  GREEN: '#83c167', GREEN_A: '#c9e2ae', GREEN_B: '#a6cf8c', GREEN_C: '#83c167', GREEN_D: '#77b05d', GREEN_E: '#699c52',
  YELLOW: '#ffff00', YELLOW_A: '#fff1b6', YELLOW_B: '#ffea94', YELLOW_C: '#ffff00', YELLOW_D: '#f4d345', YELLOW_E: '#e8c11c',
  TEAL: '#5cd0b3', TEAL_A: '#acead7', TEAL_B: '#76ddc0', TEAL_C: '#5cd0b3', TEAL_D: '#55c1a7', TEAL_E: '#49a88f',
  GOLD: '#f0ac5f', GOLD_A: '#f7c797', GOLD_B: '#f9b775', GOLD_C: '#f0ac5f', GOLD_D: '#e1a158', GOLD_E: '#c78d46',
  MAROON: '#c55f73', MAROON_A: '#ecabc1', MAROON_B: '#ec92ab', MAROON_C: '#c55f73', MAROON_D: '#a24d61', MAROON_E: '#94424f',
  PURPLE: '#9a72ac', PURPLE_A: '#caa3e8', PURPLE_B: '#b189c6', PURPLE_C: '#9a72ac', PURPLE_D: '#715582', PURPLE_E: '#644172',
  PINK: '#d147bd', ORANGE: '#ff862f',
};

const edges = { UP: 'Felül', DOWN: 'Alul', LEFT: 'Balra', RIGHT: 'Jobbra' };
const corners = { UL: 'Bal felső sarok', UR: 'Jobb felső sarok', DL: 'Bal alsó sarok', DR: 'Jobb alsó sarok' };
const rates = {
  linear: 'Egyenletes', smooth: 'Lágy', there_and_back: 'Oda-vissza', rush_into: 'Gyorsuló', rush_from: 'Lassuló',
};

// [min, max, step] and the UI name of the arguments that are common in Manim code.
const known = {
  run_time: [0.1, 10, 0.1, 'Animáció hossza (mp)'],
  wait: [0.1, 10, 0.1, 'Várakozás (mp)'],
  stroke_width: [0, 30, 0.5, 'Vonalvastagság'],
  font_size: [10, 120, 1, 'Betűméret'],
  fill_opacity: [0, 1, 0.01, 'Kitöltés átlátszatlansága'],
  stroke_opacity: [0, 1, 0.01, 'Vonal átlátszatlansága'],
  opacity: [0, 1, 0.01, 'Átlátszatlanság'],
  set_opacity: [0, 1, 0.01, 'Átlátszatlanság'],
  radius: [0.05, 5, 0.05, 'Sugár'],
  corner_radius: [0, 3, 0.05, 'Lekerekítés'],
  width: [0.1, 14, 0.1, 'Szélesség'],
  height: [0.1, 8, 0.1, 'Magasság'],
  side_length: [0.1, 7, 0.1, 'Oldalhossz'],
  x_length: [1, 14, 0.1, 'x tengely hossza'],
  y_length: [1, 8, 0.1, 'y tengely hossza'],
  length: [0.1, 14, 0.1, 'Hosszúság'],
  buff: [0, 3, 0.05, 'Térköz'],
  scale: [0.1, 4, 0.05, 'Méretarány'],
  scale_factor: [0.5, 3, 0.05, 'Nagyítás mértéke'],
  lag_ratio: [0, 1, 0.05, 'Késleltetés az elemek között'],
  rate: [0, 2, 0.01, 'Forgás sebessége'],
  zoom: [0.2, 3, 0.05, 'Kamera nagyítása'],
  phi: [0, 180, 1, 'Kamera dőlése (°)'],
  theta: [-180, 180, 1, 'Kamera iránya (°)'],
  angle: [-360, 360, 1, 'Szög (°)'],
  scale_to_fit_width: [1, 14, 0.1, 'Szélesség'],
  scale_to_fit_height: [1, 8, 0.1, 'Magasság'],
};

const rounded = (value, step) => Number(value.toFixed(Math.max(0, -Math.floor(Math.log10(step)))));

/** A range that holds the value, for numbers nothing is known about. */
function guess(value, whole) {
  const size = Math.abs(value);
  const max = whole ? Math.max(10, Math.ceil(size * 3)) : size <= 1 ? 1 : Math.ceil(size * 3);
  const step = whole ? 1 : max <= 2 ? 0.01 : max <= 20 ? 0.1 : 0.5;
  return [value < 0 ? -max : 0, max, step];
}

/** The Python string that stands for `value`; raw where the backslashes of LaTeX call for it. */
function pythonString(value, raw) {
  if (raw && !value.includes('"') && !value.includes('\n') && !/(^|[^\\])(\\\\)*\\$/.test(value)) return `r"${value}"`;
  return JSON.stringify(value);
}

const escapes = { n: '\n', t: '\t', '\\': '\\', "'": "'", '"': '"' };
const textCalls = /^(Text|MarkupText|Tex|MathTex|Title|Paragraph|BulletedList)$/;

/** For every position, the brackets that are open around it, innermost last. */
function bracketsAt(masked) {
  const stack = [];
  const at = new Array(masked.length);
  for (let i = 0; i < masked.length; i++) {
    if (')]}'.includes(masked[i])) stack.pop();
    at[i] = stack.length ? stack.slice() : null;
    if ('([{'.includes(masked[i])) stack.push(i);
  }
  return at;
}

export function analyzeParams(code) {
  const { masked, strings } = scanPython(code);
  const brackets = bracketsAt(masked);
  const lineStarts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (at) => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (lineStarts[middle] <= at) low = middle;
      else high = middle - 1;
    }
    return low;
  };
  const found = [];
  const add = (from, to, param) => found.push({ from, to, line: lineOf(from), ...param });
  const nameBefore = (at) => /([A-Za-z_]\w*)\s*$/.exec(masked.slice(Math.max(0, at - 60), at))?.[1];
  // The keyword or variable the value at `at` is given to.
  const keyword = (at) => /([A-Za-z_]\w*)\s*=\s*$/.exec(masked.slice(Math.max(0, at - 60), at))?.[1];

  for (const { open, from, to } of strings) {
    const content = code.slice(from, to);
    const quote = code.slice(open, from);
    const prefix = /[A-Za-z]{0,2}$/.exec(code.slice(Math.max(0, open - 2), open))[0];
    if (quote.length === 3 || code[to] !== quote) continue;
    if (/^#[0-9a-fA-F]{6}$/.test(content)) {
      add(from, to, { kind: 'color', name: keyword(open) ?? 'color', value: content.toLowerCase(), write: (value) => value });
      continue;
    }
    if (/[fb]/i.test(prefix) || !content.trim() || /^\s*:/.test(masked.slice(to + 1))) continue;
    const around = brackets[open];
    if (!around) continue;
    const inner = around.at(-1);
    const directly = masked[inner] === '(' && textCalls.test(nameBefore(inner) ?? '') && !keyword(open);
    // A list of texts given a name or walked through, such as the steps of a process.
    const listed = around.some((at) => masked[at] === '[' && /(=|\bin)\s*$/.test(masked.slice(Math.max(0, at - 20), at)));
    if (!directly && !listed) continue;
    const raw = /r/i.test(prefix);
    const value = raw ? content : content.replace(/\\(n|t|\\|'|")/g, (_, mark) => escapes[mark]);
    const latex = directly && /Tex$/.test(nameBefore(inner)) || raw && content.includes('\\');
    add(open - prefix.length, to + 1, { kind: 'text', name: latex ? 'latex' : 'text', value,
      write: (next) => pythonString(next, raw) });
  }

  for (const match of masked.matchAll(/(?<![\w.])(?:\d+(?:\.\d*)?|\.\d+)(?![\w.])/g)) {
    let from = match.index;
    const to = from + match[0].length;
    const sign = /(^|[([{,=:*/\n])([ \t]*)-[ \t]*$/.exec(masked.slice(Math.max(0, from - 12), from));
    if (sign) from = masked.lastIndexOf('-', from);
    const before = masked.slice(lineStarts[lineOf(from)], from);
    const after = masked.slice(to);
    const value = Number(code.slice(from, to).replace(/\s/g, ''));
    if (!Number.isFinite(value)) continue;
    const list = /\b([xyztuv]_range)\s*=\s*[[(]([^[\]()]*)$/.exec(before);
    let name = keyword(from);
    let index = null;
    if (list) [name, index] = [list[1], list[2].split(',').length];
    else if (!name) {
      name = /\.(scale|set_opacity|wait|scale_to_fit_width|scale_to_fit_height|rotate|shift)\(\s*$/.exec(before)?.[1];
      if (/^\s*\*\s*DEGREES\b/.test(after)) name = 'angle';
      else if (/^\s*\*\s*(UP|DOWN|LEFT|RIGHT|OUT|IN)\b/.test(after)) name = 'distance';
      else if (/^\s*\*\s*(PI|TAU)\b/.test(after)) name = 'pi';
      if (name === 'rotate') name = 'angle';
      if (name === 'shift') name = 'distance';
    }
    if (!name) continue;
    const whole = !match[0].includes('.');
    let [min, max, step, label] = known[name] ?? [...guess(value, whole && !['distance', 'pi', 'angle'].includes(name)), null];
    if (name === 'distance') [min, max, step, label] = [value < 0 ? -10 : 0, 10, 0.05, 'Távolság'];
    min = Math.min(min, value);
    max = Math.max(max, value);
    if (whole && step < 1 && Math.abs(value) > 1) step = Math.min(step, 0.1);
    add(from, to, { kind: 'number', name, label, index, value, min, max, step,
      // A whole number stays one where Python would not take a float, such as a count.
      write: (next) => String(rounded(next, step)) });
  }

  for (const match of masked.matchAll(/\b(True|False)\b/g)) {
    const name = keyword(match.index);
    if (name) add(match.index, match.index + match[0].length, { kind: 'bool', name, value: match[0] === 'True', write: (on) => on ? 'True' : 'False' });
  }

  for (const match of masked.matchAll(/\b[A-Z][A-Z_]*\b/g)) {
    const word = match[0];
    const at = match.index;
    if (masked[at - 1] === '.' || /^\s*=(?!=)/.test(masked.slice(at + word.length))) continue;
    if (Object.hasOwn(manimColors, word)) {
      add(at, at + word.length, { kind: 'color', name: keyword(at) ?? 'color', value: manimColors[word],
        write: (value) => `ManimColor("${value}")` });
      continue;
    }
    const choices = Object.hasOwn(edges, word) ? edges : Object.hasOwn(corners, word) ? corners : null;
    const around = brackets[at];
    if (!choices || !around) continue;
    const call = around.map((open) => nameBefore(open)).reverse().find(Boolean);
    if (!['to_edge', 'to_corner', 'next_to', 'shift', 'FadeIn', 'FadeOut'].includes(call)) continue;
    add(at, at + word.length, { kind: 'choice', name: call === 'to_corner' ? 'corner' : 'direction', value: word, choices,
      write: (value) => value });
  }

  for (const match of masked.matchAll(/\brate_func\s*=\s*([a-z_]+)\b/g)) {
    const word = match[1];
    if (!Object.hasOwn(rates, word)) continue;
    const at = match.index + match[0].length - word.length;
    add(at, at + word.length, { kind: 'choice', name: 'rate_func', value: word, choices: rates, write: (value) => value });
  }

  return found.sort((a, b) => a.from - b.from).slice(0, maxParams);
}

/** The code with one parameter set to `value`. */
export const setParam = (code, param, value) => code.slice(0, param.from) + param.write(value) + code.slice(param.to);

const labels = {
  latex: 'LaTeX-képlet', text: 'Szöveg', color: 'Szín', direction: 'Irány', corner: 'Sarok', rate_func: 'Mozgás lefolyása',
  fill_color: 'Kitöltés színe', stroke_color: 'Vonal színe', distance: 'Távolság', pi: 'π szorzója',
  x_range: 'x tartomány', y_range: 'y tartomány', z_range: 'z tartomány', t_range: 't tartomány', u_range: 'u tartomány',
  v_range: 'v tartomány',
};

/** The UI name of a parameter, as a key for translation; unknown arguments keep their own name. */
export const paramLabel = (param) => param.label ?? labels[param.name] ?? known[param.name]?.[3] ?? param.name;

/** What a line makes, for the heading of its parameters: the variable and the object. */
export function lineTitle(code, line) {
  const text = code.split('\n')[line]?.trim() ?? '';
  const made = /^([A-Za-z_]\w*)\s*=\s*([A-Z]\w*)\s*\(/.exec(text);
  if (made) return `${made[1]} · ${made[2]}`;
  return /\b([A-Z][a-z]\w*)\s*\(/.exec(text)?.[1] ?? (text.length > 34 ? `${text.slice(0, 32)}…` : text);
}
