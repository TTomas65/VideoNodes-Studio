import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Eye, FileCode2, Github, Monitor, Settings2, Smartphone, Trash2, Upload, X } from 'lucide-react';
import { EditorHeading, EditorSizeButton, useEditorSize } from './editor-navigation';
import { t } from './i18n';
import { Color, Select } from './fields';
import { RangeInput } from './range-input';
import { htmlLimits, htmlTemplates, actionLink } from './html-settings';
import { pageSources, preparePage, htmlDocument } from './html-export';
import { dataUrl } from './project-archive';
import { loadImage } from './background';
import './html-editor.css';

function PagePreview({ bundle, data, mobile }) {
  const box = useRef(null);
  const frame = useRef(null);
  useEffect(() => {
    const resize = new ResizeObserver(([{ contentRect: { width, height } }]) => {
      const w = mobile ? 390 : 1366;
      const scale = Math.min(width / w, height / (mobile ? 844 : 768));
      if (!scale) return;
      Object.assign(frame.current.style, { width: w + 'px', height: (mobile ? 844 : Math.round(height / scale)) + 'px',
        transform: 'scale(' + scale + ')' });
    });
    resize.observe(box.current);
    return () => resize.disconnect();
  }, [mobile]);
  useEffect(() => {
    if (!bundle) return;
    let url;
    const job = setTimeout(() => {
      url = URL.createObjectURL(htmlDocument(bundle, data));
      frame.current.src = url;
    }, 320);
    return () => { clearTimeout(job); if (url) URL.revokeObjectURL(url); };
  }, [bundle, data]);
  return <div ref={box} className="html-view"><iframe ref={frame} title={t('Weboldal előnézete')}
    sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" /></div>;
}

function LogoUpload({ logo, onChange }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function upload(file) {
    setBusy(true);
    setFailed(false);
    try {
      const signature = [137, 80, 78, 71, 13, 10, 26, 10];
      const header = new Uint8Array(await file.slice(0, signature.length).arrayBuffer());
      if (!signature.every((byte, index) => byte === header[index])) throw new Error('Invalid PNG');
      const src = await dataUrl(new Blob([file], { type: 'image/png' }));
      await loadImage(src);
      onChange({ src, name: file.name.slice(0, 120) });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <div className="field">
    <input ref={input} hidden type="file" accept="image/png,.png" onChange={event => {
      const file = event.target.files[0];
      event.target.value = '';
      if (file) void upload(file);
    }} />
    <div className="html-logo-controls">
      {logo ? <img src={logo.src} alt="" title={logo.name} />
        : <span className="html-logo-default" title="GitHub"><Github size={17} aria-hidden="true" /></span>}
      <button type="button" className="button" disabled={busy} onClick={() => input.current.click()}>
        <Upload size={15} />{t('PNG-logó feltöltése')}
      </button>
      {logo && <button type="button" className="icon-button" disabled={busy} title={t('Logó eltávolítása')} aria-label={t('Logó eltávolítása')}
        onClick={() => { setFailed(false); onChange(null); }}><Trash2 size={16} /></button>}
    </div>
    {failed && <small role="alert">{t('A logóhoz válassz egy érvényes PNG-képet.')}</small>}
  </div>;
}

function HtmlEditor({ data, onChange, onClose, bundle, status, controls, logoInvalid }) {
  const dialog = useRef(null);
  const title = useId();
  const size = useEditorSize();
  const [mobile, setMobile] = useState(false);
  useEffect(() => { dialog.current.showModal(); }, []);
  const field = (key, name, multiline = false) => {
    const Tag = multiline ? 'textarea' : 'input';
    const track = bundle?.scene.tracks[key === 'title' ? 'headline' : key === 'tagline' ? 'subtitle' : ''];
    const connected = key === 'brand' ? bundle?.brand : track?.layers[0].data.text;
    return <label className="field">{t(name)}{connected !== undefined && ' · ' + t('Bekötött szöveg')}
      <Tag value={connected ?? data[key]} readOnly={connected !== undefined} maxLength={htmlLimits[key]}
        placeholder={key === 'url' ? 'https://…' : undefined} onChange={event => onChange(key, event.target.value)} />
    </label>;
  };
  return createPortal(<dialog className="gradient-dialog html-editor" ref={dialog} onClose={onClose} aria-labelledby={title}
    data-editor-expanded={size.expanded} onKeyDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <header className="gradient-header">
      <FileCode2 size={20} /><EditorHeading id={title}>{t('Weboldal szerkesztése')}</EditorHeading>
      <EditorSizeButton size={size} />
      <button className="icon-button" aria-label={t('Szerkesztő bezárása')} onClick={() => dialog.current.close()}><X size={18}/></button>
    </header>
    <div className="html-layout">
      <aside>
        <h3>{t('Elrendezések')}</h3>
        <div className="html-templates">{Object.entries(htmlTemplates).map(([key, name]) =>
          <button key={key} aria-pressed={data.template === key} onClick={() => onChange('template', key)}>
            <span className={'html-swatch ' + key} style={{ '--swatch': data.accent }} aria-hidden="true"><b>Aa</b><i /></span>
            {t(name)}
          </button>)}</div>
        {data.template === 'solo' && <p>{t('Csak a kiemelt média látszik, a teljes ablakban: felirat, logó, gomb és beépített háttér nélkül. A bekötött háttér mögötte marad.')}
          {bundle && !bundle.scene.tracks.media && ` ${t('Köss be egy médiát a „Kiemelt média” bemenetre.')}`}</p>}
        <h3>{t('Fejléc')}</h3>
        <LogoUpload logo={data.logo} onChange={logo => onChange('logo', logo)} />
        <label className="field">{t('Logó hivatkozása')}
          <input type="url" value={data.logoUrl} maxLength={htmlLimits.logoUrl} aria-invalid={logoInvalid || undefined}
            placeholder="https://…" onChange={event => onChange('logoUrl', event.target.value)} />
          {logoInvalid && <small role="alert">{t('A logó hivatkozása HTTP- vagy HTTPS-cím lehet.')}</small>}
        </label>
        {field('brand', 'Márkanév')}{field('title', 'Főcím')}{field('tagline', 'Alcím', true)}
        <div className="html-theme"><div className="field">{t('Kiemelőszín')}
          <Color label={t('Kiemelőszín')} value={data.accent} onChange={value => onChange('accent', value)} /></div>
          <label className="field">{t('Sötétítés')} · {data.shade}%
            <RangeInput value={data.shade} max={95} onChange={event => onChange('shade', Number(event.target.value))} /></label>
        </div>
        {data.template === 'cinema-hero' && <label className="field">{t('Bemutatkozás háttere')}
          <Select value={data.contentTone} onChange={event => onChange('contentTone', event.target.value)}>
            <option value="dark">{t('Fekete')}</option>
            <option value="light">{t('Fehér')}</option>
          </Select>
        </label>}
        <label className="html-check"><input type="checkbox" checked={data.showDefaultBackground !== false}
          onChange={event => onChange('showDefaultBackground', event.target.checked)} />{t('Beépített háttér megjelenítése')}</label>
        <label className="html-check"><input type="checkbox" checked={data.loop} onChange={event => onChange('loop', event.target.checked)} />{t('Animációk ismétlése')}</label>
        <label className="html-check"><input type="checkbox" checked={data.showPlayer !== false}
          onChange={event => onChange('showPlayer', event.target.checked)} />{t('Lejátszóikon megjelenítése')}</label>
        <h3>{t('Hivatkozás és tartalom')}</h3>
        {field('action', 'Gombfelirat')}{field('url', 'Hivatkozás')}
        {field('about', 'Bemutatkozás címe')}{field('body', 'Bemutatkozás', true)}
        <p>{t('Az üres részek rejtve maradnak. A média hang nélkül jelenik meg.')}</p>
      </aside>
      <div className="html-stage">
        <div className="html-toolbar"><strong>{t('Élő előnézet')}</strong>
          <button className="icon-button" aria-label={t('Asztali nézet')} aria-pressed={!mobile} onClick={() => setMobile(false)}><Monitor size={18} /></button>
          <button className="icon-button" aria-label={t('Mobilnézet')} aria-pressed={mobile} onClick={() => setMobile(true)}><Smartphone size={17} /></button>
        </div>
        <PagePreview bundle={bundle} data={data} mobile={mobile} />
      </div>
    </div>
    <footer className="gradient-footer"><div role="status">{status || t('Önálló HTML-fájl beágyazott médiával')}</div>{controls}</footer>
  </dialog>, document.body);
}

export function HtmlActions({ id, data, nodes, edges, open, onOpen, onClose, onChange }) {
  const [bundle, setBundle] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const invalid = actionLink(data.url) === null || !!data.action.trim() !== !!data.url.trim();
  const logoInvalid = actionLink(data.logoUrl, { allowMail: false }) === null;
  async function run(mode) {
    setStatus('');
    let tab;
    if (mode === 'preview') {
      tab = window.open('', '_blank', 'popup,width=1366,height=840,resizable=yes,scrollbars=yes');
      if (!tab) { setStatus(t('Engedélyezd a felugró ablakokat az előnézethez.')); return; }
      tab.opener = null;
      tab.document.body.textContent = t('Weboldal összeállítása…');
    }
    setBusy(true);
    try {
      const result = (open && bundle) || await preparePage(pageSources(id, nodes, edges));
      setStatus(result.warnings.join(' '));
      const blob = htmlDocument(result, data);
      const url = URL.createObjectURL(blob);
      setTimeout(() => URL.revokeObjectURL(url), 120000);
      if (mode === 'preview') {
        if (!tab.closed) tab.location.replace(url);
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = ((result.brand ?? data.brand).slice(0, htmlLimits.brand).trim().replace(/[\\/:*?"<>|]/g, '-') || 'index') + '.html';
        a.click();
      }
    } catch (issue) {
      tab?.close();
      setStatus(issue.message || t('A HTML-fájl nem készíthető el.'));
    } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!open) return;
    // Take one snapshot per editing session. Changes to the page only
    // rebuild the HTML shell, without re-reading videos from IndexedDB.
    let active = true;
    setBusy(true);
    setStatus('');
    Promise.resolve().then(() => preparePage(pageSources(id, nodes, edges))).then(result => {
      if (!active) return;
      setBundle(result);
      setStatus(result.warnings.join(' '));
    }).catch(issue => { if (active) setStatus(issue.message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; setBundle(null); setBusy(false); };
  }, [open]);
  const message = busy ? t('Weboldal összeállítása…')
    : invalid ? t('Adj meg gombfeliratot és érvényes HTTP-, HTTPS- vagy mailto-hivatkozást.')
    : logoInvalid && !open ? t('A logó hivatkozása HTTP- vagy HTTPS-cím lehet.') : status;
  const exportDisabled = busy || invalid || logoInvalid;
  const preview = <button className="button" disabled={exportDisabled} onClick={() => run('preview')}><Eye size={16} />{t('Előnézet')}</button>;
  const save = <button className={open ? 'button primary' : 'button'} disabled={exportDisabled} onClick={() => run('save')}><Download size={16} />{t('HTML formátum mentése')}</button>;
  return <>
    <div className="background-summary"><span>{t(htmlTemplates[data.template])}</span><span>HTML · CSS · JS</span></div>
    <div className="node-dialog-actions">{preview}
      <button className="button" aria-haspopup="dialog" disabled={busy} onClick={onOpen}><Settings2 size={16} />{t('Szerkesztés')}</button>
      {save}
    </div>
    {!open && message && <small role="status">{message}</small>}
    {open && <HtmlEditor data={data} bundle={bundle} status={message} logoInvalid={logoInvalid} controls={<>{preview}{save}</>}
      onChange={onChange} onClose={onClose} />}
  </>;
}
