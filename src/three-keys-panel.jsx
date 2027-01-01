// The position points of the selected block in the inspector: save one at the playhead, jump to
// them, delete them.
import { Diamond, Trash2, X } from 'lucide-react';
import { formatNumber, t } from './i18n';
import { threeKeyAt } from './three-keys';

const short = (value) => formatNumber(value, { maximumFractionDigits: 2 });
const percent = (value) => `${Math.round(value * 100)}%`;
const degrees = (value) => `${Math.round(value)}°`;

// What a point holds, as far as it differs from a block left alone.
const summary = (point) => [
  (point.x || point.y) && `${t('hely')} ${percent(point.x)} / ${percent(point.y)}`,
  point.scale !== 1 && `${t('méret')} ${percent(point.scale)}`,
  (point.rotateX || point.rotateY || point.rotateZ)
    && `${t('forgatás')} ${[point.rotateX, point.rotateY, point.rotateZ].map(degrees).join(' / ')}`,
  (point.viewTurn || point.viewRise) && `${t('nézet')} ${[point.viewTurn, point.viewRise].map(degrees).join(' / ')}`,
  point.opacity !== 1 && `${t('átlátszatlanság')} ${percent(point.opacity)}`,
].filter(Boolean).join(' · ') || t('alaphelyzet');

/** `local` is the playhead in seconds from the start of the block, or null outside of it. */
export default function ThreeKeysPanel({ block, local, onAdd, onRemove, onClear, onSeek }) {
  const points = block.keys ?? [];
  const here = local === null ? -1 : threeKeyAt(block, local);
  return <div className="three-keys">
    <h4 className="manim-subheading">{t('Mozgás: pozíciópontok')}</h4>
    {here < 0
      ? <button type="button" className="button primary" disabled={local === null} onClick={onAdd}>
        <Diamond size={14} /> {local === null ? t('Pozíciópont mentése itt') : t('Pozíciópont mentése itt ({0} mp)', short(local))}</button>
      : <button type="button" className="button" onClick={() => onRemove(here)}>
        <X size={14} /> {t('Az itt lévő pont törlése ({0} mp)', short(points[here].at))}</button>}
    {local === null && <p className="library-note">{t('Állítsd az idővonal jelzőjét a blokk idejére.')}</p>}
    {points.length > 0 && <>
      <ol>
        {points.map((point, index) => <li key={point.at} data-here={index === here} data-outside={point.at > block.duration + 0.001}>
          <button type="button" className="button" onClick={() => onSeek(point.at)}>
            <Diamond size={11} fill="currentColor" /><strong>{short(point.at)} {t('mp')}</strong><small>{summary(point)}</small></button>
          <button type="button" className="icon-button" title={t('Pont törlése')} aria-label={t('Pont törlése: {0} mp', short(point.at))}
            onClick={() => onRemove(index)}><Trash2 size={14} /></button>
        </li>)}
      </ol>
      <button type="button" className="button" onClick={onClear}><Trash2 size={14} /> {t('Minden pont törlése')}</button>
    </>}
    <p className="library-note">{points.length
      ? t('Állítsd a jelzőt egy másik időre, és mozgasd, forgasd vagy méretezd a tárgyat: a változás magától új pontként mentődik. A pontok között a mozgás sima.')
      : t('Animáláshoz ments el egy pontot, állítsd a jelzőt egy másik időre, majd mozgasd, forgasd vagy méretezd a tárgyat. A pontok között a mozgást a program számolja.')}</p>
  </div>;
}
