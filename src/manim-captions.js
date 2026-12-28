// The captions of the block library: the typed text and the chosen look become block code.
const quoted = (value) => JSON.stringify(value);
const number = (value) => Number(Number(value).toFixed(3));
export const linesOf = (value) => value.split('\n').map((line) => line.trim()).filter(Boolean);
const textList = (lines) => `[${lines.map(quoted).join(', ')}]`;

export const textEffects = {
  write: 'Kézírás', fade: 'Áttűnés', slideLeft: 'Beúsztatás balról', slideRight: 'Beúsztatás jobbról', slideUp: 'Beúsztatás alulról',
  typewriter: 'Írógép', flip: 'Betűnkénti befordulás', drop: 'Betűnkénti beesés', pop: 'Betűnkénti felpattanás',
  wave: 'Hullám', gather: 'Betűk összerepülése',
};

const slides = { fade: '', slideLeft: ', shift=4 * RIGHT', slideRight: ', shift=4 * LEFT', slideUp: ', shift=1.5 * UP' };

// How one letter looks while it arrives: `a` goes from 0 to 1.
const letterMoves = {
  typewriter: ['    letter.set_opacity(1 if a > 0 else 0)'],
  flip: ['    letter.rotate((1 - a) * PI).scale(max(a, 0.01)).set_opacity(a)'],
  drop: ['    fall = 7.5625 * (a - (0 if a < 0.364 else 0.545 if a < 0.727 else 0.818 if a < 0.909 else 0.955)) ** 2',
    '    fall += 0 if a < 0.364 else 0.75 if a < 0.727 else 0.9375 if a < 0.909 else 0.984',
    '    letter.shift(4 * (1 - fall) * UP).set_opacity(min(1, 4 * a))'],
  pop: ['    size = 1 + 2.70158 * (a - 1) ** 3 + 1.70158 * (a - 1) ** 2',
    '    letter.scale(max(size, 0.01)).set_opacity(min(1, 3 * a))'],
  wave: ['    letter.shift(0.7 * np.sin(2 * PI * a) * (1 - a) * UP).set_opacity(min(1, 2 * a))'],
  gather: ['    random = np.random.default_rng(index)',
    '    away = random.uniform(-1, 1, 3) * np.array([6, 3.5, 0])',
    '    letter.rotate((1 - a) * random.uniform(-PI, PI)).shift(away * (1 - a) ** 2).set_opacity(a)'],
};

/**
 * `reveal(target)` brings an object in with the chosen effect. The letter effects need their
 * helper defined once, before the first call.
 */
export function entrance(effect) {
  if (effect === 'write') return { helper: '', reveal: (name) => `self.play(Write(${name}), run_time=1.5)` };
  if (Object.hasOwn(slides, effect)) return { helper: '', reveal: (name) => `self.play(FadeIn(${name}${slides[effect]}), run_time=1.2)` };
  const move = letterMoves[effect] ?? letterMoves.pop;
  const typed = effect === 'typewriter';
  const overlap = typed ? 1 : 5;
  const helper = `def reveal(target):
    letters = [part for part in target.get_family() if len(part.points)]
    originals = [letter.copy() for letter in letters]${typed ? `
    cursor = Line(0.25 * DOWN, 0.25 * UP, color=originals[0].get_color(), stroke_width=4)` : ''}

    def place(letter, a, index):
${move.map((line) => `    ${line}`).join('\n')}

    def update(_, alpha):
        shown = 0
        for index, (letter, original) in enumerate(zip(letters, originals)):
            a = float(np.clip((alpha * (len(letters) - 1 + ${overlap}) - index) / ${overlap}, 0, 1))
            letter.become(original)
            if a < 1:
                place(letter, a, index)
            if a > 0:
                shown = index${typed ? `
        cursor.move_to(originals[shown].get_right() + 0.14 * RIGHT).set_opacity(1 if alpha < 1 else 0)` : ''}

    run_time = min(4.0, 0.9 + len(letters) * ${typed ? 0.08 : 0.06})
    self.play(UpdateFromAlphaFunc(${typed ? 'VGroup(target, cursor)' : 'target'}, update), run_time=run_time, rate_func=linear)${typed ? `
    self.remove(cursor)` : ''}

`;
  return { helper, reveal: (name) => `reveal(${name})` };
}

const fit = (name, margin = 1) => `if ${name}.width > config.frame_width - ${margin}:
    ${name}.scale_to_fit_width(config.frame_width - ${margin})
if ${name}.height > config.frame_height - 1:
    ${name}.scale_to_fit_height(config.frame_height - 1)`;

const textGroup = (name, lines, { size, color }, arrange) =>
  `${name} = VGroup(*[Text(line, font_size=${number(size)}, color=${quoted(color)}) for line in ${textList(lines)}]).arrange(${arrange})`;

const aligned = (align) => align === 'left' ? ', aligned_edge=LEFT' : align === 'right' ? ', aligned_edge=RIGHT' : '';

export const captionDefaults = {
  title: { color: '#ffffff', size: 64, font: '', effect: 'write', hold: 1.5, underline: true, underlineColor: '#58c4dd' },
  textbox: { color: '#ffffff', size: 36, font: '', effect: 'fade', hold: 3, align: 'left' },
  bullets: { color: '#ffffff', size: 40, font: '', effect: 'slideLeft', hold: 2, marker: 'typed' },
  lower: {
    color: '#ffffff', size: 34, font: '', effect: 'slideUp', hold: 2.5, position: 'bottom', align: 'center', panel: 'box',
    panelColor: '#000000', panelOpacity: 0.7, accent: '#58c4dd', radius: 0.2, exit: 'down',
  },
};

export function titleCode(text, options = captionDefaults.title) {
  const { helper, reveal } = entrance(options.effect);
  const line = options.underline ? `
line = Line(LEFT, RIGHT, color=${quoted(options.underlineColor)}).match_width(title).next_to(title, DOWN)` : '';
  return `${helper}${textGroup('title', linesOf(text), options, 'DOWN, buff=0.3')}
${fit('title')}${line}
${reveal('title')}
${line && 'self.play(Create(line))\n'}self.wait(${number(options.hold)})
`;
}

export function textBoxCode(text, options = captionDefaults.textbox) {
  const { helper, reveal } = entrance(options.effect);
  return `${helper}${textGroup('text', linesOf(text), options, `DOWN, buff=0.25${aligned(options.align)}`)}
${fit('text')}
${reveal('text')}
self.wait(${number(options.hold)})
`;
}

export const bulletMarkers = { typed: 'Ahogy beírtad', dot: 'Pötty', dash: 'Gondolatjel', numbers: 'Számozás' };

export function bulletsCode(text, options = captionDefaults.bullets) {
  const { helper, reveal } = entrance(options.effect);
  const marked = linesOf(text).map((line, index) => {
    if (options.marker === 'typed') return line;
    const bare = line.replace(/^(\d+[.)]|[•\-–*])\s*/, '');
    return `${options.marker === 'numbers' ? `${index + 1}.` : options.marker === 'dash' ? '–' : '•'} ${bare}`;
  });
  return `${helper}${textGroup('items', marked, options, 'DOWN, aligned_edge=LEFT, buff=0.4')}
${fit('items')}
for item in items:
    ${reveal('item')}
self.wait(${number(options.hold)})
`;
}

export const lowerPanels = { box: 'Keretes doboz', bar: 'Doboz oldalsávval', line: 'Csak vonal', none: 'Háttér nélkül' };
export const lowerExits = { down: 'Kiúsztatás', fade: 'Elhalványulás', left: 'Kiúsztatás balra', none: 'A helyén marad' };

export function lowerCode(text, options = captionDefaults.lower) {
  const { helper, reveal } = entrance(options.effect);
  const top = options.position === 'top';
  const accent = quoted(options.accent);
  const panel = {
    box: `panel = RoundedRectangle(corner_radius=${number(Math.max(0.01, options.radius))}, width=caption.width + 0.8, height=caption.height + 0.5,
                         color=${accent}, stroke_width=3, fill_color=${quoted(options.panelColor)}, fill_opacity=${number(options.panelOpacity)}).move_to(caption)`,
    bar: `box = Rectangle(width=caption.width + 0.9, height=caption.height + 0.5, stroke_width=0,
                fill_color=${quoted(options.panelColor)}, fill_opacity=${number(options.panelOpacity)}).move_to(caption)
bar = Rectangle(width=0.16, height=box.height, stroke_width=0, fill_color=${accent}, fill_opacity=1).next_to(box, LEFT, buff=0)
panel = VGroup(box, bar)`,
    line: `panel = Line(LEFT, RIGHT, color=${accent}, stroke_width=6).match_width(caption).next_to(caption, DOWN, buff=0.18)`,
    none: 'panel = VGroup()',
  }[options.panel] ?? 'panel = VGroup()';
  const edge = options.align === 'left' ? '\ngroup.to_edge(LEFT, buff=0.5)' : options.align === 'right' ? '\ngroup.to_edge(RIGHT, buff=0.5)' : '';
  const exit = {
    down: `self.play(FadeOut(group, shift=${top ? 'UP' : 'DOWN'}))`,
    fade: 'self.play(FadeOut(group))',
    left: 'self.play(FadeOut(group, shift=6 * LEFT))',
  }[options.exit] ?? '';
  return `${helper}${textGroup('caption', linesOf(text), options, `DOWN, buff=0.2${aligned(options.align)}`)}
if caption.width > config.frame_width - 1.8:
    caption.scale_to_fit_width(config.frame_width - 1.8)
${panel}
group = VGroup(panel, caption).to_edge(${top ? 'UP' : 'DOWN'})${edge}
${options.panel === 'none' ? '' : `self.play(FadeIn(panel, shift=${top ? 'DOWN' : 'UP'}), run_time=0.6)\n`}${reveal('caption')}
self.wait(${number(options.hold)})
${exit && `${exit}\n`}`;
}
