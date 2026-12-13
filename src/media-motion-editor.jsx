import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Film, Gauge, GripVertical, Images, Plus, Repeat2, Trash2, X } from 'lucide-react';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { Select } from './fields';
import { countLabel, formatNumber, t } from './i18n';
import { inspectLayerFile } from './layer-media';
import { mediaMotionEffects, mediaMotionFieldsFor, mediaMotionFrames, motionFocusFields, readMediaMotionOptions, spiralShadowFields } from './media-motion';
import { spiralStep } from './media-motion-spiral';
import { galleryEffects } from './media-motion-gallery';
import { paintMotionPanel } from './media-motion-paint';
import { makeMotionProxy, motionProxyMaxSide } from './media-motion-proxy';
import { PlaybackButtons, usePlayback, usePlaybackFocus } from './playback';
import { Preview } from './preview';
import { defaults, label, resolutions } from './project';
import { RangeInput } from './range-input';
import { makeTimeline } from './timeline';
import { useTimelineAudio } from './timeline-audio';
import './media-motion.css';

const dragType = 'application/x-videonodes-media-motion';
const timeLabel = (time) => formatNumber(time, { maximumFractionDigits: 2 });
const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function demoImages() {
  return [['#392c6e', '#e7a085'], ['#173b49', '#71cddc'], ['#54264e', '#ed7fa1'], ['#213b30', '#a8d882'], ['#57391e', '#ffc87d']].map(([base, accent], index) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 144, height: 118 });
    const ctx = canvas.getContext('2d');
    const fade = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    fade.addColorStop(0, base);
    fade.addColorStop(1, accent);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff53';
    ctx.beginPath();
    ctx.arc(40 + (index % 2) * 55, 39, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.moveTo(0, 112);
    ctx.lineTo(56, 50 + index * 6);
    ctx.lineTo(91, 83 - index * 3);
    ctx.lineTo(144, 58);
    ctx.lineTo(144, 118);
    ctx.lineTo(0, 118);
    ctx.fill();
    return canvas;
  });
}

function MotionSketch({ effect, running, images }) {
  const surface = useRef(null);
  useEffect(() => {
    const canvas = surface.current;
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d');
    const { hold, travel } = { hold: .36, travel: .57 };
    const options = { ...readMediaMotionOptions(effect, { hold, travel }), hold, travel };
    const intro = options.intro ? .68 : 0;
    const outro = options.mosaic ? .78 : 0;
    const step = effect === 'spiral' ? spiralStep(options) : hold + travel;
    const layers = images.map((image, index) => ({ id: index, kind: 'image', image, start: index * step, length: step, poster: 0 }));
    const composition = { layers, motion: { effect, options, step, intro, outro } };
    const duration = intro + step * layers.length + outro;
    let start, lastPaint = -Infinity;
    let frame;
    const paint = (time) => {
      ctx.fillStyle = '#10151e';
      ctx.fillRect(0, 0, width, height);
      for (const { clip, panel } of mediaMotionFrames(composition, time, canvas).reverse()) paintMotionPanel(ctx, clip.image, panel, width, height);
    };
    if (!running || prefersStill()) { paint(intro + step * 2 + hold / 2); return; }
    const tick = (now) => {
      start ??= now;
      if (now - lastPaint >= 50) {
        paint(((now - start) / 1000) % duration);
        lastPaint = now;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [effect, running, images]);
  return <canvas ref={surface} width={176} height={96} aria-hidden="true" />;
}

function MediaThumbnail({ clip, name }) {
  const host = useRef(null);
  const [visible, setVisible] = useState(false);
  const { kind, id, file, data, background, poster } = clip;
  const timeline = useMemo(() => {
    const duration = kind === 'video' ? file.duration : Math.max(4, poster + .1);
    const sample = { id, kind, file, data, background, start: 0, offset: 0, duration, end: duration };
    return makeTimeline([{ composition: { layers: [sample], duration, transitions: new Map() } }], defaults.render);
  }, [id, file, kind, data, background, poster]);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  return <span ref={host} className="motion-item-preview">
    {visible ? <Preview timeline={timeline} settings={defaults.render} time={kind === 'video' ? Math.min(.25, file.duration / 2) : poster}
      label={name} size={180} transparent snapshot /> : <Film size={19} aria-hidden="true" />}
  </span>;
}

function MotionMonitor({ timeline, settings, hasMedia, effect, files, controls, onPlayback }) {
  const [loopChoice, setLoopChoice] = useState(null);
  const loop = loopChoice?.effect === effect ? loopChoice.value : effect === 'spiral';
  const [proxies, setProxies] = useState(null);
  const [useProxies, setUseProxies] = useState(false);
  const [proxyStatus, setProxyStatus] = useState(null);
  const proxyJob = useRef(null);
  const playback = usePlayback(timeline.duration, loop, false);
  const { time, playing, setPlaying, seek } = playback;
  const audio = useTimelineAudio(timeline.audio, time, playing);
  const claimPlayback = usePlaybackFocus(pause);
  const { width, height } = resolutions[settings.resolution];
  const building = Boolean(proxyStatus?.current);
  const proxyCount = proxies ? files.filter(file => proxies.has(file.id)).length : 0;

  useImperativeHandle(controls, () => ({ jump }));
  useEffect(() => () => { proxyJob.current?.abort(); proxyJob.current = null; }, []);
  useEffect(() => {
    if (!playing) return;
    onPlayback(true);
    return () => onPlayback(false);
  }, [playing, onPlayback]);

  function pause() { setPlaying(false); audio.pause(); }
  function jump(at) { pause(); seek(at); }
  function play(restart = false) {
    if (!timeline.duration || building) return;
    if (playing && !restart) { pause(); return; }
    claimPlayback();
    audio.sync(restart || time >= timeline.duration ? 0 : time, true, true);
    if (restart) playback.restart();
    else playback.toggle();
  }

  async function toggleProxies() {
    if (proxyJob.current) { proxyJob.current.abort(); return; }
    if (useProxies || proxyCount === files.length) { setUseProxies(!useProxies); return; }
    pause();
    const job = new AbortController();
    proxyJob.current = job;
    const converted = new Map(files.flatMap(file => proxies?.has(file.id) ? [[file.id, proxies.get(file.id)]] : []));
    const remaining = files.filter(file => !converted.has(file.id));
    setProxyStatus({ current: 1, total: remaining.length });
    try {
      for (const [index, file] of remaining.entries()) {
        if (job.signal.aborted) break;
        setProxyStatus({ current: index + 1, total: remaining.length });
        const proxy = await makeMotionProxy(file, job.signal).catch(() => null);
        if (proxy) converted.set(file.id, proxy);
      }
    } finally {
      if (proxyJob.current === job) {
        proxyJob.current = null;
        if (converted.size) {
          setProxies(converted);
          setUseProxies(true);
          setProxyStatus(null);
        } else setProxyStatus(job.signal.aborted ? null : { empty: true });
      }
    }
  }

  return <section className="motion-monitor" aria-label={t('Élő előnézet')}>
    <div className="gradient-preview-bar"><strong>{t('Élő előnézet')}</strong><span>{width} × {height}</span></div>
    <div className={`motion-screen${effect === 'spiral' ? ' motion-shadow-backdrop' : ''}`}>
      {building ? <div className="empty-screen"><Gauge size={32} /></div>
        : hasMedia ? <Preview timeline={timeline} settings={settings} time={time} playing={playing} motionProxies={useProxies ? proxies : undefined}
        size={1120} transparent={effect === 'spiral'} label={t('Médiamozgás előnézete')} />
        : <div className="empty-screen"><Images size={32} />{t('Adj hozzá képet, videót vagy bekötött kártyát.')}</div>}
    </div>
    {(files.length > 0 || building) && <div className="motion-proxy-control">
      <button type="button" className="button" aria-pressed={useProxies} onClick={toggleProxies}>
        <Gauge size={15} />{t(building ? 'Előkészítés megszakítása' : 'Könnyített előnézet')}
      </button>
      {building ? <span role="status">{t('Előnézeti másolatok készítése · {0}/{1}', proxyStatus.current, proxyStatus.total)}</span>
        : proxyStatus?.empty ? <span role="status">{t('Nem készült könnyített előnézeti másolat.')}</span>
          : useProxies && <span role="status">{t('Előnézeti másolatok · {0}/{1}', proxyCount, files.length)}</span>}
    </div>}
    <div className="motion-transport">
      {hasMedia && <><PlaybackButtons playback={{ playing, toggle: () => play(), restart: () => play(true) }} />
        <button type="button" className="icon-button" aria-pressed={loop} aria-label={t('Ismétlés')}
          onClick={() => setLoopChoice({ effect, value: !loop })}><Repeat2 size={16} /></button></>}
      <RangeInput min={0} max={timeline.duration || 1} step="any" value={time} disabled={!hasMedia} aria-label={t('Lejátszási pozíció')}
        onChange={event => jump(Number(event.target.value))} />
      <span>{timeLabel(time)} / {timeLabel(timeline.duration)} {t('mp')}</span>
    </div>
    <div ref={audio.element} hidden />
    {audio.error && <p className="motion-error" role="alert">{t(audio.error)}</p>}
  </section>;
}

export default function MediaMotionEditor({ data, composition, settings, onChange, onDisconnect, onClose, onPlayback }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const dropDepth = useRef(0);
  const latest = useRef(data);
  latest.current = data;
  const dragging = useRef(null);
  const uploading = useRef(false);
  const title = useId();
  const editorSize = useEditorSize();
  const options = composition.motion.options;
  const layers = composition.layers;
  const controls = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState([]);
  const [filesOver, setFilesOver] = useState(false);
  const [over, setOver] = useState(null);
  const [sketch, setSketch] = useState(null);
  const timeline = useMemo(() => makeTimeline([{ composition }], settings), [composition, settings]);
  const proxyFiles = useMemo(() => [...new Map(composition.layers.flatMap(({ file }) =>
    file?.kind === 'video' && (!file.info?.width || Math.max(file.info.width, file.info.height) > motionProxyMaxSide)
      ? [[file.id, file]] : [])).values()], [composition]);
  const images = useMemo(demoImages, []);

  useEffect(() => { dialog.current.showModal(); }, []);

  async function addFiles(files) {
    if (!files.length || uploading.current) return;
    uploading.current = true;
    setBusy(true);
    setError([]);
    const clips = [];
    const issues = [];
    for (const file of files) {
      try {
        const asset = await inspectLayerFile(file, ['image', 'video']);
        clips.push({ id: asset.id, file: asset, start: 0, offset: 0, duration: null });
      } catch (issue) { issues.push(`${file.name} · ${t(issue.uiMessage ?? issue.message)}`); }
    }
    if (clips.length) onChange('clips', [...latest.current.clips, ...clips]);
    setError(issues);
    setBusy(false);
    uploading.current = false;
  }

  function move(from, to) {
    if (from === to || from < 0 || to < 0 || to >= layers.length) return;
    const order = layers.map(({ id }) => id);
    const [item] = order.splice(from, 1);
    order.splice(to, 0, item);
    onChange('order', order);
  }

  function remove(clip) {
    if (clip.port) onDisconnect(clip);
    else onChange('clips', data.clips.filter(({ id }) => id !== clip.id));
    if (data.order.includes(clip.id)) onChange('order', data.order.filter((id) => id !== clip.id));
  }

  function set(key, value) {
    const next = readMediaMotionOptions(data.effect, { ...options, [key]: value });
    onChange('tuning', { ...data.tuning, [data.effect]: next });
  }

  return createPortal(<dialog className="gradient-dialog media-motion-dialog" ref={dialog} aria-labelledby={title} onClose={onClose}
    data-editor-expanded={editorSize.expanded} onKeyDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}
    onDragEnter={(event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      dropDepth.current++;
      setFilesOver(true);
    }} onDragLeave={(event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      dropDepth.current = Math.max(0, dropDepth.current - 1);
      if (!dropDepth.current) setFilesOver(false);
    }} onDragOver={(event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
    }} onDrop={(event) => {
      if (!event.dataTransfer.files.length) return;
      event.preventDefault();
      event.stopPropagation();
      dropDepth.current = 0;
      setFilesOver(false);
      void addFiles([...event.dataTransfer.files]);
    }}>
    <header className="gradient-header"><Images size={19} /><EditorHeading id={title}>{t('Képek és videók mozgatása')}</EditorHeading>
      <EditorSizeButton size={editorSize} />
      <button type="button" className="icon-button" aria-label={t('Szerkesztő bezárása')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="motion-workspace" data-files-over={filesOver || undefined}>
      <input ref={input} hidden type="file" multiple accept="image/*,video/*,.mkv,.avi,.mpg,.mpeg,.ogv,.mov,.webm" onChange={(event) => {
        const files = Array.from(event.target.files);
        event.target.value = '';
        void addFiles(files);
      }} />
      <aside className="motion-bin" aria-label={t('Médiák sorrendje')}>
        <div className="motion-bin-head"><h3>{t('Médiák sorrendje')}</h3>
          <button type="button" className="button" disabled={busy} onClick={() => input.current.click()}><Plus size={16} />{t('Képek és videók hozzáadása')}</button></div>
        <p className="motion-hint">{t('Húzd ide a fájlokat, a bélyegképeket pedig húzással rendezheted.')}</p>
        {busy && <p className="motion-hint" role="status">{t('Média előkészítése…')}</p>}
        {error.length > 0 && <p className="motion-error" role="alert">{error.join('\n')}</p>}
        <ol className="motion-items">
          {layers.map((clip, index) => {
            const name = clip.file?.name ?? clip.background?.image?.name ?? clip.data?.text?.split('\n').find((line) => line.trim()) ?? t(label[clip.kind]);
            return <li key={clip.id} className="motion-item" data-drag-target={over === index || undefined} draggable
              onDragStart={(event) => {
                dragging.current = index;
                event.dataTransfer.setData(dragType, clip.id);
                event.dataTransfer.effectAllowed = 'move';
              }} onDragOver={(event) => {
                if (!event.dataTransfer.types.includes(dragType)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setOver(index);
              }} onDrop={(event) => {
                if (!event.dataTransfer.types.includes(dragType) || dragging.current == null) return;
                event.preventDefault();
                event.stopPropagation();
                move(dragging.current, index);
                setOver(null);
              }} onDragEnd={() => { dragging.current = null; setOver(null); }}>
              <button type="button" className="motion-item-seek" onClick={() => controls.current.jump(clip.start)}
                onKeyDown={(event) => {
                  if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
                  event.preventDefault();
                  move(index, index + (event.key === 'ArrowUp' ? -1 : 1));
                }}>
                <MediaThumbnail clip={clip} name={name} />
                <span className="motion-item-title"><small>{String(index + 1).padStart(2, '0')}</small><strong title={name}>{name}</strong><GripVertical size={13} /></span>
              </button>
              <div className="motion-item-actions">
                <button type="button" className="icon-button" disabled={index === 0} title={t('Feljebb')} aria-label={t('Feljebb')} onClick={() => move(index, index - 1)}><ArrowUp size={13} /></button>
                <button type="button" className="icon-button" disabled={index === layers.length - 1} title={t('Lejjebb')} aria-label={t('Lejjebb')} onClick={() => move(index, index + 1)}><ArrowDown size={13} /></button>
                <button type="button" className="icon-button" title={t('Eltávolítás')} aria-label={t('Eltávolítás')} onClick={() => remove(clip)}><Trash2 size={13} /></button>
              </div>
            </li>;
          })}
        </ol>
      </aside>
      <MotionMonitor timeline={timeline} settings={settings} hasMedia={layers.length > 0} effect={data.effect} files={proxyFiles}
        controls={controls} onPlayback={onPlayback} />
      <aside className="motion-tuning" aria-label={t('Mozgássablonok')}>
        <h3>{t('Mozgássablonok')}</h3>
        <div className="motion-sketches">
          {Object.entries(mediaMotionEffects).map(([key, { label }]) => <button key={key} type="button" data-effect={key} className="motion-sketch"
            aria-pressed={key === data.effect} onMouseEnter={() => setSketch(key)} onMouseLeave={() => setSketch(null)}
            onFocus={() => setSketch(key)} onBlur={() => setSketch(null)}
            onClick={() => { controls.current.jump(0); onChange('effect', key); }}>
            <MotionSketch effect={key} running={(sketch ?? data.effect) === key} images={images} /><strong>{t(label)}</strong>
          </button>)}
        </div>
        <h3>{t('Mozgás beállításai')}</h3>
        <div className="motion-fields">
          {Object.entries(mediaMotionFieldsFor(data.effect)).map(([key, { label, min, max, step, unit }]) => <label className="background-slider" key={key}>
            <span>{t(label)}<span>{timeLabel(options[key])}{unit && (unit === 'mp' ? ` ${t(unit)}` : unit)}</span></span>
            <RangeInput min={min} max={max} step={step} value={options[key]} aria-label={t(label)}
              disabled={!options.hold && (key === 'flatten' || key === 'focusZoom')} onChange={(event) => set(key, Number(event.target.value))} />
          </label>)}
          <label className="field">{t('Mozgás iránya')}<Select value={options.direction} onChange={(event) => set('direction', event.target.value)}>
            <option value="left">{t(data.effect === 'spiral' ? 'Felülről lefelé' : galleryEffects[data.effect] ? 'Alapirány' : 'Jobbról balra')}</option>
            <option value="right">{t(data.effect === 'spiral' ? 'Alulról felfelé' : galleryEffects[data.effect] ? 'Fordított irány' : 'Balról jobbra')}</option>
          </Select></label>
          <label className="field">{t('Kártyák képaránya')}<Select value={options.shape} onChange={(event) => set('shape', event.target.value)}>
            <option value="template">{t('Sablon szerint')}</option><option value="wide">16:9</option><option value="portrait">3:4</option><option value="square">1:1</option>
          </Select></label>
          <label className="field">{t('Kép illesztése')}<Select value={options.fit} onChange={(event) => set('fit', event.target.value)}>
            <option value="auto">{t('Forrás szerint')}</option><option value="cover">{t('Kitöltés')}</option><option value="contain">{t('Teljes kép')}</option>
          </Select></label>
          <label className="pattern-toggle"><input type="checkbox" checked={options.loopVideos} onChange={(event) => set('loopVideos', event.target.checked)} />{t('Videók folyamatos lejátszása és ismétlése')}</label>
          <fieldset className="motion-shadow-fields">
            <legend>{t('Mélységélesség')}</legend>
            <label className="pattern-toggle"><input type="checkbox" checked={options.depthFocus}
              onChange={event => set('depthFocus', event.target.checked)} />{t('Távoli lapok életlenítése')}</label>
            {Object.entries(motionFocusFields).map(([key, { label, min, max, step }]) => <label className="background-slider" key={key}>
              <span>{t(label)}<span>{timeLabel(options[key])}%</span></span>
              <RangeInput min={min} max={max} step={step} value={options[key]} aria-label={t(label)} disabled={!options.depthFocus}
                onChange={event => set(key, Number(event.target.value))} />
            </label>)}
          </fieldset>
          {data.effect === 'spiral' && <fieldset className="motion-shadow-fields">
            <legend>{t('Háttérre vetett árnyék')}</legend>
            <label className="pattern-toggle"><input type="checkbox" checked={options.castShadow}
              onChange={event => set('castShadow', event.target.checked)} />{t('Árnyék vetése')}</label>
            {Object.entries(spiralShadowFields).map(([key, { label, min, max, step, unit }]) => <label className="background-slider" key={key}>
              <span>{t(label)}<span>{timeLabel(options[key])}{unit}</span></span>
              <RangeInput min={min} max={max} step={step} value={options[key]} aria-label={t(label)} disabled={!options.castShadow}
                onChange={event => set(key, Number(event.target.value))} />
            </label>)}
          </fieldset>}
          {data.effect === 'editorial' && <>
            <label className="pattern-toggle"><input type="checkbox" checked={options.intro} onChange={(event) => set('intro', event.target.checked)} />{t('Nyitó legyező')}</label>
            <label className="pattern-toggle"><input type="checkbox" checked={options.mosaic} onChange={(event) => set('mosaic', event.target.checked)} />{t('Záró mozaik')}</label>
          </>}
        </div>
      </aside>
    </div>
    <footer className="gradient-footer"><span>{countLabel(layers.length, '{0} klip', '{0} klip (többes)')} · {t('{0} mp teljes hossz', timeLabel(timeline.duration))}</span>
      <button type="button" className="button primary" onClick={() => dialog.current.close()}>{t('Kész')}</button></footer>
  </dialog>, document.body);
}
