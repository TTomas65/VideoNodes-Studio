import { LinearMipmapLinearFilter, RepeatWrapping, sRGBEncoding, Texture } from 'three';
import { loadImage } from './background';
import { defaultTextureOptics, defaultTextureSurface } from './texture-settings';

const prepared = new WeakMap();
const previews = new WeakMap();
export const materialTextureSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'];

export function prepareTextureMaterial(material, preview = false) {
  if (!material) return Promise.resolve(null);
  const { maps, resolution, optics, surface } = material;
  const cache = preview ? previews : prepared;
  if (!cache.has(maps)) {
    const request = Promise.all(['baseColor', 'normal', 'ao', 'roughness', 'metallic'].map(key => loadImage(maps[key].src)))
      .then(([baseColor, normal, ...channels]) => {
        const size = preview ? Math.min(resolution, 512) : resolution;
        const packed = Object.assign(document.createElement('canvas'), { width: size, height: size });
        const ctx = packed.getContext('2d', { willReadFrequently: true });
        const output = ctx.createImageData(size, size);
        // glTF and Three.js read AO from red, roughness from green and
        // metalness from blue. One packed texture serves all three channels.
        for (const [channel, image] of channels.entries()) {
          ctx.drawImage(image, 0, 0, size, size);
          const bytes = ctx.getImageData(0, 0, size, size).data;
          for (let i = 0; i < bytes.length; i += 4) {
            output.data[i + channel] = bytes[i];
            output.data[i + 3] = 255;
          }
        }
        ctx.putImageData(output, 0, 0);
        const fit = (image) => {
          if (image.naturalWidth === size) return image;
          const scaled = Object.assign(document.createElement('canvas'), { width: size, height: size });
          scaled.getContext('2d').drawImage(image, 0, 0, size, size);
          return scaled;
        };
        return { baseColor: fit(baseColor), normal: fit(normal), packed };
      }).catch((error) => { cache.delete(maps); throw error; });
    cache.set(maps, request);
  }
  return cache.get(maps).then(images => ({ ...images, optics, surface }));
}

export function contrastTextureImage(image, contrast = 1) {
  if (contrast === 1) return image;
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, width, height);
  const lut = Uint8ClampedArray.from({ length: 256 }, (_, value) => (value - 127.5) * contrast + 127.5);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] = lut[pixels.data[i]];
    pixels.data[i + 1] = lut[pixels.data[i + 1]];
    pixels.data[i + 2] = lut[pixels.data[i + 2]];
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

export function pbrMaps({ baseColor, normal, packed, surface }) {
  const texture = (image) => {
    const map = new Texture(image);
    map.wrapS = map.wrapT = RepeatWrapping;
    map.minFilter = LinearMipmapLinearFilter;
    map.needsUpdate = true;
    return map;
  };
  const map = texture(contrastTextureImage(baseColor, surface?.colorContrast));
  map.encoding = sRGBEncoding;
  const orm = texture(packed);
  return { map, normalMap: texture(normal), roughnessMap: orm, metalnessMap: orm, aoMap: orm };
}

export function pbrOptics({ optics = defaultTextureOptics }, thickness = 1.2) {
  const { transmission, ior } = optics;
  return { transmission, ior, thickness, premultipliedAlpha: transmission > 0 };
}

export function setTextureSurface(material, surface = defaultTextureSurface, roughness = 1, relief = 1) {
  const { transmission } = material;
  material.roughness = roughness * surface.roughness * (1 - .45 * transmission);
  material.metalness = surface.metalness * (1 - transmission);
  material.aoMapIntensity = surface.occlusion;
  material.normalScale.setScalar(relief * surface.relief * (surface.invert ? -1 : 1) * (1 - .25 * transmission));
  material.clearcoat = .95 * transmission;
  material.clearcoatRoughness = .055;
  const cutoff = surface.cutout ? .5 : 0;
  if (material.alphaTest !== cutoff) {
    material.alphaTest = cutoff;
    material.needsUpdate = true;
  }
}

export function materialMaps(material) {
  return new Set(materialTextureSlots.map(key => material[key]).filter(Boolean));
}
