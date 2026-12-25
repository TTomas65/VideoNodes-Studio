import { localizedError } from './i18n';

export const textureImagePort = 'texture-image';
export const textureMaterialPort = 'material';
export const textureMapNames = {
  baseColor: 'Alapszín', normal: 'Normáltérkép', height: 'Magasságtérkép',
  roughness: 'Érdességtérkép', metallic: 'Fémességtérkép', ao: 'Környezeti takarás',
};
export const textureMapKeys = Object.keys(textureMapNames);
export const textureSizes = [256, 512, 1024, 2048];
const materialSizes = [...textureSizes, 768];
export const textureTargets = { face: 'Előlap', edge: 'Perem', side: 'Oldal', back: 'Hátlap' };
const textureSurfaces = Object.keys(textureTargets);
export function selectedTextureSurfaces(value) {
  if (Array.isArray(value)) return textureSurfaces.filter((part) => value.includes(part));
  if (value === 'none') return [];
  return Object.hasOwn(textureTargets, value) ? [value] : textureSurfaces;
}

export function readTextureTarget(value) {
  const surfaces = selectedTextureSurfaces(value);
  if (surfaces.length === textureSurfaces.length) return 'all';
  return surfaces.length > 1 ? surfaces : surfaces[0] ?? 'none';
}
export const textureProfiles = {
  natural: { label: 'Fotófelület', relief: .94, roughness: .59, metalness: 0, variation: .23, structure: .13 },
  stone: { label: 'Kő és vakolat', relief: 1.26, roughness: .78, metalness: 0, variation: .24, structure: .32 },
  metal: { label: 'Csiszolt fém', relief: .88, roughness: .32, metalness: .94, variation: .18, structure: .36 },
  fabric: { label: 'Szövet', relief: .78, roughness: .83, metalness: 0, variation: .1, structure: .34 },
  glazed: { label: 'Mázas kerámia', relief: .58, roughness: .25, metalness: .01, variation: .12, structure: .09 },
  glass: { label: 'Üveg', relief: .32, roughness: .08, metalness: 0, variation: .12, structure: .18 },
};

export const textureContrastField = { key: 'colorContrast', label: 'Textúrakontraszt', initial: 1, min: 0, max: 2.5, step: .01 };
export const textureOpticsFields = [
  { key: 'transmission', label: 'Fényáteresztés', initial: 0, min: 0, max: 1, step: .01 },
  { key: 'ior', label: 'Törésmutató (IOR)', initial: 1.5, min: 1, max: 2.33, step: .01 },
];

export const textureControlGroups = [
  { label: 'Kivágás', fields: [
    { key: 'crop', label: 'Mintaterület mérete', initial: 1, min: .08, max: 1, step: .01 },
    { key: 'x', label: 'Vízszintes', initial: .5, min: 0, max: 1, step: .005 },
    { key: 'y', label: 'Függőleges', initial: .5, min: 0, max: 1, step: .005 },
  ] },
  { label: 'Anyag és domborzat', fields: [
    { key: 'delight', label: 'Megvilágítás leválasztása', initial: .76, min: 0, max: 1, step: .01 },
    { key: 'contrast', label: 'Részletkontraszt', initial: 1.05, min: .25, max: 2, step: .01 },
    { key: 'relief', label: 'Domborzat erőssége', initial: .94, min: 0, max: 2.5, step: .01 },
    { key: 'roughness', label: 'Felületi érdesség', initial: .59, min: .04, max: 1, step: .01 },
    { key: 'metalness', label: 'Fémesség', initial: 0, min: 0, max: 1, step: .01 },
    { key: 'variation', label: 'Érdesség változatossága', initial: .23, min: 0, max: 1, step: .01 },
    { key: 'structure', label: 'Sablon mintázatának erőssége', initial: .13, min: 0, max: 1, step: .01 },
    { key: 'occlusion', label: 'Környezeti takarás erőssége', initial: .6, min: 0, max: 1.5, step: .01 },
  ] },
];
export const textureSurfaceFields = [
  { key: 'roughness', label: 'Érdesség szorzója', initial: 1, min: 0, max: 1, step: .01 },
  { key: 'metalness', label: 'Fémesség szorzója', initial: 1, min: 0, max: 1, step: .01 },
  { key: 'relief', label: 'Domborzat erőssége', initial: 1, min: 0, max: 2.5, step: .01 },
  { key: 'occlusion', label: 'Környezeti takarás erőssége', initial: 1, min: 0, max: 1, step: .01 },
];
const fields = textureControlGroups.flatMap(({ fields }) => fields);
const range = (n, min, max, initial) => Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : initial;
const cleanName = (name) => typeof name === 'string' ? name.trim().slice(0, 120) : '';
const maxMapBytes = 18_000_000;
const invalidMaterial = () => localizedError('A fájl nem érvényes VideoNodes textúraanyag.');

export const readTextureSurface = (value) => ({
  ...Object.fromEntries(textureSurfaceFields.map(({ key, min, max, initial }) => [key, range(value?.[key], min, max, initial)])),
  colorContrast: range(value?.colorContrast, textureContrastField.min, textureContrastField.max, textureContrastField.initial),
  invert: value?.invert === true,
  ...(value?.cutout === true && { cutout: true }),
});
export const defaultTextureSurface = readTextureSurface();
export const readTextureOptics = (value) => Object.fromEntries(textureOpticsFields.map(({ key, min, max, initial }) =>
  [key, range(value?.[key], min, max, initial)]));
export const defaultTextureOptics = readTextureOptics();

export function readTextureBakeSettings(value = {}) {
  return {
    profile: Object.hasOwn(textureProfiles, value.profile) ? value.profile : 'natural',
    resolution: textureSizes.includes(value.resolution) ? value.resolution : 1024,
    seamless: value.seamless !== false,
    invert: value.invert === true,
    ...Object.fromEntries(fields.map(({ key, min, max, initial }) => [key, range(value[key], min, max, initial)])),
  };
}

function isSquarePng(src, size) {
  const prefix = 'data:image/png;base64,';
  if (typeof src !== 'string' || src.length > maxMapBytes || !src.startsWith(prefix) ||
      !/^[\w+/]+={0,2}$/.test(src.slice(prefix.length))) return false;
  const header = atob(src.slice(prefix.length, prefix.length + 32));
  if (!header.startsWith('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR') || header.length !== 24) return false;
  const bytes = Uint8Array.from(header, char => char.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  return view.getUint32(16) === size && view.getUint32(20) === size;
}

export function readTextureMaterial(value) {
  const { version, resolution, maps, optics, surface } = value ?? {};
  const name = cleanName(value?.name);
  if (version !== 1 || !name || !materialSizes.includes(resolution) ||
      !textureMapKeys.every((key) => isSquarePng(maps?.[key]?.src, resolution))) throw invalidMaterial();
  return { version, name, resolution, maps: Object.fromEntries(textureMapKeys.map(key => [key, { src: maps[key].src }])),
    ...(surface && { surface: readTextureSurface(surface) }),
    ...(optics && { optics: readTextureOptics(optics) }),
  };
}

export const defaultTexture = { image: null, bake: readTextureBakeSettings(), material: null };
export function readTextureGenerator(value = {}) {
  const { image } = value;
  if (image && (typeof image.src !== 'string' || image.src.length > 35_000_000 ||
      !/^data:image\/(?:png|jpeg|webp);base64,[\w+/]+={0,2}$/.test(image.src))) throw invalidMaterial();
  return {
    image: image ? { src: image.src, name: cleanName(image.name) } : null,
    bake: readTextureBakeSettings(value.bake),
    material: value.material ? readTextureMaterial(value.material) : null,
    ...(value.linkedSource === true && { linkedSource: true }),
  };
}

export async function readTextureFile(file) {
  if (file.size > 42_000_000) throw invalidMaterial();
  const document = JSON.parse(await file.text());
  if (document?.format !== 'VideoNodes' || document.version !== 1 || document.kind !== 'texture' || !document.data?.settings?.material) {
    throw invalidMaterial();
  }
  return readTextureGenerator(document.data.settings);
}

export function textureCrop(width, height, { x, y, crop }) {
  const size = Math.min(width, height) * crop;
  return { x: x * (width - size), y: y * (height - size), size };
}
