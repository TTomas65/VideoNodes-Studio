import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LayoutTemplate, ListMusic, Trash2, Volume2, X } from 'lucide-react';
import { formatDate, formatNumber, t } from './i18n';
import { listLibraryFiles, setLibraryFileHidden, useLibraryFolder } from './save-library';
import { LibraryImport } from './save-library-controls';
import { sfxExamples, sfxLibraryKinds } from './sfx-library';
import { readSfx } from './sfx-settings';
import { readThreeSound } from './three-sounds';
import './manim.css';
import './sfx.css';

const dateOptions = { dateStyle: 'short', timeStyle: 'short' };
const soundLength = (sound) => sound.duration ?? sound.length ?? 1;
const timelineLength = (data) => data.sounds.reduce((end, sound) => Math.max(end, sound.start + soundLength(sound)), 0);

/** The sounds of a timeline as small bars, one row for each track. */
export function SoundThumb({ data }) {
  const duration = timelineLength(data) || 1;
  const rows = Math.max(3, data.soundTracks);
  return <span className="manim-thumb sfx-thumb" aria-hidden="true">{data.sounds.map((sound) => <i key={sound.id} data-sound
    data-input={Boolean(sound.port)} style={{ left: `${sound.start / duration * 100}%`, width: `${soundLength(sound) / duration * 100}%`,
      top: 6 + sound.track * (60 / rows) }} />)}</span>;
}

/** Example timelines and the user's saves. `onTimeline` and `onSound` load one and may return false to stay open. */
export default function SfxLibraryDialog({ onTimeline, onSound, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  const folder = useLibraryFolder();
  const [revision, setRevision] = useState(0);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    listLibraryFiles(sfxLibraryKinds).then((files) => {
      if (!active) return;
      setEntries(files.filter((entry) => !entry.hidden));
      setLoading(false);
    });
    return () => { active = false; };
  }, [folder, revision]);

  const choose = (load) => {
    try {
      if (load() !== false) dialog.current.close();
    } catch (issue) { setError(issue.uiMessage ?? issue.message); }
  };
  const timelines = entries.filter((entry) => entry.kind === 'sfx-timeline');
  const blocks = entries.filter((entry) => entry.kind === 'sfx-block');
  const note = (data) => t('{0} hang · {1} mp', data.sounds.length, formatNumber(timelineLength(data), { maximumFractionDigits: 1 }));
  const card = (key, title, text, thumbnail, load, entry) => <div className="manim-library-tile" key={key}>
    <button type="button" className="backup-card" aria-label={t('{0} betöltése', title)} onClick={() => choose(load)}>
      {thumbnail}
      <span><strong>{title}</strong><small>{text}</small></span>
    </button>
    {entry && <button type="button" className="icon-button" aria-label={t('{0} eltávolítása a listából', title)} title={t('Eltávolítás a listából (a fájl megmarad)')}
      onClick={async () => { await setLibraryFileHidden(entry.id, true); setRevision((value) => value + 1); }}><Trash2 size={14} /></button>}
  </div>;
  const empty = (text) => <p className="library-note">{t(loading ? 'Sablonok betöltése…' : text)}</p>;

  return createPortal(<dialog ref={dialog} className="backup-dialog library-dialog manim-library-dialog" aria-labelledby={heading}
    onClose={(event) => { event.stopPropagation(); onClose(); }} onClick={(event) => event.stopPropagation()}
    onKeyDown={(event) => event.stopPropagation()}>
    <header>
      <LayoutTemplate size={19} /><h2 id={heading}>{t('{0} · Kártyasablonok', t('Hangeffektek'))}</h2>
      <button type="button" className="icon-button" aria-label={t('Sablonválasztó bezárása')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="library-dialog-body">
      <section>
        <h3>{t('Példa idővonal sablonok')}</h3>
        <div className="backup-grid">{sfxExamples().map(({ key, title, data }) =>
          card(key, title, note(data), <SoundThumb data={data} />, () => onTimeline(data)))}</div>
      </section>
      <section aria-busy={loading}>
        <h3>{t('Saját idővonal mentések')}</h3>
        {timelines.length ? <div className="backup-grid">{timelines.map((entry) => {
          const data = readSfx(entry.data.settings);
          return card(entry.id, entry.title, `${note(data)} · ${formatDate(entry.at, dateOptions)}`,
            data.sounds.length ? <SoundThumb data={data} /> : <span className="library-thumbnail"><ListMusic size={28} /></span>,
            () => onTimeline(data), entry);
        })}</div> : empty('Itt jelennek meg a saját mentéseid.')}
      </section>
      <section aria-busy={loading}>
        <h3>{t('Saját hangblokk mentések')}</h3>
        {blocks.length ? <div className="backup-grid">{blocks.map((entry) => card(entry.id, entry.title, formatDate(entry.at, dateOptions),
          <span className="library-thumbnail" aria-hidden="true"><Volume2 size={28} /></span>,
          () => onSound({ ...readThreeSound(entry.data.settings), name: entry.title }), entry))}</div>
          : empty('Itt jelennek meg a saját mentéseid.')}
      </section>
      <LibraryImport kinds={sfxLibraryKinds} onRefresh={() => setRevision((value) => value + 1)} />
      {error && <p className="library-note" role="alert">{t(error)}</p>}
    </div>
  </dialog>, document.body);
}
