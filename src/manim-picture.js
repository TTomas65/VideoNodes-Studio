// Code of the "show a picture" block: how it arrives, stays and leaves.
// An effect is one pose as a function of how far the picture has arrived (0 hidden, 1 in place);
// leaving is the same pose played backwards.

export const pictureEffects = {
  none: 'Nincs effekt',
  fade: 'Áttűnés',
  left: 'Beúszás balról',
  right: 'Beúszás jobbról',
  top: 'Beúszás felülről',
  bottom: 'Beúszás alulról',
  zoom: 'Kinagyítás a középpontból',
  shrink: 'Ráközelítés nagyból',
  spin: 'Pörögve érkezés',
  flipY: 'Átfordulás oldalról',
  flipX: 'Átfordulás felülről',
  drop: 'Beesés és visszapattanás',
  pop: 'Felpattanás',
  swing: 'Belengés',
  unroll: 'Kigördülés',
  blinds: 'Redőny',
  mosaic: 'Mozaikból összeáll',
  shatter: 'Szilánkokból összerepül',
};

export const pictureExits = {
  none: 'Nem tűnik el',
  fade: 'Áttűnés',
  left: 'Kicsúszás balra',
  right: 'Kicsúszás jobbra',
  top: 'Kicsúszás felfelé',
  bottom: 'Kicsúszás lefelé',
  zoom: 'Összehúzódás a középpontba',
  shrink: 'Kinagyítás és elhalványulás',
  spin: 'Pörögve távozás',
  flipY: 'Elfordulás oldalra',
  flipX: 'Elfordulás felfelé',
  drop: 'Felpattanás és kirepülés',
  pop: 'Összepattanás',
  swing: 'Kilengés',
  unroll: 'Felgördülés',
  blinds: 'Redőny',
  mosaic: 'Mozaikra bomlik',
  shatter: 'Szilánkokra törik',
};

export const pictureDefaults = {
  size: 0.7, enter: 'fade', enterTime: 1.2, hold: 3, exit: 'fade', exitTime: 1,
  opacity: 1, rx: 0, ry: 0, rz: 0, border: false, borderColor: '#ffffff', borderWidth: 6,
};

// Cut into rows × columns for the effects that move pieces.
const pieces = { blinds: [10, 1], mosaic: [6, 9], shatter: [5, 7] };

const poses = `
def ease(a):
    return a * a * (3 - 2 * a)

def back(a):
    return 1 + 2.7 * (a - 1) ** 3 + 1.7 * (a - 1) ** 2

def bounce(a):
    n, d = 7.5625, 2.75
    if a < 1 / d:
        return n * a * a
    if a < 2 / d:
        return n * (a - 1.5 / d) ** 2 + 0.75
    if a < 2.5 / d:
        return n * (a - 2.25 / d) ** 2 + 0.9375
    return n * (a - 2.625 / d) ** 2 + 0.984375

def turn(angle, axis):
    c, s = np.cos(angle), np.sin(angle)
    i, j = [(1, 2), (2, 0), (0, 1)][axis]
    matrix = np.eye(3)
    matrix[i, i] = matrix[j, j] = c
    matrix[i, j], matrix[j, i] = -s, s
    return matrix

def pose(effect, a, i, centre):
    """Matrix, shift and opacity of piece i when the picture has arrived as far as a."""
    keep, still, s = np.eye(3), np.zeros(3), ease(a)
    away = {"left": LEFT, "right": RIGHT, "top": UP, "bottom": DOWN}
    if effect == "fade":
        return keep, still, s
    if effect in away:
        reach = FRAME_W if effect in ("left", "right") else FRAME_H
        return keep, away[effect] * (1 - s) * reach, min(1, 2 * a)
    if effect == "zoom":
        return keep * s, still, min(1, 2 * a)
    if effect == "shrink":
        return keep * (1 + 1.8 * (1 - s)), still, s
    if effect == "spin":
        return turn((1 - s) * TAU, 2) * s, still, min(1, 2 * a)
    if effect == "flipY":
        return turn((1 - s) * PI / 2, 1), still, min(1, 3 * a)
    if effect == "flipX":
        return turn(-(1 - s) * PI / 2, 0), still, min(1, 3 * a)
    if effect == "drop":
        return keep, UP * (1 - bounce(a)) * FRAME_H, min(1, 4 * a)
    if effect == "pop":
        return keep * max(0.0, back(a)), still, min(1, 3 * a)
    if effect == "swing":
        swung = turn((1 - a) * np.cos(a * 3 * PI) * PI / 2.3, 0)
        hinge = UP * HEIGHT / 2
        return swung, hinge - swung @ hinge, min(1, 3 * a)
    if effect == "unroll":
        return np.diag([max(1e-3, s), 1, 1]), LEFT * (1 - s) * WIDTH / 2, min(1, 3 * a)
    if effect == "blinds":
        return np.diag([1, max(1e-3, s), 1]), centre - np.diag([1, s, 1]) @ centre, min(1, 3 * a)
    # pieces arrive one after another, in an order fixed by their number
    late = (i * 37 % 63) / 63 * 0.45
    p = ease(min(1, max(0, (a - late) / 0.55)))
    if effect == "mosaic":
        turned = turn((1 - p) * PI, 1)
        return turned, centre - turned @ centre + OUT * (1 - p) * 2.5, p
    angle = i * 2.4
    turned = turn((1 - p) * 4, 2) @ turn((1 - p) * 3, 0)
    fly = np.array([np.cos(angle), np.sin(angle), 0.25 * np.sin(i)]) * 7 * (1 - p)
    return turned, centre - turned @ centre + fly, min(1, 2.5 * p)
`;

const show = `
def cut(effect):
    """The picture as the pieces an effect moves: [(mobject, resting points, centre)]."""
    rows, columns = PIECES.get(effect, (1, 1))
    if (rows, columns) == (1, 1):
        parts = [picture.copy()]
    else:
        pixels = picture.pixel_array
        high, wide = pixels.shape[:2]
        parts = []
        for r in range(rows):
            for c in range(columns):
                piece = ImageMobject(pixels[r * high // rows:(r + 1) * high // rows, c * wide // columns:(c + 1) * wide // columns])
                piece.stretch_to_fit_width(WIDTH / columns).stretch_to_fit_height(HEIGHT / rows)
                piece.move_to([WIDTH * ((c + 0.5) / columns - 0.5), HEIGHT * (0.5 - (r + 0.5) / rows), 0])
                parts.append(piece)
    return [(part, [item.points.copy() for item in part.get_family()], part.get_center().copy()) for part in parts]

def arrange(cuts, effect, a):
    for i, (part, rest, centre) in enumerate(cuts):
        matrix, shift, seen = pose(effect, a, i, centre)
        matrix = TILT @ matrix
        for item, points in zip(part.get_family(), rest):
            item.points = points @ matrix.T + TILT @ shift
        family = part.get_family()
        family[0].set_opacity(OPACITY * seen, family=False)
        for line in family[1:]:
            line.set_stroke(opacity=OPACITY * seen)

def run(effect, seconds, arriving):
    cuts = cut(effect)
    group = Group(*[part for part, _, _ in cuts])
    arrange(cuts, effect, 0 if arriving else 1)
    self.remove(whole)
    self.add(group)
    self.play(UpdateFromAlphaFunc(group, lambda _, t: arrange(cuts, effect, t if arriving else 1 - t)),
              run_time=seconds, rate_func=linear)
    self.remove(group)
    if arriving:
        self.add(whole)

still = cut("none")
arrange(still, "none", 1)
whole = still[0][0]
`;

const py = (value) => JSON.stringify(value);
const num = (value) => String(Math.round(value * 1000) / 1000);

export function pictureCode(image, options = pictureDefaults) {
  const o = { ...pictureDefaults, ...options };
  const border = o.border ? `, stroke_width=${num(o.borderWidth)}, stroke_color=${py(o.borderColor)}` : '';
  const enter = o.enter === 'none' ? 'self.add(whole)' : `run(${py(o.enter)}, ${num(o.enterTime)}, True)`;
  const exit = o.exit === 'none' ? '' : `\nrun(${py(o.exit)}, ${num(o.exitTime)}, False)`;
  const cuts = [...new Set([o.enter, o.exit])].filter((effect) => pieces[effect])
    .map((effect) => `${py(effect)}: (${pieces[effect].join(', ')})`);
  return `# Kép / Picture: ${image.name.replace(/[\r\n]+/g, ' ')}
self.set_camera_orientation(phi=0, theta=-90 * DEGREES)
FRAME_W, FRAME_H = m.config.frame_width, m.config.frame_height
OPACITY = ${num(o.opacity)}
picture = ImageMobject(${py(image.id)}${border})
ratio = picture.width / picture.height
HEIGHT = min(${num(o.size)} * FRAME_H, ${num(o.size)} * FRAME_W / ratio)
WIDTH = HEIGHT * ratio
picture.scale(HEIGHT / picture.height)
PIECES = {${cuts.join(', ')}}
${poses}
TILT = turn(${num(o.rz)} * DEGREES, 2) @ turn(${num(o.ry)} * DEGREES, 1) @ turn(${num(o.rx)} * DEGREES, 0)
${show}
${enter}
self.wait(${num(Math.max(0.05, o.hold))})${exit}
`;
}
