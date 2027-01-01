// The block library of the AI Three.js card: ready-made blocks under headings, each with the
// controls its code declares.
import { useMemo, useState } from 'react';
import {
  BadgePercent, Baseline, ChartColumn, ChartPie, ChevronDown, Circle, CircleDollarSign, GalleryHorizontalEnd, Gem, Gift, Grid3x3, Hash, List,
  Orbit, Package, PanelBottom, PartyPopper, Plus, Quote, Smartphone, Sparkles, Spline, Trash2, Type, Volume2, Workflow,
} from 'lucide-react';
import { t } from './i18n';
import { ExitFields } from './manim-preset-panels';
import { mergeManimImages, usedManimImages } from './manim-images';
import { emptyThreeBlock, localizedThreeCode, threeBlocks, threeCategories, threeExtensions } from './three-blocks';
import { ThreeParams, useThreeDescription } from './three-controls';
import { setThreeExtension, useThreeExtensions } from './three-extensions';
import { soundGroups, threeSoundDragType, threeSoundPresets } from './three-sound-library';
import './sfx.css';

export const threeDragType = 'application/x-videonodes-three';

export const threeIcons = {
  Type, Baseline, PanelBottom, List, Package, Smartphone, GalleryHorizontalEnd, BadgePercent, CircleDollarSign, Gem, Circle, Spline, PartyPopper,
  ChartColumn, ChartPie, Hash, Workflow, Plus, Quote, Gift, Orbit, Grid3x3, Sparkles,
};

/** The code of the block the "empty block" row adds. */
export const emptyThreeSource = () => ({ name: t(emptyThreeBlock.name), code: localizedThreeCode(emptyThreeBlock.code), duration: emptyThreeBlock.duration });

// The settings of one library block, shown under its row.
function Panel({ item, code, own, change, images, onImage, width, height, onAdd }) {
  const info = useThreeDescription(code, { images }, width, height);
  const source = () => ({ name: t(item.name), code, duration: item.duration, values: own.values,
    images: usedManimImages([{ code: Object.values(own.values ?? {}).join(' ') }], images),
    ...(own.exit && { exit: own.exit }) });
  return <form className="manim-config" onSubmit={(event) => { event.preventDefault(); onAdd(source()); }}>
    {info.loading && !info.controls.length && <p className="library-note">{t('Vezérlők betöltése…')}</p>}
    <ThreeParams controls={info.controls} values={own.values} images={images} onUpload={onImage}
      onChange={(key, value) => change({ values: { ...own.values, [key]: value } })} />
    {info.error && <p className="manim-error" role="alert">{info.error}</p>}
    <ExitFields effect={own.exit?.effect ?? 'none'} time={own.exit?.time ?? 0.5}
      onChange={(exit) => change({ exit: exit.effect === 'none' ? undefined : exit })} />
    <button type="submit" className="button primary" aria-label={t('{0} blokk hozzáadása', t(item.name))}>
      <Plus size={14} /> {t('Hozzáadás')}</button>
  </form>;
}

/** The headings and rows of the block library. */
export default function ThreeBlockLibrary({ images, onUploadImage, width, height, onAdd, onAddEmpty, onAddSound }) {
  const [open, setOpen] = useState(null);
  // Only what the user changed is kept, so sample texts follow the language of the app.
  const [changes, setChanges] = useState({});
  const loaded = useThreeExtensions();
  const codes = useMemo(() => new Map([...threeBlocks, ...threeExtensions].map((item) => [item.key, localizedThreeCode(item.code)])), [t('Cím')]);

  const row = (item, unload) => {
    const Icon = threeIcons[item.icon];
    const name = t(item.name);
    const own = changes[item.key] ?? {};
    const code = codes.get(item.key);
    const change = (next) => setChanges((current) => ({ ...current, [item.key]: { ...current[item.key], ...next } }));
    return <div className="manim-item" key={item.key}>
      <div className="manim-entry-line"><button type="button" className="manim-entry" draggable aria-expanded={open === item.key}
        onClick={() => setOpen(open === item.key ? null : item.key)}
        onDragStart={(event) => {
          event.dataTransfer.setData(threeDragType, JSON.stringify({ name, code, duration: item.duration, values: own.values,
            images: mergeManimImages([], images), ...(own.exit && { exit: own.exit }) }));
          event.dataTransfer.effectAllowed = 'copy';
        }}>
        <Icon size={15} aria-hidden="true" /><span>{name}</span><ChevronDown size={14} aria-hidden="true" />
      </button>
      {unload && <button type="button" className="icon-button" onClick={unload} aria-label={t('{0} levétele a blokktárból', name)}
        title={t('Levétel a blokktárból')}><Trash2 size={14} /></button>}</div>
      {open === item.key && <Panel item={item} code={code} own={own} change={change} images={images} onImage={onUploadImage}
        width={width} height={height} onAdd={onAdd} />}
    </div>;
  };

  return <section>
    <h3>{t('Blokktár')}</h3>
    <div className="manim-item"><button type="button" className="manim-entry" onClick={onAddEmpty}>
      <Plus size={15} aria-hidden="true" /><span>{t('Üres blokk')}</span></button></div>
    {Object.entries(threeCategories).map(([category, heading]) => <div className="three-category" key={category}>
      <h4>{t(heading)}</h4>
      {threeBlocks.filter((item) => item.category === category).map((item) => row(item))}
      {loaded.map((id) => threeExtensions.find((item) => item.key === id)).filter((item) => item.category === category)
        .map((item) => row(item, () => setThreeExtension(item.key, false)))}
    </div>)}
    <div className="three-category">
      <h4>{t('Hangeffektek')}</h4>
      {Object.entries(soundGroups).map(([group, title]) => <details className="sfx-group" key={group}>
        <summary>{t(title)}</summary>
        {threeSoundPresets.filter((preset) => preset.group === group).map((preset) => {
          const source = () => ({ name: t(preset.name), code: localizedThreeCode(preset.code), duration: preset.duration });
          return <div className="manim-item" key={preset.key}>
            <button type="button" className="manim-entry" draggable onClick={() => onAddSound(source())}
              title={t('Kattintás: a lejátszófejhez kerül; húzással a hangsávra tehető.')} onDragStart={(event) => {
                event.dataTransfer.setData(threeSoundDragType, JSON.stringify(source()));
                event.dataTransfer.effectAllowed = 'copy';
              }}><Volume2 size={15} aria-hidden="true" /><span>{t(preset.name)}</span><Plus size={14} aria-hidden="true" /></button>
          </div>;
        })}
      </details>)}
    </div>
  </section>;
}
