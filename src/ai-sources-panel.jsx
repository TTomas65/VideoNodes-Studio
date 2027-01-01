// The "sources and attachments" row of the AI cards, and the window that collects web pages and files.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { FileText, FileUp, Film, Globe, LoaderCircle, Paperclip, Plus, Trash2, X } from 'lucide-react';
import { getActiveAiConnection, getAiConnectionRevision, isCliProvider, subscribeAiConnection } from './ai-connections';
import { addFiles, addFoundImage, addPage, updateSources, useSources } from './ai-sources';
import { nativeVideoType } from './ai-video';
import { formatNumber, t } from './i18n';
import { localOnly, useLocalServer } from './local-server';
import './ai-sources.css';

const problemText = (issue) => issue.uiMessage ? t(issue.uiMessage) : issue.message;

// How the selected model gets to see a video.
const videoUse = (connection, item) => connection?.provider === 'openrouter' && connection.input?.includes('video')
  && nativeVideoType(item.name, item.blob.size) ? t('a modell magát a videót is megkapja') : t('a modell képkockákat kap belőle');

function SourcesDialog({ cardId, imageActions, attachImages, onClose }) {
  const store = useSources(cardId);
  useSyncExternalStore(subscribeAiConnection, getAiConnectionRevision);
  const connection = getActiveAiConnection();
  const local = useLocalServer();
  const dialog = useRef(null);
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => { dialog.current.showModal(); }, []);

  async function run(label, work) {
    setBusy(label);
    setProblem('');
    setNote('');
    try { await work(); } catch (issue) { setProblem(problemText(issue)); } finally { setBusy(''); }
  }

  const files = (list) => run(t('Fájlok beolvasása…'), async () => {
    const problems = await addFiles(cardId, [...list]);
    if (problems.length) setProblem(problems.join(' '));
  });
  const update = (id, change) => updateSources(cardId, (current) => ({ ...current,
    items: change ? current.items.map((item) => item.id === id ? { ...item, ...change } : item) : current.items.filter((item) => item.id !== id) }));

  return createPortal(<dialog ref={dialog} className="backup-dialog ai-sources-dialog" aria-labelledby="ai-sources-title"
    onClose={(event) => { event.stopPropagation(); if (event.target === event.currentTarget) onClose(); }}
    onCancel={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}
    onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
    onDrop={(event) => { event.preventDefault(); event.stopPropagation(); if (event.dataTransfer.files.length) files(event.dataTransfer.files); }}>
    <header>
      <Paperclip size={17} />
      <h2 id="ai-sources-title">{t('Források és mellékletek')}</h2>
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={17} /></button>
    </header>
    <div className="library-dialog-body ai-sources-body">
      <form className="ai-sources-add" onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (address.trim() && !busy) run(t('Az oldal beolvasása…'), async () => { await addPage(cardId, address); setAddress(''); });
      }}>
        <label className="ai-field"><span><Globe size={14} /> {t('Weboldal, kép vagy PDF címe')}</span>
          <input type="text" inputMode="url" value={address} disabled={local === false} placeholder="https://…" spellCheck={false}
            onChange={(event) => setAddress(event.target.value)} />
        </label>
        <button type="submit" className="button primary" disabled={!address.trim() || Boolean(busy) || local === false}>
          <Plus size={14} /> {t('Beolvasás')}
        </button>
        <label className="button ai-sources-file"><FileUp size={14} /> {t('Fájl a gépemről')}
          <input type="file" multiple accept={`image/*,.pdf,.txt,.md,.csv,.tsv,.json,.py,.tex,.srt,.xml,.html,.htm${attachImages
            ? ',video/*,.mp4,.m4v,.webm,.mov,.mpeg,.mpg,.mkv,.ogv' : ''}`}
            onChange={(event) => { if (event.target.files.length) files(event.target.files); event.target.value = ''; }} />
        </label>
      </form>
      {local === false && <p className="library-note">{t(localOnly)} {t('Saját fájlok itt is beadhatók.')}</p>}
      {busy && <p className="ai-sources-busy" role="status"><LoaderCircle size={14} className="ai-image-spin" /> {busy}</p>}
      {problem && <p className="ai-notice error" role="alert">{problem}</p>}
      {note && <p className="ai-notice success" role="status">{note}</p>}

      {!store.items.length && !store.found.length && <p className="library-note">
        {t(attachImages ? 'Olvass be egy weboldalt, vagy adj hozzá képet, videót, PDF-et, szöveges fájlt a gépedről (ide is húzhatod). A kijelölt anyagok a következő AI-kéréssel együtt mennek el.'
          : 'Olvass be egy weboldalt, vagy adj hozzá képet, PDF-et, szöveges fájlt a gépedről (ide is húzhatod). A kijelölt anyagok a következő AI-kéréssel együtt mennek el.')}
      </p>}
      <ul className="ai-sources-list">
        {store.items.map((item) => {
          const selectable = item.kind === 'text' || attachImages;
          return <li key={item.id}>
            {selectable ? <input type="checkbox" checked={item.selected} aria-label={t('Csatolás a kéréshez: {0}', item.name)}
              onChange={(event) => update(item.id, { selected: event.target.checked })} /> : <span />}
            {item.kind === 'image' ? <img src={item.src} alt="" /> : item.kind === 'video' ? <img src={item.poster} alt="" />
              : <FileText size={24} aria-hidden="true" />}
            <div>
              <strong>{item.name}</strong>
              <small title={item.origin}>{item.origin}</small>
              {item.kind === 'video' && <small><Film size={12} aria-hidden="true" /> {t('{0} mp', formatNumber(item.duration, { maximumFractionDigits: 1 }))} · {item.width}×{item.height} · {videoUse(connection, item)}</small>}
              {item.kind === 'text' && <details>
                <summary>{t('{0} karakter', formatNumber(item.text.length))}{item.cut ? ` · ${t('a hosszú szöveg vége le lett vágva')}` : ''}</summary>
                <pre>{item.text.slice(0, 6000)}</pre>
              </details>}
              {item.kind === 'image' && imageActions.length > 0 && <div className="library-actions">
                {imageActions.map(({ label, done, run: use }) => <button key={label} type="button" className="button" disabled={Boolean(busy)}
                  onClick={() => run('', async () => { await use(item); setNote(t(done)); })}>{t(label)}</button>)}
              </div>}
            </div>
            <button type="button" className="icon-button" title={t('Eltávolítás')} aria-label={t('Eltávolítás')} onClick={() => update(item.id)}>
              <Trash2 size={15} /></button>
          </li>;
        })}
      </ul>

      {store.found.length > 0 && <section>
        <div className="ai-sources-found-heading">
          <h3>{t('Az oldalon talált képek – kattints a letöltéshez')}</h3>
          <button type="button" className="button" onClick={() => updateSources(cardId, (current) => ({ ...current, found: [] }))}>{t('Lista törlése')}</button>
        </div>
        <div className="ai-sources-found">
          {store.found.map((image) => <button key={image.url} type="button" title={`${image.name}\n${image.url}`} disabled={Boolean(busy)}
            onClick={() => run(t('Kép letöltése…'), () => addFoundImage(cardId, image))}>
            <img src={image.url} alt={image.name} loading="lazy" referrerPolicy="no-referrer" />
          </button>)}
        </div>
      </section>}
      <small className="library-note">{t('A letöltött anyagok felhasználási jogára figyelj. A források csak az alkalmazás bezárásáig maradnak meg.')}</small>
    </div>
  </dialog>, document.body);
}

/**
 * `imageActions` are extra things to do with a picture; without `attachImages`, pictures are only used through them.
 */
export default function AiSources({ cardId, imageActions = [], attachImages = true }) {
  const store = useSources(cardId);
  const [open, setOpen] = useState(false);
  useSyncExternalStore(subscribeAiConnection, getAiConnectionRevision);
  const connection = getActiveAiConnection();
  const chosen = store.items.filter((item) => item.selected && (attachImages || item.kind === 'text')).length;
  return <div className="ai-sources">
    <button type="button" className="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Paperclip size={14} /> {chosen ? t('Források és mellékletek ({0})', chosen) : t('Források és mellékletek')}
    </button>
    {connection && (isCliProvider(connection.provider)
      ? <label className="ai-check">
        <input type="checkbox" checked={store.web} onChange={(event) => updateSources(cardId, (current) => ({ ...current, web: event.target.checked }))} />
        {t('A modell maga is kereshet és olvashat az interneten')}
      </label>
      : <small className="library-note">{t('Ez a modell nem ér el weboldalakat: a tartalmat a Forrásoknál olvasd be.')}</small>)}
    {open && <SourcesDialog cardId={cardId} imageActions={imageActions} attachImages={attachImages} onClose={() => setOpen(false)} />}
  </div>;
}
