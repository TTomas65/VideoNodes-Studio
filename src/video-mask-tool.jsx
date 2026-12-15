import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Brush, ChevronDown, Crosshair, Layers3, Minus, Plus, RotateCcw, ScanLine, Trash2, Undo2, X } from 'lucide-react';
import { Seconds, Select } from './fields';
import { t } from './i18n';
import { clipFrame, compositionFps, defaultMaskFeather } from './layer-composition';
import { readLayerFile } from './layer-media';
import { RangeInput } from './range-input';
import { makeMaskReader, maskBlockFrames, maskOutline, saveVideoMask } from './video-mask';
import { videoMaskModels } from './video-mask-models';
import { MaskSourcePreview } from './video-mask-source';

const noPoints = [];
const fps = compositionFps;
const snap = (value) => Math.round(value * fps) / fps;
const errors = {
  'mask-gpu-unavailable': 'A követéshez FP16-képes WebGPU és videódekódolás szükséges.',
  'mask-video-unavailable': 'Ezt a videóformátumot a böngésző nem tudja dekódolni a maszkoláshoz.',
  'mask-image-unavailable': 'A forrásképet nem sikerült megnyitni a maszkoláshoz.',
  'mask-empty': 'A kijelölés üres. Adj hozzá egy pontot vagy ecsetvonást az objektumon.',
  'mask-download-error': 'A modell letöltése megszakadt.',
  'mask-runtime-error': 'A SAM 2.1 futtatása sikertelen. Ellenőrizd a böngészőképességeket és a modell letöltését.',
};
export const maskCanStart = (capabilities) =>
  capabilities?.webgpu?.status !== 'off' && capabilities?.webgpu?.shaderF16 !== false;

function Feather({ value, onChange, onCommit }) {
  const [draft, setDraft] = useState(null);
  const displayed = draft ?? value;
  const commit = (event) => {
    if (!onCommit || draft === null) return;
    setDraft(null);
    onCommit(Number(event.currentTarget.value));
  };
  return <label className="mask-field">
    <span>{t('Szél lágyítása')} <output>{displayed}%</output></span>
    <RangeInput value={displayed} aria-label={t('Szél lágyítása')} onChange={(event) => (onChange ?? setDraft)(Number(event.target.value))}
      onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
  </label>;
}

function ToolButton({ icon: Icon, children, ...props }) {
  return <button type="button" className="mask-control" {...props}><Icon size={15} />{children}</button>;
}

export function VideoToolbox({ clip, open, onToggle, stage, time, capabilities, onAdd, onFeather, children }) {
  const content = useId();
  const maskable = clip?.kind === 'video' || clip?.kind === 'image';
  return <section className="video-editor-media layer-toolbox" aria-label={t('Eszköztár')}>
    <div className="video-editor-panel-bar"><h3>{t('Eszköztár')}</h3></div>
    <div className="layer-toolbox-body">
      {maskable && <>
        <button type="button" className="button mask-toggle" aria-expanded={open} aria-controls={open ? content : undefined}
          onClick={onToggle}><ScanLine size={17} />{t('Maszkolás2')}<ChevronDown className="mask-chevron" size={14} /></button>
        {open && <div className="mask-tool-controls" id={content}>
          {clip.mask ? <Feather value={clip.mask.feather} onCommit={(value) => onFeather(clip, value)} />
            : <MaskTool key={`${clip.id}:${clip.offset}:${clip.duration}`} clip={clip}
              stage={stage} time={time} capabilities={capabilities} onAdd={onAdd} />}
        </div>}
      </>}
      {children}
      {!maskable && clip?.kind !== 'audio' && <p className="video-media-empty">{t('Jelölj ki egy kép-, videó- vagy hangklipet az idővonalon.')}</p>}
    </div>
  </section>;
}

function MaskTool({ clip, stage, time, capabilities, onAdd }) {
  const worker = useRef(null);
  const pending = useRef(null);
  const file = useRef(null);
  const history = useRef([]);
  const [modelId, setModelId] = useState('tiny');
  const [mode, setMode] = useState('point');
  const [operation, setOperation] = useState(1);
  const [brush, setBrush] = useState(18);
  const [feather, setFeather] = useState(defaultMaskFeather);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(clip.duration);
  const [prompt, setPrompt] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [trackedOutline, setTrackedOutline] = useState(null);
  const [progress, setProgress] = useState(null);
  const [notice, setNotice] = useState(null);
  const [retry, setRetry] = useState(null);
  const busy = Boolean(progress);
  const still = clip.kind === 'image';
  const last = still ? 0 : Math.max(0, Math.floor((clip.duration - 1e-7) * fps) / fps);
  const position = Math.max(0, Math.min(last, snap(time - clip.start)));
  const shownPrompt = prompt?.at === position ? prompt : null;
  const validPrompt = prompt?.points.some((point) => point.label === 1);
  const seedInRange = validPrompt && prompt.at + 1e-7 >= from && prompt.at < to - 1e-7;
  const outlineReader = useMemo(() => result ? makeMaskReader(result.asset) : null, [result]);
  const selectionOutline = useMemo(() => preview?.present && maskOutline(preview.field, preview.size, preview.size), [preview]);

  useEffect(() => stop, []);
  useEffect(() => {
    let active = true;
    setTrackedOutline(null);
    if (outlineReader) {
      outlineReader(clip.offset + position).then((outline) => {
        if (active) setTrackedOutline(outline);
      }).catch(() => { if (active) setNotice('A követett maszk előnézete nem olvasható.'); });
    }
    return () => { active = false; };
  }, [outlineReader, clip.offset, position]);

  function stop() {
    pending.current = null;
    worker.current?.terminate();
    worker.current = null;
  }

  function cancel() {
    stop();
    setProgress(null);
    setNotice('A maszkolás megszakítva.');
  }

  async function run(kind, selection, model = modelId) {
    if (pending.current || !selection?.points.some(({ label }) => label === 1)) return;
    if (kind === 'track' && (selection.at + 1e-7 < from || selection.at >= to - 1e-7)) {
      setRetry(null);
      setNotice('A kijelölési képkockának a követési tartományba kell esnie.');
      return;
    }
    const request = {};
    pending.current = request;
    setProgress({ phase: 'prepare' });
    setNotice(null);
    setRetry(null);
    const fail = (error) => {
      if (pending.current !== request) return;
      pending.current = null;
      setProgress(null);
      setNotice(errors[error] ?? error);
    };
    try {
      file.current ??= readLayerFile(clip.file).catch((issue) => { file.current = null; throw issue; });
      const blob = await file.current;
      if (pending.current !== request) return;
      worker.current ??= new Worker(new URL('./video-mask.worker.js', import.meta.url), { type: 'module' });
      const activeWorker = worker.current;
      const range = { first: clip.offset + from, rate: fps, count: Math.max(1, Math.ceil((to - from) * fps - 1e-7)) };
      activeWorker.onmessage = ({ data }) => {
        if (data?.channel !== 'videonodes-mask' || pending.current !== request) return;
        if (data.progress) { setProgress(data.progress); return; }
        if (data.error) {
          fail(data.error);
          if (data.error === 'mask-download-error' || data.error === 'mask-runtime-error') {
            stop();
            setRetry({ kind, selection, model });
          }
          return;
        }
        pending.current = null;
        setProgress(null);
        if (kind === 'preview') {
          setPreview(data.value);
          if (!data.value.present) setNotice(errors['mask-empty']);
        } else setResult({ asset: data.value, start: from, duration: to - from });
      };
      activeWorker.onerror = () => {
        fail('mask-runtime-error');
        stop();
      };
      activeWorker.postMessage({ channel: 'videonodes-mask', operation: kind, modelId: model, fileId: clip.file.id, kind: clip.kind, blob, range, blockFrames: maskBlockFrames,
        seedTime: clip.offset + selection.at, points: selection.points, strokes: selection.strokes });
    } catch (issue) {
      fail(issue.uiMessage ?? 'mask-runtime-error');
    }
  }

  function editPrompt(next, remember = true) {
    if (remember) history.current = [...history.current.slice(-47), prompt];
    setPrompt(next);
    setPreview(null);
    setResult(null);
    setNotice(null);
    setRetry(null);
    if (next?.points.some(({ label }) => label === 1)) void run('preview', next);
  }

  function addPoint(point) {
    const current = shownPrompt ?? { at: position, points: [], strokes: [] };
    if (!point.label && !current.points.some(({ label }) => label === 1)) {
      setNotice('A kijelölést az objektumhoz adott ponttal kezdd.');
      return;
    }
    editPrompt({ ...current, points: [...current.points, point] });
  }

  function addStroke(stroke) {
    const current = shownPrompt ?? { at: position, points: [], strokes: [] };
    if (!current.points.some(({ label }) => label === 1) && !stroke.label) {
      setNotice('A kijelölést az objektumhoz adott ponttal kezdd.');
      return;
    }
    const points = current.points.length ? current.points : [{ ...stroke.points[0], label: 1 }];
    editPrompt({ ...current, points, strokes: [...current.strokes, stroke] });
  }

  function undoPrompt() {
    if (history.current.length) editPrompt(history.current.pop(), false);
  }

  async function applyMask() {
    if (!result || pending.current) return;
    const request = {};
    pending.current = request;
    setProgress({ phase: 'save' });
    try {
      const mask = await saveVideoMask(result.asset);
      if (pending.current !== request) return;
      pending.current = null;
      if (onAdd(clip, { mask, start: result.start, duration: result.duration, feather })) return;
      setNotice('A forrásklip megváltozott. Nyisd meg újra a maszkolást.');
    } catch {
      if (pending.current !== request) return;
      pending.current = null;
      setNotice('A maszk mentése a böngésző tárhelyére sikertelen.');
    }
    setProgress(null);
  }

  if (!maskCanStart(capabilities)) return <p className="mask-tool-status" role="status">{t(still
    ? 'A kép maszkolásához FP16-képes WebGPU szükséges.' : errors['mask-gpu-unavailable'])}</p>;

  return <>
    <label className="mask-field">
      <span>{t(still ? 'Maszkolómodell' : 'Követőmodell')}</span>
      <Select value={modelId} disabled={busy} onChange={(event) => {
        const next = event.target.value;
        setModelId(next);
        setResult(null);
        setPreview(null);
        if (validPrompt) void run('preview', prompt, next);
      }}>
        {videoMaskModels.map(({ id, label, megabytes }) => <option key={id} value={id}>{label} · {megabytes} MB</option>)}
      </Select>
    </label>
    <div className="mask-mode-group" role="group" aria-label={t('Kijelölőeszköz')}>
      <ToolButton icon={Crosshair} aria-pressed={mode === 'point'} disabled={busy} onClick={() => setMode('point')}>{t('Pont')}</ToolButton>
      <ToolButton icon={Brush} aria-pressed={mode === 'brush'} disabled={busy} onClick={() => setMode('brush')}>{t('Ecset')}</ToolButton>
    </div>
    <div className="mask-mode-group" role="group" aria-label={t('Kijelölés módosítása')}>
      <ToolButton icon={Plus} aria-pressed={operation === 1} disabled={busy} onClick={() => setOperation(1)}>{t('Hozzáadás')}</ToolButton>
      <ToolButton icon={Minus} aria-pressed={operation === 0} disabled={busy} onClick={() => setOperation(0)}>{t('Kivonás')}</ToolButton>
    </div>
    {mode === 'brush' && <label className="mask-field"><span>{t('Ecsetméret')} <output>{brush}</output></span>
      <RangeInput min={3} max={60} value={brush} disabled={busy} aria-label={t('Ecsetméret')} onChange={(event) => setBrush(Number(event.target.value))} />
    </label>}
    <p className="mask-help">{t(still ? 'Jelöld ki az objektumot a forrásképen.' : 'Állj egy képkockára, és jelöld ki az objektumot a forrásvideón.')}</p>
    <div className="mask-mode-group">
      <ToolButton icon={Undo2} disabled={busy || !history.current.length} onClick={undoPrompt}>{t('Visszavonás')}</ToolButton>
      <ToolButton icon={Trash2} disabled={busy || !prompt} onClick={() => editPrompt(null)}>{t('Törlés')}</ToolButton>
    </div>
    {!still && <div className="mask-interval" role="group" aria-label={t('Követési tartomány a klipen belül')}>
      <label>{t('Kezdet')}<Seconds value={Number(from.toFixed(3))} min={0} max={Math.max(0, to - clipFrame)}
        label={t('Követés kezdete')} disabled={busy} onChange={(value) => {
          setFrom(Math.max(0, Math.min(snap(value), Math.floor((to - clipFrame + 1e-7) * fps) / fps)));
          setResult(null);
        }} /></label>
      <label>{t('Vége')}<Seconds value={Number(to.toFixed(3))} min={Math.min(clip.duration, from + clipFrame)} max={clip.duration}
        label={t('Követés vége')} disabled={busy} onChange={(value) => {
          setTo(Math.min(clip.duration, Math.max(from + clipFrame, snap(value))));
          setResult(null);
        }} /></label>
    </div>}
    <Feather value={feather} onChange={setFeather} />
    {validPrompt && !seedInRange && <p className="mask-tool-status">{t('A kijelölési képkockának a követési tartományba kell esnie.')}</p>}
    {notice && <p className="mask-tool-status" role="status">{t(notice)}</p>}
    {retry && <ToolButton icon={RotateCcw} onClick={() => void run(retry.kind, retry.selection, retry.model)}>{t('Maszkolás újrapróbálása')}</ToolButton>}
    {result && !busy && <p className="mask-help" role="status">{t(still
      ? 'A maszk elkészült.' : 'A maszk elkészült. A lejátszófejjel ellenőrizheted a kivágást.')}</p>}
    {progress && <MaskProgress progress={progress} onCancel={cancel} />}
    <button type="button" className="button mask-action" disabled={busy || !seedInRange}
      onClick={() => { setResult(null); void run('track', prompt); }}><ScanLine size={16} />{t(still ? 'Objektum maszkolása' : 'Objektum követése')}</button>
    <button type="button" className="button mask-action" disabled={busy || !result}
      onClick={() => void applyMask()}><Layers3 size={16} />{t('Kivágás új rétegre')}</button>
    {stage && createPortal(<MaskSourcePreview clip={clip} time={clip.offset + position}
      outline={result ? trackedOutline : shownPrompt && selectionOutline} points={shownPrompt?.points ?? noPoints}
      mode={mode} operation={operation} radius={brush / 1000} busy={busy} onPoint={addPoint} onStroke={addStroke} feather={feather} />, stage)}
  </>;
}

function MaskProgress({ progress, onCancel }) {
  const { phase, total, processed, loaded } = progress;
  const fraction = total > 0 ? Math.min(1, (processed ?? loaded ?? 0) / total) : null;
  const title = {
    prepare: 'Maszkolás előkészítése…', download: 'Modell letöltése…', compile: 'Modell előkészítése…',
    track: 'Objektum követése…', save: 'Maszk mentése…',
  }[phase];
  return <div className="mask-job">
    <span role="status">{t(title)}{fraction !== null && ` ${Math.round(fraction * 100)}%`}</span>
    <progress max={1} value={fraction ?? undefined} aria-label={t(title)} />
    {phase !== 'save' && <ToolButton icon={X} onClick={onCancel}>{t('Maszkolás megszakítása')}</ToolButton>}
  </div>;
}
