import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Color, Select } from './fields';
import { formatNumber, t } from './i18n';
import { RangeInput } from './range-input';
import { makeText3DView } from './text3d-render';
import {
  defaultText3D, defaultText3DPosition, defaultText3DShape, materialParts3D, text3DMaterialFactors, text3DTextureRange,
} from './text3d-settings';
import { defaultWireGrid, surfaceGroups3D, surfaces3D, wireGridPatterns, wireGridRanges } from './text3d-surfaces';

const thumbnails = new Map();
const scopes = { all: 'Minden felület', ...materialParts3D };
const parts = Object.keys(materialParts3D);
let thumbnailQueue = Promise.resolve();

function renderThumbnail(id) {
  if (!thumbnails.has(id)) {
    const render = thumbnailQueue.then(() => new Promise((resolve) => {
      if (typeof requestIdleCallback === 'function') requestIdleCallback(resolve, { timeout: 160 });
      else setTimeout(resolve, 0);
    })).then(async () => {
      const wireSample = surfaces3D[id].wire ? { wireGrids: Object.fromEntries(parts.map((part) =>
        [part, { ...defaultWireGrid, density: 8, thickness: 13 }])) } : {};
      const sample = {
        ...defaultText3D, text: 'A', font: 'Inter', weight: 820,
        shape: { ...defaultText3DShape, depth: .23, bevel: .038, edgeProfile: 'round', face: id, edge: id, side: id, ...wireSample },
        position: { ...defaultText3DPosition, x: 0, rx: 12, ry: -28, rz: 0, scale: 143 },
        motion: { ...defaultText3D.motion, entrance: 'none', exit: 'none', float: false }, shadow: { enabled: false },
      };
      const model = await makeText3DView(sample);
      try { return model.draw(132, 100, .25, sample).toDataURL('image/png'); }
      finally { model.dispose(); }
    }).catch(() => undefined);
    thumbnailQueue = render;
    thumbnails.set(id, render);
  }
  return thumbnails.get(id);
}

function MaterialSwatch({ id, material, selected, onSelect }) {
  const element = useRef(null);
  const [image, setImage] = useState(null);
  useEffect(() => {
    let active = true;
    const reveal = () => renderThumbnail(id).then((value) => { if (active) setImage(value); });
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      reveal();
    }, { rootMargin: '90px' });
    observer.observe(element.current);
    return () => { active = false; observer.disconnect(); };
  }, [id]);
  return <button ref={element} type="button" aria-pressed={selected} aria-label={t(material.label)} title={t(material.label)}
    onClick={onSelect} data-glass={material.group === 'glass' || undefined}>
    <span className="text3d-swatch-image" aria-hidden="true" style={{ '--swatch': material.color }}>
      {image ? <img src={image} alt="" width={132} height={100} /> : 'A'}
    </span>
    <span>{t(material.label)}</span>
  </button>;
}

export function Text3DMaterialPanel({ shape, onChange }) {
  const [part, setPart] = useState('all');
  const [group, setGroup] = useState('all');
  const all = part === 'all';
  const linked = shape.backEdgeLinked !== false;
  const locked = part === 'back' && linked;
  const shown = all || locked ? 'face' : part;
  const targets = all ? parts : [part];
  const sameMaterial = !all || parts.every((surface) => shape[surface === 'back' && linked ? 'face' : surface] === shape.face);
  const id = shape[shown];
  const chosen = surfaces3D[id];
  const color = shape.colors?.[shown];
  const highlight = shape.highlights?.[shown];
  const scale = shape.textureScales?.[shown] ?? text3DTextureRange.initial;
  const wireGrid = shape.wireGrids?.[shown] ?? defaultWireGrid;
  const colorLabel = chosen.wire ? 'Rács színe' : 'Anyag alapszíne';
  const materialGroup = Object.entries(surfaces3D).filter(([, material]) => group === 'all' || material.group === group);

  function valuesFor(key, value) {
    const values = { ...shape[key] };
    for (const target of targets) {
      if (value === undefined) delete values[target];
      else values[target] = value;
    }
    return values;
  }
  function setValue(key, value) {
    onChange({ ...shape, [key]: valuesFor(key, value) });
  }
  function setWireGrid(key, value) {
    setValue('wireGrids', { ...wireGrid, [key]: value });
  }
  function setFactor(key, value) {
    const overrides = `${key}BySurface`;
    if (all) onChange({ ...shape, [key]: value, [overrides]: undefined });
    else setValue(overrides, value === shape[key] ? undefined : value);
  }
  function resetColors() {
    onChange({ ...shape, colors: valuesFor('colors'), highlights: valuesFor('highlights') });
  }
  function applyMaterial(next) {
    if (targets.every((target) => shape[target] === next)) return;
    onChange({ ...shape, ...Object.fromEntries(targets.map((target) => [target, next])),
      colors: valuesFor('colors'), highlights: valuesFor('highlights') });
  }

  return <>
    <div className="text3d-parts" role="group" aria-label={t('Felület kiválasztása')}>
      {Object.entries(scopes).map(([id, label]) => <button className="button" key={id} type="button" aria-pressed={part === id}
        onClick={() => setPart(id)}>{t(label)}</button>)}
    </div>
    {locked && <p className="caption-timing-note">{t('A hátlap az előlap anyagát követi. Az önálló szerkesztéshez kapcsold ki a hátoldali szinkront.')}</p>}
    {all && !sameMaterial && <p className="caption-timing-note">{t('A felületeken különböző anyagok vannak. Az előlap értékei látszanak, a módosítás minden felületre érvényes.')}</p>}
    <fieldset className="text3d-material-fields" disabled={locked} aria-label={t('Anyagok és domborzat')}>
      <label className="field">{t('Anyagcsoport')}
        <Select aria-label={t('Anyagcsoport')} value={group} onChange={(event) => setGroup(event.target.value)}>
          <option value="all">{t('Minden anyag')}</option>
          {Object.entries(surfaceGroups3D).map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
        </Select>
      </label>
      <div className="text3d-material-colors">
        <label className="field">{t(colorLabel)}
          <Color label={t(colorLabel)} value={color ?? chosen.color} onChange={(value) => setValue('colors', value)} />
        </label>
        {chosen.highlight && <label className="field">{t('Csillámfény színe')}
          <Color label={t('Csillámfény színe')} value={highlight ?? chosen.highlight} onChange={(value) => setValue('highlights', value)} />
        </label>}
        {(color || highlight || all && parts.some((key) => shape.colors?.[key] || shape.highlights?.[key])) &&
          <button className="icon-button" type="button" aria-label={t('Anyagszínek visszaállítása')}
            title={t('Anyagszínek visszaállítása')} onClick={resetColors}><RotateCcw size={15} /></button>}
      </div>
      {(chosen.pattern || chosen.texture) && <label className="background-slider">
        <span>{t('Textúra mérete')}<span>{formatNumber(scale)}%</span></span>
        <RangeInput aria-label={t('Textúra mérete')} min={text3DTextureRange.min} max={text3DTextureRange.max} step={1} value={scale}
          onChange={(event) => setValue('textureScales', Number(event.target.value))} />
      </label>}
      {chosen.wire && <>
        <label className="field">{t('Drótváz mintázata')}
          <Select aria-label={t('Drótváz mintázata')} value={wireGrid.pattern} onChange={(event) => setWireGrid('pattern', event.target.value)}>
            {Object.entries(wireGridPatterns).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
          </Select>
        </label>
        {Object.entries(wireGridRanges).map(([key, { label, min, max }]) => <label className="background-slider" key={key}>
          <span>{t(label)}<span>{wireGrid[key]}{key === 'thickness' ? '%' : ''}</span></span>
          <RangeInput aria-label={t(label)} min={min} max={max} step={1} value={wireGrid[key]}
            onChange={(event) => setWireGrid(key, Number(event.target.value))} />
        </label>)}
      </>}
      {!chosen.wire && Object.entries(text3DMaterialFactors).map(([key, { label, min, max }]) => {
        const value = shape[`${key}BySurface`]?.[shown] ?? shape[key];
        return <label className="background-slider" key={key}>
          <span>{t(label)}<span>{formatNumber(value, { maximumFractionDigits: 2 })}</span></span>
          <RangeInput aria-label={t(label)} min={min} max={max} step={.05} value={value}
            onChange={(event) => setFactor(key, Number(event.target.value))} />
        </label>;
      })}
      <div className="text3d-swatches" role="group" aria-label={t('Gyári anyagok')}>
        {materialGroup.map(([key, material]) => <MaterialSwatch key={key} id={key} material={material} selected={sameMaterial && id === key}
          onSelect={() => applyMaterial(key)} />)}
      </div>
    </fieldset>
  </>;
}
