import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from './i18n';
import { RangeInput } from './range-input';
import { bakeTexturePreview } from './texture-bake';
import { prepareTextureMaterial } from './texture-materials';
import { initialSampleLight, initialSampleTurn, makeTextureSample, renderTextureStudio } from './texture-sample';

function displayFrame(canvas, image) {
  if (canvas.width !== image.width) canvas.width = image.width;
  if (canvas.height !== image.height) canvas.height = image.height;
  canvas.getContext('2d', { alpha: false }).drawImage(image, 0, 0);
}

export default function TexturePreview({ material, live, liveMaps, source, bake, surface, optics, shape, renderRequest, hidden }) {
  const canvas = useRef(null);
  const stage = useRef(null);
  const pointer = useRef(null);
  const completedRequest = useRef(0);
  const studio = useRef(null);
  const [decoded, setDecoded] = useState(null);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(null);
  const [renderError, setRenderError] = useState(false);
  const [light, setLight] = useState(initialSampleLight);
  const [turn, setTurn] = useState(initialSampleTurn);
  const { maps, resolution } = material ?? {};
  const visibleMaps = liveMaps ?? maps;
  const cube = shape === 'cube';
  const rendering = t(cube ? 'Anyagkocka renderelése…' : 'Anyaggömb renderelése…');

  useLayoutEffect(() => () => { stage.current?.sample.dispose(); stage.current = null; }, []);
  useEffect(() => {
    if (!visibleMaps) return;
    let active = true;
    if (liveMaps) setDecoded({ maps: visibleMaps, images: liveMaps });
    else {
      prepareTextureMaterial({ maps, resolution }, true).then(images => {
        if (active) setDecoded({ maps: visibleMaps, images });
      }).catch(() => {
        if (active) { setDecoded(null); setReady(false); }
      });
    }
    return () => { active = false; };
  }, [visibleMaps, liveMaps, maps, resolution]);

  useLayoutEffect(() => {
    setProgress(null);
    setRenderError(false);
    if (hidden || completedRequest.current === renderRequest) return;
    completedRequest.current = renderRequest;
    const controller = new AbortController();
    const { signal } = controller;
    studio.current = controller;
    setProgress(0);
    async function render() {
      try {
        const images = live
          ? await bakeTexturePreview(source, bake, signal, Math.min(1024, bake.resolution))
          : await prepareTextureMaterial({ maps, resolution });
        signal.throwIfAborted();
        const frame = await renderTextureStudio(images, { light, turn, surface, optics, shape }, signal, setProgress);
        signal.throwIfAborted();
        displayFrame(canvas.current, frame);
        setReady(true);
      } catch {
        if (!signal.aborted) {
          studio.current = null;
          setRenderError(true);
        }
      } finally {
        if (!signal.aborted) setProgress(null);
      }
    }
    void render();
    return () => {
      controller.abort();
      studio.current = null;
    };
  }, [renderRequest, hidden, light, turn, surface, optics, shape, live, source, bake, maps, resolution]);

  useLayoutEffect(() => {
    if (!decoded || !visibleMaps || decoded.maps !== visibleMaps || hidden || studio.current) return;
    try {
      stage.current ??= { sample: makeTextureSample(document.createElement('canvas'), 444) };
      if (stage.current.images !== decoded.images) {
        stage.current.sample.setMaterial(decoded.images);
        stage.current.images = decoded.images;
      }
      displayFrame(canvas.current, stage.current.sample.draw({ light, turn, surface, optics, shape }));
      setReady(true);
    } catch {
      stage.current?.sample.dispose();
      stage.current = null;
      setReady(false);
    }
  }, [decoded, visibleMaps, light, turn, surface, optics, shape, renderRequest, hidden, renderError]);

  const fallback = maps?.baseColor.src ?? source?.src;
  return <div className="texture-sphere" hidden={hidden} aria-busy={progress !== null || visibleMaps !== decoded?.maps}>
    {!ready && fallback && <img src={fallback} alt={t('Alapszín')} />}
    <canvas ref={canvas} hidden={!ready} aria-label={t(cube ? 'Megvilágított anyagkocka talapzaton' : 'Megvilágított anyaggömb talapzaton')}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        pointer.current = { x: event.clientX, turn };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event => {
        if (pointer.current) setTurn(pointer.current.turn + (event.clientX - pointer.current.x) * .014);
      }} onLostPointerCapture={() => { pointer.current = null; }} />
    {progress !== null && <div className="texture-progress" role="status">
      <span>{rendering} {Math.round(progress * 100)}%</span>
      <progress value={progress} max={1} aria-label={rendering} />
    </div>}
    {renderError && <p className="library-note" role="alert">{t(cube ? 'Az anyagkocka renderelése sikertelen.' : 'Az anyaggömb renderelése sikertelen.')}</p>}
    {ready && <label className="background-slider"><span>{t('Fény iránya')}<span>{light}°</span></span>
      <RangeInput value={light} min={-180} max={180} onChange={event => setLight(Number(event.target.value))} />
    </label>}
  </div>;
}
