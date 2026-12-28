// Whether the app is served from this computer: only then can it start local programs and download web pages.
import { useEffect, useState } from 'react';

export const localOnly = 'Ez csak a saját gépen futtatott alkalmazásban használható (npm run dev vagy npm run preview, localhost címen).';

let probe;
export function hasLocalServer() {
  probe ??= fetch('/api/videonodes/web/status', { method: 'POST', cache: 'no-store', headers: { 'X-VideoNodes-Local': 'web' } })
    .then((response) => response.ok && response.json()).then((result) => result?.local === true).catch(() => false);
  return probe;
}

/** `null` while it is being checked. */
export function useLocalServer() {
  const [local, setLocal] = useState(null);
  useEffect(() => {
    let active = true;
    hasLocalServer().then((found) => { if (active) setLocal(found); });
    return () => { active = false; };
  }, []);
  return local;
}
