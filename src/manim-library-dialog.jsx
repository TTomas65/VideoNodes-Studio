import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LayoutTemplate, ListVideo, Sigma, Trash2, X } from 'lucide-react';
import { formatDate, t } from './i18n';
import { manimLibraryKinds, migrateManimLibrary } from './manim-library';
import { manimDuration, readManim, readManimBlock } from './manim-settings';
import { exampleTimeline, manimExampleTimelines } from './manim-showcase';
import { listLibraryFiles, setLibraryFileHidden, useLibraryFolder } from './save-library';
import { LibraryImport } from './save-library-controls';
import './manim.css';

const dateOptions = { dateStyle: 'short', timeStyle: 'short' };

function Thumbnail({ data }) {
  const duration = manimDuration(data) || 1;
  return <span className="manim-thumb" aria-hidden="true">{data.blocks.map((block) => <i key={block.id}
    style={{ left: `${block.start / duration * 100}%`, width: `${block.duration / duration * 100}%`, top: 6 + block.track * (62 / data.tracks) }} />)}</span>;
}

/** Example timelines and the user's saves. `onTimeline` and `onBlock` load one and may return false to stay open. */
export default function ManimLibraryDialog({ onTimeline, onBlock, onClose }) {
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
    migrateManimLibrary().then(() => listLibraryFiles(manimLibraryKinds)).then((files) => {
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
  const timelines = entries.filter((entry) => entry.kind !== 'manim-block');
  const blocks = entries.filter((entry) => entry.kind === 'manim-block');
  // The examples are English films, so their titles are not translated.
  const examples = manimExampleTimelines.map(({ key, name }) => ({ key, title: name, data: readManim(exampleTimeline(key)) }));

  const card = (key, title, note, thumbnail, load, entry) => <div className="manim-library-tile" key={key}>
    <button type="button" className="backup-card" aria-label={t('{0} betöltése', title)} onClick={() => choose(load)}>
      {thumbnail}
      <span><strong>{title}</strong><small>{note}</small></span>
    </button>
    {entry && <button type="button" className="icon-button" aria-label={t('{0} eltávolítása a listából', title)} title={t('Eltávolítás a listából (a fájl megmarad)')}
      onClick={async () => { await setLibraryFileHidden(entry.id, true); setRevision((value) => value + 1); }}><Trash2 size={14} /></button>}
  </div>;

  const timelineNote = (data) => t('{0} blokk · {1} mp', data.blocks.length, Number(manimDuration(data).toFixed(1)));
  const empty = (text) => <p className="library-note">{t(loading ? 'Sablonok betöltése…' : text)}</p>;

  return createPortal(<dialog ref={dialog} className="backup-dialog library-dialog manim-library-dialog" aria-labelledby={heading}
    onClose={(event) => { event.stopPropagation(); onClose(); }} onClick={(event) => event.stopPropagation()}
    onKeyDown={(event) => event.stopPropagation()}>
    <header>
      <LayoutTemplate size={19} /><h2 id={heading}>{t('{0} · Kártyasablonok', 'AI ManimGX')}</h2>
      <button type="button" className="icon-button" aria-label={t('Sablonválasztó bezárása')} onClick={() => dialog.current.close()}><X size={18} /></button>
    </header>
    <div className="library-dialog-body">
      <section>
        <h3>{t('Példa idővonal sablonok')}</h3>
        <div className="backup-grid">{examples.map(({ key, title, data }) =>
          card(key, title, timelineNote(data), <Thumbnail data={data} />, () => onTimeline(data)))}</div>
      </section>
      <section aria-busy={loading}>
        <h3>{t('Saját idővonal mentések')}</h3>
        {timelines.length ? <div className="backup-grid">{timelines.map((entry) => {
          const data = readManim(entry.data.settings);
          return card(entry.id, entry.title, `${timelineNote(data)} · ${formatDate(entry.at, dateOptions)}`,
            data.blocks.length ? <Thumbnail data={data} /> : <span className="library-thumbnail"><ListVideo size={28} /></span>,
            () => onTimeline(data), entry);
        })}</div> : empty('Itt jelennek meg a saját mentéseid.')}
      </section>
      <section aria-busy={loading}>
        <h3>{t('Saját blokk mentések')}</h3>
        {blocks.length ? <div className="backup-grid">{blocks.map((entry) => card(entry.id, entry.title, formatDate(entry.at, dateOptions),
          <span className="library-thumbnail" aria-hidden="true"><Sigma size={28} /></span>,
          () => onBlock({ ...readManimBlock(entry.data.settings), name: entry.title,
            fonts: entry.data.settings.fonts, images: entry.data.settings.images }), entry))}</div>
          : empty('Itt jelennek meg a saját mentéseid.')}
      </section>
      <LibraryImport kinds={manimLibraryKinds} onRefresh={() => setRevision((value) => value + 1)} />
      {error && <p className="library-note" role="alert">{t(error)}</p>}
    </div>
  </dialog>, document.body);
}
