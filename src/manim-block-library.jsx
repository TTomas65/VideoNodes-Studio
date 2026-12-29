import { useState } from 'react';
import { Box, ChevronDown, Image, Plus, Shapes, Sigma, Spline, Trash2, Type } from 'lucide-react';
import { t } from './i18n';
import { extensionIcons } from './manim-extension-rows';
import { manimExtensions, setManimExtension, useManimExtensions } from './manim-extensions';
import { manimTemplates } from './manim-examples';
import PresetPanel, { ExitFields } from './manim-preset-panels';
import { chosenExit, presetBlock, presetValues } from './manim-presets';

export const manimDragType = 'application/x-videonodes-manim';

/** The headings and rows of the block library. A row either adds a block or opens its settings. */
export default function ManimBlockLibrary({ fonts, onUploadFont, onRemoveFont, onAdd, onAddEmpty }) {
  const [open, setOpen] = useState(null);
  // Only what the user changed is kept, so sample texts follow the language of the app.
  const [changes, setChanges] = useState({});
  // The uploaded picture waits here until its block is added.
  const [image, setImage] = useState(null);
  const loaded = useManimExtensions();

  const row = (kind, name, Icon, unload) => {
    const own = changes[kind] ?? {};
    const values = presetValues(kind, own);
    const change = (next) => setChanges((current) => ({ ...current, [kind]: { ...current[kind], ...next } }));
    const source = () => presetBlock(kind, own, { name, image: kind === 'picture' ? image : undefined });
    const exit = chosenExit(kind, own, values);
    return <div className="manim-item" key={kind}>
      <div className="manim-entry-line"><button type="button" className="manim-entry" draggable aria-expanded={open === kind}
        onClick={() => setOpen(open === kind ? null : kind)}
        onDragStart={(event) => {
          const block = source();
          if (!block) return event.preventDefault();
          event.dataTransfer.setData(manimDragType, JSON.stringify(block));
          event.dataTransfer.effectAllowed = 'copy';
        }}>
        <Icon size={15} aria-hidden="true" /><span>{name}</span><ChevronDown size={14} aria-hidden="true" />
      </button>
      {unload && <button type="button" className="icon-button" onClick={unload} aria-label={t('{0} levétele a blokktárból', name)}
        title={t('Levétel a blokktárból')}><Trash2 size={14} /></button>}</div>
      {open === kind && <form className="manim-config" onSubmit={(event) => {
        event.preventDefault();
        const block = source();
        if (block) onAdd(block);
      }}>
        <PresetPanel kind={kind} values={values} change={change} fonts={fonts} onUploadFont={onUploadFont}
          onRemoveFont={onRemoveFont} image={image} onImage={setImage} />
        {kind !== 'picture' && <ExitFields {...exit} onChange={({ effect, time }) => change({ outEffect: effect, outTime: time })} />}
        <button type="submit" className="button primary" aria-label={t('{0} blokk hozzáadása', name)} disabled={!source()}>
          <Plus size={14} /> {t('Hozzáadás')}</button>
      </form>}
    </div>;
  };

  const caption = (kind) => row(kind, t(manimTemplates.find((item) => item.key === kind).name), Type);
  const extensions = (group) => loaded.filter((id) => manimExtensions[id].group === group)
    .map((id) => row(id, t(manimExtensions[id].name), extensionIcons[id], () => setManimExtension(id, false)));

  return <section>
    <h3>{t('Blokktár')}</h3>
    <div className="manim-item"><button type="button" className="manim-entry" onClick={onAddEmpty}>
      <Plus size={15} aria-hidden="true" /><span>{t('Üres blokk')}</span></button></div>

    <h4>{t('Feliratok')}</h4>
    {caption('title')}
    {caption('textbox')}
    {caption('bullets')}
    {caption('lower')}

    <h4>{t('Képek')}</h4>
    {row('picture', t('Kép megjelenítése'), Image)}

    <h4>{t('Képletek')}</h4>
    {row('formula', t('Képlet kiírása'), Sigma)}
    {row('derivation', t('Képletlevezetés'), Sigma)}

    <h4>{t('Alakzatok')}</h4>
    {row('arrow', t('Rámutató nyíl'), Shapes)}
    {row('frame', t('Kiemelő keret'), Shapes)}
    {row('ellipse', t('Bekarikázás'), Shapes)}
    {row('underline', t('Aláhúzás'), Shapes)}
    {row('brace', t('Kapcsos zárójel'), Shapes)}
    {row('mark', t('Pipa és kereszt'), Shapes)}
    {extensions('shape')}

    <h4>{t('Függvények')}</h4>
    {row('graph', t('Függvénygrafikon'), Spline)}
    {row('tangent', t('Mozgó érintő'), Spline)}
    {row('riemann', t('Riemann-összegek'), Spline)}

    <h4>{t('2D és 3D térbeli alakzatok')}</h4>
    {row('flat', t('2D alapformák'), Box)}
    {row('solid', t('3D alapformák'), Box)}
    {extensions('space')}
  </section>;
}
