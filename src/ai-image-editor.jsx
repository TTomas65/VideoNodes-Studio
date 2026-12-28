import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { createPortal } from 'react-dom';
import { Aperture, Check, Download, Image, Images, LoaderCircle, Sparkles, Square, Trash2, Upload, X } from 'lucide-react';
import { aiProviders, generateAiImages, getActiveAiConnection, getAiConnectionRevision, getAiImageCapability, subscribeAiConnection } from './ai-connections';
import { aiImagePresets } from './ai-image-presets';
import {
  aiImageAspectRatios, aiImageFormats, maxAiImageGallery, maxAiImagePrompt, maxAiImageReferences, selectedAiImage,
} from './ai-image-settings';
import { getSources, sourceText } from './ai-sources';
import AiSources from './ai-sources-panel';
import { prepareImage } from './background';
import { Select } from './fields';
import { message, t } from './i18n';
import './ai-image.css';

const formatLabels = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' };

function generatedImage({ src, format, width, height }) {
  const id = crypto.randomUUID();
  return {
    id,
    src,
    name: `videonodes-ai-${id.slice(0, 8)}.${format === 'jpeg' ? 'jpg' : format}`,
    mimeType: `image/${format}`,
    createdAt: Date.now(),
    width,
    height,
  };
}

function ReferenceImages({ files, onAdd, onRemove, disabled, importing }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const available = !disabled && files.length < maxAiImageReferences;

  function dragOver(event) {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = available ? 'copy' : 'none';
    setDragging(available);
  }

  function drop(event) {
    event.preventDefault();
    setDragging(false);
    if (available) onAdd(event.dataTransfer.files);
  }

  return <section className="ai-image-section">
    <div className="ai-image-section-heading"><h3>{t('Referenciaképek')}</h3><span>{files.length}/{maxAiImageReferences}</span></div>
    <input type="file" ref={input} hidden multiple accept="image/*" onChange={(event) => {
      onAdd(event.target.files);
      event.target.value = '';
    }} />
    <button type="button" className={`ai-image-drop${dragging ? ' is-dragging' : ''}`}
      aria-disabled={!available} onClick={() => available && input.current.click()}
      onDragOver={dragOver} onDragLeave={() => setDragging(false)} onDrop={drop}>
      {importing ? <LoaderCircle size={19} className="ai-image-spin" /> : <Upload size={19} />}
      <span>{t(importing ? 'Képek előkészítése…' : 'Húzz ide képeket, vagy tallózz')}</span>
    </button>
    {files.length > 0 && <ul className="ai-image-reference-list">
      {files.map((file, index) => <li key={file.id ?? index}>
        <img src={file.src} alt="" />
        <span title={file.name}>{file.name}</span>
        <button type="button" className="icon-button" disabled={disabled}
          aria-label={t('Referencia eltávolítása · {0}', file.name)} onClick={() => onRemove(index)}><X size={14} /></button>
      </li>)}
    </ul>}
  </section>;
}

export function AiImageEditor({ cardId, data, onChange, onClose }) {
  const dialog = useRef(null);
  const editorSize = useEditorSize();
  const title = useId();
  const latest = useRef(data);
  const update = useRef(onChange);
  const generation = useRef(null);
  const mounted = useRef(false);
  const referenceUpload = useRef(false);
  const [draft, setDraft] = useState(data);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [temporary, setTemporary] = useState([]);
  const [previewId, setPreviewId] = useState('');
  const output = selectedAiImage(draft);
  const gallery = [...temporary, ...draft.images];
  const preview = gallery.find((image) => image.id === previewId) ?? output ?? gallery[0];
  useSyncExternalStore(subscribeAiConnection, getAiConnectionRevision);
  const connection = getActiveAiConnection();
  const capability = getAiImageCapability({ references: draft.references.length > 0 });
  const galleryFull = draft.images.length >= maxAiImageGallery;
  const controlsBusy = busy || importing;

  useEffect(() => {
    mounted.current = true;
    if (!dialog.current.open) dialog.current.showModal();
    return () => {
      mounted.current = false;
      generation.current?.abort();
    };
  }, []);

  useEffect(() => { update.current = onChange; }, [onChange]);

  function commit(patch) {
    const next = { ...latest.current, ...patch };
    try {
      update.current(next);
      latest.current = next;
      setDraft(next);
      return true;
    } catch (issue) {
      setNotice({ error: true, copy: issue.uiMessage ?? message('A képgeneráló kártya beállításait nem sikerült menteni.') });
      return false;
    }
  }

  async function addReferences(files) {
    if (referenceUpload.current || generation.current) return;
    const remaining = maxAiImageReferences - latest.current.references.length;
    const selected = Array.from(files);
    if (!remaining || !selected.length) return;
    referenceUpload.current = true;
    setImporting(true);
    setNotice(null);
    try {
      const results = await Promise.allSettled(selected.slice(0, remaining).map(prepareImage));
      if (!mounted.current) return;
      const added = results.flatMap((result) => result.status === 'fulfilled'
        ? [{ ...result.value, id: crypto.randomUUID() }] : []);
      if (added.length && !commit({ references: [...latest.current.references, ...added] })) return;
      if (results.some((result) => result.status === 'rejected')) {
        setNotice({ error: true, copy: message('Néhány referenciakép nem nyitható meg. Egy képfájl legfeljebb 25 MB lehet.') });
      } else if (selected.length > remaining) {
        setNotice({ error: true, copy: message('Legfeljebb {0} referenciaképet adhatsz hozzá.', maxAiImageReferences) });
      }
    } finally {
      referenceUpload.current = false;
      if (mounted.current) setImporting(false);
    }
  }

  async function generate(event) {
    event.preventDefault();
    const { prompt, aspectRatio, format, references, images } = latest.current;
    if (generation.current || referenceUpload.current || !prompt.trim() || images.length >= maxAiImageGallery || temporary.length) return;
    setNotice(null);
    const ready = getAiImageCapability({ references: references.length > 0 });
    if (!ready.ready) {
      setNotice({ error: true, copy: ready.message });
      return;
    }
    const controller = new AbortController();
    generation.current = controller;
    setBusy(true);
    try {
      const results = await generateAiImages({
        // Pictures reach an image request as references; texts and the web switch come from the sources.
        context: sourceText(cardId),
        web: getSources(cardId).web,
        prompt,
        aspectRatio,
        format,
        references: references.map((file) => file.src),
        signal: controller.signal,
      });
      if (!mounted.current) return;
      if (controller.signal.aborted) {
        setNotice({ error: false, copy: message('A képgenerálást megszakítottad.') });
        return;
      }
      const added = results.map(generatedImage);
      if (!added.length) {
        setNotice({ error: true, copy: message('A képgenerálás nem adott vissza képet.') });
        return;
      }
      const available = maxAiImageGallery - latest.current.images.length;
      const saved = added.slice(0, available);
      const selection = { images: [...saved, ...latest.current.images], selectedImageId: saved[0]?.id };
      setTemporary(saved.length > 0 && commit(selection) ? added.slice(available) : added);
      setPreviewId(added[0].id);
    } catch (issue) {
      if (!mounted.current) return;
      setNotice(controller.signal.aborted
        ? { error: false, copy: message('A képgenerálást megszakítottad.') }
        : { error: true, copy: issue.uiMessage ?? message('A képgenerálás nem sikerült.') });
    } finally {
      generation.current = null;
      if (mounted.current) setBusy(false);
    }
  }

  // Pictures of the sources window become references of the request, or finished pictures of this card.
  const sourceActions = [
    { label: 'Referenciaképnek', done: 'A kép a referenciaképek közé került.', run: ({ src, name }) => {
      const { references } = latest.current;
      if (references.length >= maxAiImageReferences) throw localizedError('Legfeljebb {0} referenciaképet adhatsz hozzá.', maxAiImageReferences);
      if (!commit({ references: [...references, { src, name, id: crypto.randomUUID() }] })) {
        throw localizedError('A képgeneráló kártya beállításait nem sikerült menteni.');
      }
    } },
    { label: 'Galériába, a kártya kimenetének', done: 'A kép a galériába került, és ez a kártya aktív kimenete.', run: ({ src, name }) => {
      const { images } = latest.current;
      if (images.length >= maxAiImageGallery) throw localizedError('A galéria megtelt. Távolíts el egy képet az új generálás előtt.');
      const id = crypto.randomUUID();
      if (!commit({ images: [{ src, name, id, createdAt: Date.now() }, ...images], selectedImageId: id })) {
        throw localizedError('A képgeneráló kártya beállításait nem sikerült menteni.');
      }
      setPreviewId(id);
    } },
  ];

  function selectImage(image) {
    setPreviewId(image.id);
    if (latest.current.images.some((item) => item.id === image.id)) commit({ selectedImageId: image.id });
  }

  function useTemporaryImage(image) {
    if (commit({ images: [image, ...latest.current.images], selectedImageId: image.id })) {
      setTemporary((items) => items.filter((item) => item.id !== image.id));
      setNotice(null);
    }
  }

  function removeImage(image) {
    if (temporary.some((item) => item.id === image.id)) {
      setTemporary((items) => items.filter((item) => item.id !== image.id));
    } else {
      const images = latest.current.images.filter((item) => item.id !== image.id);
      if (!commit({ images, selectedImageId: output?.id === image.id ? images[0]?.id ?? '' : output?.id ?? '' })) return;
    }
    setNotice(null);
    setPreviewId('');
  }

  const previewIsTemporary = preview && temporary.some((item) => item.id === preview.id);

  return createPortal(<dialog ref={dialog} className="gradient-dialog ai-image-dialog" aria-labelledby={title} data-editor-expanded={editorSize.expanded}
    onClose={onClose} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header className="gradient-header ai-image-header">
      <Sparkles size={20} /><EditorHeading id={title}>{t('AI-Képgenerálás')}</EditorHeading>
      {connection && <span className="ai-image-model" title={connection.modelName}>
        <Aperture size={14} /><span>{aiProviders[connection.provider]} · {connection.modelName}</span>
      </span>}
      <EditorSizeButton size={editorSize} />
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={19} /></button>
    </header>
    <div className="ai-image-feedback">
      {notice && <p className={`ai-image-notice${notice.error ? ' is-error' : ''}`} role={notice.error ? 'alert' : 'status'}>{t(notice.copy)}</p>}
    </div>
    <div className="ai-image-workspace">
      <form className="ai-image-column ai-image-controls" onSubmit={generate}>
        <label className="field ai-image-prompt">
          <strong>{t('Képleírás')}</strong>
          <textarea maxLength={maxAiImagePrompt} rows={7} value={draft.prompt} disabled={busy}
            placeholder={t('Írd le, milyen képet szeretnél…')}
            onChange={(event) => commit({ prompt: event.target.value })} />
        </label>
        <fieldset className="ai-image-ratios" disabled={busy}>
          <legend>{t('Képarány')}</legend>
          <div className="ai-image-ratio-grid">
            {aiImageAspectRatios.map((ratio) => {
              const [width, height] = ratio.split(':').map(Number);
              return <button type="button" key={ratio} aria-pressed={draft.aspectRatio === ratio} onClick={() => commit({ aspectRatio: ratio })}>
                <span aria-hidden="true" style={{
                  width: `${18 * Math.min(1, width / height)}px`,
                  height: `${16 * Math.min(1, height / width)}px`,
                }} />
                {ratio}
              </button>;
            })}
          </div>
        </fieldset>
        <label className="field">
          <strong>{t('Képformátum')}</strong>
          <Select aria-label={t('Képformátum')} value={draft.format} disabled={busy} onChange={(event) => commit({ format: event.target.value })}>
            {aiImageFormats.map((format) => <option key={format} value={format}>{formatLabels[format]}</option>)}
          </Select>
        </label>
        <ReferenceImages files={draft.references} onAdd={addReferences} importing={importing} disabled={controlsBusy}
          onRemove={(index) => commit({ references: latest.current.references.filter((_, position) => position !== index) })} />
        <AiSources cardId={cardId} attachImages={false} imageActions={sourceActions} />
        <div className="ai-image-generation">
          {!capability.ready && <p className="ai-image-compatibility">{t(capability.message)}</p>}
          {galleryFull && <p className="ai-image-compatibility">{t('A galéria megtelt. Távolíts el egy képet az új generálás előtt.')}</p>}
          {busy ? <button type="button" className="button" onClick={() => generation.current?.abort()}><Square size={15} />{t('Megszakítás')}</button>
            : <button type="submit" className="button ai-image-generate" disabled={!draft.prompt.trim() || importing || galleryFull || temporary.length > 0}>
              <Sparkles size={17} />{t('Generálás')}
            </button>}
        </div>
      </form>

      <section className="ai-image-column ai-image-results" aria-busy={busy}>
        <div className="ai-image-section-heading"><h3>{t('Generált képek')}</h3><span>{t('{0} kép', gallery.length)}</span></div>
        <div className="ai-image-preview">
          {preview ? <img src={preview.src} alt={t('Kiválasztott generált kép')} /> : <div className="ai-image-empty">
            {busy ? <LoaderCircle size={29} className="ai-image-spin" /> : <Images size={31} />}
            <strong>{t(busy ? 'Kép készül…' : 'Itt jelennek meg az elkészült képek')}</strong>
            {!busy && <span>{t('Írj képleírást, vagy válassz egy stílussablont.')}</span>}
          </div>}
          {preview && busy && <span className="ai-image-progress"><LoaderCircle size={14} className="ai-image-spin" />{t('Kép készül…')}</span>}
        </div>
        {preview && <div className="ai-image-result-bar">
          {previewIsTemporary
            ? <button type="button" className="button" disabled={galleryFull || busy} onClick={() => useTemporaryImage(preview)}>
              <Check size={15} />{t('Használat kimenetként')}
            </button>
            : <span className="ai-image-output"><Check size={15} />{t('Aktív kimenet')}</span>}
          {preview.width && preview.height && <span className="ai-image-dimensions">{preview.width} × {preview.height}</span>}
          <div className="ai-image-result-actions">
            <a className="button" href={preview.src} download={preview.name}><Download size={15} />{t('Kép letöltése')}</a>
            <button type="button" className="icon-button" disabled={busy} title={t('Kép törlése')} aria-label={t('Kép törlése')}
              onClick={() => removeImage(preview)}><Trash2 size={16} /></button>
          </div>
        </div>}
        {temporary.length > 0 && <p className="ai-image-compatibility">
          {t('Az ideiglenes képeket töltsd le, jelöld ki kimenetnek, vagy távolítsd el az új generálás előtt.')}
        </p>}
        {gallery.length > 0 && <div className="ai-image-gallery" aria-label={t('Képgaléria')}>
          {gallery.map((image, index) => <button type="button" key={image.id} aria-pressed={preview?.id === image.id}
            aria-label={t('{0}. generált kép kiválasztása', index + 1)} onClick={() => selectImage(image)}>
            <img src={image.src} alt="" loading="lazy" />
            {output?.id === image.id && <span className="ai-image-gallery-check"><Check size={13} /></span>}
          </button>)}
        </div>}
      </section>

      <aside className="ai-image-column ai-image-presets">
        <div className="ai-image-section-heading"><h3>{t('Stílussablonok')}</h3><Image size={16} aria-hidden="true" /></div>
        {aiImagePresets.map((preset) => <button type="button" key={preset.id}
          className="ai-image-preset" disabled={busy} aria-pressed={draft.prompt === t(preset.prompt)}
          onClick={() => commit({ prompt: t(preset.prompt) })}>
          <span className="ai-image-preset-art" style={{ backgroundPosition: preset.artPosition }} aria-hidden="true" />
          <span><strong>{t(preset.name)}</strong><small>{t(preset.description)}</small></span>
        </button>)}
      </aside>
    </div>
  </dialog>, document.body);
}
