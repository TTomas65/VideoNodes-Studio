import { captionExtensionEffect, captionExtensionFor } from './caption-extension.js';

const showcaseEffects = {
  overshootPop: 'Pattanó nagyítás',
  glitchResolve: 'Digitális szétcsúszás',
  rotate3dY: '3D fordulás',
  lightSweepReveal: 'Fénysöprés',
};
const typewriter = 'Irányítható írógép';
export const liquidEffect = 'liquid';
const liquidEntrance = 'Cappuccino folyadékfolyás';
const liquidExit = 'Cappuccino lecsapolás';
export const isShowcaseCaptionEffect = (effect) => effect === 'typewriter' || effect === liquidEffect || Object.hasOwn(showcaseEffects, effect);

export const entranceEffects = {
  slide: 'Beúsztatás', fog: 'Ködből előtűnés', bounce: 'Bepattogás',
  fade: 'Halványból éles', zoom: 'Közelítés', typewriter, wipe: 'Sávos felfedés', credits: 'Stábfelirat-görgetés',
  'zoom-blur': 'Élesedő kicsinyítés', sand: 'Összeállás szemcsékből', writeOn: 'Szikrázó kézírás',
  ...showcaseEffects, [liquidEffect]: liquidEntrance,
};
export const middleEffects = {
  none: 'Nincs', still: 'Statikus', wave: 'Hullámzás', lens: 'Nagyítólencse',
  lines: 'Soronkénti kiemelés', shimmer: 'Fényfutás', breathe: 'Lélegzés', float: 'Lebegés',
};
export const exitEffects = {
  none: 'Nincs', fade: 'Elhalványulás', slide: 'Kiúsztatás', fog: 'Ködbe veszés',
  zoom: 'Összezsugorodás', lift: 'Felfelé elsuhanás', wipe: 'Sávos eltűnés', credits: 'Kigörgetés',
  'zoom-blur': 'Elmosódó nagyítás', sand: 'Homokká foszlás', writeOn: 'Szikrázó visszatörlés',
  ...showcaseEffects, typewriter, [liquidEffect]: liquidExit,
};
export const captionPhases = {
  entrance: { label: 'Animáció megjelenés', effects: entranceEffects },
  middle: { label: 'Animáció-köztes', effects: middleEffects },
  exit: { label: 'Animáció-eltűnés', effects: exitEffects },
};
export const captionEffects = (phase, extensions) => extensions?.length
  ? { ...captionPhases[phase].effects, ...Object.fromEntries(extensions.filter((item) => item.phase === phase)
    .map((item) => [captionExtensionEffect(item), item.title])) } : captionPhases[phase].effects;
export const maxPhaseSeconds = 180;
export const defaultSceneSeconds = 4;
const emptyCaptionPhase = { effect: 'none', seconds: 0 };
const emptyMiddle = { ...emptyCaptionPhase, totalSeconds: 0 };
const newPhaseSeconds = 1;

export const defaultCaptionLinePresentation = { mode: 'multiline', holdSeconds: 1, middleEffect: 'still', exitEffect: 'fade', exitSeconds: 0.5, delaySeconds: 0.5 };
export const hasSequentialCaptionLines = (text) => text?.linePresentation?.mode === 'sequential';

export function readCaptionLinePresentation(value, extensions) {
  if (!value || typeof value !== 'object') return undefined;
  const defaults = defaultCaptionLinePresentation;
  const seconds = (value, min, fallback) => Number.isFinite(value) ? Math.min(maxPhaseSeconds, Math.max(min, value)) : fallback;
  const holdSeconds = seconds(value.holdSeconds, 0, defaults.holdSeconds);
  return {
    mode: ['multiline', 'staggered', 'sequential'].includes(value.mode) ? value.mode : defaults.mode,
    holdSeconds,
    middleEffect: Object.hasOwn(captionEffects('middle', extensions), value.middleEffect) ? value.middleEffect : defaults.middleEffect,
    ...(Number.isFinite(value.middleSeconds) && { middleSeconds: Math.min(holdSeconds, Math.max(0, value.middleSeconds)) }),
    exitEffect: Object.hasOwn(captionEffects('exit', extensions), value.exitEffect) ? value.exitEffect : defaults.exitEffect,
    exitSeconds: seconds(value.exitSeconds, 0.1, defaults.exitSeconds),
    delaySeconds: seconds(value.delaySeconds, 0, defaults.delaySeconds),
  };
}

const amount = { label: 'Intenzitás', min: 20, max: 180, initial: 100, unit: '%' };
const dynamics = { label: 'Dinamika', min: -100, max: 100, initial: 0, unit: '%' };
const angle = (initial) => ({ label: 'Irány', min: 0, max: 359, initial, unit: '°' });
const cycles = (label, initial, max) => ({ label, min: 1, max, initial });
const zoomBlur = { label: 'Elmosódás', min: 0, max: 160, initial: 100, unit: '%' };
const choice = (label, initial, choices) => ({ label, type: 'choice', initial, choices });
const color = (label, initial) => ({ label, type: 'color', initial });
const percent = (label, min, max, initial) => ({ label, min, max, initial, unit: '%' });
const axisAngle = (label, initial) => ({ label, min: -360, max: 360, initial, unit: '°' });
const spinningModes = ['distant', 'camera', 'spiral'];
const showcaseFields = {
  overshootPop: {
    scale: percent('Kezdőméret', 5, 100, 57),
    overshoot: percent('Túllendülés', 0, 65, 16),
    peak: percent('A csúcspont helye', 20, 85, 52),
    rebounds: { label: 'Utórezgések', min: 0, max: 3, initial: 1 },
  },
  glitchResolve: {
    intensity: percent('Sáveltolás', 0, 180, 90),
    bands: { label: 'Vízszintes sávok száma', min: 3, max: 24, initial: 9 },
    rate: { label: 'Glitch képek száma', min: 3, max: 48, initial: 15 },
    rgb: percent('Színcsatornák szétválása', 0, 160, 90),
    dropout: percent('Sávkimaradás', 0, 90, 30),
  },
  rotate3dY: {
    mode: choice('3D mozgásmód', 'classic', {
      classic: 'Helyben fordulás', distant: 'Bepörgés a távolból', camera: 'Bepörgés a kamera felől',
      spiral: 'Örvénylő spirál', rebound: 'Rugalmas átbillenés',
    }),
    pitch: axisAngle('Forgatás az X tengelyen', 0),
    turn: axisAngle('Forgatás az Y tengelyen', 82),
    roll: axisAngle('Forgatás a Z tengelyen', 0),
    spinAxis: { ...choice('Pörgés tengelye', 'z', { x: 'X tengely', y: 'Y tengely', z: 'Z tengely', mixed: 'Vegyes tengelyek' }), modes: spinningModes },
    spin: { label: 'Fordulatok száma és iránya', min: -3, max: 3, initial: 1, modes: spinningModes },
    travel: { ...percent('Kameramozgás mértéke', 0, 100, 65), modes: spinningModes },
    orbit: { ...percent('Spirál kitérése', 0, 100, 55), modes: ['spiral'] },
    swing: { ...percent('Visszalendülés', 0, 100, 72), modes: ['rebound'] },
    depth: percent('Térmélység', 0, 100, 55),
    pivot: choice('Forgáspont', 'center', { center: 'Középen', left: 'Bal szélen', right: 'Jobb szélen', top: 'Fent', bottom: 'Lent' }),
    fade: percent('Halványulási szakasz', 10, 100, 48),
  },
  lightSweepReveal: {
    direction: angle(0),
    beam: percent('Fénynyaláb szélessége', 3, 60, 21),
    softness: percent('Fénysöprés élének lágysága', 0, 100, 28),
    brightness: percent('Fény ereje', 0, 100, 84),
    glow: percent('Fénysöprés ragyogása', 0, 100, 38),
    tint: color('Fénynyaláb színe', '#dbf0ff'),
  },
  typewriter: {
    direction: choice('Gépelés iránya', 'ltr', { ltr: 'Balról jobbra', rtl: 'Jobbról balra' }),
    order: choice('Sorok sorrendje', 'top', { top: 'Fentről lefelé', bottom: 'Lentről felfelé', parallel: 'Sorok egyszerre' }),
    batch: { label: 'Betűk lépésenként', min: 1, max: 12, initial: 1 },
    cursor: choice('Kurzor', 'solid', { none: 'Nincs', solid: 'Folyamatos', blink: 'Villogó' }),
    caretWidth: percent('Kurzor vastagsága', 25, 400, 100),
    blinkRate: { label: 'Kurzor villogása', min: 1, max: 8, initial: 2, unit: ' Hz' },
    caretColor: color('Kurzor színe', '#e3f2ff'),
  },
  [liquidEffect]: {
    origin: choice('Öntés kiindulópontja', 'top-right', {
      'top-right': 'Jobb felső sarok', 'top-left': 'Bal felső sarok', 'bottom-right': 'Jobb alsó sarok',
      'bottom-left': 'Bal alsó sarok', top: 'Fent', bottom: 'Lent', center: 'Középen',
    }),
    order: choice('Betűk sorrendje', 'ltr', {
      ltr: 'Balról jobbra', rtl: 'Jobbról balra', center: 'Középről kifelé', random: 'Véletlen',
    }),
    overlap: percent('Betűk átfedése', 0, 100, 80),
    flow: percent('Folyás hossza', 0, 200, 100),
    thickness: percent('Folyadék vastagsága', 0, 250, 100),
    residue: percent('Visszamaradó folyadék', 0, 200, 100),
    wobble: percent('Folyadék hullámzása', 0, 100, 35),
    droplets: percent('Cseppek mennyisége', 0, 200, 100),
    spread: percent('Cseppek szórása', 10, 200, 100),
    tint: color('Folyadék színe', '#fd5b01'),
  },
};
const extras = {
  entrance: { slide: angle(180), bounce: cycles('Pattanások', 3, 7), wipe: angle(0), credits: { ...amount, label: 'Betűméret' }, 'zoom-blur': zoomBlur },
  middle: {
    wave: cycles('Hullámok', 3, 8), lens: { label: 'Lencse szélessége', min: 2, max: 14, initial: 4, unit: ' betű' },
    shimmer: { label: 'Fénysáv szélessége', min: 2, max: 14, initial: 4, unit: ' betű' },
    lines: { label: 'Kiemelés szélessége', min: 30, max: 180, initial: 80, unit: '%' },
    breathe: cycles('Lélegzetek', 1, 6), float: cycles('Lebegések', 1, 6),
  },
  exit: { slide: angle(0), lift: angle(270), wipe: angle(0), credits: { ...amount, label: 'Betűméret' }, 'zoom-blur': zoomBlur },
};

export function captionMotionFields(phase, effect, extensions) {
  if (effect === 'none') return {};
  if (captionExtensionFor(extensions, phase, effect)) return { intensity: { ...amount, min: 0 }, dynamics };
  if (isShowcaseCaptionEffect(effect)) return { dynamics, ...showcaseFields[effect] };
  if (effect === 'writeOn') return {
    dynamics,
    direction: choice('Írás iránya', 'ltr', { ltr: 'Balról jobbra', rtl: 'Jobbról balra' }),
    sparkles: percent('Szikrák sűrűsége', 0, 150, 100),
    spread: percent('Szikrák szórása', 20, 200, 95),
    glow: percent('Fény ereje', 0, 150, 90),
    tint: color('Szikrák színe', '#e3efff'),
  };
  if (effect === 'sand') return {
    intensity: { ...amount, label: 'Szóródás' },
    dynamics,
    detail: { ...angle(0), label: 'Söprés iránya' },
    density: { label: 'Szemcsesűrűség', min: 35, max: 160, initial: 100, unit: '%' },
    glow: { label: 'Peremfény', min: 0, max: 100, initial: 45, unit: '%' },
  };
  if (effect === 'still') return {
    intensity: { label: 'Átlátszatlanság', min: 0, max: 100, initial: 100, unit: '%' },
    detail: { ...amount, label: 'Méret', min: 60, max: 140 },
  };
  const detail = extras[phase][effect];
  return { intensity: effect === 'credits' ? { ...amount, label: 'Görgetés távolsága' } : amount, dynamics, ...(detail && { detail }) };
}

export function captionMotionOptions(tuning, phase, effect, extensions) {
  const saved = tuning?.[phase]?.[effect] ?? (phase === 'entrance' && effect === 'typewriter' ? tuning?.entrance?.type : undefined);
  return Object.fromEntries(Object.entries(captionMotionFields(phase, effect, extensions)).map(([key, { type, min, max, initial, choices }]) => {
    const value = saved?.[key];
    if (type === 'choice') return [key, typeof value === 'string' && Object.hasOwn(choices, value) ? value : initial];
    if (type === 'color') return [key, typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value : initial];
    return [key, Number.isFinite(value) ? Math.round(Math.max(min, Math.min(max, value))) : initial];
  }));
}

export function readMotionTuning(value, extensions) {
  const tuning = {};
  for (const phase of Object.keys(captionPhases)) {
    const phaseOptions = {};
    for (const effect of Object.keys(captionEffects(phase, extensions))) {
      const fallback = captionMotionOptions(null, phase, effect, extensions);
      const options = captionMotionOptions(value, phase, effect, extensions);
      const overrides = Object.fromEntries(Object.entries(options).filter(([key, setting]) => setting !== fallback[key]));
      if (Object.keys(overrides).length) phaseOptions[effect] = overrides;
    }
    if (Object.keys(phaseOptions).length) tuning[phase] = phaseOptions;
  }
  return Object.keys(tuning).length ? tuning : undefined;
}

export function motionProgress(value, dynamics = 0) {
  if (dynamics === 0) return value;
  const exponent = 1 + Math.abs(dynamics) / 40;
  return dynamics > 0 ? 1 - (1 - value) ** exponent : value ** exponent;
}

export function readCaptionPhase(phase, value, extensions) {
  if (!value) return undefined;
  const effect = Object.hasOwn(captionEffects(phase, extensions), value.effect) ? value.effect : 'none';
  if (effect === 'none') return undefined;
  const seconds = Number.isFinite(value.seconds) && value.seconds > 0
    ? Math.max(0.1, Math.min(maxPhaseSeconds, value.seconds))
    : newPhaseSeconds;
  if (phase !== 'middle') return { effect, seconds };
  const totalSeconds = Number.isFinite(value.totalSeconds) ? Math.max(seconds, Math.min(maxPhaseSeconds, value.totalSeconds)) : seconds;
  return { effect, seconds, totalSeconds };
}

export function phaseFor(text, phase) {
  if (phase === 'entrance') return { effect: text.effect, seconds: text.seconds };
  if (hasSequentialCaptionLines(text)) {
    const { holdSeconds, middleEffect, middleSeconds = holdSeconds, exitEffect, exitSeconds } = readCaptionLinePresentation(text.linePresentation, text.extensions);
    if (phase === 'middle') return { effect: middleEffect, seconds: middleEffect === 'none' ? 0 : middleSeconds, totalSeconds: holdSeconds };
    return exitEffect === 'none' ? emptyCaptionPhase : { effect: exitEffect, seconds: exitSeconds };
  }
  return text[phase] ?? (phase === 'middle' ? emptyMiddle : emptyCaptionPhase);
}

export function phasePatch(text, phase, patch) {
  if (phase === 'entrance') return patch;
  if (hasSequentialCaptionLines(text)) {
    const settings = readCaptionLinePresentation(text.linePresentation, text.extensions);
    if (phase === 'middle') {
      settings.middleEffect = patch.effect ?? settings.middleEffect;
      if (patch.totalSeconds !== undefined) settings.holdSeconds = patch.totalSeconds;
      if (patch.seconds !== undefined) {
        settings.middleSeconds = patch.seconds;
        settings.holdSeconds = Math.max(settings.holdSeconds, patch.seconds);
      }
    } else {
      settings.exitEffect = patch.effect ?? settings.exitEffect;
      settings.exitSeconds = patch.seconds ?? settings.exitSeconds;
    }
    return { linePresentation: readCaptionLinePresentation(settings, text.extensions) };
  }
  return { [phase]: readCaptionPhase(phase, { ...phaseFor(text, phase), ...patch }, text.extensions) };
}

const hasEffect = (phase) => Boolean(phase?.effect && phase.effect !== 'none');

const middleDuration = (middle) => hasEffect(middle) ? Math.max(middle.seconds, middle.totalSeconds ?? middle.seconds) : 0;
const roundedSeconds = (seconds) => Math.round(seconds * 1e8) / 1e8;
function captionRows(text) {
  let offset = 0;
  return text.split('\n').flatMap((line, index) => {
    const start = offset;
    offset += line.length + 1;
    return line.trim() ? [{ index, start, end: start + line.length, text: line }] : [];
  });
}

export const captionDuration = (text) => text ? captionTiming(text).duration : 0;
export const captionSceneDuration = (text, minimum = text ? 0 : defaultSceneSeconds) => Math.max(minimum, captionDuration(text));

export function captionTiming(text, clipDuration) {
  if (hasSequentialCaptionLines(text)) {
    const { seconds: middle, totalSeconds: middleTotal } = phaseFor(text, 'middle');
    const { seconds: exit } = phaseFor(text, 'exit');
    const exitStart = roundedSeconds(text.seconds + middleTotal);
    const span = roundedSeconds(exitStart + exit);
    const lines = captionRows(text.text);
    const sequence = { lines, span, duration: roundedSeconds(lines.length * span) };
    return { entrance: text.seconds, middle, middleTotal, exit, exitStart, duration: clipDuration ?? sequence.duration, adaptive: true, sequence };
  }
  const staggered = text.linePresentation?.mode === 'staggered' ? captionRows(text.text) : [];
  const stagger = staggered.length > 1 ? {
    lines: staggered, step: roundedSeconds(text.seconds + readCaptionLinePresentation(text.linePresentation).delaySeconds),
  } : null;
  const withMiddle = hasEffect(text.middle);
  const withExit = hasEffect(text.exit);
  const adaptive = Boolean(stagger) || withMiddle || withExit || text.effect === 'credits' || text.effect === 'writeOn'
    || isShowcaseCaptionEffect(text.effect) || Boolean(captionExtensionFor(text.extensions, 'entrance', text.effect));
  const entrance = stagger ? roundedSeconds(text.seconds + (stagger.lines.length - 1) * stagger.step) : text.seconds;
  const middle = withMiddle ? text.middle.seconds : 0;
  const middleTotal = middleDuration(text.middle);
  const exit = withExit ? text.exit.seconds : 0;
  const duration = clipDuration ?? roundedSeconds(entrance + middleTotal + exit);
  return { entrance, middle, middleTotal, exit, exitStart: Math.max(entrance + middleTotal, duration - exit),
    duration, adaptive, stagger };
}

export function captionPosterTime(text, timing = captionTiming(text)) {
  if (timing.sequence && !timing.exit && !timing.middleTotal) {
    return Math.min(timing.duration, timing.entrance - Math.min(1 / 24, timing.entrance * 0.25));
  }
  return Math.min(timing.duration, timing.entrance * (!timing.sequence && !timing.stagger && text.effect === 'credits' ? 0.5 : 1));
}

export function captionPhaseRange(timing, phase) {
  if (phase === 'middle') return { start: timing.entrance, end: timing.entrance + timing.middle };
  if (phase === 'exit') return { start: timing.exitStart, end: timing.sequence ? timing.sequence.span - 1e-5 : timing.duration };
  if (timing.sequence && !timing.exit && !timing.middleTotal) return { start: 0, end: timing.entrance - 1e-5 };
  return { start: 0, end: timing.entrance };
}

