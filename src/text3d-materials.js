import { MeshPhysicalMaterial } from 'three';
import { materialParts3D, text3DTextureAssignments } from './text3d-settings';
import { defaultWireGrid, surfaces3D } from './text3d-surfaces';
import { text3DTextureSet } from './text3d-textures';
import { makeWireGridMaterial } from './text3d-wireframe';
import { materialMaps, pbrMaps, pbrOptics, setTextureSurface } from './texture-materials';

const parts = Object.keys(materialParts3D);

export function updateText3DTextureScales(materials, scales, inputs) {
  materials.forEach((material, index) => {
    if (material.userData.wireGrid) return;
    const part = material.userData.texturePart ?? parts[index];
    const densityFactor = inputs[material.userData.textureInput]?.textureDensity ?? 1;
    const repeat = (material.userData.textureRepeat ?? 1) * densityFactor * 100 / (scales?.[part] ?? 100);
    for (const map of materialMaps(material)) map.repeat.setScalar(repeat);
  });
}

export function disposeText3DMaterials(materials) {
  for (const material of materials) {
    for (const map of materialMaps(material)) map.dispose();
    material.dispose();
  }
}

export function makeText3DMaterials(profile, textures, inputs) {
  const assignments = text3DTextureAssignments(inputs, textures);
  const separateBack = profile.backEdgeLinked === false || assignments.face !== assignments.back;
  const materials = (separateBack ? parts : parts.slice(0, -1)).map((surfacePart) => {
    const part = surfacePart === 'back' && profile.backEdgeLinked !== false ? 'face' : surfacePart;
    const roughness = profile.roughnessBySurface?.[part] ?? profile.roughness;
    const bump = profile.bumpBySurface?.[part] ?? profile.bump;
    const slot = assignments[surfacePart];
    const texture = textures[slot];
    if (texture) {
      const material = new MeshPhysicalMaterial({ ...pbrMaps(texture), ...pbrOptics(texture, profile.depth),
        envMapIntensity: 1.15 + .85 * (texture.optics?.transmission ?? 0) });
      setTextureSurface(material, texture.surface, Math.max(.045, Math.min(1, roughness)), bump);
      material.userData.glassFinish = material.transmission > 0;
      material.userData.texturePart = part;
      material.userData.linkedTexture = true;
      material.userData.textureInput = slot;
      return material;
    }
    const surface = surfaces3D[profile[part]];
    const color = profile.colors?.[part] ?? surface.color;
    if (surface.wire) return makeWireGridMaterial(profile.wireGrids?.[part] ?? defaultWireGrid, color);
    const glass = surface.opacity !== undefined;
    const metalness = surface.metal ?? 0;
    const material = new MeshPhysicalMaterial({
      color,
      metalness, roughness: Math.max(glass ? .035 : .045, Math.min(1, surface.roughness * roughness)),
      clearcoat: surface.coat ?? (metalness < .5 && surface.roughness < .3 ? .32 : 0),
      clearcoatRoughness: glass ? .045 : .10,
      envMapIntensity: glass ? 2 : 1.15,
      transparent: glass, opacity: surface.opacity ?? 1, depthWrite: !glass,
    });
    material.name = profile[part];
    material.userData.texturePart = part;
    material.userData.glassFinish = glass;
    if (surface.highlight) material.userData.highlight = profile.highlights?.[part] ?? surface.highlight;
    const pattern = surface.pattern ?? surface.texture;
    if (pattern && (surface.pattern || bump)) {
      const { color, normal } = text3DTextureSet(pattern);
      material.map = color?.clone() ?? null;
      material.userData.textureRepeat = normal.repeat.x;
      if (bump) {
        material.normalMap = normal.clone();
        const strength = pattern === 'flakes' ? .23 : pattern === 'ripples' ? .5 : 1;
        material.normalScale.setScalar(bump * strength);
      }
    }
    return material;
  });
  updateText3DTextureScales(materials, profile.textureScales, inputs);
  return materials;
}
