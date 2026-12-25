import { defaultText3DLines, defaultText3DSand, defaultText3DScroll, MIDDLE_STYLES, STYLES, text3DExitEffects, text3DMiddleEffects,
  text3DScrollDirections, text3DScrollMotions, text3DTravelDirections } from './text3d-motion.js';
import { readCaptionFont } from './caption-fonts.js';
import { readCaptionAlignments, readCaptionLineSpacing, readTextRuns } from './caption-format';
import { hexColor } from './background';
import { defaultWireGrid, surfaces3D, wireGridPatterns, wireGridRanges } from './text3d-surfaces';
import { readTextureMaterial, readTextureTarget, selectedTextureSurfaces, textureMaterialPort, textureTargets } from './texture-settings';
export { surfaces3D } from './text3d-surfaces';

export const maxText3DLength = 480;
export const maxText3DScale = 2500;
export const text3DTextureRange = { min: 20, max: 500, initial: 100 };
export const linkedTextureDensity = { min: .1, max: 16, step: .05, initial: 1 };
export const materialParts3D = textureTargets;
export const text3DMaterialFactors = {
  roughness: { label: 'Felületi érdesség', min: .15, max: 2, initial: 1 },
  bump: { label: 'Domborzat erőssége', min: 0, max: 2, initial: .65 },
};
export const maxText3DFontBytes = 4_000_000;
export const text3DFontLimit = Math.ceil(maxText3DFontBytes / 3) * 4 + 64;

export const bevelProfiles = { square: 'Éles él', chamfer: 'Ferde letörés', round: 'Lekerekített él', step: 'Lépcsős él' };
export const recessProfiles = { square: 'Függőleges fal', chamfer: 'Ferde fal', round: 'Ívelt fal', step: 'Lépcsős fal' };
export const lightRigs3D = { studio: 'Stúdió', sunset: 'Naplemente', cyber: 'Cyber', gallery: 'Galéria', space: 'Világűr' };
export const alignments3D = { left: 'Balra', center: 'Középre', right: 'Jobbra' };
const studioGoldShape = {
  depth: .23, bevel: .045, edgeProfile: 'round', rim: .037, recess: .035, recessProfile: 'chamfer',
  backEdgeLinked: true,
  face: 'gold', edge: 'chrome', side: 'titanium', roughness: 1, bump: .65, rig: 'studio',
};
export const defaultText3DShape = {
  ...studioGoldShape, depth: .14, bevel: .005, edgeProfile: 'chamfer', recess: 0, side: 'gold', back: 'gold',
};
export const shapePresets3D = {
  studio: { label: 'Stúdióarany', shape: studioGoldShape },
  carved: { label: 'Mart acél', shape: { ...studioGoldShape, face: 'brushed', depth: .32, edgeProfile: 'step', recess: .10, recessProfile: 'step' } },
  sign: { label: 'Zománctábla', shape: { ...studioGoldShape, face: 'enamel', edge: 'gold', side: 'gold', depth: .15, recess: 0 } },
  stone: { label: 'Faragott bazalt', shape: { ...studioGoldShape, face: 'obsidian', edge: 'obsidian', side: 'obsidian', depth: .4, edgeProfile: 'chamfer', recess: .07, bump: 1.25 } },
  cyber: { label: 'Cyber króm', shape: { ...studioGoldShape, face: 'weave', side: 'ceramic', depth: .26, edgeProfile: 'chamfer', recess: .05, rig: 'cyber' } },
};
export const defaultText3DPosition = { x: -8, y: 0, rx: 12, ry: -29, rz: 0, scale: 117, tracking: .025, leading: 1.16, align: 'center' };
export const defaultText3DMotion = { entrance: 'explode', middle: 'none', exit: 'wind', entranceTime: 1.7,
  middleTime: 1.6, hold: 1.6, exitTime: 1, intensity: .72, middleIntensity: 1, stagger: 1, float: true,
  scroll: defaultText3DScroll, sand: defaultText3DSand };
export const defaultText3DLight = { tilt: 0, turn: 0, intensity: 1 };
export const defaultText3DShadow = { enabled: true, angle: 45, distance: 4, softness: .8, opacity: 60 };
export const text3DShadowFields = {
  angle: { label: 'Árnyék iránya', max: 360, step: 1, unit: '°' },
  distance: { label: 'Árnyék hossza', max: 20, step: .5, unit: '%' },
  softness: { label: 'Árnyék lágysága', max: 3, step: .1, unit: '%' },
  opacity: { label: 'Árnyék erőssége', max: 100, step: 1, unit: '%' },
};
export const defaultText3D = {
  text: '3D szöveg', font: 'Poppins', weight: 750, shape: defaultText3DShape, motion: defaultText3DMotion, position: defaultText3DPosition,
  shadow: defaultText3DShadow, linePresentation: defaultText3DLines,
  textureDensity: linkedTextureDensity.initial,
};

const numeric = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const choice = (value, values, fallback) => Object.hasOwn(values, value) ? value : fallback;
const motionIds = new Set(STYLES.map(({ id }) => id));
const middleIds = new Set(MIDDLE_STYLES.map(({ id }) => id));

export const text3DScale = (value) => numeric(value, 15, maxText3DScale, defaultText3DPosition.scale);
export const text3DLightIntensity = (value) => numeric(value, 0, 4, defaultText3DLight.intensity);

function readScrollRotation(value, fallback) {
  return { x: numeric(value?.x, 0, 360, fallback.x), y: numeric(value?.y, 0, 360, fallback.y),
    z: numeric(value?.z, 0, 360, fallback.z) };
}

export function readText3DLines(value) {
  const defaults = defaultText3DLines;
  const holdSeconds = numeric(value?.holdSeconds, 0, 30, defaults.holdSeconds);
  return { mode: ['multiline', 'staggered', 'sequential'].includes(value?.mode) ? value.mode : defaults.mode,
    delaySeconds: numeric(value?.delaySeconds, 0, 30, defaults.delaySeconds), holdSeconds,
    ...(Number.isFinite(value?.middleSeconds) && { middleSeconds: numeric(value.middleSeconds, 0, holdSeconds, holdSeconds) }),
    middleEffect: choice(value?.middleEffect, text3DMiddleEffects, defaults.middleEffect),
    exitEffect: choice(value?.exitEffect, text3DExitEffects, defaults.exitEffect),
    exitSeconds: numeric(value?.exitSeconds, .1, 30, defaults.exitSeconds) };
}

function readFontFile(value) {
  return typeof value?.src === 'string' && value.src.length <= text3DFontLimit &&
    /^data:application\/octet-stream;base64,[a-z\d+/]+={0,2}$/i.test(value.src)
    ? { src: value.src, name: String(value.name ?? '').slice(0, 120) } : null;
}

function readText3DRuns(text, input, legacyMaterials) {
  const runs = readTextRuns(input, text.length);
  if (!legacyMaterials || !Object.keys(legacyMaterials).length) return runs;
  const migrated = [];
  let start = 0;
  for (const [index, line] of text.split('\n').entries()) {
    const end = start + line.length;
    const id = legacyMaterials[index];
    const material = typeof id === 'string' && Object.hasOwn(surfaces3D, id) ? id : undefined;
    let cursor = start;
    for (const run of runs) {
      const from = Math.max(start, run.start);
      const to = Math.min(end, run.end);
      if (from >= to) continue;
      if (material && cursor < from) migrated.push({ start: cursor, end: from, material });
      migrated.push({ ...run, start: from, end: to, material: run.material ?? material });
      cursor = to;
    }
    if (material && cursor < end) migrated.push({ start: cursor, end, material });
    start = end + 1;
  }
  return readTextRuns(migrated, text.length);
}

function readText3DLight(value) {
  return {
    tilt: numeric(value?.tilt, -180, 180, 0), turn: numeric(value?.turn, -180, 180, 0),
    intensity: text3DLightIntensity(value?.intensity),
  };
}

function readText3DShadow(value) {
  const shadow = { enabled: value?.enabled !== false };
  for (const [key, { max }] of Object.entries(text3DShadowFields)) {
    shadow[key] = numeric(value?.[key], 0, max, defaultText3DShadow[key]);
  }
  return shadow;
}

export function readText3DShape(value) {
  const src = { ...defaultText3DShape, ...value };
  const bevel = numeric(src.bevel, 0, .13, defaultText3DShape.bevel);
  const edgeProfile = choice(src.edgeProfile, bevelProfiles, defaultText3DShape.edgeProfile);
  const parts = Object.keys(materialParts3D);
  const side = choice(src.side, surfaces3D, defaultText3DShape.side);
  const legacyBack = !Object.hasOwn(surfaces3D, value?.back);
  const stored = (key, part) => src[key]?.[legacyBack && part === 'back' ? 'side' : part];
  const overrides = (key, read, fallback) => Object.fromEntries(parts.flatMap((part) => {
    const result = read(stored(key, part));
    return result == null || result === fallback ? [] : [[part, result]];
  }));
  const scale = text3DTextureRange;
  const properties = {
    colors: overrides('colors', hexColor),
    highlights: overrides('highlights', hexColor),
    textureScales: overrides('textureScales', (value) => numeric(value, scale.min, scale.max, scale.initial), scale.initial),
    wireGrids: overrides('wireGrids', (grid) => grid && typeof grid === 'object' ? {
      pattern: choice(grid.pattern, wireGridPatterns, defaultWireGrid.pattern),
      ...Object.fromEntries(Object.entries(wireGridRanges).map(([key, { min, max }]) =>
        [key, Math.round(numeric(grid[key], min, max, defaultWireGrid[key]))])),
    } : undefined),
  };
  const factors = {};
  for (const [key, { min, max, initial }] of Object.entries(text3DMaterialFactors)) {
    const fallback = numeric(src[key], min, max, initial);
    factors[key] = fallback;
    properties[`${key}BySurface`] = overrides(`${key}BySurface`, (value) => numeric(value, min, max, fallback), fallback);
  }
  return {
    depth: numeric(src.depth, .03, 1, defaultText3DShape.depth),
    bevel, edgeProfile,
    backEdgeLinked: src.backEdgeLinked !== false,
    ...(src.backEdgeLinked === false && {
      backBevel: numeric(src.backBevel, 0, .13, bevel), backEdgeProfile: choice(src.backEdgeProfile, bevelProfiles, edgeProfile),
    }),
    rim: numeric(src.rim, 0, .15, defaultText3DShape.rim),
    recess: numeric(src.recess, -.4, .4, defaultText3DShape.recess),
    recessProfile: choice(src.recessProfile, recessProfiles, defaultText3DShape.recessProfile),
    face: choice(src.face, surfaces3D, defaultText3DShape.face), edge: choice(src.edge, surfaces3D, defaultText3DShape.edge),
    side, back: choice(value?.back, surfaces3D, side),
    ...Object.fromEntries(Object.entries(properties).filter(([, values]) => Object.keys(values).length)),
    ...factors,
    rig: choice(src.rig, lightRigs3D, defaultText3DShape.rig),
  };
}

export const text3DTextureInputs = (data) => [data, ...(data.textureInputs ?? [])];
export const text3DMaterialPort = (index) => index === 0 ? textureMaterialPort : `material-${String(index + 1).padStart(2, '0')}`;
export const defaultText3DTextureInput = { textureTarget: 'none', textureDensity: 1 };

export function text3DTextureAssignments(inputs, materials) {
  const surfaces = {};
  inputs.forEach((input, index) => {
    if (materials[index]) for (const part of selectedTextureSurfaces(input.textureTarget)) surfaces[part] = index;
  });
  return surfaces;
}

export function activeText3DMaterials(data, linked = data.linkedTextures ?? []) {
  const inputs = text3DTextureInputs(data);
  const materials = inputs.map((input, index) => linked[index] ?? input.embeddedMaterial ?? null);
  const active = new Set(Object.values(text3DTextureAssignments(inputs, materials)));
  return materials.map((material, index) => active.has(index) ? material : null);
}

export function withText3DTexturePorts(data, count) {
  const inputs = data.textureInputs ?? [];
  return inputs.length >= count ? data : { ...data,
    textureInputs: Array.from({ length: count }, (_, index) => inputs[index] ?? defaultText3DTextureInput) };
}

export function snapshotText3D(data, linkedMaterials) {
  const embed = (input, index) => linkedMaterials?.[index]
    ? { ...input, embeddedMaterial: linkedMaterials[index] } : input;
  const first = embed(data, 0);
  return data.textureInputs?.length ? { ...first, textureInputs: data.textureInputs.map((input, index) => embed(input, index + 1)) } : first;
}

function readTextureInput(value, fallback = 'all') {
  return {
    textureTarget: readTextureTarget(value?.textureTarget ?? fallback),
    textureDensity: numeric(value?.textureDensity, linkedTextureDensity.min, linkedTextureDensity.max, linkedTextureDensity.initial),
    ...(value?.embeddedMaterial && { embeddedMaterial: readTextureMaterial(value.embeddedMaterial) }),
  };
}

function readText3DTexture(value) {
  return { ...readTextureInput(value), ...(Array.isArray(value.textureInputs) && value.textureInputs.length > 0 && {
    textureInputs: value.textureInputs.map(input => readTextureInput(input, 'none')),
  }) };
}

export function text3DTextureSettings(data) {
  const { embeddedMaterial, textureTarget, textureDensity, textureInputs } = data;
  return embeddedMaterial || (Array.isArray(textureInputs) && textureInputs.some(input => input?.embeddedMaterial))
    ? { embeddedMaterial, textureTarget, textureDensity, textureInputs } : {};
}

export function readText3DShapePreset(value) {
  const texture = text3DTextureSettings(value);
  return { shape: readText3DShape(value), ...(Object.keys(texture).length && {
    embeddedMaterial: undefined, textureInputs: undefined, ...readText3DTexture(texture),
  }) };
}

export function readText3D(value = {}) {
  const { position: p = {}, motion: m = defaultText3DMotion, lighting } = value;
  const text = typeof value.text === 'string' ? value.text.replace(/\r\n?/g, '\n').slice(0, maxText3DLength) : defaultText3D.text;
  const runs = readText3DRuns(text, value.runs, value.lineMaterials);
  const rowCount = text.split('\n').length;
  const alignments = readCaptionAlignments(value.alignments, rowCount);
  const lineSpacing = readCaptionLineSpacing(value.lineSpacing, rowCount);
  const fontFile = readFontFile(value.fontFile);
  const fontFiles = Object.fromEntries(Object.entries(value.fontFiles ?? {}).flatMap(([font, item]) => {
    const file = readCaptionFont(font) && readFontFile(item);
    return file ? [[font, file]] : [];
  }));
  const middle = middleIds.has(m?.middle) ? m.middle : 'none';
  const hold = numeric(m?.hold, .1, 120, defaultText3DMotion.hold);
  const middleTime = numeric(m?.middleTime, .1, 120, Math.min(hold, defaultText3DMotion.middleTime));
  const headings = { up: 0, left: 90, down: 180, right: 270 };
  const headingAngle = headings[choice(m?.scroll?.heading, headings, 'up')];
  return {
    text,
    font: readCaptionFont(value.font) ?? defaultText3D.font,
    weight: numeric(value.weight, 100, 900, defaultText3D.weight),
    ...(fontFile && { fontFile }),
    ...(Object.keys(fontFiles).length && { fontFiles }),
    ...(runs.length && { runs }),
    ...(Object.keys(alignments).length && { alignments }),
    ...(Object.keys(lineSpacing).length && { lineSpacing }),
    linePresentation: readText3DLines(value.linePresentation),
    ...(lighting && { lighting: { key: readText3DLight(lighting.key), rim: readText3DLight(lighting.rim),
      studio: { ...readText3DLight(lighting.studio), directed: lighting.studio?.directed === true } } }),
    shadow: readText3DShadow(value.shadow),
    ...readText3DTexture(value),
    shape: readText3DShape(value.shape),
    motion: {
      entrance: motionIds.has(m?.entrance) ? m.entrance : defaultText3DMotion.entrance,
      middle,
      exit: m?.exit !== 'scroll' && motionIds.has(m?.exit) ? m.exit : 'none',
      entranceTime: numeric(m?.entranceTime, .1, 30, defaultText3DMotion.entranceTime),
      exitTime: numeric(m?.exitTime, .1, 30, defaultText3DMotion.exitTime),
      hold: middle === 'none' ? hold : Math.max(hold, middleTime), middleTime, intensity: numeric(m?.intensity, 0, 2, .72),
      middleIntensity: numeric(m?.middleIntensity, 0, 2, defaultText3DMotion.middleIntensity),
      stagger: numeric(m?.stagger, 0, 3, 1), float: m?.float === true,
      scroll: { direction: choice(m?.scroll?.direction, text3DScrollDirections, defaultText3DScroll.direction),
        effect: choice(m?.scroll?.effect, text3DScrollMotions, defaultText3DScroll.effect),
        topRotation: readScrollRotation(m?.scroll?.topRotation, { ...defaultText3DScroll.topRotation,
          x: numeric(m?.scroll?.angle, 0, 360, defaultText3DScroll.topRotation.x), z: headingAngle }),
        frontRotation: readScrollRotation(m?.scroll?.frontRotation, defaultText3DScroll.frontRotation) },
      sand: { direction: choice(m?.sand?.direction, text3DTravelDirections, defaultText3DSand.direction),
        density: numeric(m?.sand?.density, 20, 100, defaultText3DSand.density) },
    },
    position: {
      x: numeric(p?.x, -100, 100, defaultText3DPosition.x), y: numeric(p?.y, -100, 100, defaultText3DPosition.y),
      rx: numeric(p?.rx, -180, 180, defaultText3DPosition.rx), ry: numeric(p?.ry, -180, 180, defaultText3DPosition.ry),
      rz: numeric(p?.rz, -180, 180, 0), scale: text3DScale(p?.scale),
      tracking: numeric(p?.tracking, -.06, .25, defaultText3DPosition.tracking),
      leading: numeric(p?.leading, .65, 2, defaultText3DPosition.leading), align: choice(p?.align, alignments3D, 'center'),
    },
  };
}
