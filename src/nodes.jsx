import { countLabel, formatNumber, locale, t } from './i18n';
import { createContext, Fragment, lazy, Suspense, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BaseEdge, EdgeLabelRenderer, getBezierPath, Handle, NodeResizeControl, Position, useUpdateNodeInternals } from '@xyflow/react';
import { AudioLines, AudioWaveform as SfxIcon, FileCode2, Box, Clapperboard, Cog, Download, Eye, FastForward, Image, Images, Layers3, Library, Maximize, Music2, Pause, Play, Plus, Repeat2, Rotate3d, RotateCcw, Settings2, Shuffle, Sigma, Sparkles, Spline, Trash2, Type, X } from 'lucide-react';
import { audioPort, backgroundFromSource, backgroundImagePort, backgroundPort, cardMaxWidth, cardWidths, defaults, editorComposition, editorSignalEdges, effectSourceComposition, formats, isCompositionCard, isText3DCard, label, layerConnections, linkedBackground, manimInputs, linkedTextures, minCardWidths, outgoingRender, qualities, readTextSettings, renderSignature, sameRenderSignature, renderSignalEdges, renderSources, resolutions, scenePort, sourceSettings, transitionPort, upstream } from './project';
import { audioSeconds } from './audio';
import { BackgroundFields } from './background-node';
import { BackgroundLibraryDialog } from './background-library-dialog';
import { applyBackgroundEntry } from './background-library';
import { Color, Seconds, Select } from './fields';
import { FontPicker } from './font-picker';
import { loadCaptionFonts } from './caption-fonts';
import { Preview } from './preview';
import { makeTimeline } from './timeline';
import { maxTransitionSeconds, transitionEffects } from './transitions';
import { maxCaptionLength, rebaseCaptionAlignments, rebaseCaptionLines, rebaseTextRuns } from './caption-format';
import { CaptionLineFields } from './caption-line-fields';
import { captionDuration, captionEffects, captionPhases, captionPosterTime, captionTiming, hasSequentialCaptionLines, maxPhaseSeconds, phaseFor, phasePatch } from './caption-motion';
import { orthogonalEdge } from './graph-layout';
import { RangeInput } from './range-input';
import { SignalSpark } from './signal-spark';
import { usePlaybackFocus } from './playback';
import { useTimelineAudio } from './timeline-audio';
import { cardCapabilityIssue } from './browser-capabilities';
import { CapabilityWarning } from './system-diagnostics';
import { selectedAiImage } from './ai-image-settings';
import { layerPort } from './layer-composition';
import { mediaMotionEffects } from './media-motion';
import { defaultText3DTextureInput, maxText3DLength, snapshotText3D, surfaces3D, text3DMaterialPort, text3DTextureInputs } from './text3d-settings';
import { text3DDuration } from './text3d-motion.js';
import { fontName } from './caption-fonts';

import { HtmlActions } from './html-editor';
import { htmlPorts } from './html-settings';
import { maxRibbonTextLength, ribbonPreset, ribbonPresets, ribbonTextDuration } from './ribbon-text-settings';
import { textureImagePort } from './texture-settings';
import { layerEffectInput, layerEffects } from './layer-effect-settings';
import { audioVisualInput, audioVisuals } from './audio-visual-settings';
import { maxManimPorts, withManimBlock, withManimTimeline } from './manim-settings';
import { withThreeBlock, withThreeSound, withThreeTimeline } from './three-settings';
import { maxSoundPorts } from './three-sounds';
import { readLayerFile } from './layer-media';
import { withSfxSound, withSfxTimeline } from './sfx-settings';
import './manim.css';
import './three.css';
import './sfx.css';

const TransitionDialog = lazy(() => import('./transition-dialog'));
const CaptionEditor = lazy(() => import('./caption-editor'));
const Text3DEditor = lazy(() => import('./text3d-editor'));
const Text3DPreview = lazy(() => import('./text3d-preview'));
const RibbonTextEditor = lazy(() => import('./ribbon-text-editor'));
const TimelinePreviewDialog = lazy(() => import('./timeline-preview-dialog'));
const VideoEditor = lazy(() => import('./video-editor'));
const AudioEditor = lazy(() => import('./audio-editor'));
const CardTemplateDialog = lazy(() => import('./card-template-dialog'));
const TextLibraryDialog = lazy(() => import('./text-library-dialog').then(({ TextLibraryDialog }) => ({ default: TextLibraryDialog })));
const AiImageEditor = lazy(() => import('./ai-image-editor').then(({ AiImageEditor }) => ({ default: AiImageEditor })));
const TextureEditor = lazy(() => import('./texture-editor'));
const TextureLibraryDialog = lazy(() => import('./texture-library'));
const LayerEditor = lazy(() => import('./layer-editor'));
const LayerEffectDialog = lazy(() => import('./layer-effect-dialog'));
const AudioVisualDialog = lazy(() => import('./audio-visual-dialog'));
const ManimEditor = lazy(() => import('./manim-editor'));
const ManimLibraryDialog = lazy(() => import('./manim-library-dialog'));
const ThreeEditor = lazy(() => import('./three-editor'));
const ThreeLibraryDialog = lazy(() => import('./three-library-dialog'));
const SfxEditor = lazy(() => import('./sfx-editor'));
const SfxLibraryDialog = lazy(() => import('./sfx-library-dialog'));
const VisualSample = lazy(() => import('./audio-visual-dialog').then(({ VisualSample }) => ({ default: VisualSample })));
const MediaMotionEditor = lazy(() => import('./media-motion-editor'));

export const GraphContext = createContext(null);
export const typeIcons = { html: FileCode2, text: Type, text3d: Box, ribbonText: Spline, background: Image, aiImage: Sparkles, texture: Layers3, layerEditor: Layers3, layerEffect: Sparkles, audioVisual: AudioLines, manim: Sigma, threejs: Rotate3d, sfx: SfxIcon, mediaMotion: Images, transition: Shuffle, audio: Music2, render: Cog, video: Clapperboard };
export const descriptions = { html: 'Önálló, animált weboldal', text: 'Címek és animációk', text3d: 'Térbeli feliratok és animációk', ribbonText: 'Térbeli vonalak és nyílszalagok', background: 'Kép és színátmenet', aiImage: 'AI-képek és referenciaképek', texture: 'PBR-anyagok képekből', layerEditor: 'Szerkeszthető média- és kártyarétegek', layerEffect: 'Üveg, fénytörés és képtorzítás', audioVisual: 'Equalizer és hangreaktív látvány', manim: 'Animált függvények és képletek', threejs: '3D jelenetek és reklámanimációk', sfx: 'Hangeffektek, zene és beszéd idősávon', mediaMotion: 'Médiaanimációk sablonokból', transition: 'Jelenetváltási effektek', audio: 'Hangfájl feltöltése', render: 'MP4 és WebM videó', video: 'Előnézet és lejátszás' };

export function NodeIcon({ type }) {
  const Icon = typeIcons[type];
  return <span className={`node-icon ${type}`}><Icon size={16} strokeWidth={2} /></span>;
}

function ChromeIcon({ type }) {
  return <span className={`chrome-icon chrome-${isCompositionCard(type) || type === 'html' ? 'video' : isText3DCard(type) || type === 'texture' ? 'text' : type === 'sfx' ? 'audio' : type}`} aria-hidden="true"><span /><span /><span /></span>;
}

function Card({ id, type, selected, children, input, output, ports, videoFormat, renderAudio, onOpenLibrary }) {
  const { deleteNode, resizeNode, nodes, edges, capabilities, applyCardTemplate } = useContext(GraphContext);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const incoming = new Set(edges.filter((edge) => edge.target === id).map((edge) => edge.targetHandle ?? null));
  const outgoing = edges.some((edge) => edge.source === id);
  const captionType = type === 'text' || isText3DCard(type);
  const inputHandle = captionType ? backgroundPort : type === 'background' ? backgroundImagePort : type === 'texture' ? textureImagePort : null;
  const inputName = captionType ? t("Háttér") : input;
  const inputPort = (handle, name, position = Position.Left, style = handle === backgroundPort || handle === backgroundImagePort ? 'port-background' : '') =>
    <span className={`port ${position === Position.Left ? 'port-in' : 'port-out'} ${type === 'video' ? 'blue' : style}`}>
    <Handle type="target" id={handle} position={position} title={name} className={incoming.has(handle) ? 'is-wired' : ''} />{name}
  </span>;
  const outputStyle = { render: 'blue', layerEditor: 'blue', layerEffect: 'blue', audioVisual: 'blue', manim: 'blue', threejs: 'blue', mediaMotion: 'blue', background: 'port-background', aiImage: 'port-background', texture: 'port-transition', transition: 'port-transition', audio: 'port-audio', sfx: 'port-audio' }[type] ?? '';
  const outputPort = output && <span className={`port port-out ${outputStyle}`}>{output}<Handle type="source" position={Position.Right} title={output} className={outgoing ? 'is-wired' : ''} /></span>;
  const minWidth = minCardWidths[type];
  const maxWidth = cardMaxWidth(type);
  const hasMaximum = Number.isFinite(maxWidth);
  const node = nodes.find((node) => node.id === id);
  const width = node?.width ?? cardWidths[type];
  const compatibility = cardCapabilityIssue(type, node?.data, capabilities, { videoFormat, renderAudio });
  return <article className={`node-card node-${type}${selected ? ' is-selected' : ''}`} aria-label={t(label[type])}>
    <header className="node-header"><ChromeIcon type={type} /><strong>{t(label[type])}</strong>
      <button type="button" className="icon-button node-close nodrag" title={t('Kártyasablonok')}
        aria-label={t('Kártyasablonok')} aria-haspopup="dialog"
        onClick={onOpenLibrary ?? (() => setTemplatesOpen(true))}><Library size={15} /></button>
      <button type="button" className="icon-button node-close nodrag" title={t("{0} törlése", t(label[type]))} aria-label={t("{0} törlése", t(label[type]))} onClick={() => deleteNode(id)}><X size={15} /></button>
    </header>
    {templatesOpen && node && (type === 'background'
      ? <BackgroundLibraryDialog background={node.data} settings={outgoingRender(id, nodes, edges)?.data ?? defaults.render} operation="extensions"
        onApply={(entry) => applyCardTemplate(id, applyBackgroundEntry(node.data, entry), width)} onClose={() => setTemplatesOpen(false)} />
      : <Suspense fallback={null}>{type === 'texture'
        ? <TextureLibraryDialog node={node} onApply={(data, width) => applyCardTemplate(id, data, width)}
          onClose={() => setTemplatesOpen(false)} />
        : <CardTemplateDialog node={node} icon={typeIcons[type]}
          prepareSave={type === 'text3d' ? () => snapshotText3D(node.data, linkedTextures(id, node.data, nodes, edges)) : undefined}
          onApply={(data, width) => applyCardTemplate(id, data, width)} onClose={() => setTemplatesOpen(false)} />}</Suspense>)}
    {ports ? ports(inputPort, outputPort) : <div className="port-row">
      {inputName ? inputPort(inputHandle, inputName) : <span />}
      {outputPort}
    </div>}
    <div className="node-body nodrag nowheel"><CapabilityWarning issue={compatibility} />{children}</div>
    <NodeResizeControl className="card-resize nodrag" position="bottom-right" resizeDirection="horizontal" minWidth={minWidth} maxWidth={hasMaximum ? maxWidth : undefined} autoScale={false}>
      <button type="button" className="resize-grip" aria-label={type === 'video' ? t("Videókártya méretezése") : t("{0} kártya méretezése", t(label[type]))}
        title={t("Húzd a kártya méretezéséhez, vagy használd a nyílbillentyűket")} onKeyDown={(event) => {
          const step = { ArrowLeft: -24, ArrowDown: -24, ArrowRight: 24, ArrowUp: 24 }[event.key];
          if (!step && event.key !== 'Home' && (event.key !== 'End' || !hasMaximum)) return;
          event.preventDefault();
          event.stopPropagation();
          resizeNode(id, step ? width + step : event.key === 'Home' ? minWidth : maxWidth);
        }} />
    </NodeResizeControl>
  </article>;
}

function TextNode({ id, data, selected, width }) {
  const { updateNode, nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, applyCardTemplate } = useContext(GraphContext);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [extensionsOpen, setExtensionsOpen] = useState(false);
  const editorOpen = editorNodeId === id;
  const set = (key, value) => updateNode(id, key, value);
  const showingPreview = previewOpen || editorOpen || extensionsOpen;
  const linkedRender = showingPreview ? outgoingRender(id, nodes, edges) : undefined;
  const background = showingPreview ? linkedBackground(id, nodes, edges) ?? linkedBackground(linkedRender?.id, nodes, edges) : undefined;
  const settings = linkedRender?.data ?? defaults.render;
  const sequential = hasSequentialCaptionLines(data);
  const editPhase = (phase, patch) => {
    for (const [key, value] of Object.entries(phasePatch(data, phase, patch))) set(key, value);
  };

  function setText(text) {
    if (data.runs?.length) {
      const runs = rebaseTextRuns(data.text, text, data.runs);
      set('runs', runs.length ? runs : undefined);
    }
    if (data.alignments) {
      const alignments = rebaseCaptionAlignments(data.text, text, data.alignments);
      set('alignments', Object.keys(alignments).length ? alignments : undefined);
    }
    if (data.lineSpacing) set('lineSpacing', rebaseCaptionLines(data.text, text, data.lineSpacing));
    set('text', text);
  }

  const cardWidth = width ?? cardWidths.text;
  return <Card id={id} type="text" selected={selected} output={t("Szöveg")} onOpenLibrary={() => setExtensionsOpen(true)}>
    <label className="field">{t("Tartalom")}<textarea rows={2} maxLength={maxCaptionLength} value={data.text} placeholder={t("Írd be a szöveget…")} onChange={(event) => setText(event.target.value)} /></label>
    <div className="fields-two text-style-fields">
      <label className="field">{t("Betűtípus")}<FontPicker value={data.font} onChange={(font) => set('font', font)} /></label>
      <label className="field">{t("Szín")}<Color label={t("Szövegszín")} value={data.color} onChange={(value) => set('color', value)} /></label>
    </div>
    <div className="field-divider" />
    <div className="caption-phase-fields">
      {Object.entries(captionPhases).filter(([phase]) => !sequential || phase === 'entrance').map(([phase, { label }]) => {
        const { effect, seconds, totalSeconds } = phaseFor(data, phase);
        return <Fragment key={phase}><div className="caption-phase-field">
          <label className="field">{t(label)}<Select aria-label={t(label)} value={effect}
            onChange={(event) => editPhase(phase, { effect: event.target.value })}>
            {Object.entries(captionEffects(phase, data.extensions)).map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}
          </Select></label>
          <Seconds label={t("{0} időtartama", t(label))} value={seconds} max={maxPhaseSeconds} min={effect === 'none' ? 0 : 0.1}
            disabled={effect === 'none'} onChange={(next) => editPhase(phase, { seconds: next })} />
          {phase === 'middle' && <label className="field field-inline caption-phase-total">{t("Köztes teljes ideje")}<Seconds label={t("Köztes teljes ideje")} value={totalSeconds} min={seconds} max={maxPhaseSeconds} disabled={effect === 'none'}
              title={t("Az effekt ideje és az utána következő mozdulatlan szakasz együtt.")}
              onChange={(next) => editPhase(phase, { totalSeconds: next })} />
          </label>}
        </div>
          {phase === 'entrance' && <CaptionLineFields value={data.linePresentation} extensions={data.extensions} onChange={(value) => set('linePresentation', value)} />}
        </Fragment>;
      })}
    </div>
    {extensionsOpen && <Suspense fallback={null}><TextLibraryDialog operation="extensions" caption={data} width={cardWidth}
      settings={settings} onClose={() => setExtensionsOpen(false)}
      onApply={async (entry) => {
        const { applyTextExtension } = await import('./text-presets');
        applyCardTemplate(id, readTextSettings(applyTextExtension(entry.data, data)), cardWidth);
      }} /></Suspense>}
    <div className="node-dialog-actions">
      <button type="button" className="button" aria-haspopup="dialog" disabled={!data.text.trim()} onClick={() => setPreviewOpen(true)}>
        <Eye size={15} /> {t("Előnézet")}</button>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}><Settings2 size={15} /> {t("Szövegek szerkesztése")}</button>
    </div>
    {previewOpen && <TextPreviewDialog text={data} settings={settings} background={background} onClose={() => setPreviewOpen(false)} />}
    {editorOpen && <Suspense fallback={null}>
      <CaptionEditor text={data} width={cardWidth} settings={settings} background={background}
        onClose={() => closeNodeEditor(id)}
        onApply={(caption, nextWidth) => applyCardTemplate(id, readTextSettings(caption), nextWidth)} />
    </Suspense>}
  </Card>;
}

function Text3DNode({ id, data, selected, width }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, applyCardTemplate, updateNode } = useContext(GraphContext);
  const [previewOpen, setPreviewOpen] = useState(false);
  const editing = editorNodeId === id;
  const showing = editing || previewOpen;
  const renderer = showing ? outgoingRender(id, nodes, edges) : null;
  const background = showing ? linkedBackground(id, nodes, edges) ?? linkedBackground(renderer?.id, nodes, edges) : undefined;
  const inputs = text3DTextureInputs(data);
  const materials = linkedTextures(id, data, nodes, edges);
  const names = inputs.flatMap((input, index) => {
    const material = materials[index] ?? input.embeddedMaterial;
    return material && input.textureTarget !== 'none' ? [material.name] : [];
  });
  const updateInternals = useUpdateNodeInternals();
  useLayoutEffect(() => { updateInternals(id); }, [id, inputs.length, updateInternals]);
  function setText(text) {
    updateNode(id, 'runs', rebaseTextRuns(data.text, text, data.runs));
    updateNode(id, 'alignments', rebaseCaptionAlignments(data.text, text, data.alignments));
    updateNode(id, 'lineSpacing', rebaseCaptionLines(data.text, text, data.lineSpacing));
    updateNode(id, 'text', text);
  }
  return <Card id={id} type="text3d" selected={selected} output={t('3D szöveg')} ports={(input, output) => <>
    <div className="port-row">{input(backgroundPort, t('Háttér'))}{output}</div>
    {inputs.map((_, index) => <div className="port-row" key={text3DMaterialPort(index)}>
      {input(text3DMaterialPort(index), t('Anyag {0}', String(index + 1).padStart(2, '0')), Position.Left, 'port-transition')}
    </div>)}
    <PortAdder label={t('Anyagbemenet hozzáadása')} onClick={() =>
      updateNode(id, 'textureInputs', [...(data.textureInputs ?? []), defaultText3DTextureInput])} />
  </>}>
    <label className="field">{t('Szöveg')}<textarea rows={2} maxLength={maxText3DLength} value={data.text}
      onChange={(event) => setText(event.target.value.replace(/\r\n?/g, '\n'))} /></label>
    <div className="background-summary">
      <span title={names.join(' · ')}>{data.fontFile?.name ?? fontName(data.font)} · {names.join(' · ') || t(surfaces3D[data.shape.face].label)}</span>
      <span>{t('{0} mp', formatNumber(text3DDuration(data), { maximumFractionDigits: 2 }))}</span>
    </div>
    <div className="node-dialog-actions">
      <button className="button" type="button" aria-haspopup="dialog" disabled={!data.text.trim()} onClick={() => setPreviewOpen(true)}>
        <Eye size={15} />{t('Előnézet')}
      </button>
      <button className="button" type="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}>
        <Box size={15} />{t('3D szöveg szerkesztése')}
      </button>
    </div>
    {previewOpen && <Suspense fallback={null}><Text3DPreview id={id} data={sourceSettings({ id, type: 'text3d', data }, nodes, edges)} settings={renderer?.data ?? defaults.render}
      background={background} onClose={() => setPreviewOpen(false)} /></Suspense>}
    {editing && <Suspense fallback={null}><Text3DEditor id={id} data={data} width={width ?? cardWidths.text3d} settings={renderer?.data ?? defaults.render}
      background={background} linkedMaterials={materials} onApply={(state, nextWidth) => applyCardTemplate(id, state, nextWidth)} onClose={() => closeNodeEditor(id)} /></Suspense>}
  </Card>;
}

function RibbonTextNode({ id, data, selected, width }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, applyCardTemplate, updateNode } = useContext(GraphContext);
  const [previewOpen, setPreviewOpen] = useState(false);
  const editing = editorNodeId === id;
  const renderer = editing || previewOpen ? outgoingRender(id, nodes, edges) : null;
  const background = editing || previewOpen ? linkedBackground(id, nodes, edges) ?? linkedBackground(renderer?.id, nodes, edges) : undefined;
  const settings = renderer?.data ?? defaults.render;
  return <Card id={id} type="ribbonText" selected={selected} output={t('3D szöveg')}>
    <label className="field">{t('Szöveg')}<textarea rows={2} maxLength={maxRibbonTextLength} value={data.text}
      onChange={event => updateNode(id, 'text', event.target.value)} /></label>
    <label className="field">{t('Effekt')}
      <Select value={data.ribbons.effect} onChange={event => {
        const effect = event.target.value;
        updateNode(id, 'ribbons', ribbonPreset(ribbonPresets[effect], effect));
      }}>
        {Object.entries(ribbonPresets).map(([id, preset]) => <option value={id} key={id}>{t(preset.label)}</option>)}
      </Select>
    </label>
    <div className="background-summary"><span>{t(ribbonPresets[data.ribbons.effect].label)}</span>
      <span>{t('{0} mp', formatNumber(ribbonTextDuration(data), { maximumFractionDigits: 2 }))}</span></div>
    <div className="node-dialog-actions">
      <button className="button" type="button" aria-haspopup="dialog" disabled={!data.text.trim()} onClick={() => setPreviewOpen(true)}>
        <Eye size={15} />{t('Előnézet')}
      </button>
      <button className="button" type="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}>
        <Spline size={15} />{t('Szalagszöveg szerkesztése')}
      </button>
    </div>
    {previewOpen && <Suspense fallback={null}><RibbonTextEditor id={id} data={data} settings={settings} background={background}
      previewOnly onClose={() => setPreviewOpen(false)} /></Suspense>}
    {editing && <Suspense fallback={null}><RibbonTextEditor id={id} data={data} settings={settings} background={background}
      onApply={state => applyCardTemplate(id, state, width ?? cardWidths.ribbonText)} onClose={() => closeNodeEditor(id)} /></Suspense>}
  </Card>;
}

function BackgroundNode({ id, data, selected, width }) {
  const { nodes, edges, capabilities, updateNode, updateImage, applyCardTemplate, editorNodeId, setEditorNodeId, closeNodeEditor } = useContext(GraphContext);
  const updateInternals = useUpdateNodeInternals();
  const imageMode = data.mode === 'image';
  const source = imageMode ? upstream(id, nodes, edges, backgroundImagePort) : undefined;
  const linkedImage = source?.type === 'aiImage' ? selectedAiImage(source.data) : undefined;
  const underlay = source?.type === 'background' ? backgroundFromSource(source, nodes, edges) : undefined;
  const settings = outgoingRender(id, nodes, edges)?.data ?? defaults.render;
  useLayoutEffect(() => { updateInternals(id); }, [id, imageMode, updateInternals]);
  return <Card id={id} type="background" selected={selected} input={imageMode ? t('Kép / háttér') : undefined} output={t("Háttér")}>
    <BackgroundFields data={data} linkedImage={linkedImage} underlay={underlay} settings={settings} capabilities={capabilities} set={(key, value) => updateNode(id, key, value)} onImage={(image, options) => updateImage(id, image, options)}
      editing={editorNodeId === id} onEdit={() => setEditorNodeId(id)} onApply={(next) => {
      if (next !== data) applyCardTemplate(id, next, width ?? cardWidths.background);
    }} onClose={() => closeNodeEditor(id)} />
  </Card>;
}

function AiImageNode({ id, data, selected, width }) {
  const { editorNodeId, setEditorNodeId, closeNodeEditor, applyCardTemplate } = useContext(GraphContext);
  const image = selectedAiImage(data);
  return <Card id={id} type="aiImage" selected={selected} output={t('Kép')}>
    <div className="ai-image-node-thumbnail">
      {image ? <img src={image.src} alt={image.name} draggable={false} /> : <Sparkles size={26} aria-hidden="true" />}
    </div>
    <div className="ai-image-node-summary" title={image?.name}>{image?.name || t('Még nincs generált kép.')}</div>
    <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}>
      <Sparkles size={15} /> {t('Képek generálása')}
    </button>
    {editorNodeId === id && <Suspense fallback={null}><AiImageEditor cardId={id} data={data}
      onChange={(next) => applyCardTemplate(id, next, width ?? cardWidths.aiImage)} onClose={() => closeNodeEditor(id)} /></Suspense>}
  </Card>;
}

function TextureNode({ id, data, selected, width }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, applyCardTemplate } = useContext(GraphContext);
  const source = upstream(id, nodes, edges, textureImagePort);
  const linkedImage = source?.type === 'aiImage' ? selectedAiImage(source.data) : null;
  const image = data.image ?? linkedImage;
  const material = data.material;
  const preview = material?.maps.baseColor ?? image;
  return <Card id={id} type="texture" selected={selected} input={t('AI-kép')} output={t('Anyag')}>
    <div className="ai-image-node-thumbnail">
      {preview ? <img src={preview.src} alt="" draggable={false} /> : <Layers3 size={26} aria-hidden="true" />}
    </div>
    <div className="background-summary">
      <span>{material?.name || image?.name || t('Válassz forrásképet.')}</span>
      {material && <span>{material.resolution} × {material.resolution}</span>}
    </div>
    <button className="button" type="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}>
      <Layers3 size={15} />{t('Textúrák szerkesztése')}
    </button>
    {editorNodeId === id && <Suspense fallback={null}><TextureEditor id={id} data={data} linkedImage={linkedImage}
      width={width ?? cardWidths.texture} onApply={next => applyCardTemplate(id, next, width ?? cardWidths.texture)}
      onClose={() => closeNodeEditor(id)} /></Suspense>}
  </Card>;
}

function LayerEffectNode({ id, data, selected, width }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, updateNode, applyCardTemplate } = useContext(GraphContext);
  const [previewOpen, setPreviewOpen] = useState(false);
  const editing = editorNodeId === id;
  const source = upstream(id, nodes, edges, layerEffectInput);
  return <Card id={id} type="layerEffect" selected={selected} output={t('Effektezett kép')}
    ports={(input, output) => <div className="port-row">{input(layerEffectInput, t('Forrás'), Position.Left, 'blue')}{output}</div>}>
    <label className="field">{t('Rétegeffekt')}
      <Select aria-label={t('Rétegeffekt')} value={data.effect} onChange={(event) => updateNode(id, 'effect', event.target.value)}>
        {Object.entries(layerEffects).map(([key, { label }]) => <option key={key} value={key}>{t(label)}</option>)}
      </Select>
    </label>
    <div className="background-summary"><span>{source ? t(label[source.type]) : t('Beépített mintakép')}</span></div>
    <div className="node-dialog-actions">
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setPreviewOpen(true)}><Eye size={15} />{t('Előnézet')}</button>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}><Settings2 size={15} />{t('Rétegeffekt szerkesztése')}</button>
    </div>
    {(editing || previewOpen) && <Suspense fallback={null}><LayerEffectDialog data={data} editor={editing}
      composition={effectSourceComposition(id, nodes, edges)} settings={outgoingRender(id, nodes, edges)?.data ?? defaults.render}
      onApply={next => applyCardTemplate(id, next, width ?? cardWidths.layerEffect)}
      onClose={editing ? () => closeNodeEditor(id) : () => setPreviewOpen(false)} /></Suspense>}
  </Card>;
}

function AudioVisualNode({ id, data, selected, width }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, updateNode, applyCardTemplate } = useContext(GraphContext);
  const [previewOpen, setPreviewOpen] = useState(false);
  const editing = editorNodeId === id;
  const wiredSound = upstream(id, nodes, edges, audioVisualInput);
  // An Audio card, or the mix of a sound effects card.
  const visual = wiredSound ? sourceSettings({ id, type: 'audioVisual', data }, nodes, edges) : null;
  const source = visual?.file ? visual : null;
  return <Card id={id} type="audioVisual" selected={selected} output={t('Vizualizáció')}
    ports={(input, output) => <div className="port-row">{input(audioVisualInput, t('Hang'), Position.Left, 'port-audio')}{output}</div>}>
    <Suspense fallback={null}><VisualSample settings={data} width={264} height={148} className="audio-visual-thumb" /></Suspense>
    <label className="field">{t('Vizualizáció')}
      <Select aria-label={t('Vizualizáció')} value={data.effect} onChange={(event) => updateNode(id, 'effect', event.target.value)}>
        {Object.entries(audioVisuals).map(([key, { label }]) => <option key={key} value={key}>{t(label)}</option>)}
      </Select>
    </label>
    <div className="audio-node-info">
      <Music2 size={15} aria-hidden="true" />
      <span className="audio-file-name" title={source?.file.name}>
        {source?.file.name ?? t(!wiredSound ? 'A kimenethez köss be egy Hang kártyát'
          : wiredSound.type === 'sfx' ? 'Adj hangot a Hangeffektek kártyán' : 'Tölts fel hangot a Hang kártyán')}</span>
    </div>
    <div className="node-dialog-actions">
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setPreviewOpen(true)}><Eye size={15} />{t('Előnézet')}</button>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}><Settings2 size={15} />{t('Vizualizáló szerkesztése')}</button>
    </div>
    {(editing || previewOpen) && <Suspense fallback={null}><AudioVisualDialog data={data} editor={editing} source={source}
      settings={outgoingRender(id, nodes, edges)?.data ?? defaults.render}
      onApply={next => applyCardTemplate(id, next, width ?? cardWidths.audioVisual)}
      onClose={editing ? () => closeNodeEditor(id) : () => setPreviewOpen(false)} /></Suspense>}
  </Card>;
}

function ManimNode({ id, data, selected, width }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, applyCardTemplate, updateNode, addManimImage, disconnectManimInputs } = useContext(GraphContext);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const editing = editorNodeId === id;
  const scene = sourceSettings({ id, type: 'manim', data }, nodes, edges);
  const inputs = useMemo(() => manimInputs({ id, data }, nodes, edges), [scene]);
  const ports = data.ports ?? 1;
  const updateInternals = useUpdateNodeInternals();
  useLayoutEffect(() => updateInternals(id), [id, ports, updateInternals]);
  const cardWidth = width ?? cardWidths.manim;
  const apply = (next) => applyCardTemplate(id, next, cardWidth);
  return <Card id={id} type="manim" selected={selected} output={t('Animáció')} onOpenLibrary={() => setLibraryOpen(true)}
    ports={(input, output) => <>
      {Array.from({ length: ports }, (_, index) => <div className="port-row secondary-port" key={layerPort(index)}>
        {input(layerPort(index), t('Bemenet {0}', String(index + 1).padStart(2, '0')), Position.Left, 'port-background')}
        <small className="layer-port-kind">{inputs.find(({ port }) => port === layerPort(index))?.name ?? t('Háttér vagy AI-kép')}</small>
      </div>)}
      {ports < maxManimPorts && <PortAdder label={t('Rétegbemenet hozzáadása')} onClick={() => updateNode(id, 'ports', ports + 1)} />}
      <div className="port-row"><span />{output}</div>
    </>}>
    <div className="manim-thumb" aria-hidden="true">
      {scene.blocks.length ? scene.blocks.map((block) => <i key={block.id} data-input={Boolean(block.port)} style={{
        left: `${block.start / scene.duration * 100}%`, width: `${block.duration / scene.duration * 100}%`,
        top: 6 + block.track * (62 / scene.tracks) }} />) : <span>{t('Még nincs blokk')}</span>}
    </div>
    <div className="background-summary"><span>{t('{0} blokk · {1} mp', scene.blocks.length, formatNumber(scene.duration, { maximumFractionDigits: 1 }))}</span></div>
    <div className="node-dialog-actions">
      <button type="button" className="button" aria-haspopup="dialog" disabled={!scene.duration} onClick={() => setPreviewOpen(true)}><Eye size={15} />{t('Előnézet')}</button>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}><Settings2 size={15} />{t('Animáció szerkesztése')}</button>
    </div>
    {libraryOpen && <Suspense fallback={null}><ManimLibraryDialog onClose={() => setLibraryOpen(false)}
      onTimeline={(timeline) => {
        if (data.blocks.some((block) => !block.port) && !window.confirm(t('A jelenlegi idővonal lecserélődik. Folytatod?'))) return false;
        apply(withManimTimeline(data, timeline));
        return true;
      }}
      onBlock={(block) => apply(withManimBlock(data, block))} /></Suspense>}
    {(editing || previewOpen) && <Suspense fallback={null}><ManimEditor cardId={id} data={data} inputs={inputs} editor={editing}
      onAddImageLayer={(image) => addManimImage(id, image)}
      onDisconnect={(ports) => disconnectManimInputs(id, ports)}
      settings={outgoingRender(id, nodes, edges)?.data ?? defaults.render} onApply={apply}
      onClose={editing ? () => closeNodeEditor(id) : () => setPreviewOpen(false)} /></Suspense>}
  </Card>;
}

function ThreeNode({ id, data, selected, width }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, applyCardTemplate, updateNode, addManimImage, disconnectManimInputs } = useContext(GraphContext);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const editing = editorNodeId === id;
  const scene = sourceSettings({ id, type: 'threejs', data }, nodes, edges);
  const inputs = useMemo(() => manimInputs({ id, type: 'threejs', data }, nodes, edges), [scene]);
  const ports = data.ports ?? 1;
  const soundPorts = data.soundPorts ?? 1;
  const updateInternals = useUpdateNodeInternals();
  useLayoutEffect(() => updateInternals(id), [id, ports, soundPorts, updateInternals]);
  const cardWidth = width ?? cardWidths.threejs;
  const apply = (next) => applyCardTemplate(id, next, cardWidth);
  return <Card id={id} type="threejs" selected={selected} output={t('Animáció')} onOpenLibrary={() => setLibraryOpen(true)}
    ports={(input, output) => <>
      {Array.from({ length: ports }, (_, index) => <div className="port-row secondary-port" key={layerPort(index)}>
        {input(layerPort(index), t('Bemenet {0}', String(index + 1).padStart(2, '0')), Position.Left, 'port-background')}
        <small className="layer-port-kind">{inputs.find(({ port }) => port === layerPort(index))?.name ?? t('Háttér vagy AI-kép')}</small>
      </div>)}
      {ports < maxManimPorts && <PortAdder label={t('Rétegbemenet hozzáadása')} onClick={() => updateNode(id, 'ports', ports + 1)} />}
      {Array.from({ length: soundPorts }, (_, index) => {
        const port = audioPort(index).id;
        return <div className="port-row secondary-port" key={port}>
          {input(port, t('Hang {0}', String(index + 1).padStart(2, '0')), Position.Left, 'port-audio')}
          <small className="layer-port-kind">{inputs.find((input) => input.port === port)?.file?.name ?? t('Hang kártya')}</small>
        </div>;
      })}
      {soundPorts < maxSoundPorts && <PortAdder label={t('Hangbemenet hozzáadása')} onClick={() => updateNode(id, 'soundPorts', soundPorts + 1)} />}
      <div className="port-row"><span />{output}</div>
    </>}>
    <div className="manim-thumb" aria-hidden="true">
      {scene.blocks.length || scene.sounds.length ? <>
        {scene.blocks.map((block) => <i key={block.id} data-input={Boolean(block.port)} style={{
          left: `${block.start / scene.duration * 100}%`, width: `${block.duration / scene.duration * 100}%`,
          top: 6 + block.track * (62 / (scene.tracks + scene.soundTracks)) }} />)}
        {scene.sounds.map((sound) => <i key={sound.id} data-sound style={{
          left: `${sound.start / scene.duration * 100}%`, width: `${sound.duration / scene.duration * 100}%`,
          top: 6 + (scene.tracks + sound.track) * (62 / (scene.tracks + scene.soundTracks)) }} />)}
      </> : <span>{t('Még nincs blokk')}</span>}
    </div>
    <div className="background-summary"><span>{scene.sounds.length
      ? t('{0} blokk · {1} hang · {2} mp', scene.blocks.length, scene.sounds.length, formatNumber(scene.duration, { maximumFractionDigits: 1 }))
      : t('{0} blokk · {1} mp', scene.blocks.length, formatNumber(scene.duration, { maximumFractionDigits: 1 }))}</span></div>
    <div className="node-dialog-actions">
      <button type="button" className="button" aria-haspopup="dialog" disabled={!scene.duration} onClick={() => setPreviewOpen(true)}><Eye size={15} />{t('Előnézet')}</button>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}><Settings2 size={15} />{t('Animáció szerkesztése')}</button>
    </div>
    {libraryOpen && <Suspense fallback={null}><ThreeLibraryDialog onClose={() => setLibraryOpen(false)}
      onTimeline={(timeline) => {
        if (data.blocks.some((block) => !block.port) && !window.confirm(t('A jelenlegi idővonal lecserélődik. Folytatod?'))) return false;
        apply(withThreeTimeline(data, timeline));
        return true;
      }}
      onBlock={(block) => apply(withThreeBlock(data, block))}
      onSound={(sound) => apply(withThreeSound(data, sound))} /></Suspense>}
    {(editing || previewOpen) && <Suspense fallback={null}><ThreeEditor cardId={id} data={data} inputs={inputs} editor={editing}
      onAddImageLayer={(image) => addManimImage(id, image)}
      onDisconnect={(ports) => disconnectManimInputs(id, ports)}
      settings={outgoingRender(id, nodes, edges)?.data ?? defaults.render} onApply={apply}
      onClose={editing ? () => closeNodeEditor(id) : () => setPreviewOpen(false)} /></Suspense>}
  </Card>;
}

// Plays the mix of a sound effects card on the card itself.
function SfxListen({ file }) {
  const [playing, setPlaying] = useState(false);
  const player = useRef(null);
  const stop = () => {
    player.current?.stop();
    player.current = null;
    setPlaying(false);
  };
  useEffect(() => stop, [file]);
  const claim = usePlaybackFocus(stop);
  async function start() {
    stop();
    claim();
    setPlaying(true);
    const audio = new Audio();
    let url = null;
    let ended = false;
    const held = { stop: () => {
      ended = true;
      audio.pause();
      if (url) URL.revokeObjectURL(url);
    } };
    player.current = held;
    try {
      const blob = await readLayerFile(file);
      if (ended) return;
      url = URL.createObjectURL(blob);
      audio.src = url;
      audio.onended = stop;
      await audio.play();
    } catch {
      if (!ended) stop();
    }
  }
  return <button type="button" className="button" disabled={!file} onClick={playing ? stop : start}>
    {playing ? <Pause size={15} /> : <Play size={15} />}{t(playing ? 'Leállítás' : 'Meghallgatás')}</button>;
}

function SfxNode({ id, data, selected, width }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, applyCardTemplate, updateNode, disconnectManimInputs } = useContext(GraphContext);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const scene = sourceSettings({ id, type: 'sfx', data }, nodes, edges);
  const inputs = useMemo(() => manimInputs({ id, type: 'sfx', data }, nodes, edges), [scene]);
  const soundPorts = data.soundPorts ?? 1;
  const updateInternals = useUpdateNodeInternals();
  useLayoutEffect(() => updateInternals(id), [id, soundPorts, updateInternals]);
  const cardWidth = width ?? cardWidths.sfx;
  const apply = (next) => applyCardTemplate(id, next, cardWidth);
  const length = Math.max(scene.duration, ...scene.sounds.map((sound) => sound.start + sound.duration), 1);
  return <Card id={id} type="sfx" selected={selected} output={t('Hang')} onOpenLibrary={() => setLibraryOpen(true)}
    ports={(input, output) => <>
      {Array.from({ length: soundPorts }, (_, index) => {
        const port = audioPort(index).id;
        return <div className="port-row secondary-port" key={port}>
          {input(port, t('Hang {0}', String(index + 1).padStart(2, '0')), Position.Left, 'port-audio')}
          <small className="layer-port-kind">{inputs.find((item) => item.port === port)?.file.name ?? t('Hang kártya')}</small>
        </div>;
      })}
      {soundPorts < maxSoundPorts && <PortAdder label={t('Hangbemenet hozzáadása')} onClick={() => updateNode(id, 'soundPorts', soundPorts + 1)} />}
      <div className="port-row"><span />{output}</div>
    </>}>
    <div className="manim-thumb sfx-thumb" aria-hidden="true">
      {scene.sounds.length ? scene.sounds.map((sound) => <i key={sound.id} data-sound data-input={Boolean(sound.port)} style={{
        left: `${sound.start / length * 100}%`, width: `${sound.duration / length * 100}%`,
        top: 6 + sound.track * (62 / scene.soundTracks) }} />) : <span>{t('Még nincs hang')}</span>}
    </div>
    <div className="background-summary"><span>{t('{0} hang · {1} mp', scene.sounds.length, formatNumber(scene.duration, { maximumFractionDigits: 1 }))}</span></div>
    <div className="node-dialog-actions">
      <SfxListen file={scene.file} />
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}><Settings2 size={15} />{t('Hangok szerkesztése')}</button>
    </div>
    {libraryOpen && <Suspense fallback={null}><SfxLibraryDialog onClose={() => setLibraryOpen(false)}
      onTimeline={(timeline) => {
        if (data.sounds.some((sound) => !sound.port) && !window.confirm(t('A jelenlegi idővonal lecserélődik. Folytatod?'))) return false;
        apply(withSfxTimeline(data, timeline));
        return true;
      }}
      onSound={(sound) => apply(withSfxSound(data, sound))} /></Suspense>}
    {editorNodeId === id && <Suspense fallback={null}><SfxEditor cardId={id} data={data} inputs={inputs}
      onDisconnect={(ports) => disconnectManimInputs(id, ports)} onApply={apply} onClose={() => closeNodeEditor(id)} /></Suspense>}
  </Card>;
}

function TransitionNode({ id, data, selected }) {
  const { updateNode, nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor } = useContext(GraphContext);
  const [previewOpen, setPreviewOpen] = useState(false);
  const editing = editorNodeId === id;
  return <Card id={id} type="transition" selected={selected} output={t("Átmenet")}>
    <label className="field">{t("Váltási effekt")}<Select aria-label={t("Váltási effekt")} value={data.effect} onChange={(event) => updateNode(id, 'effect', event.target.value)}>
      {Object.entries(transitionEffects).map(([effect, name]) => <option key={effect} value={effect}>{t(name)}</option>)}
    </Select></label>
    <label className="field field-inline">{t("Átmenet időtartama")}<Seconds label={t("Átmenet időtartama")} value={data.seconds} max={maxTransitionSeconds}
      onChange={(value) => updateNode(id, 'seconds', value)} /></label>
    <div className="node-dialog-actions">
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setPreviewOpen(true)}><Eye size={15} /> {t("Előnézet")}</button>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}><Settings2 size={15} /> {t("Átmenetek szerkesztése")}</button>
    </div>
    {(editing || previewOpen) && <Suspense fallback={null}>
      <TransitionDialog mode={editing ? 'editor' : 'preview'} id={id} data={data} nodes={nodes} edges={edges}
        onClose={editing ? () => closeNodeEditor(id) : () => setPreviewOpen(false)} onApply={(draft) => {
        for (const key of ['effect', 'seconds', 'tuning']) updateNode(id, key, draft[key]);
      }} />
    </Suspense>}
  </Card>;
}

function AudioNode({ id, data, selected }) {
  const { nodes, updateAudio, editorNodeId, setEditorNodeId, closeNodeEditor } = useContext(GraphContext);
  return <Card id={id} type="audio" selected={selected} output={t("Hang")}>
    <div className="audio-node-info">
      <Music2 size={15} aria-hidden="true" />
      <span className="audio-file-name" title={data.file?.name}>{data.file?.name ?? t("Feltöltésre vár")}</span>
      <output className="audio-length" aria-label={t("Hang hossza")}>{audioSeconds(data.duration)}</output>
    </div>
    <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}><Settings2 size={15} /> {t("Hang szerkesztése")}</button>
    {editorNodeId === id && <Suspense fallback={null}>
      <AudioEditor data={data}
        onUpload={(audio) => updateAudio(id, audio)} onClose={() => closeNodeEditor(id)} />
    </Suspense>}
  </Card>;
}

function useRenderPlan(id, settings, nodes, edges) {
  const sources = useMemo(() => renderSources(id, nodes, edges), [id, nodes, edges]);
  const previous = useRef(null);
  const signature = renderSignature(settings, sources);
  if (!sameRenderSignature(previous.current?.signature, signature)) {
    previous.current = { ...sources, signature, timeline: makeTimeline(sources.inputs, settings, sources.background, sources.audio) };
  }
  return previous.current;
}

function PortAdder({ label, onClick }) {
  return <div className="port-adder nodrag"><button type="button" className="icon-button" aria-label={label} title={label} onClick={onClick}><Plus size={13} /></button></div>;
}

function LayerEditorNode({ id, type, data, selected }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, openSourceEditor, closeNodeEditor, updateNode, deleteEdge, restoreEdge,
    reportPreviewSignals, activeSignals, capabilities } = useContext(GraphContext);
  const [previewOpen, setPreviewOpen] = useState(false);
  const updateInternals = useUpdateNodeInternals();
  const motion = type === 'mediaMotion';
  const connections = useMemo(() => layerConnections(id, nodes, edges), [id, nodes, edges]);
  const sources = useMemo(() => connections.filter(Boolean), [connections]);
  const composition = editorComposition({ id, type, data }, nodes, edges);
  const render = motion ? outgoingRender(id, nodes, edges) : null;
  const resolution = render?.data.resolution ?? defaults.render.resolution;
  const fps = render?.data.fps ?? defaults.render.fps;
  const settings = useMemo(() => ({ ...defaults.render, resolution, fps }), [resolution, fps]);
  const timeline = useMemo(() => previewOpen ? makeTimeline([{ composition }], settings) : null, [previewOpen, composition, settings]);
  const reportPlayback = useCallback((playing) => {
    reportPreviewSignals(`preview:${id}`, playing ? new Set(editorSignalEdges(id, composition, edges)) : null);
  }, [reportPreviewSignals, id, composition, edges]);
  const transmitting = edges.some(({ source, id: edgeId }) => source === id && activeSignals.has(edgeId));
  useLayoutEffect(() => updateInternals(id), [id, data.ports, updateInternals]);
  return <Card id={id} type={type} selected={selected} output={t('Kompozíció')} ports={(inputPort, outputPort) => <>
    {connections.map((connection, index) => {
      const port = layerPort(index);
      const name = t('Bemenet {0}', String(index + 1).padStart(2, '0'));
      const kind = connection?.kind;
      return <div key={port} className="port-row secondary-port">
        {inputPort(port, name, Position.Left, isCompositionCard(kind) ? 'blue' : kind === 'background' ? 'port-background'
          : kind === 'audio' ? 'port-audio' : kind === 'transition' ? 'port-transition' : '')}
        {(kind || index < 3) && <small className="layer-port-kind">{t(label[kind ?? ['background', 'text', motion ? 'text3d' : 'audio'][index]])}</small>}
      </div>;
    })}
    {data.ports < 100 && <PortAdder label={t('Rétegbemenet hozzáadása')} onClick={() => updateNode(id, 'ports', data.ports + 1)} />}
    <div className="port-row secondary-port">
      {transmitting ? <span className="layer-output-active">{t('Kompozíció továbbítása')}</span> : <span />}
      {outputPort}
    </div>
  </>}>
    <div className="background-summary render-summary">
      <span>{countLabel(composition.layers.length, '{0} klip', '{0} klip (többes)')}</span>
      <span>{t('{0} mp teljes hossz', formatNumber(composition.duration, { maximumFractionDigits: 2 }))}</span>
    </div>
    {motion && <div className="background-summary"><span>{t(mediaMotionEffects[data.effect].label)}</span></div>}
    <div className="node-dialog-actions">
      <button type="button" className="button" aria-haspopup="dialog" disabled={!composition.duration} onClick={() => setPreviewOpen(true)}>
        <Eye size={15} />{t('Előnézet')}
      </button>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}>
        {motion ? <Images size={15} /> : <Layers3 size={15} />}{t(motion ? 'Mozgásszerkesztő megnyitása' : 'Videószerkesztő megnyitása')}
      </button>
    </div>
    {previewOpen && <Suspense fallback={null}><TimelinePreviewDialog title={motion ? 'Médiamozgás előnézete' : 'Videószerkesztő előnézete'} timeline={timeline}
      loop={motion && data.effect === 'spiral'}
      settings={settings} onPlayback={reportPlayback} onClose={() => setPreviewOpen(false)} /></Suspense>}
    {editorNodeId === id && <Suspense fallback={null}>{motion ? <MediaMotionEditor data={data} composition={composition} settings={settings}
      onChange={(key, value) => updateNode(id, key, value)} onPlayback={reportPlayback}
      onDisconnect={(clip) => { const edge = edges.find(({ target, targetHandle }) => target === id && targetHandle === clip.port); if (edge) deleteEdge(edge.id); }}
      onClose={() => closeNodeEditor(id)} /> : <LayerEditor id={id} composition={composition} sources={sources} edges={edges} capabilities={capabilities}
      reportSignals={reportPreviewSignals} onChange={(clips) => updateNode(id, 'clips', clips)} onDisconnect={deleteEdge} onReconnect={restoreEdge}
      onEditSource={(source) => openSourceEditor(source, id)} onClose={() => closeNodeEditor(id)} />}</Suspense>}
  </Card>;
}

function RenderNode({ id, data, selected }) {
  const { nodes, edges, updateNode, runRender, rendering, outputs, editorNodeId, setEditorNodeId, closeNodeEditor, openSourceEditor, reportPreviewSignals } = useContext(GraphContext);
  const updateInternals = useUpdateNodeInternals();
  const set = (key, value) => updateNode(id, key, value);
  const active = rendering?.id === id;
  const plan = useRenderPlan(id, data, nodes, edges);
  const reportEditorPlayback = useCallback((playing) => {
    reportPreviewSignals(`editor:${id}`, playing ? renderSignalEdges(id, plan.timeline.scenes, edges, plan.timeline.audio) : null);
  }, [reportPreviewSignals, id, plan, edges]);
  const { inputs, timeline: { scenes, duration } } = plan;
  const sceneProgress = active ? rendering.scenes : outputs[id]?.scenes;
  useLayoutEffect(() => updateInternals(id), [id, inputs.length, data.audioSlots.length, updateInternals]);

  function sceneControls(index, name) {
    const progress = sceneProgress?.[index];
    const text = inputs[index].text;
    const total = inputs[index].composition?.duration ?? captionDuration(text?.text.trim() ? text : null);
    return <>
      <div className="scene-timing nodrag nowheel">
        {sceneProgress && <span className="scene-percent" aria-hidden="true">{progress === undefined ? '–' : `${progress}%`}</span>}
        <output className="scene-duration" aria-label={t('{0} hossza', name)}>{formatNumber(total, { maximumFractionDigits: 3 })} <span>{t("mp")}</span></output>
      </div>
      {sceneProgress && (progress === undefined ? <span className="scene-progress-track inactive" aria-hidden="true" />
        : <div className="scene-progress-track" role="progressbar" aria-label={t("{0} renderelése", name)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <span style={{ width: `${progress}%` }} />
        </div>)}
    </>;
  }

  function renderPorts(inputPort, outputPort) {
    return <>
      {inputs.map((_, index) => {
        const scene = scenePort(index);
        const transition = transitionPort(index);
        return <Fragment key={scene.id}>
          <div className="port-row scene-port">{inputPort(scene.id, scene.label)}{sceneControls(index, scene.label)}</div>
          {index < inputs.length - 1 && <div className="port-row transition-port-row">
            {inputPort(transition.id, transition.label, Position.Right, 'port-transition')}
          </div>}
        </Fragment>;
      })}
      <PortAdder label={t("Jelenet hozzáadása")} onClick={() => set('sceneDurations', [...data.sceneDurations, null])} />
      <div className="port-row secondary-port">{inputPort(backgroundPort, t("Háttér"))}{outputPort}</div>
      {data.audioSlots.map((_, index) => {
        const audio = audioPort(index);
        return <div key={audio.id} className="port-row secondary-port">{inputPort(audio.id, audio.label, Position.Left, 'port-audio')}</div>;
      })}
      <PortAdder label={t("Hangbemenet hozzáadása")} onClick={() => set('audioSlots', [...data.audioSlots, null])} />
    </>;
  }

  return <Card id={id} type="render" selected={selected} output={formats[data.format].container} ports={renderPorts}
    renderAudio={plan.timeline.audio.some(({ start, end }) => end > start)}>
    <label className="field">{t("Felbontás")}<Select value={data.resolution} onChange={(event) => set('resolution', event.target.value)}>
      {Object.entries(resolutions).map(([key, { label: name, width, height }]) => <option value={key} key={key}>{width} × {height} · {t(name)}</option>)}
    </Select></label>
    <label className="field">{t("Képkocka/mp")}<Select value={data.fps} onChange={(event) => set('fps', Number(event.target.value))}>{[24, 25, 30, 60].map((fps) => <option key={fps} value={fps}>{fps}</option>)}</Select></label>
    <label className="field">{t("Kimeneti formátum")}<Select aria-label={t("Kimeneti formátum")} value={data.format} onChange={(event) => set('format', event.target.value)}>
      {Object.entries(formats).map(([key, { container, codec }]) => <option key={key} value={key}>{container} ({codec})</option>)}
    </Select></label>
    <label className="field">{t("Kódolómotor")}<Select value={data.encoder ?? 'auto'} onChange={event => set('encoder', event.target.value)}>
      <option value="auto">{t('Automatikus gyorsítás')}</option><option value="ffmpeg">FFmpeg · CRF</option>
    </Select></label>
    <label className="field">{t("Renderelési minőség")}<Select aria-label={t("Renderelési minőség")} value={data.crf} onChange={(event) => set('crf', Number(event.target.value))}>
      {qualities.map(({ crf, label: name }) => <option key={crf} value={crf}>{t(name)}{data.encoder === 'ffmpeg' ? ` (CRF ${crf})` : ''}</option>)}
    </Select></label>
    <div className="background-summary render-summary"><span>{countLabel(scenes.length, '{0} jelenet', '{0} jelenet (többes)')}</span><span>{t('{0} mp teljes hossz', formatNumber(duration, { maximumFractionDigits: 2 }))}</span></div>
    <button type="button" className="button" aria-haspopup="dialog" onClick={() => setEditorNodeId(id)}><Clapperboard size={15} /> {t("Videók szerkesztése")}</button>
    <button type="button" className="button render-button" disabled={Boolean(rendering)} onClick={() => runRender(id)}>
      <Play size={13} fill="currentColor" /> {active ? t("{0}% · Renderelés", Math.round(rendering.progress)) : t("Renderelés indítása")}
    </button>
    {editorNodeId === id && <Suspense fallback={null}><VideoEditor settings={data} plan={plan} onClose={() => closeNodeEditor(id)}
      onEditSource={(source) => openSourceEditor(source, id)}
      onPreviewPlaying={reportEditorPlayback}
      onTimelineEdits={(edits) => set('timelineEdits', edits)}
      onAudioEdits={(edits) => set('audioEdits', edits)}
      onSceneDuration={(port, seconds) => set('sceneDurations', data.sceneDurations.map((value, index) => index === port ? seconds : value))} /></Suspense>}
  </Card>;
}

function stamp(seconds) {
  const centiseconds = Math.round(seconds * 100);
  const clock = `${String(Math.floor(centiseconds / 6000)).padStart(2, '0')}:${String(Math.floor(centiseconds / 100) % 60).padStart(2, '0')}`;
  const fraction = centiseconds % 100;
  return fraction ? `${clock}${locale() === 'hu-HU' ? ',' : '.'}${String(fraction).padStart(2, '0').replace(/0$/, '')}` : clock;
}

function TextPreviewDialog({ text, settings, background, onClose }) {
  const dialog = useRef(null);
  const title = useId();
  const [time, setTime] = useState(0);
  const [replay, setReplay] = useState(0);
  const [fontsReady, setFontsReady] = useState(false);
  const { duration, middleTotal, exit, sequence } = useMemo(() => captionTiming(text), [text]);

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  useEffect(() => {
    let mounted = true;
    loadCaptionFonts([text]).then(() => { if (mounted) setFontsReady(true); });
    return () => { mounted = false; };
  }, [text]);

  useEffect(() => {
    if (!fontsReady) return;
    let frame;
    let start;
    const tick = (now) => {
      start ??= now;
      const elapsed = Math.min(duration, (now - start) / 1000);
      setTime(elapsed);
      if (elapsed < duration) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [replay, duration, fontsReady]);

  return createPortal(<dialog ref={dialog} className="text-preview-dialog" aria-labelledby={title} onClose={onClose} onKeyDown={(event) => event.stopPropagation()}>
    <header>
      <Eye size={17} />
      <h2 id={title}>{t("Szöveg előnézete")}</h2>
      <button type="button" className="icon-button" aria-label={t("Előnézet bezárása")} onClick={() => dialog.current.close()}><X size={17} /></button>
    </header>
    <div className="text-preview-stage" aria-busy={!fontsReady}><Preview text={text} settings={settings} background={background} time={time} duration={duration} size={960} /></div>
    <progress className="text-preview-progress" aria-label={t("Animáció előrehaladása")} max={duration} value={time} />
    <footer>
      <span>{sequence || middleTotal || exit ? t("Teljes előnézet") : t(captionEffects('entrance', text.extensions)[text.effect])} · {formatNumber(duration)} {t("mp")}</span>
      <button type="button" className="button" onClick={() => { setTime(0); setReplay((value) => value + 1); }}><RotateCcw size={14} /> {t("Újrajátszás")}</button>
    </footer>
  </dialog>, document.body);
}

function VideoNode({ id, data, selected, width }) {
  const { nodes, edges, outputs, download, updateNode, reportPreviewSignals } = useContext(GraphContext);
  const render = upstream(id, nodes, edges);
  const renderId = render?.id;
  const output = render && outputs[render.id];
  const settings = render?.type === 'render' ? render.data : defaults.render;
  const renderPlan = useRenderPlan(renderId, settings, nodes, edges);
  const composition = isCompositionCard(render?.type) ? editorComposition(render, nodes, edges) : null;
  const timeline = useMemo(() => composition ? makeTimeline([{ composition }], settings) : renderPlan.timeline,
    [composition, settings, renderPlan]);
  const duration = output?.duration ?? timeline.duration;
  const firstScene = timeline.scenes[0];
  const animationEnd = firstScene?.timing?.adaptive
    ? firstScene.start + Math.ceil(captionPosterTime(firstScene.text, firstScene.timing) * timeline.fps) + 1
    : firstScene?.animationEnd;
  const posterTime = firstScene?.text ? Math.max(firstScene.start, Math.min(firstScene.transition?.start ?? firstScene.end, animationEnd) - 1) / timeline.fps : 0;
  const previewSize = Math.min(1920, Math.max(480, Math.ceil((width ?? cardWidths.video) / 128) * 128));
  const video = useRef(null);
  const screen = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [showPoster, setShowPoster] = useState(true);
  const previewPlaying = playing && !output && duration > 0;
  const position = useRef(time);
  const setPosition = (value) => { position.current = value; setTime(value); };
  const audio = useTimelineAudio(output ? undefined : timeline.audio, time, previewPlaying);
  const claimPlayback = usePlaybackFocus(() => {
    audio.pause();
    video.current?.pause();
    setPlaying(false);
  });

  useEffect(() => {
    setPlaying(false);
    setPosition(0);
    setShowPoster(!output);
  }, [output, timeline]);

  useEffect(() => {
    if (!previewPlaying || !renderId) return;
    const signals = composition ? new Set(editorSignalEdges(renderId, composition, edges))
      : renderSignalEdges(renderId, timeline.scenes, edges, timeline.audio);
    const videoEdge = edges.find(({ source, target }) => source === renderId && target === id);
    if (videoEdge) signals.add(videoEdge.id);
    reportPreviewSignals(id, signals);
    return () => reportPreviewSignals(id, null);
  }, [previewPlaying, renderId, timeline, composition, edges, id, reportPreviewSignals]);

  useEffect(() => {
    if (!previewPlaying) return;
    let frame;
    let previous = performance.now();
    const tick = (now) => {
      const elapsed = position.current + (now - previous) / 1000;
      const next = data.loop ? elapsed % duration : Math.min(duration, elapsed);
      previous = now;
      setPosition(next);
      if (next < duration) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [data.loop, duration, previewPlaying]);

  function toggle() {
    if (output) {
      if (video.current.paused) {
        claimPlayback();
        video.current.play().catch(() => setPlaying(false));
      }
      else video.current.pause();
      return;
    }
    setShowPoster(false);
    if (!playing) {
      claimPlayback();
      const start = time >= duration ? 0 : time;
      setPosition(start);
      audio.sync(start, true, true);
    } else audio.pause();
    setPlaying(!playing);
  }

  function seek(value) {
    setShowPoster(false);
    if (output && video.current.readyState > 0) video.current.currentTime = value;
    if (!output) audio.sync(value, playing, true);
    setPosition(value);
  }

  const playable = Boolean(output || timeline.frameCount);
  return <Card id={id} type="video" selected={selected} input={t("Videó")} videoFormat={output?.format ?? render?.data.format}>
    <div ref={audio.element} hidden />
    <div className="video-screen" ref={screen}>
      {output ? <video key={output.url} ref={video} src={output.url} playsInline loop={data.loop} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)} onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)} />
        : playable ? <Preview timeline={timeline} settings={settings} time={showPoster ? posterTime : time} playing={previewPlaying} size={previewSize} /> : <div className="empty-screen"><Clapperboard size={23} /><span>{t('Köss be egy renderkártyát')}</span></div>}
      <span className="screen-label"><span />{output ? t("RENDERELT VIDEÓ") : t("ELŐNÉZET")}</span>
    </div>
    {!output && audio.error && <p className="audio-editor-error" role="alert">{t(audio.error)}</p>}
    <RangeInput className="scrubber" min={0} max={duration} step={0.01} value={Math.min(time, duration)} disabled={!playable}
      aria-label={t("Lejátszási pozíció")} onChange={(event) => seek(Number(event.target.value))} />
    <div className="player-controls">
      <button className="icon-button player-play" type="button" title={playing ? t("Szünet") : t("Lejátszás")} aria-label={playing ? t("Szünet") : t("Lejátszás")} disabled={!playable} onClick={toggle}>{playing ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}</button>
      <button className="icon-button" type="button" title={t("Ugrás a végére")} aria-label={t("Ugrás a végére")} disabled={!playable} onClick={() => seek(duration)}><FastForward size={13} /></button>
      <span className="timecode">{stamp(time)} <span>/</span> {stamp(playable ? duration : 0)}</span>
      <button className="icon-button loop-button" type="button" title={data.loop ? t("Ismétlés kikapcsolása") : t("Ismétlés bekapcsolása")} aria-label={t("Ismétlés")} aria-pressed={data.loop} onClick={() => updateNode(id, 'loop', !data.loop)}><Repeat2 size={15} /></button>
      <button className="icon-button" type="button" title={t("Teljes képernyő")} aria-label={t("Teljes képernyő")} disabled={!playable} onClick={() => screen.current.requestFullscreen?.().catch(() => {})}><Maximize size={13} /></button>
      {output && <button className="icon-button" type="button" title={t("Videó letöltése")} aria-label={t("Videó letöltése")} onClick={() => download(output)}><Download size={14} /></button>}
    </div>
  </Card>;
}

export function SignalEdge(props) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, id, selected } = props;
  const { nodes, wireStyle, zoom, selectEdge, deleteEdge, activeSignals } = useContext(GraphContext);
  const guide = useRef(null);
  const [path, middleX, middleY] = wireStyle === 'orthogonal'
    ? orthogonalEdge(props, nodes)
    : getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, curvature: 0.33 });
  const type = nodes.find((node) => node.id === props.source)?.type;
  const signalStyle = { render: 'signal-blue', background: 'signal-background', aiImage: 'signal-background', texture: 'signal-transition', transition: 'signal-transition', audio: 'signal-audio' }[type] ?? '';
  return <><g className={`signal-edge ${signalStyle} ${selected ? 'signal-selected' : ''}`}>
    <path ref={guide} d={path} className="signal-halo" fill="none" />
    <BaseEdge id={id} path={path} interactionWidth={22} />
    <circle className="signal-light" cx={middleX} cy={middleY} r="2.3" />
    {activeSignals.has(id) && <SignalSpark guide={guide} path={path} zoom={zoom} />}
  </g><EdgeLabelRenderer><div className="edge-controls nodrag nopan" style={{ left: middleX, top: middleY }}>
    <button type="button" className="edge-point" aria-label={t("Kapcsolat műveletei")} aria-expanded={selected} title={t("Kapcsolat műveletei")}
      onClick={(event) => { event.stopPropagation(); selectEdge(id); }} />
    {selected && <button type="button" className="edge-delete" onClick={(event) => { event.stopPropagation(); deleteEdge(id); }}><Trash2 size={13} /> {t("Törlés")}</button>}
  </div></EdgeLabelRenderer></>;
}

function HtmlNode({ id, data, selected }) {
  const { nodes, edges, editorNodeId, setEditorNodeId, closeNodeEditor, updateNode } = useContext(GraphContext);
  return <Card id={id} type="html" selected={selected} ports={input => htmlPorts.map(port => {
    const source = upstream(id, nodes, edges, port.id);
    return <div key={port.id} className="port-row secondary-port">
      {input(port.id, t(port.label))}
      <small className="layer-port-kind">{source ? t(label[source.type]) : t(port.hint)}</small>
    </div>;
  })}>
    <HtmlActions id={id} data={data} nodes={nodes} edges={edges} open={editorNodeId === id}
      onOpen={() => setEditorNodeId(id)} onClose={() => closeNodeEditor(id)} onChange={(key, value) => updateNode(id, key, value)} />
  </Card>;
}

export const nodeTypes = { html: HtmlNode, text: TextNode, text3d: Text3DNode, ribbonText: RibbonTextNode, background: BackgroundNode, aiImage: AiImageNode, texture: TextureNode, layerEditor: LayerEditorNode, layerEffect: LayerEffectNode, audioVisual: AudioVisualNode, manim: ManimNode, threejs: ThreeNode, sfx: SfxNode, mediaMotion: LayerEditorNode, transition: TransitionNode, audio: AudioNode, render: RenderNode, video: VideoNode };
export const edgeTypes = { signal: SignalEdge };
