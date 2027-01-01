import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box, LayoutTemplate, ListVideo, Trash2, Volume2, X } from 'lucide-react';
import { formatDate, t } from './i18n';
import { manimDuration } from './manim-settings';
import { listLibraryFiles, setLibraryFileHidden, useLibraryFolder } from './save-library';
import { LibraryImport } from './save-library-controls';
import { threeLibraryKinds } from './three-library';
import { readThreeSound } from './three-sounds';
import { readThree, readThreeBlock } from './three-settings';
import { exampleThreeTimeline, threeExampleTimelines } from './three-showcase';
import './manim.css';

const dateOptions = { dateStyle: 'short', timeStyle: 'short' };

// A stored sound without a length of its own lasts as long as its file.
const soundLength = (sound) => sound.duration ?? sound.length ?? 1;
const timelineLength = (data) => (data.sounds ?? []).reduce((end, sound) => Math.max(end, sound.start + soundLength(sound)), manimDuration(data));

function Thumbnail({ data }) {
  const duration = timelineLength(data) || 1;
  const rows = data.tracks + (data.sounds ? data.soundTracks : 0);
  return <span className="manim-thumb" aria-hidden="true">{data.blocks.map((block) => <i key={block.id}
    style={{ left: `${block.start / duration * 100}%`, width: `${block.duration / duration * 100}%`, top: 6 + block.track * (62 / rows) }} />)}
  {data.sounds?.map((sound) => <i key={sound.id} data-sound style={{ left: `${sound.start / duration * 100}%`,
    width: `${soundLength(sound) / duration * 100}%`, top: 6 + (data.tracks + sound.track) * (62 / rows) }} />)}</span>;
}

// The sound blocks saved here or on the sound effects card can be used on both.
const kinds = [...threeLibraryKinds, 'sfx-block'];

/** Example timelines and the user's saves. `onTimeline`, `onBlock` and `onSound` load one and may return false to stay open. */
export default function ThreeLibraryDialog({ onTimeline, onBlock, onSound, onClose }) {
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
    listLibraryFiles(kinds).then((files) => {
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
  const timelines = entries.filter((entry) => entry.kind === 'three-timeline');
  const blocks = entries.filter((entry) => entry.kind === 'three-block');
  const sounds = entries.filter((entry) => entry.kind === 'sfx-block');
  // The examples are English films, so their titles are not translated.
  const examples = threeExampleTimelines.map(({ key, name }) => ({ key, title: name, data: readThree(exampleThreeTimeline(key)) }));

  const card = (key, title, note, thumbnail, load, entry) => <div className="manim-library-tile" key={key}>
    <button type="button" className="backup-card" aria-label={t('{0} betöltése', title)} onClick={() => choose(load)}>
      {thumbnail}
      <span><strong>{title}</strong><small>{note}</small></span>
    </button>
    {entry && <button type="button" className="icon-button" aria-label={t('{0} eltávolítása a listából', title)} title={t('Eltávolítás a listából (a fájl megmarad)')}
      onClick={async () => { await setLibraryFileHidden(entry.id, true); setRevision((value) => value + 1); }}><Trash2 size={14} /></button>}
  </div>;

  const timelineNote = (data) => data.sounds
    ? t('{0} blokk · {1} hang · {2} mp', data.blocks.length, data.sounds.length, Number(timelineLength(data).toFixed(1)))
    : t('{0} blokk · {1} mp', data.blocks.length, Number(timelineLength(data).toFixed(1)));
  const empty = (text) => <p className="library-note">{t(loading ? 'Sablonok betöltése…' : text)}</p>;

  return createPortal(<dialog ref={dialog} className="backup-dialog library-dialog manim-library-dialog" aria-labelledby={heading}
    onClose={(event) => { event.stopPropagation(); onClose(); }} onClick={(event) => event.stopPropagation()}
    onKeyDown={(event) => event.stopPropagation()}>
    <header>
      <LayoutTemplate size={19} /><h2 id={heading}>{t('{0} · Kártyasablonok', 'AI Three.js')}</h2>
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
          const data = readThree(entry.data.settings);
          return card(entry.id, entry.title, `${timelineNote(data)} · ${formatDate(entry.at, dateOptions)}`,
            data.blocks.length ? <Thumbnail data={data} /> : <span className="library-thumbnail"><ListVideo size={28} /></span>,
            () => onTimeline(data), entry);
        })}</div> : empty('Itt jelennek meg a saját mentéseid.')}
      </section>
      <section aria-busy={loading}>
        <h3>{t('Saját blokk mentések')}</h3>
        {blocks.length ? <div className="backup-grid">{blocks.map((entry) => card(entry.id, entry.title, formatDate(entry.at, dateOptions),
          <span className="library-thumbnail" aria-hidden="true"><Box size={28} /></span>,
          () => onBlock({ ...readThreeBlock(entry.data.settings), name: entry.title,
            fonts: entry.data.settings.fonts, images: entry.data.settings.images }), entry))}</div>
          : empty('Itt jelennek meg a saját mentéseid.')}
      </section>
      {sounds.length > 0 && <section>
        <h3>{t('Saját hangblokk mentések')}</h3>
        <div className="backup-grid">{sounds.map((entry) => card(entry.id, entry.title, formatDate(entry.at, dateOptions),
          <span className="library-thumbnail" aria-hidden="true"><Volume2 size={28} /></span>,
          () => onSound({ ...readThreeSound(entry.data.settings), name: entry.title }), entry))}</div>
      </section>}
      <LibraryImport kinds={kinds} onRefresh={() => setRevision((value) => value + 1)} />
      {error && <p className="library-note" role="alert">{t(error)}</p>}
    </div>
  </dialog>, document.body);
}
