import { MeshPhysicalMaterial } from 'three';
import { materialParts3D } from './text3d-settings';
import { defaultWireGrid, surfaces3D } from './text3d-surfaces';
import { text3DTextureSet } from './text3d-textures';
import { makeWireGridMaterial } from './text3d-wireframe';

const parts = Object.keys(materialParts3D);

export function updateText3DTextureScales(materials, scales) {
  materials.forEach((material, index) => {
    if (material.userData.wireGrid) return;
    const repeat = (material.userData.textureRepeat ?? 1) * 100 / (scales?.[parts[index]] ?? 100);
    material.map?.repeat.setScalar(repeat);
    material.normalMap?.repeat.setScalar(repeat);
  });
}

export function disposeText3DMaterials(materials) {
  for (const material of materials) {
    material.map?.dispose();
    material.normalMap?.dispose();
    material.dispose();
  }
}

export function makeText3DMaterials(profile) {
  const materials = (profile.backEdgeLinked === false ? parts : parts.slice(0, -1)).map((part) => {
    const surface = surfaces3D[profile[part]];
    const color = profile.colors?.[part] ?? surface.color;
    if (surface.wire) return makeWireGridMaterial(profile.wireGrids?.[part] ?? defaultWireGrid, color);
    const glass = surface.opacity !== undefined;
    const metalness = surface.metal ?? 0;
    const roughness = profile.roughnessBySurface?.[part] ?? profile.roughness;
    const bump = profile.bumpBySurface?.[part] ?? profile.bump;
    const material = new MeshPhysicalMaterial({
      color,
      metalness, roughness: Math.max(.045, Math.min(1, surface.roughness * roughness)),
      clearcoat: surface.coat ?? (metalness < .5 && surface.roughness < .3 ? .32 : 0),
      clearcoatRoughness: glass ? .07 : .10,
      envMapIntensity: glass ? 1.65 : 1.15,
      transparent: glass, opacity: surface.opacity ?? 1,
    });
    material.name = profile[part];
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
  updateText3DTextureScales(materials, profile.textureScales);
  return materials;
}
