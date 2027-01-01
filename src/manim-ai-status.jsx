// What an AI request is doing while it runs, and what it took once it has finished.
import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { formatNumber, t } from './i18n';

const stages = {
  start: 'Kérés előkészítése…',
  connect: 'Kapcsolódás az AI-szolgáltatáshoz…',
  wait: 'Elküldve, várakozás a modell válaszára…',
  think: 'A modell gondolkodik…',
  write: 'A válasz érkezik…',
  draw: 'A kép készül…',
  web: 'A modell az interneten olvas…',
  check: 'Az elkészült kód futtatásos ellenőrzése…',
  sound: 'A hangmodell dolgozik…',
  review: 'A modell átnézi az elkészült képkockákat…',
};

/** State of the running request: `begin` starts it, `progress` updates it, `end` clears it. */
export function useAiRun() {
  const [run, setRun] = useState(null);
  return {
    run,
    begin: () => setRun({ stage: 'start', started: Date.now(), signal: Date.now() }),
    progress: (patch) => setRun((current) => current && { ...current, ...patch, signal: Date.now() }),
    end: () => setRun(null),
  };
}

const elapsed = (milliseconds) => {
  const seconds = Math.round(milliseconds / 1000);
  return seconds < 60 ? t('{0} mp', seconds) : t('{0} p {1} mp', Math.floor(seconds / 60), seconds % 60);
};
const count = (value) => formatNumber(value, { maximumFractionDigits: 0 });

export function AiProgress({ run }) {
  const [now, setNow] = useState(Date.now());
  const box = useRef(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    box.current?.scrollIntoView({ block: 'nearest' });
    return () => clearInterval(timer);
  }, []);
  const quiet = Math.max(0, now - run.signal);
  return <div ref={box} className="manim-ai-progress" role="status">
    <p><LoaderCircle size={14} className="manim-spin" /><strong>{t(stages[run.stage])}</strong></p>
    <ul>
      {run.page && <li className="manim-ai-page">{t('Megnyitott oldal vagy keresés: {0}', run.page)}</li>}
      {run.repair && <li>{t('Hibajavító kör: a hibás kód visszament a modellnek.')}</li>}
      {run.call > 0 && <li>{t('{0}. kérés a modellhez', run.call)}</li>}
      {run.thinking > 0 && <li>{t('Gondolkodás: {0} karakter', count(run.thinking))}</li>}
      {run.chars > 0 && <li>{t('Beérkezett válasz: {0} karakter', count(run.chars))}</li>}
      {run.stage === 'check' && <li>{t('{0}/{1}. blokk: {2}', run.checked, run.total, run.block || '–')}</li>}
      {run.stage === 'sound' && <li>{t('{0}/{1}. hang: {2}', run.checked, run.total, run.block || '–')}</li>}
      {run.status && <li>{t('T3 Code feladatállapot: {0}', run.status)}</li>}
      <li>{t('Eltelt idő: {0}', elapsed(now - run.started))}</li>
    </ul>
    <small>{quiet < 8000 ? t('Dolgozik, a kapcsolat él.')
      : t('{0} óta nincs új jelzés. A kérés még fut; hosszú válasznál ez előfordulhat, legfeljebb 5 percig vár.', elapsed(quiet))}</small>
  </div>;
}

// With a subscription there is no charge per request; what the API would have charged is only shown for comparison.
function cost(stats) {
  const dollars = (value) => `$${formatNumber(value, { maximumFractionDigits: 6 })}`;
  if (stats.plan != null) {
    const included = stats.plan ? t('az előfizetés része ({0})', stats.plan) : t('az előfizetés része');
    return stats.listCost != null ? `${included} · ${t('API-áron kb. {0}', dollars(stats.listCost))}` : included;
  }
  return stats.cost != null ? dollars(stats.cost) : t('nem meghatározható');
}

export function AiStats({ stats }) {
  const tokens = stats.input != null || stats.output != null;
  const rows = [
    ['Modell', [stats.model, stats.service].filter(Boolean).join(' · ')],
    ['Teljes idő', elapsed(stats.totalMs)],
    ['Ebből AI-válasz', elapsed(stats.aiMs)],
    ['Ebből kódellenőrzés', elapsed(stats.checkMs)],
    ['Kérések száma', count(stats.calls)],
    ...(tokens ? [
      ['Bemeneti token', count(stats.input ?? 0) + (stats.cached ? ` (${t('gyorsítótárból: {0}', count(stats.cached))})` : '')],
      ['Kimeneti token', count(stats.output ?? 0) + (stats.reasoning ? ` (${t('ebből gondolkodás: {0}', count(stats.reasoning))})` : '')],
      ['Összes token', count((stats.input ?? 0) + (stats.output ?? 0))],
    ] : [['Tokenszám', t('a szolgáltató nem adta meg')]]),
    ['Költség', cost(stats)],
    ...(stats.limits?.length ? [['Előfizetési keretből felhasználva', stats.limits
      .map(({ minutes, used }) => t(minutes >= 1440 ? '{0} napos: {1}%' : '{0} órás: {1}%',
        Math.round(minutes / (minutes >= 1440 ? 1440 : 60)), used)).join(' · ')]] : []),
  ];
  return <details className="manim-ai-stats" open>
    <summary>{t('Feldolgozási adatok')}</summary>
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value}</dd></div>)}</dl>
  </details>;
}
