import { countLabel, formatDate, formatNumber, languages, locale, localizedError, message, setLanguage, t, useLanguage } from './i18n';
import { layerPort } from './layer-composition';
import { maxManimPorts } from './manim-settings';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { addEdge, Background, MiniMap, ReactFlow, ReactFlowProvider, SelectionMode, useEdgesState, useNodesInitialized, useNodesState, useReactFlow } from '@xyflow/react';
import { Activity, AlignHorizontalDistributeCenter, ArrowDownToLine, ArrowUpFromLine, Check, ChevronDown, ChevronRight, CircleHelp, Command, CornerDownRight, FileVideo, FilePlus2, Focus, Folder, FolderOpen, Github, Grid3X3, Group, History, Layers3, LayoutGrid, LayoutTemplate, Maximize2, Minimize2, Minus, PanelLeft, PanelRight, PanelsTopLeft, Play, Plus, Redo2, Save, Search, Settings, Settings2, Square, Terminal, Trash2, Undo2, X } from 'lucide-react';
import '@fontsource-variable/inter';
import '@fontsource-variable/inter/wght-italic.css';
import '@xyflow/react/dist/style.css';
import './styles.css';
import brandIcon from '../ikons/Logo3D.png';
import { descriptions, edgeTypes, GraphContext, NodeIcon, nodeTypes } from './nodes';
import { backgroundImagePort, canConnect, cardMaxWidth, cardWidths, defaults, duplicateCard, edgeType, formats, isCompositionCard, label, localizeDefaultCaption, makeExample, makeNode, minCardWidths, pinCard, portIndex, renderSignalEdges, renderSignature, renderSources, resolutions, sameRenderSignature, scenePort, serialize } from './project';
import { captionEffects, captionPhases, phaseFor } from './caption-motion';
import { usableBackground } from './background';
import { getInitialProject, readPortableProject, saveProject } from './project-storage';
import { libraryFileAccept } from './project-archive';
import { captureWorkspace } from './backups';
import { BackupGallery } from './backup-gallery';
import { SaveLibrarySettings } from './save-library-controls';
import { AiConnectionSettings, AiWorkspaceStatus } from './ai-connection-settings';
import { makeLibraryDocument, readProjectFile, requestSaveFolder, saveLibraryDocument } from './save-library';
import { makeTimeline, renderSceneProgress, timelineBackgrounds } from './timeline';
import { transitionEffects } from './transitions';
import { arrangeCards, canvasDot, canvasGrid, cardArrangements, cardHeights } from './graph-layout';
import { CardGroupDialog, CardGroupOverlay } from './card-group-overlay';
import { defaultGroupColor, defaultGroupOpacity, nextGroupName, withoutGroupMembers } from './card-groups';
import { Select } from './fields';
import { CardContextMenu, NewWorkflowDialog } from './card-actions';
import { backgroundCapabilityIssue, renderCapabilityIssue } from './browser-capabilities';
import { SystemDiagnostics, useBrowserCapabilities } from './system-diagnostics';
import { EditorNavigationContext } from './editor-navigation';
import { useGraphHistory } from './use-graph-history';
import { withText3DTexturePorts } from './text3d-settings';

const timeOptions = { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Europe/Budapest' };
const fileStem = (title) => title.trim().replace(/[^\p{L}\p{N} _-]+/gu, '-').replace(/\s+/g, '-') || 'present-fflow';
const log = (message, kind = 'info', area = 'Projekt') => ({ id: crypto.randomUUID(), at: new Date(), message, kind, area });
const nodeKinds = Object.keys(label);
const paletteKinds = {
  texts: ['text', 'text3d', 'ribbonText'],
  audio: ['audio', 'sfx', 'audioVisual'],
  effects: ['transition', 'layerEffect'],
  exports: ['render', 'html'],
};
// Every card without a group of its own lands among the images and videos, so none can go missing.
const paletteGroups = [
  { id: 'texts', title: 'Szövegek', kinds: paletteKinds.texts },
  { id: 'media', title: 'Képek és videók', kinds: nodeKinds.filter((type) => !Object.values(paletteKinds).flat().includes(type)) },
  { id: 'audio', title: 'Hangok', kinds: paletteKinds.audio },
  { id: 'effects', title: 'Effektek', kinds: paletteKinds.effects },
  { id: 'exports', title: 'Exportálások', kinds: paletteKinds.exports },
];
const paletteStorageKey = 'videonodes-closed-card-groups';
function readClosedPaletteGroups() {
  try { return new Set(JSON.parse(localStorage.getItem(paletteStorageKey) ?? '[]')); }
  catch { return new Set(); }
}
const starterFit = { padding: { top: '8%', right: '5%', bottom: '4%', left: '4%' }, maxZoom: 1 };
const appName = 'VideoNodes Studio';
const version = '0.52 Beta';
const moveDirections = { left: 'balra', right: 'jobbra', up: 'felfelé', down: 'lefelé' };
const sceneSignature = (id, nodes, edges) => {
  const render = nodes.find((node) => node.id === id && node.type === 'render');
  if (!render) return null;
  return renderSignature(render.data, renderSources(id, nodes, edges));
};

function newWorkflowName(at = new Date()) {
  const two = (value) => String(value).padStart(2, '0');
  return `New_Project_${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}_${two(at.getHours())}${two(at.getMinutes())}`;
}

function saveFile(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
}

function releaseRender(output) {
  URL.revokeObjectURL(output.url);
  const wait = (output.downloadUntil ?? 0) - Date.now();
  if (wait > 0) setTimeout(output.dispose, wait);
  else void output.dispose();
}

function IconButton({ icon: Icon, title, size = 16, className = '', ...props }) {
  return <button type="button" className={className ? `icon-button ${className}` : 'icon-button'} aria-label={title} title={title} {...props}><Icon size={size} /></button>;
}
const arrangementModes = Object.keys(cardArrangements);

function App({ project }) {
  const language = useLanguage();
  const [capabilities, refreshCapabilities] = useBrowserCapabilities();
  const [nodes, setNodes, changeNodes] = useNodesState(project.nodes.map((node, index) => ({ ...node, selected: index === 0 })));
  const [edges, setEdges, changeEdges] = useEdgesState(project.edges);
  const [groups, setGroups] = useState(project.groups);
  const [groupMode, setGroupMode] = useState(false);
  const [groupMoving, setGroupMoving] = useState(false);
  const [finishGroupSelection, setFinishGroupSelection] = useState(false);
  const [groupMenu, setGroupMenu] = useState(null);
  const [name, setName] = useState(project.name);
  const [dirty, setDirty] = useState(!project.saved);
  const [wireStyle, setWireStyle] = useState(project.wireStyle);
  const [arrangement, setArrangement] = useState(0);
  const [sidebar, setSidebar] = useState(() => !matchMedia('(max-width: 760px)').matches);
  const [inspector, setInspector] = useState(() => !matchMedia('(max-width: 1100px)').matches);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [consoleVisible, setConsoleVisible] = useState(true);
  const [fullView, setFullView] = useState(false);
  const [temporaryPanel, setTemporaryPanel] = useState(null);
  const [consoleTab, setConsoleTab] = useState('console');
  const [closedPalette, setClosedPalette] = useState(readClosedPaletteGroups);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [zoom, setZoom] = useState(project.viewport?.zoom ?? 1);
  const [logs, setLogs] = useState(() => [
    log(project.previousStarterSnapshot ? 'Az indítóminta frissült. A korábbi vászon a Régi mentés alatt érhető el.'
      : project.saved ? 'A mentett projekt betöltve.' : 'A mintaprojekt megnyitva.'),
    log('A munkatér használatra kész.', 'success', 'Rendszer'),
  ]);
  const [rendering, setRendering] = useState(null);
  const [lastRenderStats, setLastRenderStats] = useState(null);
  const [previewSignals, setPreviewSignals] = useState(() => new Map());
  const [{ outputs, pendingDownload }, setRendered] = useState({ outputs: {}, pendingDownload: null });
  const retainedRenders = useRef(new Set());
  const [toast, setToast] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [cardMenu, setCardMenu] = useState(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [editor, setEditor] = useState(null);
  const editorNodeId = editor?.id ?? null;
  const setEditorNodeId = (id) => setEditor(id ? { id } : null);
  const editorDestinations = editorNodeId ? [...new Set([editor.returnTo,
    ...edges.filter(({ source }) => source === editorNodeId).map(({ target }) => target)])].flatMap((id) => {
    const node = nodes.find((item) => item.id === id);
    return node && (node.type === 'render' || node.type === 'html' || isCompositionCard(node.type)) ? [{ id, name: t(label[node.type]) }] : [];
  }) : [];
  const flow = useReactFlow();
  const nodesInitialized = useNodesInitialized();
  const fitAtStartup = useRef(!project.viewport);
  useEffect(() => {
    if (!fitAtStartup.current || !nodesInitialized || !flow.viewportInitialized) return;
    fitAtStartup.current = false;
    void flow.fitView(project.saved ? { padding: 0.12, maxZoom: 1 } : starterFit);
  }, [flow, nodesInitialized, project.saved]);
  const canvas = useRef(null);
  const searchInput = useRef(null);
  const viewButton = useRef(null);
  const importInput = useRef(null);
  const help = useRef(null);
  const busy = useRef(false);
  const renderAbort = useRef(null);
  const saving = useRef(false);
  const current = useRef({});
  current.current = { nodes, edges, groups, name, wireStyle };
  const graphHistory = useGraphHistory(current.current, groupMoving || nodes.some(node => node.dragging || node.resizing), (snapshot) => {
    setNodes(snapshot.nodes);
    setEdges(snapshot.edges);
    setGroups(snapshot.groups);
    setWireStyle(snapshot.wireStyle);
    setGroupMode(false);
    setDirty(true);
  });
  const stepGraphHistory = graphHistory.step;

  const selected = nodes.find((node) => node.selected);
  const selectedEdge = edges.find((edge) => edge.selected);
  const menuGroup = groupMenu && groups.find((group) => group.id === groupMenu.id);
  const menuCard = cardMenu && nodes.find((node) => node.id === cardMenu.id);
  const result = Object.values(outputs).at(-1);
  const overallProgress = rendering?.progress ?? (result ? 100 : undefined);
  const availableRenderer = nodes.find((node) => node.type === 'render' && edges.some(({ target }) => target === node.id));
  const renderFormat = formats[(selected?.type === 'render' ? selected.data.format : result?.format ?? availableRenderer?.data.format) ?? defaults.render.format];
  const searchResults = nodes.filter((node) => `${t(label[node.type])} ${node.data.text ?? node.data.prompt ?? ''}`.toLocaleLowerCase(locale()).includes(query.toLocaleLowerCase(locale()).trim()));
  const shownLogs = consoleTab === 'render' ? logs.filter((entry) => entry.area === 'FFmpeg') : logs;
  const allPanelsOpen = sidebar && inspector && consoleVisible && consoleOpen;
  const showSidebar = fullView ? temporaryPanel === 'sidebar' : sidebar;
  const showInspector = fullView ? temporaryPanel === 'inspector' : inspector;
  const showConsole = fullView ? temporaryPanel === 'console' : consoleVisible;
  const consoleExpanded = fullView || consoleOpen;
  const labeledEdges = useMemo(() => {
    const cardTypes = new Map(nodes.map(({ id, type }) => [id, type]));
    return edges.map((edge) => ({
      ...edge, ariaLabel: t('Kapcsolat: {0} → {1}', t(label[cardTypes.get(edge.source)]), t(label[cardTypes.get(edge.target)])),
    }));
  }, [edges, nodes, language]);
  const announce = useCallback((message, kind, area) => setLogs((old) => [...old, log(message, kind, area)].slice(-100)), []);
  const reportPreviewSignals = useCallback((id, signals) => {
    setPreviewSignals((previous) => {
      if (!signals && !previous.has(id)) return previous;
      const next = new Map(previous);
      if (signals) next.set(id, signals);
      else next.delete(id);
      return next;
    });
  }, []);
  const renderSignals = rendering?.signals;
  const activeSignals = useMemo(() => {
    const signals = new Set(renderSignals);
    for (const preview of previewSignals.values()) for (const id of preview) signals.add(id);
    return signals;
  }, [previewSignals, renderSignals]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.querySelector('meta[name="description"]')?.setAttribute('content',
      t('Szerkessz és renderelj animált prezentációs videókat a VideoNodes Studio vizuális munkaterén.'));
    setNodes((previous) => {
      const next = previous.map(localizeDefaultCaption);
      return next.some((node, index) => node !== previous[index]) ? next : previous;
    });
  }, [language, setNodes]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(''), 3600);
    return () => clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    const invalid = Object.entries(outputs)
      .filter(([id, output]) => !sameRenderSignature(output.signature, sceneSignature(id, nodes, edges)))
      .map(([id]) => id);
    if (invalid.length === 0) return;
    setRendered((state) => ({ ...state, outputs: Object.fromEntries(Object.entries(state.outputs)
      .filter(([id, output]) => !invalid.includes(id) || output !== outputs[id])) }));
  }, [nodes, edges, outputs]);

  useEffect(() => {
    const retained = new Set(Object.values(outputs));
    if (pendingDownload) retained.add(pendingDownload);
    for (const output of retainedRenders.current) {
      if (!retained.has(output)) releaseRender(output);
    }
    retainedRenders.current = retained;
  }, [outputs, pendingDownload]);

  useEffect(() => () => {
    for (const output of retainedRenders.current) releaseRender(output);
    retainedRenders.current.clear();
  }, []);

  const save = useCallback(async () => {
    if (saving.current) return;
    saving.current = true;
    setIsSaving(true);
    const state = current.current;
    const viewport = flow.getViewport();
    const snapshot = serialize(state.name.trim() || project.name, state.nodes, state.edges, viewport, state.wireStyle, state.groups);
    try {
      const folder = await requestSaveFolder();
      let preview = await captureWorkspace(canvas.current).catch(() => undefined);
      const view = flow.getViewport();
      const captured = current.current;
      if (captured.name !== state.name || captured.nodes !== state.nodes || captured.edges !== state.edges || captured.groups !== state.groups || captured.wireStyle !== state.wireStyle
        || view.x !== viewport.x || view.y !== viewport.y || view.zoom !== viewport.zoom) {
        preview = undefined;
      }
      const { destination, remembered } = await saveProject(snapshot, preview, project.previousStarterSnapshot, folder);
      const latest = current.current;
      if (latest.name === state.name && latest.nodes === state.nodes && latest.edges === state.edges && latest.groups === state.groups && latest.wireStyle === state.wireStyle) setDirty(false);
      const status = destination === 'folder' ? 'Projekt mentve a kijelölt mappába.' : 'A projekt letöltése elindult.';
      setToast(status);
      announce(status, 'success');
      if (!remembered) announce('A böngésző nem tudta megjegyezni az indítóprojektet.', 'info');
      return true;
    } catch (error) {
      setToast(error.uiMessage ?? (error.message || "A projekt mentése sikertelen."));
      announce(message('Mentési hiba · {0}', error.uiMessage ?? message(error.message || 'Ismeretlen hiba')), 'error');
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }, [announce, flow, project.name, project.previousStarterSnapshot]);

  useEffect(() => {
    function keydown(event) {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) {
        setTemporaryPanel(null);
        setGroupMode(false);
      }
      if (!event.ctrlKey && !event.metaKey) return;
      const key = event.key.toLowerCase();
      if (!event.defaultPrevented && !event.altKey && ['z', 'y'].includes(key) && !editorNodeId && !document.querySelector('dialog[open]')
        && !event.target.closest?.('input, textarea, select, [contenteditable]')) {
        event.preventDefault();
        if (!event.repeat) stepGraphHistory(event.shiftKey || key === 'y');
        return;
      }
      if (event.key.toLowerCase() === 's') { event.preventDefault(); save(); }
      if (event.key.toLowerCase() === 'k') { event.preventDefault(); searchInput.current?.focus(); }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [save, editorNodeId, stepGraphHistory]);

  const createGroup = useCallback((cards) => {
    const members = cards.filter((card) => card.selected).map(({ id }) => id);
    if (members.length < 2) return false;
    const memberIds = new Set(members);
    const id = crypto.randomUUID();
    setGroups((previous) => [...withoutGroupMembers(previous, memberIds),
      { id, name: nextGroupName(previous), members, color: defaultGroupColor, opacity: defaultGroupOpacity }]);
    setNodes((previous) => previous.map((card) => card.selected ? { ...card, selected: false } : card));
    setEdges((previous) => previous.map((edge) => edge.selected ? { ...edge, selected: false } : edge));
    setGroupMode(false);
    setDirty(true);
    return true;
  }, [setNodes, setEdges]);

  useEffect(() => {
    if (!finishGroupSelection) return;
    setFinishGroupSelection(false);
    if (groupMode) createGroup(nodes);
  }, [createGroup, finishGroupSelection, groupMode, nodes]);

  function changeView(next) {
    setTemporaryPanel(null);
    setFullView(next);
    requestAnimationFrame(() => viewButton.current?.focus());
  }

  function togglePanels() {
    const visible = !allPanelsOpen;
    setSidebar(visible);
    setInspector(visible);
    setConsoleVisible(visible);
    setConsoleOpen(visible);
  }

  function toggleTemporaryPanel(panel) {
    setTemporaryPanel((current) => current === panel ? null : panel);
  }

  function arrangeWorkspace() {
    const mode = arrangementModes[arrangement];
    let arranged = arrangeCards(nodes, edges, groups, mode);
    if (arranged !== nodes) {
      const places = new Map(nodes.map((node) => [node.id, node.position]));
      arranged = arranged.map((node) => node.pinned ? { ...node, position: places.get(node.id) } : node);
    }
    if (arranged !== nodes) {
      setNodes(arranged);
      setDirty(true);
    }
    setArrangement((arrangement + 1) % arrangementModes.length);
    announce(message('Kártyaelrendezés · {0}', message(cardArrangements[mode])), 'success');
    requestAnimationFrame(() => flow.fitView({ padding: 0.13, maxZoom: 1, duration: 260 }));
  }

  function toggleWireStyle() {
    const next = wireStyle === 'orthogonal' ? 'bezier' : 'orthogonal';
    setWireStyle(next);
    setDirty(true);
    announce(next === 'orthogonal' ? "Derékszögű összekötések." : "Ívelt összekötések.", 'success');
  }

  function toggleGroupSelection() {
    if (groupMode) setGroupMode(false);
    else if (!createGroup(nodes)) setGroupMode(true);
  }

  function moveGroup(positions, dx, dy) {
    setGroupMoving(true);
    setNodes((previous) => previous.map((card) => {
      const start = positions.get(card.id);
      return start && !card.pinned ? { ...card, position: { x: start.x + dx, y: start.y + dy } } : card;
    }));
    setDirty(true);
  }

  function updateGroup(id, settings) {
    setGroups((previous) => previous.map((group) => group.id === id ? { ...group, ...settings } : group));
    setDirty(true);
  }

  function dissolveGroup(id) {
    setGroupMenu(null);
    setGroups((previous) => previous.filter((group) => group.id !== id));
    setDirty(true);
  }

  function handleNodesChange(changes) {
    const removed = new Set(changes.filter(({ type }) => type === 'remove').map(({ id }) => id));
    if (removed.size) {
      setGroups((previous) => withoutGroupMembers(previous, removed));
      if (nodes.length - removed.size < 2) setGroupMode(false);
    }
    if (removed.size || changes.some(({ type, dragging, resizing }) => (type === 'position' && dragging === false) || (type === 'dimensions' && resizing === false))) setDirty(true);
    changeNodes(changes);
  }

  function updateNode(id, key, value) {
    const existing = current.current.nodes.find((node) => node.id === id);
    if (!existing || existing.data[key] === value) return;
    if (key === 'mode') removeBackgroundImageInput(existing, value);
    setNodes((old) => old.map((node) => node.id === id ? { ...node, data: { ...node.data, [key]: value } } : node));
    setDirty(true);
  }

  function removeBackgroundImageInput(node, mode) {
    if (node.type !== 'background' || node.data.mode !== 'image' || mode === 'image') return;
    setEdges((old) => old.filter((edge) => edge.target !== node.id || edge.targetHandle !== backgroundImagePort));
  }

  function updateImage(id, image, settings) {
    if (!settings) { updateNode(id, 'image', image); return; }
    setNodes((old) => old.map((node) => node.id === id ? { ...node, data: { ...node.data, ...settings, image } } : node));
    setDirty(true);
  }

  // A picture found for an animation card becomes a background card of its own, wired into the next free layer input.
  function addManimImage(id, image) {
    const graph = current.current;
    const target = graph.nodes.find((item) => item.id === id);
    if (!target) return;
    const used = new Set(graph.edges.filter((edge) => edge.target === id).map((edge) => portIndex(edge.targetHandle, 'layer')));
    let index = 0;
    while (used.has(index)) index++;
    if (index >= maxManimPorts) {
      throw localizedError(target.type === 'threejs' ? 'Az AI Three.js kártya minden rétegbemenete foglalt.' : 'A ManimGX kártya minden rétegbemenete foglalt.');
    }
    const position = clearOfCards({ x: Math.round(target.position.x - cardWidths.background - 80), y: target.position.y },
      cardWidths.background, cardHeights.background);
    const made = makeNode('background', position);
    const node = { ...made, data: { ...made.data, mode: 'image', image } };
    setNodes((old) => [...old.map((item) => item.id === id
      ? { ...item, data: { ...item.data, ports: Math.max(item.data.ports ?? 1, index + 1) } } : item), node]);
    setEdges((old) => addEdge({ id: crypto.randomUUID(), source: node.id, sourceHandle: 'output', target: id,
      targetHandle: layerPort(index), type: edgeType }, old));
    setDirty(true);
    announce(message('Kártya hozzáadva · {0}', message(label.background)));
  }

  function disconnectManimInputs(id, ports) {
    setEdges((old) => old.filter((edge) => edge.target !== id || !ports.includes(edge.targetHandle)));
    setDirty(true);
  }

  function updateAudio(id, audio) {
    setNodes((old) => old.map((node) => node.id === id ? { ...node, data: { ...node.data, ...audio } } : node));
    setDirty(true);
  }

  function resizeNode(id, width) {
    const existing = current.current.nodes.find((node) => node.id === id);
    if (!existing) return;
    const nextWidth = Math.min(cardMaxWidth(existing.type), Math.max(minCardWidths[existing.type], width));
    if (existing.width === nextWidth) return;
    setNodes((old) => old.map((node) => node.id === id ? { ...node, width: nextWidth } : node));
    setDirty(true);
  }

  function applyCardTemplate(id, data, width) {
    const graph = current.current;
    const node = graph.nodes.find((item) => item.id === id);
    if (!node) return;
    const next = { ...node, data, width };
    if (node.type === 'render') {
      let scenes = 0;
      let audio = 0;
      for (const { target, targetHandle } of graph.edges) {
        if (target !== id) continue;
        const transition = portIndex(targetHandle, 'transition');
        scenes = Math.max(scenes, portIndex(targetHandle, 'scene') + 1, transition < 0 ? 0 : transition + 2);
        audio = Math.max(audio, portIndex(targetHandle, 'audio') + 1);
      }
      next.data = { ...data,
        sceneDurations: Array.from({ length: Math.max(scenes, data.sceneDurations.length) }, (_, index) => data.sceneDurations[index] ?? null),
        audioSlots: Array(Math.max(audio, data.audioSlots.length)).fill(null),
      };
    }
    if (node.type === 'mediaMotion') {
      const ports = graph.edges.reduce((count, edge) => edge.target === id ? Math.max(count, portIndex(edge.targetHandle, 'layer') + 1) : count, data.ports);
      next.data = { ...data, ports };
    }
    if (node.type === 'manim' || node.type === 'threejs') {
      const ports = graph.edges.reduce((count, edge) => edge.target === id ? Math.max(count, portIndex(edge.targetHandle, 'layer') + 1) : count,
        Math.max(data.ports ?? 1, node.data.ports ?? 1));
      next.data = { ...data, ports };
    }
    // A saved card brought back onto a wired one keeps every sound input that has a cable.
    if (node.type === 'threejs' || node.type === 'sfx') {
      next.data.soundPorts = graph.edges.reduce((count, edge) => edge.target === id
        ? Math.max(count, portIndex(edge.targetHandle, 'audio') + 1) : count, Math.max(data.soundPorts ?? 1, node.data.soundPorts ?? 1));
    }
    if (node.type === 'text3d') next.data = withText3DTexturePorts(data, node.data.textureInputs?.length ?? 0);
    removeBackgroundImageInput(node, next.data.mode);
    setNodes((items) => items.map((item) => item.id === id ? { ...item, data: next.data, width: next.width } : item));
    setDirty(true);
  }

  function selectEdge(id) {
    setNodes((old) => old.map((node) => node.selected ? { ...node, selected: false } : node));
    setEdges((old) => old.map((edge) => Boolean(edge.selected) === (edge.id === id) ? edge : { ...edge, selected: edge.id === id }));
  }

  function deleteEdge(id) {
    setEdges((old) => old.filter((edge) => edge.id !== id));
    setDirty(true);
    announce("Kapcsolat törölve.");
  }

  function restoreEdge(edge) {
    const { nodes, edges } = current.current;
    if (!canConnect(edge, nodes, edges)) return false;
    setEdges((old) => addEdge({ ...edge, selected: false }, old));
    setDirty(true);
    return true;
  }

  function deleteNode(id) {
    const node = nodes.find((item) => item.id === id);
    if (!node) return;
    setNodes((old) => old.filter((item) => item.id !== id));
    setEdges((old) => old.filter(({ source, target }) => source !== id && target !== id));
    setGroups((previous) => withoutGroupMembers(previous, new Set([id])));
    if (nodes.length <= 2) setGroupMode(false);
    setDirty(true);
    announce(message('Kártya törölve · {0}', message(label[node.type])));
  }

  // Moves a new card below whatever already stands in its column.
  function clearOfCards(position, width, height) {
    const gap = 32;
    const nearby = nodes.filter((node) => position.x < node.position.x + (node.measured?.width ?? node.width) + gap && position.x + width + gap > node.position.x)
      .sort((a, b) => a.position.y - b.position.y);
    for (const node of nearby) {
      const bottom = node.position.y + (node.measured?.height ?? cardHeights[node.type]) + gap;
      if (position.y < bottom && position.y + height + gap > node.position.y) position.y = bottom;
    }
    return position;
  }

  function duplicateNode(id) {
    const source = nodes.find((item) => item.id === id);
    if (!source) return;
    const width = source.measured?.width ?? source.width;
    const height = source.measured?.height ?? cardHeights[source.type];
    const position = clearOfCards({ x: Math.round(source.position.x + width + 32), y: source.position.y }, width, height);
    const node = { ...duplicateCard(source, position), selected: true };
    setNodes((old) => [...old.map((item) => ({ ...item, selected: false })), node]);
    setEdges((old) => old.map((edge) => ({ ...edge, selected: false })));
    setDirty(true);
    announce(message('Kártya duplikálva · {0}', message(label[source.type])));
  }

  function pinNode(id, pinned) {
    const node = nodes.find((item) => item.id === id);
    if (!node) return;
    setNodes((old) => old.map((item) => item.id === id ? pinCard(item, pinned) : item));
    setDirty(true);
    announce(message(pinned ? 'Kártya rögzítve · {0}' : 'Rögzítés feloldva · {0}', message(label[node.type])));
  }

  function openCardMenu(event, node) {
    const target = event.target;
    // The card's own header, or the card itself when the menu key is used on a focused card.
    if (target.closest('dialog') || !(target.closest('.node-header') || target.classList.contains('react-flow__node'))) return;
    event.preventDefault();
    const box = target.getBoundingClientRect();
    const pointer = event.clientX || event.clientY;
    setCardMenu({ id: node.id, x: pointer ? event.clientX : box.left + 12, y: pointer ? event.clientY : box.top + 12 });
  }

  function addNode(type, dropPosition) {
    if (!Object.hasOwn(label, type)) return;
    const box = canvas.current.getBoundingClientRect();
    const center = flow.screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    const width = cardWidths[type];
    const position = dropPosition ?? { x: Math.round(center.x - width / 2), y: Math.round(center.y - 80) };
    if (!dropPosition) clearOfCards(position, width, cardHeights[type]);
    const node = { ...makeNode(type, position), selected: true };
    setNodes((old) => [...old.map((item) => ({ ...item, selected: false })), node]);
    setEdges((old) => old.map((edge) => ({ ...edge, selected: false })));
    if (!dropPosition) {
      const zoom = Math.min(Math.max(0.68, flow.getZoom()), (box.width - 32) / width, (box.height - 32) / cardHeights[type]);
      flow.setCenter(position.x + width / 2, position.y + cardHeights[type] / 2, { zoom: Math.max(0.22, zoom), duration: 320 });
    }
    setDirty(true);
    announce(message('Kártya hozzáadva · {0}', message(label[type])));
  }

  function selectNode(node) {
    setNodes((old) => old.map((item) => ({ ...item, selected: item.id === node.id })));
    setEdges((old) => old.map((edge) => ({ ...edge, selected: false })));
    flow.setCenter(node.position.x + (node.measured?.width ?? node.width) / 2, node.position.y + (node.measured?.height ?? cardHeights[node.type]) / 2,
      { zoom: flow.getZoom(), duration: 300 });
    setSearching(false);
    searchInput.current?.blur();
  }

  function openSourceEditor(id, returnTo) {
    const node = current.current.nodes.find((item) => item.id === id);
    if (!node) return;
    selectNode(node);
    setEditor({ id, returnTo });
  }

  function closeNodeEditor(id) {
    setEditor((current) => current?.id === id ? null : current);
  }

  async function exportProject() {
    try {
      const title = name.trim() || project.name;
      const snapshot = serialize(title, nodes, edges, flow.getViewport(), wireStyle, groups);
      await saveLibraryDocument(makeLibraryDocument('project', title, snapshot), null);
      announce("A konfiguráció exportálva.", 'success');
    } catch (issue) {
      announce(message('Mentési hiba · {0}', issue.uiMessage ?? issue.message), 'error');
    }
  }

  function loadProject(next, fitOptions) {
    graphHistory.reset();
    setGroupMoving(false);
    setNodes(next.nodes.map((node, index) => ({ ...localizeDefaultCaption(node), selected: index === 0 })));
    setEdges(next.edges);
    setGroups(next.groups);
    setGroupMode(false);
    setFinishGroupSelection(false);
    setGroupMenu(null);
    setCardMenu(null);
    setEditorNodeId(null);
    setWireStyle(next.wireStyle);
    setRendered((state) => ({ ...state, outputs: {} }));
    setName(next.name);
    setDirty(true);
    requestAnimationFrame(() => {
      if (next.viewport) flow.setViewport(next.viewport);
      else flow.fitView(fitOptions);
    });
  }

  function clearWorkflow() {
    loadProject({ name: newWorkflowName(), nodes: [], edges: [], groups: [], wireStyle, viewport: { x: 0, y: 0, zoom: 1 } });
    announce('Új, üres munkafolyamat létrehozva.', 'success');
    setToast('Új, üres munkafolyamat létrehozva.');
  }

  function startNewWorkflow() {
    if (dirty && nodes.length) setConfirmNew(true);
    else clearWorkflow();
  }

  async function saveThenClear() {
    // A failed or cancelled save keeps the canvas as it is.
    if (await save()) clearWorkflow();
  }

  function openExample() {
    if (dirty && !window.confirm(t("A mintaprojekt megnyitása lecseréli a vászon mentetlen módosításait. Megnyitod a mintát?"))) return;
    loadProject(makeExample(), starterFit);
    announce("A mintaprojekt megnyitva.", 'success');
    setToast("A mintaprojekt megnyitva.");
  }

  function openPreviousStarter() {
    if (dirty && !window.confirm(t("A régi mentés megnyitása lecseréli a vászon mentetlen módosításait. Megnyitod a régi mentést?"))) return;
    loadProject(project.previousStarter, { padding: 0.14, maxZoom: 1 });
    announce("A frissítés előtti vászon megnyitva.", 'success');
    setToast("A régi mentés megnyitva.");
  }

  function loadImportedProject(next, fitOptions = { padding: 0.14, maxZoom: 1 }) {
    if (dirty && !window.confirm(t("A betöltés lecseréli a jelenlegi vásznat. Betöltöd a projektet?"))) return false;
    loadProject(next, fitOptions);
    announce(message('Projekt betöltve · {0}', next.name), 'success');
    setToast("Projekt betöltve.");
    return true;
  }

  async function importProject(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      loadImportedProject(await readPortableProject(await readProjectFile(file)));
    } catch (error) {
      const message = error instanceof SyntaxError ? "A fájl nem érvényes VideoNodes Studio-projekt." : (error.uiMessage ?? error.message);
      setToast(message);
      announce(message, 'error');
    }
  }

  async function runRender(id = availableRenderer?.id) {
    if (busy.current) return;
    const state = current.current;
    const renderer = state.nodes.find((node) => node.id === id && node.type === 'render');
    const settings = renderer?.data ?? defaults.render;
    const { inputs, background, audio } = renderSources(id, state.nodes, state.edges);
    const timeline = makeTimeline(inputs, settings, background, audio);
    const empty = inputs.findIndex(({ text }) => text && !text.text.trim());
    const missing = timeline.scenes.find(({ background }) => background && !usableBackground(background));
    const problem = !renderer || (!timeline.frameCount && empty === -1) ? "Köss szöveg-, háttér- vagy hangkártyát az FFmpeg renderkártyához."
      : empty !== -1 && (timeline.scenes.some(({ text }) => text) || !background) ? message('A {0} bemenetre kötött kártya szövege üres.', scenePort(empty).labelMessage)
      : missing?.background.imageSource === 'ai' ? "Generálj vagy válassz képet a bekötött AI-kártyán."
      : missing && inputs[missing.port].background ? message('Tölts fel egy képet a {0} saját Háttér kártyájára.', scenePort(missing.port).labelMessage)
      : missing ? "Tölts fel egy képet a renderkártyához csatlakoztatott Háttér kártyára." : '';
    const compatibility = renderer && (renderCapabilityIssue(settings, capabilities, timeline.audio.some(({ start, end }) => end > start))
      ?? timelineBackgrounds(timeline).map((background) => backgroundCapabilityIssue(background, capabilities)).find((issue) => issue?.blocking));
    const warning = problem || compatibility?.notice;
    if (warning) { announce(warning, 'error', 'FFmpeg'); setToast(warning); return; }
    busy.current = true;
    const controller = new AbortController();
    renderAbort.current = controller;
    const signature = sceneSignature(id, state.nodes, state.edges);
    const signals = renderSignalEdges(id, timeline.scenes, state.edges, timeline.audio);
    const { container, codec } = formats[settings.format];
    let lastUpdate = 0;
    let lastPhase;
    function report({ progress, phase, prepared = 0, encoded = 0 }) {
      if (controller.signal.aborted) return;
      const now = performance.now();
      if (phase === lastPhase && now - lastUpdate < 100) return;
      lastUpdate = now;
      lastPhase = phase;
      setRendering({ id, progress, phase, signals, scenes: renderSceneProgress(timeline, prepared, encoded) });
    }
    report({ progress: 0, phase: 'FFmpeg betöltése' });
    announce(message('Renderelés elindult · {0} / {1} · {2} · {3} fps', container, codec, settings.resolution.replace('x', ' × '), settings.fps), 'info', 'FFmpeg');
    try {
      const { renderVideo } = await import('./render');
      const { blob, stats, dispose } = await renderVideo(timeline, settings, report, controller.signal);
      if (controller.signal.aborted) {
        await dispose();
        controller.signal.throwIfAborted();
      }
      const currentScene = sameRenderSignature(signature, sceneSignature(id, current.current.nodes, current.current.edges));
      const url = URL.createObjectURL(blob);
      const scenes = renderSceneProgress(timeline, timeline.frameCount, timeline.frameCount);
      const output = { url, dispose, signature, format: settings.format, name: `${fileStem(state.name)}.${settings.format}`, duration: timeline.duration, scenes };
      setRendered((state) => ({
        outputs: currentScene ? { ...state.outputs, [id]: output } : state.outputs,
        pendingDownload: output,
      }));
      setLastRenderStats(stats);
      const sizeInMB = blob.size / 1024 ** 2;
      announce(message('A videó elkészült · {0} · {1} MB', container,
        () => formatNumber(sizeInMB, { minimumFractionDigits: 2, maximumFractionDigits: 2 })), 'success', 'FFmpeg');
      setToast(currentScene ? "A videó elkészült." : "A videó a jelenet korábbi állapotából készült el.");
    } catch (error) {
      if (controller.signal.aborted) {
        announce('A renderelés leállítva.', 'info', 'FFmpeg');
        setToast('A renderelés leállítva.');
      } else {
        announce(message('Renderelési hiba · {0}', error?.uiMessage ?? message(error?.message ?? String(error))), 'error', 'FFmpeg');
        setToast("A renderelés sikertelen. A részletek a konzolban láthatók.");
      }
    } finally {
      renderAbort.current = null;
      busy.current = false;
      setRendering(null);
    }
  }

  function stopRender() {
    const controller = renderAbort.current;
    if (!controller || controller.signal.aborted) return;
    controller.abort();
    setRendering((current) => current && { ...current, phase: 'Renderelés leállítása…', stopping: true });
  }

  function togglePaletteGroup(id, open) {
    if (open !== closedPalette.has(id)) return;
    const next = new Set(closedPalette);
    if (open) next.delete(id);
    else next.add(id);
    setClosedPalette(next);
    try { localStorage.setItem(paletteStorageKey, JSON.stringify([...next])); } catch { /* The choice lasts for this visit. */ }
  }

  const download = (output) => {
    output.downloadUntil = Date.now() + 60_000;
    saveFile(output.url, output.name);
    setRendered((state) => state.pendingDownload === output ? { ...state, pendingDownload: null } : state);
  };
  const startRender = () => runRender(selected?.type === 'render' ? selected.id : undefined);
  const repositoryLabel = t('GitHub-repozitórium megnyitása új lapon');
  return <div className={`studio${fullView ? ' is-full-view' : ''}`}>
    <header className={`topbar${fullView ? ' compact-topbar' : ''}`}>
      {fullView ? <div className="compact-brand">
        <strong className="brand-name">{appName}</strong><span aria-label={t("Verzió {0}", version)}>{version}</span>
      </div> : <div className="brand">
        <img className="brand-mark" src={brandIcon} width={58} height={58} alt="" />
        <div>
          <strong className="brand-name">{appName}</strong>
          <div className="brand-details"><span>{t("Csomópontalapú videó- és mozgógrafikai stúdió")}</span><b>{t("Verzió:")} {version}</b></div>
        </div>
      </div>}
      <div className="header-search-group">
        {!fullView && <a className="icon-button header-repository" href="https://github.com/TTomas65/VideoNodes-Studio"
          target="_blank" rel="noopener noreferrer" aria-label={repositoryLabel} title={repositoryLabel}>
          <Github size={17} aria-hidden="true" />
        </a>}
        <div className="header-search" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setSearching(false); }}>
          <Search size={16} /><input ref={searchInput} tabIndex={fullView ? -1 : undefined} aria-label={t("Kártyák keresése")} placeholder={t("Keresés a vásznon…")} value={query} onFocus={() => setSearching(true)} onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); searchInput.current.blur(); } if (event.key === 'Enter' && searchResults[0]) selectNode(searchResults[0]); }} /><kbd>Ctrl K</kbd>
          {searching && <div className="search-results">{searchResults.length ? searchResults.map((node) => <button type="button" key={node.id} onClick={() => selectNode(node)}><NodeIcon type={node.type} /><span>{t(label[node.type])}{node.type === 'text' && <small>{node.data.text.split('\n')[0]}</small>}</span><ChevronRight size={15} /></button>) : <p>{t("Nincs találat.")}</p>}</div>}
        </div>
      </div>
      {fullView && <AiWorkspaceStatus />}
      {pendingDownload && <button type="button" className="button header-render-download" title={pendingDownload.name}
        onClick={() => download(pendingDownload)}>
        <ArrowDownToLine size={15} aria-hidden="true" /><span>{t("Videó letöltése")}</span>
      </button>}
      {fullView ? <div className="compact-actions" role="group" aria-label={t("Teljes nézet eszközei")}>
        <IconButton icon={PanelLeft} title={t("Kártyatár")} aria-pressed={showSidebar} onClick={() => toggleTemporaryPanel('sidebar')} />
        <IconButton icon={PanelRight} title={t("Tulajdonságpanel")} aria-pressed={showInspector} onClick={() => toggleTemporaryPanel('inspector')} />
        <IconButton icon={Terminal} title={t("Konzol")} aria-pressed={showConsole} onClick={() => toggleTemporaryPanel('console')} />
        <IconButton icon={Search} title={t("Keresés a vásznon")} onClick={() => searchInput.current.focus()} />
        <IconButton icon={FilePlus2} title={t("Új munkafolyamat")} disabled={Boolean(rendering) || isSaving} onClick={startNewWorkflow} />
        <IconButton icon={FolderOpen} title={t("Betöltés")} aria-haspopup="dialog" onClick={() => setGalleryOpen(true)} />
        <IconButton icon={Save} title={isSaving ? t("Mentés folyamatban") : t("Mentés")} disabled={isSaving} onClick={save} />
        <IconButton icon={rendering ? Activity : Play} className="compact-render" title={rendering ? t("Renderelés · {0}%", Math.round(rendering.progress)) : t("Renderelés")} disabled={Boolean(rendering)} onClick={startRender} />
        {rendering && <IconButton icon={Square} className="stop-render" title={t("Renderelés leállítása")} disabled={rendering.stopping} onClick={stopRender} />}
        <IconButton icon={Minimize2} title={t("Vissza az alapnézetbe")} ref={viewButton} onClick={() => changeView(false)} />
      </div> : <div className="top-actions">
        <IconButton icon={Settings2} title={t("Tulajdonságok megjelenítése")} aria-pressed={inspector} onClick={() => setInspector(!inspector)} />
        <button type="button" className="button new-button" aria-label={t("Új munkafolyamat")} title={t("Új munkafolyamat")} disabled={Boolean(rendering) || isSaving} onClick={startNewWorkflow}>
          <FilePlus2 size={15} /><span>{t("Új munkafolyamat")}</span>
        </button>
        <button type="button" className="button load-button" aria-label={t("Betöltés")} aria-haspopup="dialog" onClick={() => setGalleryOpen(true)}>
          <FolderOpen size={15} /><span>{t("Betöltés")}</span>
        </button>
        <button type="button" className="button save-button" disabled={isSaving} aria-label={t("Mentés")} onClick={save}><Save size={15} /><span>{isSaving ? t("Mentés…") : t("Mentés")}</span></button>
        <button type="button" className="button primary" disabled={Boolean(rendering)} onClick={startRender}>
          <Play size={14} fill="currentColor" /><span>{rendering ? `${Math.round(rendering.progress)}%` : t("Renderelés")}</span>
        </button>
        {rendering && <button type="button" className="button stop-render" aria-label={t("Renderelés leállítása")} title={t("Renderelés leállítása")}
          disabled={rendering.stopping} onClick={stopRender}>
          <Square size={12} fill="currentColor" aria-hidden="true" /><span>{t("Leállítás")}</span>
        </button>}
      </div>}
    </header>

    <div className={`workbench${!fullView && showSidebar ? ' show-sidebar' : ''}${!fullView && showInspector ? ' show-inspector' : ''}`}>
      {showSidebar && <aside className="sidebar" aria-label={t("Kártyatár")}>
        <div className="sidebar-top"><LayoutGrid size={16} /><strong>{t("Munkaterület")}</strong><IconButton icon={fullView ? X : PanelLeft} title={t("Oldalsáv elrejtése")} onClick={() => fullView ? setTemporaryPanel(null) : setSidebar(false)} /></div>
        <div className="project-nav"><Folder size={16} /><span>{name || project.name}</span><span className={`status-dot ${dirty ? 'dirty' : ''}`} title={dirty ? t("Módosítások várnak mentésre") : t("Mentve")} /></div>
        <div className="sidebar-title"><span>{t("KÁRTYATÁR")}</span><Grid3X3 size={13} /></div>
        <div className="palette">{paletteGroups.map((group) => <details className="palette-group" key={group.id} open={!closedPalette.has(group.id)}
          onToggle={(event) => togglePaletteGroup(group.id, event.currentTarget.open)}>
          <summary><ChevronRight size={14} aria-hidden="true" /><span>{t(group.title)}</span><small>{group.kinds.length}</small></summary>
          <div className="palette-list">{group.kinds.map((type) => <button type="button" className="palette-item" key={type} draggable onDragStart={(event) => { event.dataTransfer.setData('application/present-fflow', type); event.dataTransfer.effectAllowed = 'copy'; }} onClick={() => addNode(type)} title={t("{0} hozzáadása", t(label[type]))}>
            <NodeIcon type={type} /><span className="palette-text"><strong>{t(label[type])}</strong><small>{t(descriptions[type])}</small></span><Plus className="palette-plus" size={15} />
          </button>)}</div>
        </details>)}</div>
        <div className="sidebar-bottom">
          {fullView && <button type="button" disabled={Boolean(rendering)} onClick={() => { setTemporaryPanel(null); openExample(); }}><LayoutTemplate size={16} /> {t("Mintaprojekt megnyitása")}</button>}
          {project.previousStarter && <button type="button" disabled={Boolean(rendering)} onClick={openPreviousStarter}><History size={16} /> {t("Régi mentés megnyitása")}</button>}
          <button type="button" onClick={() => setGalleryOpen(true)} aria-haspopup="dialog"><ArrowUpFromLine size={16} /> {t("Projekt importálása")}</button>
          <button type="button" onClick={exportProject}><ArrowDownToLine size={16} /> {t("Projekt exportálása")}</button>
          <button type="button" onClick={() => help.current.showModal()}><CircleHelp size={16} /> {t("Súgó")}</button>
        </div>
      </aside>}

      <main className="editor" aria-label={t("Videófolyamat szerkesztője")}>
        {!fullView && <div className="editor-bar">
          <div className="editor-title">{!sidebar && <IconButton icon={PanelLeft} title={t("Oldalsáv megjelenítése")} onClick={() => setSidebar(true)} />}<span className="editor-icon"><Layers3 size={15} /></span><h1>{t("Folyamat")}</h1><span className="editor-breadcrumb"><ChevronRight size={14} />{name || project.name}</span></div>
          <AiWorkspaceStatus />
          <div className="editor-bar-actions">
            <div className="editor-view-actions">
              <button type="button" className="button" ref={viewButton} onClick={() => changeView(true)}><Maximize2 size={14} /> {t("Teljes nézet")}</button>
              <button type="button" className="button" aria-pressed={allPanelsOpen} onClick={togglePanels}><PanelsTopLeft size={14} /> {t("Bővített nézetek")}</button>
              <button type="button" className="button sample-button" aria-label={t("Mintaprojekt megnyitása")} title={t("Mintaprojekt megnyitása")} disabled={Boolean(rendering)} onClick={openExample}><LayoutTemplate size={14} /> {t("Minta")}</button>
            </div>
            <span className="graph-count">{countLabel(nodes.length, '{0} kártya', '{0} kártya (többes)')} <span>·</span> {countLabel(edges.length, '{0} kapcsolat', '{0} kapcsolat (többes)')}</span>
            <IconButton icon={PanelRight} title={t("Tulajdonságpanel")} aria-pressed={inspector} onClick={() => setInspector(!inspector)} />
          </div>
        </div>}

        <div className="flow-canvas" ref={canvas} onDragOver={(event) => { if (event.dataTransfer.types.includes('application/present-fflow')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } }}
          onDrop={(event) => { event.preventDefault(); addNode(event.dataTransfer.getData('application/present-fflow'), flow.screenToFlowPosition({ x: event.clientX, y: event.clientY })); }}>
          <EditorNavigationContext.Provider value={{ destinations: editorDestinations, open: openSourceEditor }}>
          <GraphContext.Provider value={{ nodes, edges, wireStyle, zoom, capabilities, updateNode, updateImage, updateAudio, resizeNode, deleteNode, selectEdge, deleteEdge, restoreEdge, runRender, rendering, outputs, download, activeSignals, reportPreviewSignals,
            editorNodeId, setEditorNodeId, openSourceEditor, closeNodeEditor, applyCardTemplate, addManimImage, disconnectManimInputs }}>
            <ReactFlow className={groupMode ? 'group-selection-mode' : undefined} nodes={nodes} edges={labeledEdges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} colorMode="dark"
              defaultViewport={project.viewport}
              minZoom={0.22} maxZoom={2} nodesDraggable edgesReconnectable={false}
              deleteKeyCode={menuGroup || menuCard || editorNodeId ? null : ['Backspace', 'Delete']}
              onBeforeDelete={() => !editorNodeId && !document.querySelector('dialog[open]')}
              zoomOnDoubleClick={false} onMove={(_, viewport) => setZoom(viewport.zoom)} onInit={(instance) => setZoom(instance.getZoom())}
              selectionOnDrag={groupMode} selectionMode={groupMode ? SelectionMode.Partial : SelectionMode.Full} panOnDrag={!groupMode}
              onSelectionEnd={() => { if (groupMode) setFinishGroupSelection(true); }}
              onPaneClick={fullView ? () => setTemporaryPanel(null) : undefined}
              onNodesChange={handleNodesChange}
              onNodeContextMenu={openCardMenu}
              onEdgesChange={(changes) => { if (changes.some(({ type }) => type === 'remove')) setDirty(true); changeEdges(changes); }}
              isValidConnection={(connection) => canConnect(connection, nodes, edges)}
              onConnect={(connection) => { setEdges((old) => canConnect(connection, nodes, old) ? addEdge({ ...connection, type: edgeType }, old) : old); setDirty(true); announce("Kapcsolat létrehozva."); }}
              ariaLabelConfig={{
                'node.a11yDescription.default': t('Enter a kártya kijelöléséhez. Delete a törléséhez.'),
                'node.a11yDescription.keyboardDisabled': t('A kártya kiválasztásához nyomd meg az Entert vagy a szóközt. A nyílbillentyűkkel mozgathatod, a Delete billentyűvel törölheted. Az Esc megszakítja a műveletet.'),
                'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }) =>
                  t('Kijelölt kártya elmozdítva {0}. Új pozíció: x: {1}, y: {2}.', t(moveDirections[direction] ?? direction), x, y),
                'edge.a11yDescription.default': t('Enter a kapcsolat kijelöléséhez. Delete a törléséhez.'),
                'minimap.ariaLabel': t('Vászon térképe'),
                'handle.ariaLabel': t('Csatlakozó'),
              }}>
              <Background gap={canvasGrid} size={canvasDot} offset={canvasDot / 2 - canvasGrid / 2} color="#f0f2f9b3" />
              <CardGroupOverlay groups={groups} nodes={nodes} flow={flow} onMove={moveGroup} onMoveEnd={() => setGroupMoving(false)} selecting={groupMode}
                onOpen={(id, anchor) => setGroupMenu({ id, anchor })} />
              {nodes.length > 0 && <MiniMap position="bottom-right" ariaLabel={t("Vászon térképe")} nodeColor={(node) => node.type === 'video' ? '#829cc2' : '#929aa4'} nodeBorderRadius={6} maskColor="rgba(18,20,23,.53)" pannable zoomable />}
            </ReactFlow>
          </GraphContext.Provider>
          </EditorNavigationContext.Provider>
          {nodes.length === 0 && <div className="empty-graph"><Layers3 size={23} /><strong>{t("A vászon üres")}</strong><span>{t("Adj hozzá egy kártyát a kártyatárból.")}</span><button className="button" type="button" onClick={() => addNode('text')}><Plus size={15} /> {t("Szövegkártya")}</button></div>}
          <div className="viewport-controls">
            <IconButton icon={Minus} title={t("Kicsinyítés")} onClick={() => flow.zoomOut({ duration: 160 })} />
            <button type="button" className="zoom-value" title={t("Nagyítás visszaállítása")} onClick={() => flow.zoomTo(1, { duration: 160 })}>{Math.round(zoom * 100)}%</button>
            <IconButton icon={Plus} title={t("Nagyítás")} onClick={() => flow.zoomIn({ duration: 160 })} />
            <IconButton icon={Focus} className="fit-canvas" title={t("Minden kártya a nézetbe")} onClick={() => flow.fitView({ padding: 0.13, maxZoom: 1, duration: 260 })} />
            <div className="canvas-arrangement" role="group" aria-label={t("Vászon rendezése")}>
              <IconButton icon={AlignHorizontalDistributeCenter} aria-label={t('Kártyák automatikus elrendezése')}
                title={t('Következő elrendezés · {0}', t(cardArrangements[arrangementModes[arrangement]]))}
                disabled={!nodes.length} onClick={arrangeWorkspace} />
              <IconButton icon={CornerDownRight} title={t("Derékszögű összekötések")} aria-pressed={wireStyle === 'orthogonal'} onClick={toggleWireStyle} />
              <IconButton icon={Group} title={t("Kártyák csoportosítása")} disabled={nodes.length < 2} aria-pressed={groupMode} onClick={toggleGroupSelection} />
            </div>
            <div className="canvas-arrangement" role="group" aria-label={t("Vászon szerkesztési előzményei")}>
              <IconButton icon={Undo2} title={t("Visszavonás")} aria-keyshortcuts="Control+Z Meta+Z"
                disabled={!graphHistory.canUndo} onClick={() => stepGraphHistory()} />
              <IconButton icon={Redo2} title={t("Újra végrehajtás")} aria-keyshortcuts="Control+Y Control+Shift+Z Meta+Shift+Z"
                disabled={!graphHistory.canRedo} onClick={() => stepGraphHistory(true)} />
            </div>
          </div>
          {groupMode && <div className="group-selection-hint" role="status">{t("Húzz kijelölőkeretet legalább két kártya köré.")} <kbd>Esc</kbd> {t("a kilépéshez.")}</div>}
          {toast && <div className="toast" role="status">{t(toast)}<IconButton icon={X} title={t('Értesítés bezárása')} onClick={() => setToast('')} /></div>}
        </div>

        {showConsole && <section className={`console${consoleExpanded ? '' : ' collapsed'}`} aria-label={t("Konzol")}>
          <div className="console-bar">
            <IconButton icon={fullView ? X : consoleOpen ? ChevronDown : ChevronRight} title={fullView ? t("Konzol bezárása") : consoleOpen ? t("Konzol összecsukása") : t("Konzol megnyitása")}
              aria-expanded={consoleExpanded} onClick={() => fullView ? setTemporaryPanel(null) : setConsoleOpen(!consoleOpen)} />
            <button type="button" className={consoleTab === 'console' ? 'active' : ''} onClick={() => { setConsoleTab('console'); if (!fullView) setConsoleOpen(true); }}><Terminal size={15} /> {t("Konzol")} <span className="log-count">{logs.length}</span></button>
            <button type="button" className={consoleTab === 'render' ? 'active' : ''} onClick={() => { setConsoleTab('render'); if (!fullView) setConsoleOpen(true); }}><Activity size={15} /> {t("Renderelés")}</button>
            <span className="console-spacer" />
            {overallProgress !== undefined && <span className="console-percent" title={t("Teljes renderelés")}>{Math.round(overallProgress)}%</span>}
            <IconButton icon={Trash2} size={14} title={t("Napló ürítése")} onClick={() => setLogs([])} />
          </div>
          {consoleExpanded && <div className="console-content" role="log" aria-label={t("Eseménynapló")}>
            {[...shownLogs].reverse().map((entry) => <div className={`log-row ${entry.kind}`} key={entry.id}><span className="log-indicator" /><time>{formatDate(entry.at, timeOptions)}</time><span className="log-area">{t(entry.area)}</span><span>{t(entry.message)}</span></div>)}
            {shownLogs.length === 0 && <div className="console-empty">{t("Még nincs bejegyzés.")}</div>}
          </div>}
          {overallProgress !== undefined && <div className="render-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(overallProgress)} aria-label={t("Teljes renderelés")}><span style={{ width: `${overallProgress}%` }} /></div>}
        </section>}
      </main>

      {showInspector && <aside className="inspector" aria-label={t("Tulajdonságok")}>
        <header className="inspector-header"><Settings2 size={17} /><h2>{t("Tulajdonságok")}</h2><IconButton icon={X} title={t("Tulajdonságpanel bezárása")} onClick={() => fullView ? setTemporaryPanel(null) : setInspector(false)} /></header>
        <details open><summary><Folder size={15} /> {t("Projekt")} <ChevronDown size={14} /></summary><div className="detail-body">
          <label className="field">{t("Projekt neve")}<input className="name-input" value={name} maxLength={64} onChange={(event) => { setName(event.target.value); setDirty(true); }} onBlur={() => setName((old) => old.trim() || project.name)} /></label>
          <div className="detail-row"><span>{t("Állapot")}</span><span><span className={`status-dot ${dirty ? 'dirty' : ''}`} />{dirty ? t("Mentésre vár") : t("Mentve")}</span></div>
        </div></details>
        <details open><summary><Settings size={15} /> {t('Rendszerbeállítások')} <ChevronDown size={14} /></summary><div className="detail-body">
          <label className="field">{t('Nyelv')}<Select aria-label={t('Nyelv')} value={language} onChange={(event) => setLanguage(event.target.value)}>
            {Object.entries(languages).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
          </Select></label>
          <SaveLibrarySettings />
          <AiConnectionSettings />
        </div></details>
        <details><summary><Layers3 size={15} /> {t("Kijelölés")} <ChevronDown size={14} /></summary><div className="detail-body">
          {selected ? <><div className="selected-node"><NodeIcon type={selected.type} /><strong>{t(label[selected.type])}</strong></div>
            {selected.type === 'text' && Object.entries(captionPhases).map(([phase, { label }]) =>
              <div className="detail-row" key={phase}><span>{t(label)}</span><span>{t(captionEffects(phase, selected.data.extensions)[phaseFor(selected.data, phase).effect])}</span></div>)}
            {selected.type === 'transition' && <div className="detail-row"><span>{t("Váltási effekt")}</span><span>{t(transitionEffects[selected.data.effect])}</span></div>}
            {selected.type === 'render' && <div className="detail-row"><span>{t("Felbontás")}</span><span>{t(resolutions[selected.data.resolution].label)}</span></div>}
            <button className="detail-delete" type="button" onClick={() => deleteNode(selected.id)}><Trash2 size={14} /> {t("Kártya törlése")}</button></>
            : selectedEdge ? <><div className="detail-row">{t("Kijelölt kapcsolat")}</div><button className="detail-delete" type="button" onClick={() => deleteEdge(selectedEdge.id)}><Trash2 size={14} /> {t("Kapcsolat törlése")}</button></>
              : <p className="detail-empty">{t("Jelölj ki egy kártyát vagy kapcsolatot a vásznon.")}</p>}
        </div></details>
        <details open><summary><FileVideo size={15} /> {t("Renderelés")} <ChevronDown size={14} /></summary><div className="detail-body">
          <div className="detail-row"><span>{t("Motor")}</span><span>FFmpeg</span></div>
          <div className="detail-row"><span>{t("Kimenet")}</span><span>{renderFormat.container} · {renderFormat.codec}</span></div>
          <div className="detail-row"><span>{t("Állapot")}</span><span>{t(rendering?.phase ?? (result ? 'Elkészült' : 'Készen áll'))}</span></div>
          {result && <button className="detail-delete" type="button" onClick={() => download(result)}><ArrowDownToLine size={14} /> {t('{0} letöltése', formats[result.format].container)}</button>}
        </div></details>
        <SystemDiagnostics caps={capabilities} onRefresh={refreshCapabilities} stats={lastRenderStats} />
        <div className="inspector-bottom"><button type="button" onClick={() => help.current.showModal()}><Command size={14} /> {t("Billentyűparancsok")}</button></div>
      </aside>}
    </div>

    {!fullView && <footer className="statusbar"><span><span className={`status-dot ${rendering ? 'working' : ''}`} />{t(rendering?.phase ?? 'Munkatér kész')}</span><span><Activity size={13} /> FFmpeg <span className="status-sep" /> {dirty ? t("Nincs mentve") : <><Check size={13} /> {t("Projekt mentve")}</>}</span></footer>}
    <input hidden ref={importInput} type="file" accept={libraryFileAccept} onChange={importProject} />
    {galleryOpen && <BackupGallery onSelect={(next, entry) => loadImportedProject(next, entry.source === 'starter' ? starterFit : undefined)}
      onImportFile={() => importInput.current.click()} onClose={() => setGalleryOpen(false)} />}
    {menuCard && <CardContextMenu x={cardMenu.x} y={cardMenu.y} title={t(label[menuCard.type])} pinned={Boolean(menuCard.pinned)}
      onDuplicate={() => duplicateNode(menuCard.id)} onDelete={() => deleteNode(menuCard.id)} onPin={(pinned) => pinNode(menuCard.id, pinned)}
      onClose={() => setCardMenu(null)} />}
    {confirmNew && <NewWorkflowDialog onSave={saveThenClear} onDiscard={clearWorkflow} onClose={() => setConfirmNew(false)} />}
    {menuGroup && <CardGroupDialog key={menuGroup.id} group={menuGroup} anchor={groupMenu.anchor} onClose={() => setGroupMenu(null)}
      onApply={updateGroup} onDissolve={dissolveGroup} />}
    <dialog ref={help} className="help-dialog"><header><h2>{t("A munkatér használata")}</h2><IconButton icon={X} title={t("Súgó bezárása")} onClick={() => help.current.close()} /></header>
      <p>{t("A kártyát a fejlécével mozgathatod, a jobb alsó sarkát húzva méretezheted. A vezeték középső pontjára kattintva megjelenik a Törlés gomb.")}</p>
      <p>{t("Csoportosításhoz kattints a vászon alján a csoportosítás ikonjára, és húzz egy kijelölőkeretet. A keretet a Shift billentyűvel is megrajzolhatod, majd az ikonnal csoportosíthatod a kijelölt kártyákat. A csoportot a fejlécénél fogva mozgathatod.")}</p>
      <p>{t("A Szöveg kártyákat a Jelenet bemenetekre, az Átmenet kártyákat a jelenetek közötti, jobb oldali bemenetekre kösd. A jelenetek sorszám szerint követik egymást. A Háttér bemenet az egész videóhoz ad hátteret. Szabad Háttér bemenetnél a videó háttere fekete.")}</p>
      <dl><dt>{t("Projekt mentése")}</dt><dd><kbd>Ctrl</kbd> + <kbd>S</kbd></dd><dt>{t("Keresés")}</dt><dd><kbd>Ctrl</kbd> + <kbd>K</kbd></dd><dt>{t("Kijelölés törlése")}</dt><dd><kbd>Delete</kbd></dd><dt>{t("Nagyítás")}</dt><dd>{t("Egérgörgő")}</dd></dl>
    </dialog>
  </div>;
}

const root = createRoot(document.getElementById('root'));
getInitialProject().then((project) => {
  const initial = { ...project, nodes: project.nodes.map(localizeDefaultCaption) };
  root.render(<ReactFlowProvider><App project={initial} /></ReactFlowProvider>);
});
