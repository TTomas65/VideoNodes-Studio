// The sound effect generator, which works without AI. A generated block is an ordinary sound block:
// one fixed program whose params() are the settings of the generator, so it stays editable both in
// the inspector and in the generator.

export const generatorCode = `// sound-generator
const P = params({
  wave: { value: 'square', label: 'Hullámforma', options: { sine: 'Szinusz', triangle: 'Háromszög', square: 'Négyszög', sawtooth: 'Fűrész' } },
  toneLevel: { value: 1, label: 'Hang szintje', min: 0, max: 1, step: 0.05 },
  from: { value: 880, label: 'Kezdő hangmagasság (Hz)', min: 30, max: 4000, step: 1 },
  to: { value: 440, label: 'Vég hangmagasság (Hz)', min: 30, max: 4000, step: 1 },
  shape: { value: 1, label: 'Csúszás görbéje', min: 0.25, max: 4, step: 0.05 },
  voices: { value: 1, label: 'Szólamok', min: 1, max: 7, step: 1 },
  attack: { value: 0.005, label: 'Felfutás (mp)', min: 0, max: 2, step: 0.005 },
  release: { value: 0.15, label: 'Lecsengés (mp)', min: 0.005, max: 4, step: 0.005 },
  punch: { value: 0, label: 'Ütős kezdet', min: 0, max: 1, step: 0.05 },
  vibrato: { value: 0, label: 'Vibrato mélysége (%)', min: 0, max: 20, step: 0.5 },
  vibratoRate: { value: 7, label: 'Vibrato sebessége', min: 1, max: 40, step: 0.5 },
  jump: { value: 0, label: 'Hangugrás (félhang)', min: -24, max: 24, step: 1 },
  jumpAt: { value: 0.3, label: 'Ugrás helye', min: 0.05, max: 0.9, step: 0.05 },
  repeat: { value: 1, label: 'Ismétlések száma', min: 1, max: 16, step: 1 },
  fm: { value: 0, label: 'FM mélység', min: 0, max: 12, step: 0.1 },
  fmRatio: { value: 2, label: 'FM arány', min: 0.25, max: 8, step: 0.01 },
  noise: { value: 0, label: 'Zaj szintje', min: 0, max: 1, step: 0.05 },
  color: { value: 'white', label: 'Zaj színe', options: { white: 'Fehér', pink: 'Rózsaszín', brown: 'Barna' } },
  filter: { value: 'none', label: 'Szűrő', options: { none: 'Nincs', lowpass: 'Aluláteresztő', highpass: 'Felüláteresztő', bandpass: 'Sáváteresztő' } },
  cutoff: { value: 3000, label: 'Szűrő kezdete (Hz)', min: 60, max: 12000, step: 10 },
  cutoffEnd: { value: 3000, label: 'Szűrő vége (Hz)', min: 60, max: 12000, step: 10 },
  q: { value: 0.7, label: 'Szűrő élessége', min: 0.3, max: 12, step: 0.1 },
  drive: { value: 1, label: 'Torzítás', min: 1, max: 12, step: 0.1 },
  echo: { value: 0, label: 'Visszhang', min: 0, max: 0.8, step: 0.05 },
  echoTime: { value: 0.18, label: 'Visszhang ideje (mp)', min: 0.03, max: 0.6, step: 0.01 },
  reverb: { value: 0, label: 'Zengés', min: 0, max: 0.8, step: 0.05 },
  reverbDecay: { value: 1.2, label: 'Zengés hossza (mp)', min: 0.2, max: 5, step: 0.1 },
  panFrom: { value: 0, label: 'Sztereó kezdete', min: -1, max: 1, step: 0.05 },
  panTo: { value: 0, label: 'Sztereó vége', min: -1, max: 1, step: 0.05 },
});
// Echo and reverb need room after the dry sound.
const room = P.reverb > 0 || P.echo > 0 ? 0.75 : 1;
const length = duration * room / P.repeat;
const body = P.repeat > 1 ? length * 0.85 : length;
const attack = Math.min(P.attack, body * 0.9);
const release = Math.max(0.005, Math.min(P.release, body - attack));
const level = (t) => {
  const edge = t < attack ? t / attack : t > body - release ? Math.max(0, (body - t) / release) : 1;
  return edge * (1 + P.punch * Math.max(0, 1 - Math.max(0, t - attack) / (body * 0.25)));
};
const pitch = (t) => {
  const passed = Math.min(1, Math.max(0, t / body)) ** P.shape;
  const frequency = P.from * (P.to / P.from) ** passed;
  return P.jump && t >= body * P.jumpAt ? frequency * 2 ** (P.jump / 12) : frequency;
};
const filter = P.filter === 'none' ? undefined : { type: P.filter, q: P.q, freq: [[0, P.cutoff], [body, P.cutoffEnd]] };
const pan = [[0, P.panFrom], [body, P.panTo]];
for (let i = 0; i < P.repeat; i++) {
  const start = i * length;
  if (P.toneLevel > 0) {
    sound.tone({ start, duration: body, wave: P.wave, freq: pitch, voices: P.voices, spread: 18, filter, pan,
      fm: P.fm > 0 ? { ratio: P.fmRatio, index: P.fm } : undefined,
      vibrato: P.vibrato > 0 ? { rate: P.vibratoRate, depth: P.vibrato / 100 } : undefined,
      gain: (t) => level(t) * 0.45 * P.toneLevel });
  }
  if (P.noise > 0) sound.noise({ start, duration: body, color: P.color, filter, pan, gain: (t) => level(t) * 0.7 * P.noise });
}
if (P.drive > 1) sound.drive(P.drive);
if (P.echo > 0) sound.delay({ time: P.echoTime, feedback: 0.45, mix: P.echo });
if (P.reverb > 0) sound.reverb({ mix: P.reverb, decay: P.reverbDecay });`;

const bare = (code) => code.trim().replace(/'(?:[^'\\\n]|\\.)*'/g, "''");
const template = bare(generatorCode);
/** Whether a sound block is the generator's own program (in any language), not a hand written one. */
export const isGeneratorCode = (code) => typeof code === 'string' && bare(code) === template;

// The same defaults as in the program, for the generator dialog.
export const generatorDefaults = {
  wave: 'square', toneLevel: 1, from: 880, to: 440, shape: 1, voices: 1, attack: 0.005, release: 0.15, punch: 0,
  vibrato: 0, vibratoRate: 7, jump: 0, jumpAt: 0.3, repeat: 1, fm: 0, fmRatio: 2, noise: 0, color: 'white', filter: 'none',
  cutoff: 3000, cutoffEnd: 3000, q: 0.7, drive: 1, echo: 0, echoTime: 0.18, reverb: 0, reverbDecay: 1.2, panFrom: 0, panTo: 0,
};

const between = (min, max, step = 0.01) => Number((Math.round((min + Math.random() * (max - min)) / step) * step).toFixed(3));
const one = (...options) => options[Math.floor(Math.random() * options.length)];
const maybe = (chance) => Math.random() < chance;

/** The families of the generator: each makes a new sound of its kind every time. */
export const generatorKinds = [
  { key: 'coin', name: 'Érme', make: () => {
    const from = between(700, 1600, 1);
    return { duration: between(0.3, 0.65), values: { wave: one('square', 'triangle', 'sine'), from, to: from,
      jump: one(4, 5, 7, 12), jumpAt: between(0.1, 0.3), release: between(0.2, 0.45), punch: between(0, 0.5) } };
  } },
  { key: 'laser', name: 'Lézer', make: () => ({ duration: between(0.15, 0.5), values: {
    wave: one('square', 'sawtooth'), from: between(900, 2600, 1), to: between(80, 400, 1), shape: between(0.35, 1),
    release: between(0.05, 0.2), noise: maybe(0.3) ? between(0.05, 0.25) : 0, voices: one(1, 1, 3) } }) },
  { key: 'explosion', name: 'Robbanás', make: () => ({ duration: between(0.9, 2.6), values: {
    wave: 'sine', toneLevel: between(0.5, 1), from: between(90, 200, 1), to: between(30, 55, 1), noise: 1,
    color: one('brown', 'brown', 'pink'), filter: 'lowpass', cutoff: between(1500, 6000, 10), cutoffEnd: between(60, 300, 10),
    attack: 0.005, release: between(0.8, 2), punch: between(0.3, 1), drive: between(1.5, 4), reverb: between(0.15, 0.4),
    reverbDecay: between(1, 2.5) } }) },
  { key: 'powerup', name: 'Bónusz', make: () => {
    const from = between(220, 500, 1);
    return { duration: between(0.5, 1.2), values: { wave: one('square', 'triangle', 'sawtooth'), from, to: Math.round(from * between(2, 4)),
      repeat: one(1, 3, 4, 6), vibrato: maybe(0.5) ? between(3, 9, 0.5) : 0, vibratoRate: between(8, 20, 0.5),
      release: between(0.05, 0.25), reverb: maybe(0.5) ? between(0.05, 0.2) : 0 } };
  } },
  { key: 'hit', name: 'Ütés', make: () => ({ duration: between(0.15, 0.5), values: {
    wave: one('square', 'triangle', 'sine'), from: between(160, 420, 1), to: between(40, 90, 1), shape: between(0.4, 1),
    noise: between(0.4, 1), color: one('white', 'pink'), filter: one('none', 'lowpass', 'bandpass'), cutoff: between(600, 3000, 10),
    cutoffEnd: between(200, 1200, 10), release: between(0.08, 0.3), punch: between(0.4, 1), drive: between(1.2, 3) } }) },
  { key: 'jump', name: 'Ugrás', make: () => {
    const from = between(160, 380, 1);
    return { duration: between(0.2, 0.5), values: { wave: one('square', 'triangle'), from, to: Math.round(from * between(2, 3.5)),
      shape: between(0.6, 1.4), release: between(0.05, 0.2), attack: 0.008 } };
  } },
  { key: 'blip', name: 'Jelzés', make: () => {
    const from = between(500, 2200, 1);
    return { duration: between(0.06, 0.2), values: { wave: one('sine', 'square', 'triangle'), from, to: from,
      release: between(0.02, 0.08), fm: maybe(0.3) ? between(0.5, 3, 0.1) : 0, fmRatio: one(1.5, 2, 3.01) } };
  } },
  { key: 'whoosh', name: 'Suhanás', make: () => {
    const duration = between(0.4, 1.4);
    const side = one(-1, 1);
    return { duration, values: { toneLevel: 0, noise: between(0.8, 1), color: one('pink', 'white'), filter: 'bandpass',
      cutoff: between(200, 900, 10), cutoffEnd: between(2500, 7000, 10), q: between(0.8, 3, 0.1),
      attack: Number((duration * between(0.4, 0.65)).toFixed(3)), release: Number((duration * 0.4).toFixed(3)),
      panFrom: -0.8 * side, panTo: 0.8 * side, reverb: between(0, 0.25) } };
  } },
  { key: 'click', name: 'Kattintás', make: () => {
    const from = between(900, 3500, 1);
    return { duration: between(0.04, 0.1), values: { wave: one('triangle', 'square'), toneLevel: between(0.2, 0.7), from, to: from,
      noise: between(0.4, 1), filter: one('highpass', 'bandpass'), cutoff: between(1500, 6000, 10), cutoffEnd: between(1500, 6000, 10),
      q: between(1, 3, 0.1), attack: 0, release: 0.03 } };
  } },
  { key: 'alarm', name: 'Riasztó', make: () => ({ duration: between(1, 2.4), values: {
    wave: one('square', 'sawtooth'), from: between(600, 1200, 1), to: between(400, 900, 1), repeat: one(3, 4, 5, 6),
    attack: 0.01, release: 0.04, filter: 'lowpass', cutoff: 4000, cutoffEnd: 4000 } }) },
  { key: 'magic', name: 'Varázslat', make: () => {
    const from = between(600, 1300, 1);
    return { duration: between(1, 2.4), values: { wave: one('sine', 'triangle'), from, to: Math.round(from * between(1.5, 3)),
      repeat: one(4, 6, 8, 10), fm: between(0.4, 2, 0.1), fmRatio: 3.01, release: between(0.1, 0.4), echo: between(0.15, 0.4),
      echoTime: between(0.08, 0.2), reverb: between(0.25, 0.5), panFrom: -0.6, panTo: 0.6 } };
  } },
  { key: 'rumble', name: 'Zúgás', make: () => {
    const from = between(40, 160, 1);
    return { duration: between(3, 7), values: { wave: 'sawtooth', from, to: Math.round(from * between(0.8, 1.25)), voices: 5,
      attack: between(0.6, 1.8), release: between(0.8, 2), noise: maybe(0.5) ? between(0.1, 0.4) : 0, color: 'brown',
      filter: 'lowpass', cutoff: between(200, 900, 10), cutoffEnd: between(200, 900, 10), reverb: between(0.2, 0.45) } };
  } },
  { key: 'random', name: 'Meglepetés', make: () => {
    const toneLevel = maybe(0.85) ? between(0.6, 1) : 0;
    const [from, to] = [between(60, 2400, 1), between(60, 2400, 1)];
    // A filter that would remove the whole sound is no surprise worth hearing.
    const filter = one('none', 'none', 'lowpass', 'highpass', 'bandpass');
    const cutoff = () => filter === 'lowpass' ? between(Math.max(from, to), 9000, 10)
      : filter === 'highpass' ? between(60, Math.max(70, Math.min(from, to)), 10) : between(Math.min(from, to), Math.max(from, to) * 2, 10);
    return { duration: between(0.2, 1.8), values: { wave: one('sine', 'triangle', 'square', 'sawtooth'), toneLevel, from, to,
      shape: between(0.3, 3), voices: one(1, 1, 1, 3, 5), attack: maybe(0.7) ? 0.005 : between(0.05, 0.3), release: between(0.05, 0.6),
      punch: maybe(0.3) ? between(0.2, 1) : 0, vibrato: maybe(0.3) ? between(2, 12, 0.5) : 0, vibratoRate: between(4, 24, 0.5),
      jump: maybe(0.25) ? one(-12, -7, -5, 5, 7, 12) : 0, repeat: maybe(0.3) ? one(2, 3, 4, 6, 8) : 1,
      fm: maybe(0.35) ? between(0.5, 6, 0.1) : 0, fmRatio: between(0.5, 5),
      noise: !toneLevel ? between(0.7, 1) : maybe(0.35) ? between(0.2, 1) : 0, color: one('white', 'pink', 'brown'),
      filter, cutoff: cutoff(), cutoffEnd: cutoff(), q: between(0.5, 3, 0.1), echo: maybe(0.2) ? between(0.2, 0.5) : 0,
      reverb: maybe(0.35) ? between(0.1, 0.45) : 0 } };
  } },
];

/** A near relative of a sound: its numbers moved a little. */
export function mutateSound(values) {
  const next = { ...values };
  const scale = (key, amount, min, max) => {
    if (maybe(0.55)) next[key] = Number(Math.min(max, Math.max(min, next[key] * (1 + (Math.random() * 2 - 1) * amount))).toFixed(3));
  };
  scale('from', 0.2, 30, 4000);
  scale('to', 0.2, 30, 4000);
  scale('shape', 0.3, 0.25, 4);
  scale('release', 0.3, 0.005, 4);
  scale('cutoff', 0.25, 60, 12000);
  scale('cutoffEnd', 0.25, 60, 12000);
  for (const key of ['fm', 'vibrato', 'noise', 'reverb', 'echo', 'punch']) if (next[key] > 0) scale(key, 0.25, 0, key === 'fm' ? 12 : key === 'vibrato' ? 20 : key === 'reverb' || key === 'echo' ? 0.8 : 1);
  if (next.jump && maybe(0.25)) next.jump = Math.max(-24, Math.min(24, next.jump + one(-2, -1, 1, 2)));
  return next;
}
