import { useEffect, useRef, useState } from 'react';
import { bakeTexturePreview } from './texture-bake';

export function useTextureLivePreview(source, options, enabled) {
  const [frame, setFrame] = useState(null);
  const runner = useRef(null);
  useEffect(() => {
    setFrame(null);
    if (!source || !enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let active = false;
    let pending;
    async function render() {
      active = true;
      while (pending && !signal.aborted) {
        const settings = pending;
        pending = null;
        try {
          const maps = await bakeTexturePreview(source, settings, signal);
          if (!signal.aborted) setFrame({ source, maps });
        } catch (issue) {
          if (!signal.aborted) setFrame({ source, error: issue.uiMessage ?? 'Az anyag előnézete sikertelen.' });
        }
      }
      active = false;
    }
    runner.current = (settings) => {
      pending = settings;
      if (!active) void render();
    };
    return () => { controller.abort(); runner.current = null; };
  }, [source, enabled]);
  useEffect(() => { runner.current?.(options); }, [source, enabled, options]);
  return enabled && frame?.source === source ? frame : null;
}
