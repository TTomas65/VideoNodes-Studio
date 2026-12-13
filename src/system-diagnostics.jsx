import { useEffect, useState } from 'react';
import { Box, ChevronDown, Cpu, Layers3, RefreshCw, TriangleAlert } from 'lucide-react';
import { formatNumber, t } from './i18n';
import { probeBrowser, probeWebGpu, supports, vantaWebGl } from './browser-capabilities';
import { formats } from './project';

const graphics = [['webgl', 'WebGL', Box], ['webgl2', 'WebGL 2', Layers3], ['webgpu', 'WebGPU', Cpu]];
const labels = {
  on: 'Elérhető', limited: 'Korlátozott', off: 'Nem elérhető', waiting: 'Ellenőrzés',
};
const detailRows = [
  ['canvas2d', 'Canvas 2D'], ['jpeg', 'JPEG képkockák'], ['webCodecs', 'WebCodecs'],
  ['wasm', 'WebAssembly'], ['worker', 'Háttérfolyamat (Worker)'],
  ['audioWaveform', 'Hanghullám-elemzés'], ['audioMix', 'Web Audio keverés'],
  ['mp4', 'MP4 / H.264 lejátszás'], ['webm', 'WebM / VP9 lejátszás'],
];

export function useBrowserCapabilities() {
  const [caps, setCaps] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      const detected = probeBrowser();
      setCaps(detected);
      probeWebGpu().then((webgpu) => {
        if (active) setCaps({ ...detected, webgpu });
      });
    }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, [revision]);
  return [caps, () => {
    setCaps((old) => old ? { ...old, webgpu: { status: 'waiting' } } : old);
    setRevision((value) => value + 1);
  }];
}

export function CapabilityWarning({ issue }) {
  if (!issue) return null;
  return <p className="compatibility-warning" role="status"><TriangleAlert size={14} aria-hidden="true" /><span>{t(issue.notice)}</span></p>;
}

function Status({ state, dot = true }) {
  return <span className="capability-status" data-state={state}>{dot && <span className="capability-led" aria-hidden="true" />}{t(labels[state])}</span>;
}

function CapabilityDetails({ caps }) {
  const gl = caps && vantaWebGl(caps);
  return <div className="capability-details">
    <dl>
      {detailRows.map(([key, label]) => <div key={key}><dt>{t(label)}</dt><dd><Status state={caps ? caps[key] ? 'on' : 'off' : 'waiting'} /></dd></div>)}
      <div><dt>{t('Vanta.js 3D effektek')}</dt><dd><Status state={gl?.status ?? 'waiting'} /></dd></div>
      {supports(gl) && <div><dt>{t('Lebegőpontos textúrák (Madárraj)')}</dt><dd><Status state={gl.floatTextures ? 'on' : 'off'} /></dd></div>}
      {supports(caps?.webgpu) && <div><dt>WebGPU shader-f16</dt><dd><Status state={caps.webgpu.shaderF16 ? 'on' : 'off'} /></dd></div>}
      {caps?.canvas2d && <div><dt>Gradient Lab</dt><dd>{supports(caps.webgl) ? 'WebGL' : t('Canvas 2D tartalék')}</dd></div>}
    </dl>
    {caps?.webgpu.detail && <p>{t(caps.webgpu.detail)}</p>}
    <p>{t('A képkockákat a WebGPU állítja össze, ha elérhető. Automatikus exportnál a böngésző videókódolóját is használhatja a program.')}</p>
  </div>;
}

function RenderMeasurement({ stats }) {
  const decimal = { maximumFractionDigits: 1 };
  return <div className="diagnostic-render">
    <h4>{t('Utolsó renderelés')}</h4>
    {stats ? <>
      <p className="diagnostic-render-context">{formats[stats.format].container} · {stats.resolution.replace('x', ' × ')} · {stats.fps} fps</p>
      <dl>
        {stats.compositor && <div><dt>{t('Képkockák összeállítása')}</dt><dd>{stats.compositor}</dd></div>}
        {stats.encoder && <div><dt>{t('Kódolómotor')}</dt><dd>{stats.encoder}</dd></div>}
        <div><dt>{t('Képkocka-előkészítés')}</dt><dd><strong>{stats.preparationMs > 0
          ? t('{0} kép/mp', formatNumber(stats.preparedFrames * 1000 / stats.preparationMs, decimal)) : '—'}</strong></dd></div>
        <div><dt>{t('Előkészített képkockák')}</dt><dd>{formatNumber(stats.preparedFrames)} / {formatNumber(stats.outputFrames)}</dd></div>
        <div><dt>{t('Teljes exportidő')}</dt><dd>{t('{0} mp', formatNumber(stats.totalMs / 1000, decimal))}</dd></div>
      </dl>
    </> : <p>{t('Az első sikeres export után jelenik meg.')}</p>}
  </div>;
}

export function SystemDiagnostics({ caps, onRefresh, stats }) {
  const [expanded, setExpanded] = useState(false);
  const title = t('Böngészőképességek');
  const hungarianStart = 'Böngésző';
  return <details className="browser-capabilities" open>
    <summary><Cpu size={15} aria-hidden="true" />
      <span>{title.startsWith(hungarianStart) ? <>{hungarianStart}<wbr />{title.slice(hungarianStart.length)}</> : title}</span>
      <ChevronDown size={13} aria-hidden="true" />
    </summary>
    <section className="detail-body system-diagnostics" aria-label={title}>
      <button type="button" className="icon-button capability-refresh" aria-label={t('Képességteszt újraindítása')} title={t('Képességteszt újraindítása')}
        disabled={!caps || caps.webgpu.status === 'waiting'} onClick={onRefresh}><RefreshCw size={13} /></button>
      <ul className="capability-engines">
        {graphics.map(([key, label, Icon]) => {
          const result = caps?.[key];
          const state = result?.status ?? 'waiting';
          return <li key={key} data-state={state} title={result?.detail ? t(result.detail) : undefined}>
            <span className="capability-lamp" aria-hidden="true" />
            <strong>{label}</strong><Icon className="capability-engine-icon" size={23} strokeWidth={1.6} aria-hidden="true" />
            <Status state={state} dot={false} />
          </li>;
        })}
      </ul>
      <button className="detail-delete capability-expand" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {t('Kompatibilitási részletek')}<ChevronDown size={13} aria-hidden="true" />
      </button>
      {expanded && <CapabilityDetails caps={caps} />}
      <RenderMeasurement stats={stats} />
    </section>
  </details>;
}
