import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, Circle, Download, FolderOpen, Layers3, Sparkles, Upload, X } from 'lucide-react';
import { formatNumber, t } from './i18n';
import { prepareImage } from './background';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { Select } from './fields';
import { RangeInput } from './range-input';
import { bakeTexture } from './texture-bake';
import TextureLibraryDialog from './texture-library';
import TexturePreview from './texture-preview';
import { useTextureLivePreview } from './texture-live-preview';
import { defaultTextureOptics, defaultTextureSurface, readTextureFile, textureContrastField, textureControlGroups,
  textureCrop, textureMapNames, textureOpticsFields, textureProfiles, textureSizes, textureSurfaceFields } from './texture-settings';
import './texture-editor.css';

function Sliders({ fields, value, onChange }) {
  return fields.map(({ key, label, min, max, step }) => <label className="background-slider" key={key}>
    <span>{t(label)}<span>{formatNumber(value[key], { maximumFractionDigits: 3 })}</span></span>
    <RangeInput min={min} max={max} step={step} value={value[key]} aria-label={t(label)}
      onChange={event => onChange(key, Number(event.target.value))} />
  </label>);
}

function SourceCrop({ image, settings, onFile }) {
  const [dimensions, setDimensions] = useState(null);
  const crop = dimensions?.src === image?.src && dimensions ? textureCrop(dimensions.width, dimensions.height, settings) : null;
  return <div className="texture-source" onDragOver={event => event.preventDefault()} onDrop={event => {
    event.preventDefault();
    const [file] = event.dataTransfer.files;
    if (file) onFile(file);
  }}>
    {image ? <div className="texture-crop-image">
      <img src={image.src} alt={t('Forráskép')} draggable={false} onLoad={event => setDimensions({
        src: image.src, width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight,
      })} />
      {crop && <span className="texture-crop-box" style={{
        left: `${100 * crop.x / dimensions.width}%`, top: `${100 * crop.y / dimensions.height}%`,
        width: `${100 * crop.size / dimensions.width}%`, height: `${100 * crop.size / dimensions.height}%`,
      }} />}
    </div> : <div className="texture-empty"><Upload size={27} /><p>{t('Húzz ide egy képet, tölts fel fájlt vagy köss be egy AI-képet.')}</p></div>}
  </div>;
}

function MaterialResult({ material, image, live, name, bake, surface, optics, liveFrame, renderRequest, activeMap, onSelect, onRender }) {
  const [shape, setShape] = useState('sphere');
  if (!material && !image) return <div className="texture-empty"><Layers3 size={28} /><p>{t('Itt jelennek meg az elkészült textúratérképek.')}</p></div>;
  const fileName = (material?.name ?? '').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 64) || 'material';
  const cube = shape === 'cube';
  return <>
    <div className="texture-result-heading">
      <div><strong>{name || material?.name || t('Textúraanyag')}</strong>
        <small>{live ? t('Élő előnézet') : material && `${material.resolution} × ${material.resolution} · PNG`}</small></div>
      <div className="texture-result-actions">
        <Select aria-label={t('Előnézeti alakzat')} value={shape} onChange={(event) => {
          setShape(event.target.value);
          onSelect('sample');
        }}>
          <option value="sphere">{t('Gömb')}</option>
          <option value="cube">{t('Kocka')}</option>
        </Select>
        <button className="button" type="button" onClick={onRender}
          title={t(cube ? 'Anyagkocka renderelése stúdióminőségben' : 'Anyaggömb renderelése stúdióminőségben')}>
          {cube ? <Box size={15} /> : <Circle size={15} />}{t(cube ? 'Anyagkocka' : 'Anyaggömb')}
        </button>
      </div>
    </div>
    <TexturePreview material={material} source={image} live={live} liveMaps={liveFrame?.maps} bake={bake} surface={surface}
      optics={optics} shape={shape} renderRequest={renderRequest} hidden={activeMap !== 'sample'} />
    {liveFrame?.error && <small className="library-note" role="alert">{t(liveFrame.error)}</small>}
    {material && activeMap !== 'sample' &&
      <img className="texture-result-map" alt={t(textureMapNames[activeMap])} src={material.maps[activeMap].src} />}
    {material && <div className="texture-map-list">
      {Object.entries(textureMapNames).map(([key, title]) => <div className="texture-map-card" key={key}>
        <button className="button" type="button" aria-pressed={activeMap === key} onClick={() => onSelect(key)}>
          <img src={material.maps[key].src} alt="" draggable={false} />
          <span>{t(title)}</span>
        </button>
        <a className="icon-button" href={material.maps[key].src} download={`${fileName}-${key}.png`}
          title={t('{0} letöltése', t(title))} aria-label={t('{0} letöltése', t(title))}><Download size={14} /></a>
      </div>)}
    </div>}
  </>;
}

export default function TextureEditor({ id, data, linkedImage, width, onApply, onClose }) {
  const dialog = useRef(null);
  const imagePicker = useRef(null);
  const materialPicker = useRef(null);
  const job = useRef(null);
  const alive = useRef(true);
  const title = useId();
  const editorSize = useEditorSize();
  const [draft, setDraft] = useState(data);
  const [name, setName] = useState(data.material?.name ?? '');
  const [activeMap, setActiveMap] = useState('sample');
  const [library, setLibrary] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const [changed, setChanged] = useState(false);
  const [renderRequest, setRenderRequest] = useState(0);
  const [optics, setOptics] = useState(data.material?.optics ?? defaultTextureOptics);
  const [colorContrast, setColorContrast] = useState(data.material?.surface?.colorContrast ?? 1);
  const { material, bake } = draft;
  const image = draft.image ?? (draft.linkedSource || !material ? linkedImage : null);
  const live = Boolean(image && (changed || !material));
  const liveFrame = useTextureLivePreview(image, bake, live);
  const materialSurface = !live && material?.surface ? material.surface : defaultTextureSurface;
  const surface = useMemo(() => ({ ...materialSurface, colorContrast }), [materialSurface, colorContrast]);
  const busy = progress !== null || processing;
  useEffect(() => {
    alive.current = true;
    dialog.current.showModal();
    return () => { alive.current = false; job.current?.abort(); };
  }, []);

  function tune(patch) {
    setDraft(current => ({ ...current, bake: { ...current.bake, ...patch } }));
    setChanged(true);
  }

  function tuneSurface(patch) {
    setDraft(current => ({ ...current, material: { ...current.material, surface: { ...(current.material.surface ?? defaultTextureSurface), ...patch } } }));
  }

  async function importImage(file) {
    if (!file || busy) return;
    // Keep active SVG or external resources out of the texture source.
    if (!/\.(png|jpe?g|webp)$/i.test(file.name)) { setError('Válassz PNG, JPEG vagy WebP képet.'); return; }
    setProcessing(true);
    setError(null);
    try {
      const image = await prepareImage(file);
      if (!alive.current) return;
      setDraft(current => ({ ...current, image, linkedSource: false }));
      setChanged(true);
    } catch (issue) { if (alive.current) setError(issue.uiMessage ?? issue.message); }
    finally { if (alive.current) setProcessing(false); }
  }

  function loadSaved(next) {
    setDraft(next);
    setName(next.material?.name ?? '');
    setOptics(next.material?.optics ?? defaultTextureOptics);
    setColorContrast(next.material?.surface?.colorContrast ?? 1);
    setChanged(false);
    setActiveMap('sample');
    setError(null);
  }

  async function importMaterial(file) {
    if (!file || busy) return;
    setProcessing(true);
    try { const next = await readTextureFile(file); if (alive.current) loadSaved(next); }
    catch (issue) { if (alive.current) setError(issue.uiMessage ?? 'A fájl nem érvényes VideoNodes textúraanyag.'); }
    finally { if (alive.current) setProcessing(false); }
  }

  async function generate() {
    if (busy || job.current || !image) return null;
    const controller = new AbortController();
    job.current = controller;
    setError(null);
    setProgress(0);
    try {
      const title = (name.trim() || image.name?.replace(/\.[^.]+$/, '') || t('Textúraanyag')).slice(0, 120);
      const material = await bakeTexture(image, bake, title, controller.signal, setProgress);
      if (alive.current) {
        const result = { ...draft, material: { ...material, surface, optics }, linkedSource: !draft.image };
        setDraft(result);
        setName(title);
        setChanged(false);
        setActiveMap('sample');
        return result;
      }
    } catch (issue) {
      if (!controller.signal.aborted && alive.current) setError(issue.uiMessage ?? 'A textúratérképek generálása sikertelen.');
    } finally {
      job.current = null;
      if (alive.current) setProgress(null);
    }
    return null;
  }

  function snapshot() {
    const renamed = name.trim().slice(0, 120);
    return material ? { ...draft, material: { ...material, name: renamed || material.name, surface, optics } } : draft;
  }

  const preparedSettings = () => live ? generate() : snapshot();
  async function apply() {
    if (busy || job.current) return false;
    const settings = await preparedSettings();
    if (!settings || !alive.current) return false;
    onApply(settings);
    return true;
  }
  return <>{createPortal(<dialog className="gradient-dialog texture-dialog" ref={dialog} aria-labelledby={title}
    data-editor-expanded={editorSize.expanded} onClose={onClose} onKeyDown={event => event.stopPropagation()}>
    <header className="gradient-header">
      <Layers3 size={19} /><EditorHeading id={title} beforeOpen={apply}>{t('Textúraszerkesztő')}</EditorHeading>
      <button className="button" type="button" disabled={busy} onClick={() => setLibrary(true)}><FolderOpen size={15} />{t('Anyagok mentése és betöltése')}</button>
      <EditorSizeButton size={editorSize} />
      <button className="icon-button" type="button" aria-label={t('Szerkesztő bezárása')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="texture-workspace">
      <section className="texture-source-pane">
        <h3>{t('Forráskép')}</h3>
        <SourceCrop image={image} settings={bake} onFile={importImage} />
        <div className="texture-source-actions">
          <button className="button" type="button" disabled={busy} onClick={() => imagePicker.current.click()}>
            <Upload size={15} />{t('Kép feltöltése')}
          </button>
          {linkedImage && image !== linkedImage && <button className="button" type="button" disabled={busy} onClick={() => {
            setDraft(current => ({ ...current, image: null, linkedSource: true }));
            setChanged(true);
          }}><Sparkles size={15} />{t('Csatlakoztatott AI-kép használata')}</button>}
        </div>
        {image && <p className="library-note">{draft.image ? image.name : `${t('Csatlakoztatott AI-kép')} · ${image.name}`}</p>}
        <input hidden ref={imagePicker} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          onChange={event => { void importImage(event.target.files[0]); event.target.value = ''; }} />
      </section>
      <section className="texture-result-pane" aria-label={t('Textúratérképek')}>
        <MaterialResult material={material} name={name} image={image} live={live} liveFrame={liveFrame} bake={bake}
          surface={surface} optics={optics} activeMap={activeMap} onSelect={setActiveMap} renderRequest={renderRequest}
          onRender={() => { setActiveMap('sample'); setRenderRequest(value => value + 1); }} />
      </section>
      <div className="gradient-controls texture-controls">
        <section>
          <div className="field">{t('Anyag neve')}<input aria-label={t('Anyag neve')} maxLength={120} value={name}
            disabled={busy} onChange={event => setName(event.target.value)} /></div>
          {(image || !material) && <><label className="field">{t('Anyagtípus')}<Select value={bake.profile} disabled={busy}
            onChange={event => {
              const profile = event.target.value;
              const { label, ...parameters } = textureProfiles[profile];
              tune({ profile, ...parameters });
              setOptics(profile === 'glass' ? { ...defaultTextureOptics, transmission: .95 } : defaultTextureOptics);
            }}>
            {Object.entries(textureProfiles).map(([key, option]) => <option key={key} value={key}>{t(option.label)}</option>)}
          </Select></label>
          <label className="field">{t('Felbontás')}<Select value={bake.resolution} disabled={busy}
            onChange={event => tune({ resolution: Number(event.target.value) })}>
            {textureSizes.map(size => <option key={size} value={size}>{size} × {size}</option>)}
          </Select></label>
          <label className="pattern-toggle"><input type="checkbox" checked={bake.seamless} disabled={busy}
            onChange={event => tune({ seamless: event.target.checked })} />{t('Varratmentes ismétlés')}</label>
          <label className="pattern-toggle"><input type="checkbox" checked={bake.invert} disabled={busy}
            onChange={event => tune({ invert: event.target.checked })} />{t('Domborzat megfordítása')}</label></>}
        </section>
        <fieldset disabled={busy} className="texture-sliders"><section>
          <h3>{t('Anyag megjelenése')}</h3>
          <Sliders fields={[textureContrastField]} value={surface} onChange={(_, value) => setColorContrast(value)} />
          <Sliders fields={textureOpticsFields} value={optics}
            onChange={(key, value) => setOptics(current => ({ ...current, [key]: value }))} />
        </section></fieldset>
        {image || !material ? <fieldset disabled={busy} className="texture-sliders">
          {textureControlGroups.map(({ label, fields }) => <section key={label}>
            <h3>{t(label)}</h3><Sliders fields={fields} value={bake} onChange={(key, value) => tune({ [key]: value })} />
          </section>)}
        </fieldset> : <section>
          <h3>{t('Betöltött anyag felülete')}</h3>
          <Sliders fields={textureSurfaceFields} value={surface} onChange={(key, value) => tuneSurface({ [key]: value })} />
          <label className="pattern-toggle"><input type="checkbox" checked={surface.invert}
            onChange={event => tuneSurface({ invert: event.target.checked })} />{t('Domborzat megfordítása')}</label>
        </section>}
      </div>
    </div>
    <footer className="gradient-footer texture-footer">
      <button className="button" type="button" disabled={busy} onClick={() => materialPicker.current.click()}>
        <FolderOpen size={15} />{t('Anyagfájl megnyitása')}
      </button>
      <input hidden ref={materialPicker} type="file" accept=".json,application/json"
        onChange={event => { void importMaterial(event.target.files[0]); event.target.value = ''; }} />
      {progress !== null ? <div className="texture-progress" role="status">{t('Térképek készítése…')}
        <progress value={progress} max={1} /></div> : error ? <small role="alert">{t(error)}</small>
        : live ? <small>{t('A teljes felbontású térképek alkalmazáskor vagy mentéskor készülnek el.')}</small> : null}
      <button className="button" type="button" disabled={busy || !image} onClick={generate}><Sparkles size={16} />{t('Textúrák generálása')}</button>
      <button className="button primary" type="button" disabled={busy} onClick={async () => {
        if (await apply()) dialog.current?.close();
      }}>{t('Alkalmazás')}</button>
    </footer>
  </dialog>, document.body)}
  {library && <TextureLibraryDialog node={{ id, type: 'texture', data: snapshot(), width }} prepareSave={preparedSettings}
    canSave={Boolean(material || image)}
    onApply={loadSaved} onClose={() => setLibrary(false)} />}
  </>;
}
