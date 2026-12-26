import { localizedError, t } from './i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { backgroundImageSources, backgroundLayers, loadImage } from './background';
import { backgroundPatternLoads } from './background-patterns';
import { resolutions } from './project';
import { makeScene, makeTimelineScene } from './scene';
import { getCompositorEngine } from './gpu-compositor';
import { loadCaptionFonts } from './caption-fonts';
import { timelineBackgrounds, timelineCaptions } from './timeline';
import { drawLayerEffect } from './layer-effect-render';

// Opening a long media bin should not start a full set of decoders alongside playback.
const thumbnailLanes = [Promise.resolve(), Promise.resolve()];

export function Preview({ text, timeline, settings, background, time, idleTime, duration, size, interaction, canvasEvents, layerEdit, onReady, playing = false, motionProxies, snapshot = false, transparent = false, displayEffect, label = t("Animáció előnézete") }) {
  const canvas = useRef(null);
  const gpuCanvas = useRef(null);
  const effectCanvas = useRef(null);
  const draw = useRef(null);
  const latestFrame = useRef({ time, interaction, idleTime, layerEdit, playing, displayEffect });
  const readyCallback = useRef(onReady);
  readyCallback.current = onReady;
  const interactive = Boolean(interaction);
  const [error, setError] = useState(null);
  const backgrounds = useMemo(() => timeline ? timelineBackgrounds(timeline).flatMap(backgroundLayers) : backgroundLayers(background), [timeline, background]);
  const sources = useMemo(() => backgroundImageSources(backgrounds), [backgrounds]);
  const resolution = resolutions[settings.resolution];
  const width = Math.round(size * Math.min(1, resolution.width / resolution.height));
  const height = Math.round(width * resolution.height / resolution.width);

  useEffect(() => {
    let alive = true;
    let disposePaint;
    let removeListener;
    let announced = false;
    function firstFrame() {
      if (announced) return;
      announced = true;
      if (snapshot) { disposePaint?.(); draw.current = null; }
      readyCallback.current?.();
    }
    setError(null);
    const report = (issue, retry = false) => {
      if (!retry) draw.current = null;
      setError(issue.uiMessage ?? issue.message);
    };
    const update = ([entries, engine]) => {
      if (!alive) return;
      try {
        const context = canvas.current.getContext('2d');
        if (!context) throw localizedError('A kártya képi megjelenítéséhez Canvas 2D szükséges.');
        const images = new Map(entries);
        const paint = timeline ? makeTimelineScene(canvas.current, timeline, images, { transparent, engine, preview: true, display: gpuCanvas.current, motionProxies })
          : makeScene(canvas.current, text, background, images, duration, { transparent, interactive });
        let current = true;
        let next;
        let decoding = false;
        let preparedTime;
        let preparedPlaying;
        let failed = false;
        disposePaint = () => { current = false; paint.close?.(); };
        draw.current = paint.prepare ? async (frame) => {
          next = frame;
          if (decoding) return;
          decoding = true;
          try {
            while (current && next) {
              const { time, interaction, idleTime, layerEdit, playing, displayEffect } = next;
              next = null;
              if (preparedTime !== time || preparedPlaying !== playing) {
                await paint.prepare(time, playing);
                preparedTime = time;
                preparedPlaying = playing;
              }
              if (current) presented(paint(time, interaction, idleTime, layerEdit), displayEffect, idleTime ?? time);
            }
          } catch (issue) {
            if (current) {
              failed = true;
              report(issue, paint.hasLiveVideo);
            }
          } finally {
            decoding = false;
          }
        } : (frame) => {
          try { presented(paint(frame.time, frame.interaction, frame.idleTime, frame.layerEdit), frame.displayEffect, frame.idleTime ?? frame.time); }
          catch (issue) { report(issue); }
        };
        function presented(direct, visualEffect, effectTime) {
          if (failed) { failed = false; setError(null); }
          let visible = direct || canvas.current;
          const result = visualEffect && effectCanvas.current;
          if (result) {
            const target = result.getContext('2d');
            target.clearRect(0, 0, width, height);
            drawLayerEffect(target, visible, visualEffect, effectTime);
            visible = result;
          }
          canvas.current.hidden = visible !== canvas.current;
          if (gpuCanvas.current) gpuCanvas.current.hidden = visible !== gpuCanvas.current;
          if (effectCanvas.current) effectCanvas.current.hidden = visible !== effectCanvas.current;
          const backend = paint.backend?.() ?? 'Canvas 2D';
          if (visible.dataset.renderer !== backend) visible.dataset.renderer = backend;
          firstFrame();
        }
        if (engine?.usable) {
          const redraw = () => { preparedTime = undefined; draw.current?.(latestFrame.current); };
          engine.events.addEventListener('lost', redraw);
          removeListener = () => engine.events.removeEventListener('lost', redraw);
        }
        return draw.current(latestFrame.current);
      } catch (issue) {
        report(issue);
      }
    };
    const start = () => alive && Promise.all([
        Promise.all(sources.map(async src => [src, await loadImage(src).catch(() => null)])),
        timeline && !snapshot ? getCompositorEngine() : null,
        loadCaptionFonts(timeline ? timelineCaptions(timeline) : [text]),
        ...backgroundPatternLoads(backgrounds),
      ]).then(update).catch(issue => { if (alive) report(issue); });
    if (snapshot) thumbnailLanes.push(thumbnailLanes.shift().then(start));
    else start();
    return () => { alive = false; draw.current = null; removeListener?.(); disposePaint?.(); };
  }, [text, timeline, settings, background, backgrounds, sources, duration, width, height, interactive, transparent, snapshot, motionProxies,
    snapshot ? time : undefined]);

  useEffect(() => {
    latestFrame.current = { time, interaction, idleTime, layerEdit, playing, displayEffect };
    draw.current?.(latestFrame.current);
  }, [time, interaction, idleTime, layerEdit, playing, displayEffect]);
  const props = { width, height, 'aria-label': error ? t(error) : label, 'data-preview-surface': '', 'data-alpha-preview': transparent || undefined, ...canvasEvents };
  return <><canvas ref={canvas} {...props} />
    {timeline && !snapshot && <canvas ref={gpuCanvas} hidden {...props} />}
    {displayEffect && <canvas ref={effectCanvas} hidden {...props} />}
    {error && <span className="preview-status" role="status">{t(error)}</span>}</>;
}
