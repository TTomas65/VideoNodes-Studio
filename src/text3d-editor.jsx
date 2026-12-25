import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, ChevronDown, Download, FolderOpen, Layers3, Palette, Repeat2, RotateCcw, SlidersHorizontal, Type, X } from 'lucide-react';
import { CaptionContent } from './caption-content';
import { readTextRuns } from './caption-format';
import CardTemplateDialog from './card-template-dialog';
import { PalettePanel } from './color-palette';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { Select } from './fields';
import { fontName, fontSource, loadCaptionFonts } from './caption-fonts';
import { FontPanel } from './font-picker';
import { formatNumber, t } from './i18n';
import { PlaybackButtons, usePlayback } from './playback';
import { Preview } from './preview';
import { resolutions } from './project';
import { RangeInput } from './range-input';
import { makeText3DView } from './text3d-render';
import { readTextureTarget, selectedTextureSurfaces, textureTargets } from './texture-settings';
import { storeText3DFont } from './text3d-fonts';
import { Text3DMaterialPanel } from './text3d-material-panel';
import { Text3DMotionPane } from './text3d-motion-pane';
import { Text3DStage } from './text3d-stage';
import { text3DDuration, text3DLineTiming, text3DPhaseRange, text3DPosterTime as poster } from './text3d-motion.js';
import { activeText3DMaterials, alignments3D, bevelProfiles, defaultText3D, defaultText3DPosition, lightRigs3D, linkedTextureDensity,
  maxText3DLength, maxText3DScale, readText3D, readText3DLines, readText3DShape, readText3DShapePreset, recessProfiles, shapePresets3D,
  snapshotText3D, surfaces3D, text3DTextureInputs, text3DTextureSettings, withText3DTexturePorts } from './text3d-settings';
import './text3d.css';

const tabs = { templates: 'Sablonok', motion: 'Mozgás', position: 'Pozíció', shape: '3D formázás' };
const titlePresets = [
  { label: 'Mozis nyitócím', text: 'FŐCÍM\nBemutató', weight: 825, motion: { entrance: 'spiral', entranceTime: 1.8 },
    position: { align: 'center', scale: 105, ry: -17, leading: .98 } },
  { label: 'Alsó sarokfelirat', text: 'Név\nBeosztás', weight: 650, motion: { entrance: 'wind', entranceTime: 1.1 },
    position: { align: 'left', x: -27, y: 29, scale: 48, rx: 5, ry: -9, leading: .83 } },
  { label: 'Térbeli zárócím', text: 'VÉGE', weight: 800, motion: { entrance: 'depth', entranceTime: 1.4, exit: 'orbit', exitTime: 1.25 },
    position: { align: 'center', rx: 12, ry: -23, tracking: .055 } },
];

function Choice({ label, value, options, onChange, disabled }) {
  return <label className="field">{t(label)}<Select aria-label={t(label)} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
    {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
  </Select></label>;
}

function Slider({ label, min, max, step = 1, unit = '', value, onChange, disabled }) {
  return <label className="background-slider"><span>{t(label)}<span>{formatNumber(value, { maximumFractionDigits: 3 })}{unit}</span></span>
    <RangeInput aria-label={t(label)} min={min} max={max} step={step} value={value} disabled={disabled}
      onChange={(event) => onChange(Number(event.target.value))} />
  </label>;
}

function TexturePlacement({ value, onChange }) {
  const label = useId();
  const dropdown = useRef(null);
  const surfaces = Object.entries(textureTargets);
  const selected = selectedTextureSurfaces(value);
  const all = selected.length === surfaces.length;
  const summary = all ? t('Minden felület') : selected.map(part => t(textureTargets[part])).join(', ') || t('Saját 3D anyagok');
  useEffect(() => {
    function closeOutside(event) {
      if (dropdown.current?.open && !dropdown.current.contains(event.target)) dropdown.current.open = false;
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, []);
  return <div className="field text3d-texture-placement">
    <span id={label}>{t('Textúra alkalmazása')}</span>
    <details ref={dropdown} onKeyDown={(event) => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary').focus();
    }}>
      <summary aria-labelledby={label}><span title={summary}>{summary}</span><ChevronDown size={13} /></summary>
      <div className="text3d-placement-menu" role="group" aria-labelledby={label}>
        <label><input type="checkbox" checked={all} ref={(input) => { if (input) input.indeterminate = !all && selected.length > 0; }}
          onChange={(event) => onChange(event.target.checked ? 'all' : 'none')} />{t('Minden felület')}</label>
        {surfaces.map(([part, name]) => <label key={part}>
          <input type="checkbox" checked={selected.includes(part)} onChange={(event) => onChange(readTextureTarget(
            event.target.checked ? [...selected, part] : selected.filter(item => item !== part),
          ))} />{t(name)}
        </label>)}
      </div>
    </details>
  </div>;
}

function Presets({ onSelect }) {
  return <div className="text3d-presets">{Object.entries(shapePresets3D).map(([id, { label, shape }]) =>
    <button className="text3d-preset button" key={id} type="button" onClick={() => onSelect(id)}>
      <span className="text3d-specimen" aria-hidden="true" style={{ '--swatch': surfaces3D[shape.face].color }}>Aa</span>
      <span>{t(label)}</span>
    </button>)}</div>;
}

function ShapeControls({ shape, onChange, onLibrary }) {
  const set = (key, value) => onChange({ ...shape, [key]: value });
  const linked = shape.backEdgeLinked !== false;
  return <>
    <section>
      <h3>{t('Formázási sablonok')}</h3>
      <Presets onSelect={(id) => onChange(readText3DShape(shapePresets3D[id].shape))} />
      <button className="button" type="button" onClick={onLibrary}><FolderOpen size={15} />{t('Formázások mentése és betöltése')}</button>
    </section>
    <section>
      <h3>{t('Betűtest és perem')}</h3>
      <Slider label="Betűtest mélysége" min={.03} max={1} step={.01} value={shape.depth} onChange={(n) => set('depth', n)} />
      <Choice label="Élprofil" value={shape.edgeProfile} options={bevelProfiles} onChange={(n) => set('edgeProfile', n)} />
      <Slider label="Letörés mérete" min={0} max={.13} step={.005} value={shape.bevel} onChange={(n) => set('bevel', n)} />
      <label className="pattern-toggle"><input type="checkbox" checked={linked} onChange={(event) => onChange({
        ...shape, backEdgeLinked: event.target.checked, backEdgeProfile: shape.edgeProfile, backBevel: shape.bevel,
      })} />{t('Hátoldali él az előlappal szinkronban')}</label>
      <Choice label="Hátoldali élprofil" options={bevelProfiles} value={linked ? shape.edgeProfile : shape.backEdgeProfile} disabled={linked}
        onChange={(n) => set('backEdgeProfile', n)} />
      <Slider label="Hátoldali letörés mérete" min={0} max={.13} step={.005} value={linked ? shape.bevel : shape.backBevel}
        disabled={linked} onChange={(n) => set('backBevel', n)} />
      <Slider label="Előlapi mélyedés / kiemelés" min={-.4} max={.4} step={.005} value={shape.recess} onChange={(n) => set('recess', n)} />
      {shape.recess !== 0 && <>
        <Slider label="Előlapi perem szélessége" min={0} max={.15} step={.001} value={shape.rim} onChange={(n) => set('rim', n)} />
        <Choice label={shape.recess < 0 ? 'Kiemelés profilja' : 'Mélyedés profilja'}
          value={shape.recessProfile} options={recessProfiles} onChange={(n) => set('recessProfile', n)} />
      </>}
    </section>
    <section>
      <h3>{t('Anyagok és domborzat')}</h3>
      <Text3DMaterialPanel shape={shape} onChange={onChange} />
      <Choice label="Stúdióvilágítás" value={shape.rig} options={lightRigs3D} onChange={(n) => set('rig', n)} />
    </section>
  </>;
}

function PositionControls({ value, onChange }) {
  const fields = [['x', 'Vízszintes', -100, 100, '%'], ['y', 'Függőleges', -100, 100, '%'], ['scale', 'Méret', 15, maxText3DScale, '%'],
    ['rx', 'Döntés (X)', -180, 180, '°'], ['ry', 'Fordítás (Y)', -180, 180, '°'], ['rz', 'Forgatás (Z)', -180, 180, '°'],
    ['tracking', 'Alap betűköz', -.06, .25, '', .005], ['leading', 'Alap sorköz', .65, 2, '', .01]];
  return <section>
    <Choice label="Igazítás" value={value.align} options={alignments3D} onChange={(align) => onChange({ ...value, align })} />
    {fields.map(([key, label, min, max, unit, step]) => <Slider key={key} label={label} min={min} max={max} unit={unit} step={step}
      value={value[key]} onChange={(next) => onChange({ ...value, [key]: next })} />)}
    <button className="button" type="button" onClick={() => onChange(defaultText3DPosition)}><RotateCcw size={15} />{t('Pozíció alaphelyzetbe')}</button>
  </section>;
}

function download(blob, extension) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `videonodes-3d.${extension}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Text3DEditor({ id, data, width, settings, background, linkedMaterials, onApply, onClose }) {
  const dialog = useRef(null);
  const canvas = useRef(null);
  const editor = useRef(null);
  const pickerHeading = useRef(null);
  const formatSession = useRef(null);
  const fileInput = useRef(null);
  const title = useId();
  const [draft, setDraft] = useState(data);
  const [draftWidth, setDraftWidth] = useState(width);
  const [tab, setTab] = useState('templates');
  const editorSize = useEditorSize();
  const [library, setLibrary] = useState(null);
  const [formatEdit, setFormatEdit] = useState(null);
  const [model, setModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loop, setLoop] = useState(false);
  const [previewPhase, setPreviewPhase] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null);
  const { text, weight, font, fontFile, fontFiles, shape, position, motion, linePresentation } = draft;
  const inputs = text3DTextureInputs(draft);
  const activeMaterials = activeText3DMaterials(draft, linkedMaterials);
  const retainedMaterials = useRef(activeMaterials);
  if (retainedMaterials.current.length !== activeMaterials.length ||
      activeMaterials.some((material, index) => material !== retainedMaterials.current[index])) retainedMaterials.current = activeMaterials;
  const materials = retainedMaterials.current;
  const resolution = resolutions[settings.resolution];
  const viewWidth = Math.round(960 * Math.min(1, resolution.width / resolution.height));
  const viewHeight = Math.round(viewWidth * resolution.height / resolution.width);
  const { align, leading, tracking } = position;
  const { depth, bevel, edgeProfile, backEdgeLinked, backBevel, backEdgeProfile, rim, recess, recessProfile } = shape;
  const runs = formatEdit?.runs ?? draft.runs;
  const layoutRuns = JSON.stringify(readTextRuns(runs?.map(({ color, ...run }) => run), text.length, false));
  const geometry = useMemo(() => ({ text, font, fontFile, fontFiles, weight, runs: JSON.parse(layoutRuns), alignments: draft.alignments, lineSpacing: draft.lineSpacing,
    shape: { depth, bevel, edgeProfile, backEdgeLinked, backBevel, backEdgeProfile, rim, recess, recessProfile },
    position: { align, leading, tracking } }), [text, font, fontFile, fontFiles, weight, layoutRuns, draft.alignments, draft.lineSpacing, align, leading, tracking,
    depth, bevel, edgeProfile, backEdgeLinked, backBevel, backEdgeProfile, rim, recess, recessProfile]);
  const duration = text3DDuration(draft);
  const editMotion = text3DLineTiming(draft).motion ?? motion;
  const playback = usePlayback(duration, loop && !previewPhase, false, poster(data),
    previewPhase && text3DPhaseRange(draft, previewPhase));

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => { void loadCaptionFonts([{ font, weight, text, runs }]).catch(() => {}); }, [font, weight, layoutRuns]);
  useEffect(() => {
    let active = true;
    const fonts = [];
    for (const [id, file] of Object.entries({ ...(fontFile && { [font]: fontFile }), ...fontFiles })) {
      if (typeof FontFace !== 'function') continue;
      const face = new FontFace(fontName(id), `url("${file.src}")`);
      void face.load().then((loaded) => {
        if (active) { fonts.push(loaded); document.fonts.add(loaded); }
      }).catch(() => {});
    }
    return () => { active = false; fonts.forEach((face) => document.fonts.delete(face)); };
  }, [font, fontFile, fontFiles]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const timer = setTimeout(() => {
      makeText3DView(geometry, materials).then((view) => {
        if (active) { setModel(view); setLoading(false); }
        else view.dispose();
      }).catch((issue) => {
        if (active) { setError(issue.uiMessage ?? 'A 3D betűtestek létrehozása sikertelen.'); setLoading(false); }
      });
    }, 75);
    return () => { clearTimeout(timer); active = false; };
  }, [geometry, materials]);
  useEffect(() => () => model?.dispose(), [model]);
  useEffect(() => {
    if (!model) return;
    const ctx = canvas.current.getContext('2d');
    try {
      const frame = model.draw(viewWidth, viewHeight, playback.time, draft.runs === runs ? draft : { ...draft, runs });
      ctx.clearRect(0, 0, viewWidth, viewHeight);
      ctx.drawImage(frame, 0, 0);
    } catch (issue) { setError(issue.uiMessage ?? 'A 3D előnézet sikertelen.'); }
  }, [model, draft, runs, playback.time, viewWidth, viewHeight]);

  const change = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  function changeTexture(index, key, value) {
    if (!index) { change(key, value); return; }
    setDraft(current => ({ ...current, textureInputs: current.textureInputs.map((input, slot) =>
      slot === index - 1 ? { ...input, [key]: value } : input) }));
  }
  function resetPlayback(state) {
    setPreviewPhase(null);
    playback.setPlaying(false);
    playback.seek(poster(state), text3DDuration(state));
  }
  function changeContent(content) {
    setDraft((current) => ({ ...current, ...(content.font && content.font !== current.font && current.fontFile && {
      fontFiles: { [current.font]: current.fontFile, ...current.fontFiles }, fontFile: undefined,
    }), ...content }));
    if (content.text !== undefined && content.text !== text) resetPlayback({ ...draft, ...content });
  }
  function changePresentation(patch) {
    const next = readText3DLines({ ...linePresentation, ...patch });
    change('linePresentation', next);
    if (next.mode !== linePresentation.mode) resetPlayback({ ...draft, linePresentation: next });
  }
  function changeMotion(next) {
    if (editMotion !== motion) {
      const { middle, middleTime, hold, exit, exitTime, ...other } = next;
      setDraft((current) => ({ ...current, motion: { ...current.motion, ...other }, linePresentation: readText3DLines({
        ...current.linePresentation, middleEffect: middle, middleSeconds: middleTime, holdSeconds: hold, exitEffect: exit, exitSeconds: exitTime,
      }) }));
    } else change('motion', next);
    if ((motion.entrance === 'scroll') !== (next.entrance === 'scroll')) {
      resetPlayback({ ...draft, motion: next });
    }
  }
  function playMotion(phase) {
    setPreviewPhase(phase);
    playback.seek(phase ? text3DPhaseRange(draft, phase).start : 0);
    playback.setPlaying(true);
  }
  function applyTitle(template) {
    const state = readText3D({ ...draft, weight: template.weight,
      text: text.trim() && text !== defaultText3D.text && text !== t(defaultText3D.text) ? text : t(template.text),
      motion: { ...defaultText3D.motion, ...template.motion }, position: { ...defaultText3DPosition, ...template.position } });
    if (state.text !== text) {
      delete state.runs;
      delete state.alignments;
      delete state.lineSpacing;
      editor.current?.replace(state.text);
    }
    setDraft(state);
    resetPlayback(state);
  }
  function apply() {
    try { onApply(readText3D(draft), draftWidth); return true; }
    catch (issue) { setError(issue.uiMessage ?? 'A szövegkártya beállításait nem sikerült alkalmazni.'); return false; }
  }
  function openFormat(property, initial) {
    formatSession.current = {};
    setTab('templates');
    setFormatEdit({ property, initial });
    resetPlayback(draft);
    requestAnimationFrame(() => pickerHeading.current?.focus({ preventScroll: true }));
  }
  function previewFormat(candidate) {
    const runs = editor.current?.previewFormat(candidate);
    setFormatEdit((current) => current && { ...current, candidate, runs });
  }
  function finishFormat(value, focus = true) {
    formatSession.current = null;
    editor.current?.finishFormat(value, focus);
    setFormatEdit(null);
  }
  async function applyFont(next) {
    if (!next || fontSource(next) !== 'local' || fontFiles?.[next] || next === font && fontFile) {
      finishFormat(next);
      return;
    }
    const session = formatSession.current;
    try {
      const installed = await window.queryLocalFonts();
      const matches = installed.filter((face) => face.family === fontName(next));
      const face = matches.find(({ style }) => /regular|normal/i.test(style)) ?? matches[0];
      if (!face) throw new Error();
      const file = await storeText3DFont(await face.blob(), face.fullName);
      if (formatSession.current !== session) return;
      setDraft((current) => ({ ...current, fontFiles: { ...current.fontFiles, [next]: file } }));
      finishFormat(next);
    } catch {
      if (formatSession.current === session) setError('Helyi 3D betűtípushoz válassz betűfájlt.');
    }
  }
  async function importFont(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || !formatEdit) return;
    const session = formatSession.current;
    try {
      const asset = await storeText3DFont(file, file.name);
      if (formatSession.current !== session) return;
      const candidate = formatEdit.candidate ?? formatEdit.initial;
      const next = fontSource(candidate) === 'local' ? candidate : `local:${file.name.slice(0, 118)}`;
      setDraft((current) => ({ ...current, fontFiles: { ...current.fontFiles, [next]: asset } }));
      finishFormat(next);
    } catch (issue) {
      if (formatSession.current === session) setError(issue.uiMessage ?? 'A fájl nem tartalmaz használható betűkörvonalakat.');
    }
  }
  async function exportAsset(kind) {
    setExporting(true);
    setError(null);
    try {
      const blob = kind === 'glb' ? await model.glb(poster(draft), draft)
        : await new Promise((resolve) => canvas.current.toBlob(resolve, 'image/png'));
      if (!blob?.size) throw new Error();
      download(blob, kind);
    } catch { setError('A 3D export sikertelen.'); }
    finally { setExporting(false); }
  }

  const canExport = model?.glyphCount > 0 && !loading && !exporting && !error;
  function preparePreset() {
    const snapshot = snapshotText3D(draft, linkedMaterials);
    if (library === 'text3d') return snapshot;
    return { ...shape, ...text3DTextureSettings(snapshot) };
  }
  return <>{createPortal(<dialog ref={dialog} className="gradient-dialog caption-editor text3d-editor" aria-labelledby={title} data-editor-expanded={editorSize.expanded}
    onClose={onClose} onCancel={(event) => { if (formatEdit) { event.preventDefault(); finishFormat(null); } }}
    onKeyDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
    <header className="gradient-header">
      <Box size={19} /><EditorHeading id={title} beforeOpen={apply}>{t('3D szövegek')}</EditorHeading>
      <button type="button" className="button" onClick={() => setLibrary('text3d')}><FolderOpen size={15} />{t('Mentések és sablonok')}</button>
      <EditorSizeButton size={editorSize} />
      <button type="button" className="icon-button" aria-label={t('Szerkesztő bezárása')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="text3d-workspace">
      <div className="text3d-preview">
        <div className="gradient-preview-bar"><strong>{t('Élő előnézet')}</strong><span>{viewWidth} × {viewHeight}</span></div>
        <Text3DStage canvas={canvas} width={viewWidth} height={viewHeight} loading={loading} draft={draft} setDraft={setDraft}>
          {background && <Preview background={background} settings={settings} time={playback.time} size={960} transparent />}
        </Text3DStage>
        <div className="text3d-transport">
          <div className="text3d-playback-buttons">
            <PlaybackButtons playback={playback} />
            <button type="button" className="icon-button text3d-loop" aria-label={t('Ismétlés')} aria-pressed={loop}
              title={t(loop ? 'Ismétlés kikapcsolása' : 'Ismétlés bekapcsolása')} onClick={() => {
                if (!loop && (!playback.playing || previewPhase)) playMotion(null);
                setLoop(!loop);
              }}><Repeat2 size={16} /></button>
          </div>
          <RangeInput aria-label={t('Felirat-előnézet pozíciója')} min={0} max={duration} step="any" value={playback.time}
            onChange={(event) => { setPreviewPhase(null); playback.setPlaying(false); playback.seek(Number(event.target.value)); }} />
          <span>{formatNumber(playback.time, { maximumFractionDigits: 2 })} / {formatNumber(duration, { maximumFractionDigits: 2 })} {t('mp')}</span>
        </div>
        <div className="text3d-status" role="status">{t(loading ? '3D betűtestek készülnek…' : model?.substituted
          ? 'A hiányzó 3D betűtípusok helyén Inter jelenik meg.' : model?.missing.length
            ? 'A hiányzó karaktereket kérdőjel helyettesíti.' : '')}</div>
        <CaptionContent value={{ ...draft, color: shape.colors?.face ?? surfaces3D[shape.face].color }} controller={editor}
          materials={surfaces3D} maxLength={maxText3DLength} formatEdit={formatEdit} pickerId={`${title}-picker`}
          onFormatOpen={openFormat} onChange={changeContent} />
      </div>
      <div className="text3d-sidebar">
        <div className="caption-tabs text3d-tabs" role="tablist" aria-label={t('3D szöveg beállításai')}>
          {Object.entries(tabs).map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={tab === id}
            onClick={() => { if (formatEdit) finishFormat(null, false); setTab(id); }}>{t(label)}</button>)}
        </div>
        <div className="text3d-controls" role="tabpanel" aria-label={t(tabs[tab])}>
          <input ref={fileInput} hidden type="file" accept=".ttf,.otf,.woff,.woff2,.ttc" onChange={importFont} />
          {formatEdit?.property === 'font' && <section className="text3d-fonts">
            <h3 id={`${title}-picker`} ref={pickerHeading} tabIndex={-1}><Type size={15} /> {t('Betűtípus')}</h3>
            <FontPanel value={formatEdit.initial} selectedValue={formatEdit.candidate ?? formatEdit.initial}
              onPreview={previewFormat} onApply={applyFont} onCancel={() => finishFormat(null)} />
            <button type="button" className="button" onClick={() => fileInput.current.click()}><FolderOpen size={15} />{t('Betűfájl megnyitása')}</button>
          </section>}
          {formatEdit?.property === 'color' && <section className="caption-palette">
            <h3 id={`${title}-picker`} ref={pickerHeading} tabIndex={-1}><Palette size={15} /> {t('Színpaletta')}</h3>
            <PalettePanel value={formatEdit.initial} onPreview={previewFormat} onApply={finishFormat} onCancel={() => finishFormat(null)} />
          </section>}
          {!formatEdit && tab === 'templates' && <>
            <section><h3>{t('Gyári 3D sablonok')}</h3>
              <Slider label="Betűvastagság" min={100} max={900} step={25} value={weight} onChange={(n) => change('weight', n)} />
              <div className="text3d-motions">{titlePresets.map((template) =>
                <button className="button" type="button" key={template.label} onClick={() => applyTitle(template)}><Type size={15} />{t(template.label)}</button>)}</div>
              <button type="button" className="button" onClick={() => setTab('shape')}><SlidersHorizontal size={15} />{t('3D formázás')}</button>
            </section>
          </>}
          {tab === 'shape' && <>
            {inputs.length > 1 && <p className="caption-timing-note">{t('Közös felületnél a magasabb sorszámú bemenet anyaga jelenik meg.')}</p>}
            {inputs.map((input, index) => {
              const linked = linkedMaterials?.[index];
              const material = linked ?? input.embeddedMaterial;
              if (!material && inputs.length === 1) return null;
              const name = t('Anyag {0}', String(index + 1).padStart(2, '0'));
              return <section key={index} aria-label={name}>
                <h3>{inputs.length > 1 ? name : t(linked ? 'Csatlakoztatott textúraanyag' : 'Sablonba mentett textúraanyag')}</h3>
                {material ? <>
                  <div className="background-summary"><span>{material.name}</span><span>{material.resolution} × {material.resolution}</span></div>
                  <TexturePlacement value={input.textureTarget} onChange={(next) => changeTexture(index, 'textureTarget', next)} />
                  <Slider label={linked ? 'Bekötött textúra sűrűsége' : 'Textúra sűrűsége'} {...linkedTextureDensity} unit="×"
                    value={input.textureDensity ?? linkedTextureDensity.initial} disabled={input.textureTarget === 'none'}
                    onChange={(value) => changeTexture(index, 'textureDensity', value)} />
                </> : <p className="library-note">{t('Nincs betöltött textúraanyag.')}</p>}
              </section>;
            })}
            <ShapeControls shape={shape} onChange={(next) => change('shape', next)} onLibrary={() => setLibrary('text3d-shape')} />
          </>}
          {tab === 'motion' && <Text3DMotionPane motion={editMotion} presentation={linePresentation} duration={duration} playable={Boolean(text.trim())}
            onChange={changeMotion} onPresentation={changePresentation} onPlay={playMotion} />}
          {tab === 'position' && <PositionControls value={position} onChange={(value) => change('position', value)} />}
        </div>
      </div>
    </div>
    {error && <p className="background-error text3d-error" role="alert">{t(error)}</p>}
    <footer className="gradient-footer text3d-footer">
      <button type="button" className="button" disabled={!canExport} onClick={() => exportAsset('png')}><Download size={15} /> PNG</button>
      <button type="button" className="button" disabled={!canExport} onClick={() => exportAsset('glb')}><Download size={15} /> GLB</button>
      <button type="button" className="button" onClick={() => dialog.current.close()}>{t('Mégse')}</button>
      <button type="button" className="button primary" onClick={() => { if (apply()) dialog.current.close(); }}>{t('Alkalmazás')}</button>
    </footer>
  </dialog>, document.body)}
    {library && <CardTemplateDialog node={{ id, type: 'text3d', data: library === 'text3d' ? draft : shape, width: draftWidth }}
      kind={library} icon={library === 'text3d' ? Box : Layers3} title={t(library === 'text3d' ? '3D szövegek' : '3D formázás')}
      prepareSave={preparePreset} readSettings={library === 'text3d-shape' ? readText3DShapePreset : undefined}
      capturePreview={() => canvas.current.toDataURL('image/jpeg', .77)}
      onApply={(state, savedWidth) => {
        if (library === 'text3d') {
          editor.current?.replace(state.text, state.runs, state.alignments, state.lineSpacing);
          setDraft(withText3DTexturePorts(state, data.textureInputs?.length ?? 0));
          if (Number.isFinite(savedWidth)) setDraftWidth(savedWidth);
          resetPlayback(state);
        } else setDraft((current) => withText3DTexturePorts({ ...current, ...state }, current.textureInputs?.length ?? 0));
      }} onClose={() => setLibrary(null)} />}
  </>;
}
