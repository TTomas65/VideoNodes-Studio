import { useEffect, useRef, useState } from 'react';
import { Layers3 } from 'lucide-react';
import { loadImage } from './background';
import catalogMaterials from './caldera-materials.json';
import CardTemplateDialog from './card-template-dialog';
import { locale, localizedError } from './i18n';
import { dataUrl } from './project-archive';
import { studioMaterials } from './studio-materials';
import { bakeStudioMaterial } from './texture-bake';
import { readTextureGenerator, readTextureMaterial, textureMapKeys } from './texture-settings';
import { textureSampleThumbnail } from './texture-sample';
import './texture-editor.css';

const previewStyle = 'material-sample';
const assetPath = (id, name) => `${import.meta.env.BASE_URL}materials/caldera/${id}/${name}.webp`;
const calderaSection = {
  title: 'Caldera · Gyári anyagok',
  entries: catalogMaterials.map((material) => ({
    asset: material, id: `caldera:${material.id}`, source: 'bundled', title: material.name,
    preview: assetPath(material.id, 'studio'),
  })),
};

const catalogs = Object.fromEntries(['hu', 'en'].map(language => [language, {
  sections: [calderaSection, {
    title: 'VideoNodes Studio · Gyári anyagok',
    entries: studioMaterials.map((asset) => ({
      asset, id: `studio:${asset.id}`, source: 'bundled', title: asset[language], studio: true,
    })),
  }],
  async read({ asset, studio, title }) {
    if (studio) return { settings: { material: await bakeStudioMaterial(asset, title) } };
    try {
      const resolution = 768;
      const images = await Promise.all(textureMapKeys.map((key) => loadImage(assetPath(asset.id, key))));
      const canvas = Object.assign(document.createElement('canvas'), { width: resolution, height: resolution });
      const ctx = canvas.getContext('2d');
      const maps = Object.fromEntries(await Promise.all(textureMapKeys.map(async (key, index) => {
        ctx.drawImage(images[index], 0, 0, resolution, resolution);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error();
        return [key, { src: await dataUrl(blob) }];
      })));
      return { settings: { material: { version: 1, name: asset.name, resolution, maps, optics: asset.optics } } };
    } catch {
      throw localizedError('A Caldera-anyag betöltése sikertelen.');
    }
  },
}]));

const studioThumbnails = new Map();
let thumbnailQueue = Promise.resolve();
function renderStudioThumbnail({ id, asset, title }) {
  if (!studioThumbnails.has(id)) {
    const render = thumbnailQueue.then(async () => textureSampleThumbnail(await bakeStudioMaterial(asset, title, 256)))
      .catch(() => { studioThumbnails.delete(id); });
    studioThumbnails.set(id, render);
    thumbnailQueue = render;
  }
  return studioThumbnails.get(id);
}

function renderSavedThumbnail(entry) {
  const material = entry.data.settings?.material;
  return material && textureSampleThumbnail(readTextureMaterial(material));
}

function MaterialSample({ entry, renderPreview }) {
  const tile = useRef(null);
  const [preview, setPreview] = useState(entry.preview);
  useEffect(() => {
    let active = true;
    const render = async () => {
      try {
        const source = await renderPreview(entry);
        if (active && source) setPreview(source);
      } catch {
        // Keep the existing thumbnail if the material cannot be rendered.
      }
    };
    const observer = new IntersectionObserver(([visible]) => {
      if (!visible.isIntersecting) return;
      observer.disconnect();
      void render();
    });
    observer.observe(tile.current);
    return () => { active = false; observer.disconnect(); };
  }, [entry, renderPreview]);
  return <div ref={tile} className="material-sample-preview">
    {preview ? <img src={preview} alt="" loading="lazy" /> : <Layers3 size={28} aria-hidden="true" />}
  </div>;
}

function renderSample(entry) {
  if (entry.studio) return <MaterialSample entry={entry} renderPreview={renderStudioThumbnail} />;
  if (entry.source === 'bundled' || (entry.preview && entry.data.previewStyle === previewStyle)) {
    return <img src={entry.preview} alt="" loading="lazy" />;
  }
  return <MaterialSample entry={entry} renderPreview={renderSavedThumbnail} />;
}

export default function TextureLibraryDialog({ node, prepareSave, canSave = Boolean(node.data.material), onApply, onClose }) {
  const catalog = catalogs[locale() === 'hu-HU' ? 'hu' : 'en'];
  return <CardTemplateDialog node={node} icon={Layers3} catalog={catalog} previewStyle={previewStyle} renderPreview={renderSample}
    canSave={canSave} prepareSave={prepareSave} readSettings={readTextureGenerator}
    capturePreview={(settings) => textureSampleThumbnail(settings.material)}
    onApply={(settings, width) => onApply(settings, width ?? node.width)} onClose={onClose} />;
}
