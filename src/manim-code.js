// Reads the Python of a block well enough to show how it is built up, to repair the usual
// mistakes, and to take independent parts apart. It is not a Python parser: it knows strings,
// comments, brackets and indentation.

/**
 * `masked` has the same length as `code`, with the insides of strings and comments blanked,
 * so that it can be searched safely.
 */
export function scanPython(code) {
  const masked = code.split('');
  const strings = [];
  const inString = new Set();
  let line = 0;
  const blank = (at) => { if (code[at] !== '\n') masked[at] = ' '; };
  for (let at = 0; at < code.length; at++) {
    const char = code[at];
    if (char === '\n') line++;
    else if (char === '#') {
      while (at < code.length && code[at] !== '\n') blank(at++);
      at--;
    } else if (char === '"' || char === "'") {
      const quote = code.startsWith(char.repeat(3), at) ? char.repeat(3) : char;
      const open = at;
      at += quote.length;
      while (at < code.length && !code.startsWith(quote, at) && (quote.length === 3 || code[at] !== '\n')) {
        if (code[at] === '\\') blank(at++);
        if (code[at] === '\n') inString.add(line++);
        blank(at++);
      }
      strings.push({ open, from: open + quote.length, to: at });
      if (code.startsWith(quote, at)) at += quote.length - 1;
      else at--;
    }
  }
  return { masked: masked.join(''), strings, inString };
}

const depthChange = (text) => {
  let depth = 0;
  for (const char of text) {
    if ('([{'.includes(char)) depth++;
    else if (')]}'.includes(char)) depth--;
  }
  return depth;
};
const indentOf = (line) => line.length - line.trimStart().length;

/** The statements of a body, each with its first and last line (0-based). */
export function pythonStatements(code) {
  const { masked, inString } = scanPython(code);
  const lines = code.split('\n');
  const bare = masked.split('\n');
  const base = Math.min(...bare.filter((line) => line.trim()).map(indentOf), 80);
  const found = [];
  for (let at = 0; at < lines.length;) {
    if (!bare[at].trim() && !inString.has(at)) { at++; continue; }
    const from = at;
    let depth = 0;
    let compound = false;
    for (;;) {
      depth += depthChange(bare[at]);
      const open = depth > 0 || inString.has(at) || /\\$/.test(bare[at]);
      if (!open && (/:\s*$/.test(bare[at]) || /^\s*@/.test(bare[at]))) compound = true;
      at++;
      if (at >= lines.length) break;
      if (open) continue;
      if (!compound) break;
      // A compound statement takes its indented lines and its else/except branches.
      let next = at;
      while (next < lines.length && !bare[next].trim()) next++;
      if (next >= lines.length || (indentOf(bare[next]) <= base && !/^\s*(else|elif|except|finally|def|class)\b/.test(bare[next]))) break;
      at = next;
    }
    found.push({ from, to: at - 1, text: lines.slice(from, at).join('\n'), bare: bare.slice(from, at).join('\n') });
  }
  return found;
}

/**
 * The body that runs: the whole code, or what `construct` holds. `plain` is false when the
 * code has more in it than a body, so it cannot be taken apart.
 */
export function manimBody(code) {
  const lines = code.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  if (!lines.some((line) => /^class\s+\w+/.test(line))) return { body: lines.join('\n'), offset: 0, plain: true };
  const start = lines.findIndex((line) => /^\s+def construct\(self/.test(line));
  if (start < 0) return { body: '', offset: 0, plain: false };
  const indent = indentOf(lines[start]);
  let end = start + 1;
  while (end < lines.length && (!lines[end].trim() || indentOf(lines[end]) > indent)) end++;
  const inner = lines.slice(start + 1, end);
  const step = Math.min(...inner.filter((line) => line.trim()).map(indentOf), 80);
  const around = [...lines.slice(0, start), ...lines.slice(end)]
    .filter((line) => line.trim() && !/^\s*(#|from\s|import\s)/.test(line));
  return { body: inner.map((line) => line.slice(step)).join('\n'), offset: start + 1,
    plain: around.length === 1 && /^class\s/.test(around[0]) };
}

const cameraCall = /\bself\.(set_camera_orientation|begin_ambient_camera_rotation|stop_ambient_camera_rotation|begin_3dillusion_camera_rotation|move_camera|renderer|camera|clear)\b|\bself\.mobjects\b/;
const timedCall = /\bself\.(play|wait|move_camera|wait_until)\b/;
const removing = /\bself\.(remove|clear)\b|\b(FadeOut|Uncreate|Unwrite|ShrinkToCenter)\b/;

function assignedNames(statement) {
  const names = [];
  for (const line of statement.bare.split('\n')) {
    const assign = /^\s*([A-Za-z_]\w*(?:\s*,\s*\*?[A-Za-z_]\w*)*)\s*(?:[-+*/]?=)(?!=)/.exec(line);
    if (assign) names.push(...assign[1].split(',').map((name) => name.replace('*', '').trim()));
    const loop = /^\s*for\s+(.+?)\s+in\s/.exec(line);
    if (loop) names.push(...loop[1].match(/[A-Za-z_]\w*/g) ?? []);
    const def = /^\s*def\s+([A-Za-z_]\w*)/.exec(line);
    if (def) names.push(def[1]);
  }
  return names.filter((name) => name !== 'self');
}

function usedNames(bare, known) {
  const shadowed = new Set([...bare.matchAll(/\blambda\s+([^:()]*):/g)].flatMap(([, list]) => list.match(/[A-Za-z_]\w*/g) ?? []));
  const found = new Set();
  let depth = 0;
  let last = 0;
  for (const match of bare.matchAll(/[A-Za-z_]\w*/g)) {
    depth += depthChange(bare.slice(last, match.index));
    last = match.index;
    const name = match[0];
    if (!known.has(name) || shadowed.has(name) || bare[match.index - 1] === '.') continue;
    // `name=` inside brackets is a keyword argument, not the variable.
    if (depth > 0 && /^\s*=(?!=)/.test(bare.slice(match.index + name.length))) continue;
    found.add(name);
  }
  return found;
}

// Plain values and functions may be shared by several parts without tying them together.
const isHelper = (statement) => /^\s*def\s/.test(statement.bare)
  || /^\s*[A-Za-z_]\w*\s*=\s*(lambda\b[\s\S]*|[\d.\s+\-*/(),[\]]+|[A-Z][A-Z0-9_]*|["' ]+)\s*$/.test(statement.bare);

/**
 * The statements of a block grouped into independent parts: statements that share an object
 * belong to one part. Camera settings and plain values are shared by all of them.
 */
export function analyzeManimCode(code) {
  const { body, offset, plain } = manimBody(code);
  const statements = pythonStatements(body);
  const known = new Set(statements.flatMap(assignedNames));
  const helpers = new Set();
  for (const statement of statements) {
    if (isHelper(statement)) for (const name of assignedNames(statement)) helpers.add(name);
  }
  const parent = new Map();
  const root = (key) => {
    while (parent.has(key) && parent.get(key) !== key) key = parent.get(key);
    return key;
  };
  for (const [index, statement] of statements.entries()) {
    statement.uses = usedNames(statement.bare, known);
    const objects = [...statement.uses].filter((name) => !helpers.has(name));
    statement.timed = timedCall.test(statement.bare);
    if (/^\s*(from|import)\s/.test(statement.bare) || isHelper(statement)) statement.role = 'helper';
    else if (/^\s*self\.wait\b/.test(statement.bare)) statement.role = 'wait';
    else if (cameraCall.test(statement.bare)) statement.role = 'shared';
    else if (!objects.length && !/\bself\.(play|add)/.test(statement.bare)) statement.role = 'shared';
    else {
      statement.role = 'own';
      // A statement that names nothing is a part of its own.
      const keys = objects.length ? objects : [`#${index}`];
      for (const key of keys) if (!parent.has(key)) parent.set(key, key);
      for (const key of keys.slice(1)) parent.set(root(key), root(keys[0]));
      statement.key = keys[0];
    }
  }
  const parts = [];
  const byRoot = new Map();
  for (const statement of statements) {
    if (statement.role !== 'own') continue;
    const key = root(statement.key);
    if (!byRoot.has(key)) {
      byRoot.set(key, parts.length);
      parts.push({ names: new Set(), lines: [] });
    }
    statement.part = byRoot.get(key);
    const part = parts[statement.part];
    for (const name of statement.uses) if (!helpers.has(name)) part.names.add(name);
    part.lines.push([statement.from + offset, statement.to + offset]);
  }
  return {
    offset,
    plain,
    statements,
    parts: parts.map(({ names, lines }, index) => ({
      index,
      names: [...names],
      lines,
      title: [...names].join(', ') || code.split('\n')[lines[0][0]].trim().slice(0, 48),
    })),
  };
}

// Helper definitions that a set of statements needs, directly or through another helper.
function neededHelpers(statements, chosen) {
  const wanted = new Set(chosen.flatMap((statement) => [...statement.uses]));
  const kept = new Set();
  for (let grew = true; grew;) {
    grew = false;
    for (const statement of statements) {
      if (statement.role !== 'helper' || kept.has(statement)) continue;
      const names = assignedNames(statement);
      if (names.length && !names.some((name) => wanted.has(name))) continue;
      kept.add(statement);
      for (const name of statement.uses) wanted.add(name);
      grew = true;
    }
  }
  return kept;
}

const seconds = (value) => Number(value.toFixed(3));

/**
 * Takes a block apart into one block per independent part, keeping their timing.
 * `measure(code)` gives the length of the animation a piece of code records.
 * Returns null if there is nothing to separate.
 */
export async function splitManimCode(code, measure) {
  const { plain, statements, parts } = analyzeManimCode(code);
  if (!plain || parts.length < 2) return null;
  // Imports outside a class are needed by the parts as well.
  const imports = /^class\s/m.test(code) ? code.split(/\r?\n/).filter((line) => /^(from|import)\s+(?!manim)/.test(line)) : [];
  const source = (lines) => `${[...imports, ...lines].join('\n')}\n`;
  const lengths = new Map();
  let elapsed = 0;
  for (const [index, statement] of statements.entries()) {
    if (!statement.timed) continue;
    const total = await measure(source(statements.slice(0, index + 1).map(({ text }) => text)));
    lengths.set(statement, Math.max(0, total - elapsed));
    elapsed = Math.max(elapsed, total);
  }
  return parts.map((part) => {
    const own = statements.filter((statement) => statement.part === part.index);
    const helpers = neededHelpers(statements, [...own, ...statements.filter(({ role }) => role === 'shared')]);
    const lines = [];
    let clock = 0;
    let waiting = 0;
    let start = null;
    let end = 0;
    let removed = false;
    const flush = () => {
      if (waiting > 1e-3) lines.push(`self.wait(${seconds(waiting)})`);
      waiting = 0;
    };
    for (const statement of statements) {
      const length = lengths.get(statement) ?? 0;
      const mine = statement.part === part.index;
      const onScreen = start !== null && !removed;
      // A shared animation, such as fading everything out, only matters while the part is there.
      const shared = statement.role === 'shared' && (!statement.timed || onScreen || /\bself\.move_camera\b/.test(statement.bare));
      if (mine || shared || helpers.has(statement)) {
        if (mine && start === null) {
          start = clock;
          waiting = 0;
        }
        if (start !== null) flush();
        lines.push(statement.text);
        if (mine || (shared && statement.timed)) {
          end = clock + length;
          removed = removing.test(statement.bare);
        }
      } else waiting += length;
      clock += length;
    }
    if (!removed) {
      waiting = clock - end;
      flush();
    }
    return {
      name: part.title,
      code: source(lines),
      start: seconds(start ?? 0),
      duration: seconds(Math.max(0, (removed ? end : clock) - (start ?? 0))),
      lasts: !removed,
    };
  });
}

// ── built-in repairs ──
const renames = {
  ShowCreation: 'Create', TextMobject: 'Tex', TexMobject: 'MathTex', TexText: 'Tex', OldTexText: 'Tex', OldTex: 'MathTex',
  ShowCreationThenDestruction: 'ShowPassingFlash', FadeInFromLarge: 'FadeIn', FadeInFromPoint: 'FadeIn',
};
const colors = ['white', 'black', 'gray', 'grey', 'blue', 'red', 'green', 'yellow', 'orange', 'purple', 'pink', 'teal', 'gold', 'maroon'];
const directionShift = { FadeInFromDown: 'UP' };

// Applies `change` to the code outside strings and comments.
function outsideStrings(code, pattern, change) {
  const { masked } = scanPython(code);
  let result = '';
  let from = 0;
  for (const match of masked.matchAll(pattern)) {
    const replacement = change(match);
    if (replacement === null) continue;
    result += code.slice(from, match.index) + replacement;
    from = match.index + match[0].length;
  }
  return result + code.slice(from);
}

/** Repairs the common mistakes; `changes` lists what was done, as translation keys. */
export function fixManimCode(source) {
  const changes = new Set();
  let code = source.replace(/\r\n?/g, '\n');
  const step = (note, next) => {
    if (next !== code) changes.add(note);
    code = next;
  };

  step('Kódblokk-jelölők eltávolítva', code.replace(/^\s*```[\w-]*[ \t]*$\n?/gm, ''));
  step('Tipográfiai idézőjelek és szóközök javítva', code.replace(/[“”„]/g, '"').replace(/[‘’]/g, "'").replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/[\u200b\ufeff]/g, ''));
  step('Tabulátorok szóközre cserélve', code.replace(/\t/g, '    '));

  const filled = code.split('\n').filter((line) => line.trim());
  const common = Math.min(...filled.map(indentOf));
  if (filled.length && common > 0) step('Fölösleges behúzás eltávolítva', code.split('\n').map((line) => line.slice(common)).join('\n'));

  step('Régi Manim-nevek átírva', outsideStrings(code, /\b[A-Za-z_]\w*\b/g, ([name]) => {
    if (Object.hasOwn(renames, name)) return renames[name];
    return Object.hasOwn(directionShift, name) ? 'FadeIn' : null;
  }));
  step('Régi Manim-nevek átírva', outsideStrings(code, /\.get_graph\b/g, () => '.plot'));
  step('true / false / null átírva Python-alakra', outsideStrings(code, /(?<![.\w])(true|false|null)\b/g,
    ([name]) => ({ true: 'True', false: 'False', null: 'None' })[name]));
  step('Színnevek nagybetűsítve', outsideStrings(code, new RegExp(`\\b(color|fill_color|stroke_color)(\\s*=\\s*)(${colors.join('|')})\\b`, 'g'),
    ([, key, equals, color]) => `${key}${equals}${color.toUpperCase()}`));
  step('A ^ hatványjel ** jelre cserélve', outsideStrings(code, /\^/g, () => '**'));
  step('Háttérszín beállítása eltávolítva (a háttér átlátszó)', code.replace(/^[ \t]*(self\.camera\.background_color|config\.background_color)\s*=.*$\n?/gm, ''));

  // "\frac" in an ordinary string is a form feed; the string has to be raw.
  const raw = scanPython(code).strings.filter(({ open, from, to }) => /\\[A-Za-z]{2,}/.test(code.slice(from, to))
    && !/[rR][fFbB]?$/.test(code.slice(Math.max(0, open - 2), open)) && /\b(MathTex|Tex)\s*\(\s*(?:[^()]*,\s*)?$/.test(code.slice(0, open)));
  for (const { open } of raw.reverse()) step('LaTeX-szövegek elé r előtag került', `${code.slice(0, open)}r${code.slice(open)}`);

  const lines = code.split('\n');
  const { masked, inString } = scanPython(code);
  const bare = masked.split('\n');
  let depth = 0;
  for (let at = 0; at < lines.length; at++) {
    depth += depthChange(bare[at]);
    const text = bare[at].trimEnd();
    if (inString.has(at) || !text) continue;
    // Brackets still open although a new statement starts below: close them here.
    let next = at + 1;
    while (next < lines.length && !bare[next].trim()) next++;
    const startsStatement = next >= lines.length || (indentOf(bare[next]) <= indentOf(bare[at])
      && /^\s*(self\.|[A-Za-z_]\w*\s*=(?!=)|for\s|if\s|def\s)/.test(bare[next]) && !/[,([{]$/.test(text));
    if (depth > 0 && startsStatement) {
      const stack = [];
      const upto = bare.slice(0, at + 1).join('\n');
      for (const char of upto) {
        if ('([{'.includes(char)) stack.push(char);
        else if (')]}'.includes(char)) stack.pop();
      }
      const closers = stack.reverse().map((char) => ({ '(': ')', '[': ']', '{': '}' })[char]).join('');
      lines[at] = lines[at].slice(0, text.length) + closers + lines[at].slice(text.length);
      changes.add('Hiányzó zárójelek pótolva');
      depth = 0;
      continue;
    }
    if (depth === 0 && /^\s*(for\s.+\sin\s.+|if\s.+|elif\s.+|else|while\s.+|def\s+\w+\(.*\)|class\s+\w+(\(.*\))?|try|except.*)$/.test(text)
      && !text.endsWith(':')) {
      lines[at] = `${lines[at].slice(0, text.length)}:${lines[at].slice(text.length)}`;
      changes.add('Hiányzó kettőspont pótolva');
    }
    if (depth === 0 && /^\s*self\.wait$/.test(text)) {
      lines[at] = `${lines[at].slice(0, text.length)}()${lines[at].slice(text.length)}`;
      changes.add('Hiányzó zárójelek pótolva');
    }
  }
  code = lines.join('\n');
  return { code, changes: [...changes] };
}
