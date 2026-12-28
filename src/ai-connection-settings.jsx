import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, Link2, LockKeyhole, RefreshCw, X } from 'lucide-react';
import { Select } from './fields';
import { readAiVault } from './ai-credentials';
import {
  aiProviders, aiService, connectAi, connectCli, forgetAi, getActiveAiConnection, getAiPreference,
  getAiConnectionRevision, getAiSession, isCliProvider, lockAi, refreshAi, setAiPreference, subscribeAiConnection, unlockAi,
} from './ai-connections';
import { message, t, useLanguage } from './i18n';
import { localOnly, useLocalServer } from './local-server';
import { T3PairingControls } from './t3-pairing-controls';
import './ai-sources.css';
import { t3Access } from './t3-access.mjs';

function providerStatus(instance) {
  if (!instance) return 'A T3 Code nem jelent ilyen szolgáltatót.';
  if (!instance.enabled) return 'Letiltva a T3 Code-ban.';
  if (!instance.installed) return 'Telepítés szükséges a T3 Code gépén.';
  if (instance.auth === 'unauthenticated') return 'Bejelentkezés szükséges a T3 Code gépén.';
  if (!instance.available) return 'A szolgáltató jelenleg nem érhető el.';
  if (instance.auth !== 'authenticated') return 'A szolgáltató bejelentkezési állapota ismeretlen.';
  return 'A szolgáltató csatlakozott.';
}

const effortNames = { low: 'Alacsony', medium: 'Közepes', high: 'Magas', xhigh: 'Nagyon magas', max: 'Maximális' };
const cliSignIn = { claudeCli: 'claude auth login', codexCli: 'codex login' };

function AiConnectionDialog({ onClose }) {
  useSyncExternalStore(subscribeAiConnection, getAiConnectionRevision);
  const dialog = useRef(null);
  const [provider, setProvider] = useState(getAiPreference()?.provider ?? 'openrouter');
  const [stored, setStored] = useState({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [host, setHost] = useState('');
  const [secret, setSecret] = useState('');
  const [remember, setRemember] = useState(false);
  const [password, setPassword] = useState('');
  const [instanceId, setInstanceId] = useState('');
  const [modelId, setModelId] = useState('');
  const [effortId, setEffortId] = useState('');
  const [query, setQuery] = useState('');
  const [imagesOnly, setImagesOnly] = useState(false);
  const [accessMode, setAccessMode] = useState(() => getAiSession('t3')?.mode ?? 'read');
  const [newPairing, setNewPairing] = useState(false);
  const service = aiService(provider);
  const isT3 = service === 't3';
  const isCli = isCliProvider(provider);
  const local = useLocalServer();
  const blocked = isCli && local === false;
  const [copied, setCopied] = useState(false);
  const session = getAiSession(service);
  const saved = getAiPreference();
  const savedForProvider = saved?.provider === provider ? saved : null;
  const instances = session?.providers.filter((instance) => instance.driver === provider) ?? [];
  const instance = instances.find((item) => item.id === (instanceId || savedForProvider?.instance))
    ?? instances.find((item) => item.available && item.installed && item.enabled && item.auth !== 'unauthenticated')
    ?? instances[0];
  const allModels = instance?.models ?? [];
  const imageModels = isT3 ? [] : allModels.filter((item) => item.output?.includes('image'));
  const models = !isT3 && imagesOnly ? imageModels : allModels;
  const model = models.find((item) => item.id === (modelId || savedForProvider?.model))
    ?? models.find((item) => item.isDefault) ?? models[0];
  const efforts = model?.efforts ?? [];
  const effort = [effortId, savedForProvider?.effort, 'medium'].find((level) => efforts.includes(level)) ?? efforts[0] ?? '';
  const canSelect = model && instance.available && instance.enabled && instance.installed && instance.auth !== 'unauthenticated';
  const queryText = query.trim().toLowerCase();
  const filtered = models.filter((item) => item.id === model?.id
    || item.id.toLowerCase().includes(queryText) || item.name.toLowerCase().includes(queryText));
  const checked = Boolean(stored[service]);
  const replacing = isT3 && (newPairing || Boolean(session && accessMode !== session.mode));
  const unlocking = checked && !replacing;
  const isDefault = savedForProvider?.instance === instance?.id && savedForProvider?.model === model?.id && Boolean(savedForProvider)
    && (!efforts.length || savedForProvider.effort === effort);

  useEffect(() => {
    dialog.current.showModal();
    let active = true;
    for (const kind of ['openrouter', 't3']) {
      readAiVault(kind).then((vault) => {
        if (active) setStored((current) => ({ ...current, [kind]: Boolean(vault) }));
      }).catch(() => {
        if (active) setStored((current) => ({ ...current, [kind]: false }));
      });
    }
    return () => { active = false; };
  }, []);

  function chooseProvider(event) {
    setProvider(event.target.value);
    setHost('');
    setSecret('');
    setRemember(false);
    setPassword('');
    setStatus(null);
    setInstanceId('');
    setModelId('');
    setEffortId('');
    setQuery('');
    setImagesOnly(false);
    if (aiService(event.target.value) !== service) {
      setNewPairing(false);
      setAccessMode(getAiSession('t3')?.mode ?? 'read');
    }
  }

  async function run(action, success) {
    setBusy(true);
    setStatus(null);
    try {
      await action();
      if (success) setStatus({ copy: message(success), kind: 'success' });
    } catch (issue) {
      setCopied(false);
      setStatus({
        copy: issue.uiMessage ?? message('A művelet nem sikerült. Ellenőrizd a kapcsolatot és a böngésző beállításait.'),
        kind: 'error',
        help: issue.help,
      });
    } finally {
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    void run(async () => {
      if (unlocking) {
        await unlockAi(service, password);
        if (isT3) setAccessMode(getAiSession('t3').mode);
      } else {
        await connectAi(service, { host, secret, remember, password, accessMode, replaceStored: replacing && checked });
        setStored((current) => ({ ...current, [service]: remember }));
      }
      setNewPairing(false);
      setPassword('');
      setSecret('');
    }, unlocking ? 'A kapcsolat feloldva.' : 'A kapcsolat ellenőrizve.');
  }

  function forget() {
    void run(async () => {
      if (checked) await forgetAi(service);
      else {
        lockAi(service);
        const active = getAiPreference();
        if (active && aiService(active.provider) === service) setAiPreference(null);
      }
      setStored((current) => ({ ...current, [service]: false }));
      setPassword('');
      setRemember(false);
      setNewPairing(false);
      setAccessMode('read');
    }, 'A helyi kapcsolat törölve.');
  }

  return createPortal(<dialog
    ref={dialog} className="backup-dialog ai-dialog" aria-labelledby="ai-connection-title"
    onCancel={(event) => { if (busy) event.preventDefault(); }} onClose={onClose}
  >
    <header>
      <Link2 size={17} />
      <h2 id="ai-connection-title">{t('AI-kapcsolatok')}</h2>
      <button type="button" className="icon-button" disabled={busy} aria-label={t('Bezárás')} onClick={() => dialog.current.close()}><X size={17} /></button>
    </header>
    <div className="library-dialog-body ai-dialog-body">
      <label className="ai-field">
        <span>{t('AI-szolgáltató')}</span>
        <Select aria-label={t('AI-szolgáltató')} disabled={busy} value={provider} onChange={chooseProvider}>
          <optgroup label={t('Saját előfizetés ezen a gépen')}>
            {Object.entries(aiProviders).filter(([id]) => isCliProvider(id)).map(([id, name]) => <option key={id} value={id}
              disabled={local === false}>{local === false ? t('{0} – csak saját gépen', name) : name}</option>)}
          </optgroup>
          <optgroup label="OpenRouter"><option value="openrouter">OpenRouter</option></optgroup>
          <optgroup label="T3 Code">
            {Object.entries(aiProviders).filter(([id]) => aiService(id) === 't3').map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </optgroup>
        </Select>
      </label>

      {local === false && <p className="library-note">{t('Claude Code CLI és Codex CLI:')} {t(localOnly)}</p>}
      {isT3 && <T3PairingControls mode={accessMode} disabled={busy} onChange={(mode) => {
        setAccessMode(mode);
        setSecret('');
        setPassword('');
        setStatus(null);
        if (!session && checked) setNewPairing(true);
      }} />}
      {session && !replacing ? <section className="ai-connection-section">
        <div className="ai-connection-summary">
          <span className="ai-status-dot" />
          <strong>{isCli ? t('{0} csatlakoztatva', aiProviders[provider])
            : isT3 ? t('T3 Code csatlakoztatva') : t('OpenRouter-kulcs ellenőrizve')}</strong>
          <button type="button" className="icon-button" disabled={busy} title={t('Kapcsolat ellenőrzése')} aria-label={t('Kapcsolat ellenőrzése')}
            onClick={() => void run(() => refreshAi(service), 'A kapcsolat ellenőrizve.')}><RefreshCw size={15} /></button>
        </div>
        {isT3 && <small className="library-note ai-origin">{session.label} · {session.origin}</small>}
        {isCli && <small className="library-note">{t('Verzió: {0} · előfizetés: {1}', session.version, session.plan || t('ismeretlen'))}</small>}
        {isCli && !session.subscription && <small className="ai-notice error" role="alert">
          {t('A program nem előfizetéssel van bejelentkezve, ezért a kérések külön díjasak lehetnek. Jelentkezz be újra: {0}', cliSignIn[provider])}
        </small>}
        {provider === 'claudeCli' && <small className="library-note">{t('A Claude Code szöveges feladatokra használható (ManimGX); képet nem generál.')}</small>}
        {provider === 'codexCli' && <small className="library-note">{t('A Codex szöveges feladatokra (ManimGX) és AI-képgenerálásra is használható.')}</small>}
        {isT3 && <small className="library-note">{t('Aktív hozzáférés · {0}', t(t3Access[session.mode].name))}</small>}
        {instances.length > 1 && <label className="ai-field">
          <span>{t('Szolgáltatói példány')}</span>
          <Select aria-label={t('Szolgáltatói példány')} disabled={busy} value={instance?.id ?? ''} onChange={(event) => {
            setInstanceId(event.target.value);
            setModelId('');
            setQuery('');
          }}>
            {instances.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
        </label>}
        {isT3 && <small className="library-note">{t(providerStatus(instance))}</small>}
        {session.publicCatalog && <small className="library-note">{t('Az OpenRouter nyilvános modelllistája látható.')}</small>}
        {imageModels.length > 0 && <label className="ai-check">
          <input type="checkbox" checked={imagesOnly} disabled={busy} onChange={(event) => {
            setImagesOnly(event.target.checked);
            setQuery('');
          }} />
          {t('Csak képgeneráló modellek')}
        </label>}
        {models.length ? <>
          {models.length > 8 && <label className="ai-field">
            <span>{t('Modell keresése')}</span>
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>}
          <label className="ai-field">
            <span>{t('Modell')}</span>
            <Select aria-label={t('Modell')} value={model?.id ?? ''} disabled={busy} onChange={(event) => setModelId(event.target.value)}>
              {filtered.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          </label>
          {efforts.length > 0 && <label className="ai-field">
            <span>{t('Gondolkodás mélysége')}</span>
            <Select aria-label={t('Gondolkodás mélysége')} value={effort} disabled={busy} onChange={(event) => setEffortId(event.target.value)}>
              {efforts.map((level) => <option key={level} value={level}>{t(effortNames[level])}</option>)}
            </Select>
          </label>}
          <button type="button" className="button primary" disabled={busy || !canSelect || isDefault}
            onClick={() => void run(() => setAiPreference({ provider, instance: instance.id, model: model.id, effort }), 'Az alapértelmezett AI-kapcsolat beállítva.')}>
            {t(isDefault ? 'Jelenlegi alapértelmezett' : 'Használat alapértelmezettként')}
          </button>
        </> : <small className="library-note">{t('Ehhez a szolgáltatóhoz nincs elérhető modell.')}</small>}
      </section> : blocked ? null : isCli ? <section className="ai-connection-section">
        <small className="library-note">{t('A gépedre telepített program a saját bejelentkezésével dolgozik, a kérések az előfizetésed keretéből mennek. Itt nem kell kulcsot vagy jelszót megadni.')}</small>
        <div className="library-actions">
          <button type="button" className="button primary" disabled={busy}
            onClick={() => void run(() => connectCli(service), 'A kapcsolat ellenőrizve.')}>
            <KeyRound size={15} />{t(busy ? 'Ellenőrzés…' : 'Csatlakozás ellenőrzése')}
          </button>
        </div>
      </section> : <form className="ai-connection-section" onSubmit={submit}>
        {stored[service] === undefined ? <small className="library-note">{t('A helyi tároló ellenőrzése…')}</small> : unlocking ? <>
          <small className="library-note">{t('A mentett kapcsolat zárolva van.')}</small>
          <label className="ai-field">
            <span>{t('Tároló jelszava')}</span>
            <input type="password" autoComplete="off" required value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {isT3 && <button type="button" className="button" disabled={busy} onClick={() => { setPassword(''); setNewPairing(true); }}>{t('Újrapárosítás')}</button>}
        </> : <>
          {isT3 ? <>
            <small className="library-note">{t('Létrehozandó kapcsolat · {0}', t(t3Access[accessMode].name))}</small>
            <label className="ai-field">
              <span>{t('T3 Code-cím (külön kód esetén)')}</span>
              <input type="url" autoComplete="off" spellCheck={false} placeholder="http://127.0.0.1:3773" value={host} disabled={busy} onChange={(event) => setHost(event.target.value)} />
            </label>
          </> : <small className="library-note">{t('Az API-kulcsot közvetlenül az OpenRouter ellenőrzi.')}</small>}
          <label className="ai-field">
            <span>{t(isT3 ? 'Párosítási link vagy egyszeri kód' : 'OpenRouter API-kulcs')}</span>
            <input type="password" autoComplete="off" required maxLength={isT3 ? 4096 : 512} value={secret} disabled={busy}
              onChange={(event) => setSecret(event.target.value)} />
          </label>
          <label className="ai-check">
            <input type="checkbox" checked={remember} disabled={busy} onChange={(event) => {
              setRemember(event.target.checked);
              if (!event.target.checked) setPassword('');
            }} />
            {t('Megjegyzés titkosítva ezen a böngészőn')}
          </label>
          {remember && <label className="ai-field">
            <span>{t('Tároló jelszava (legalább 12 karakter)')}</span>
            <input type="password" autoComplete="new-password" minLength={12} required value={password} disabled={busy}
              onChange={(event) => setPassword(event.target.value)} />
          </label>}
        </>}
        <div className="library-actions">
          <button type="submit" className="button primary" disabled={busy || stored[service] === undefined}>
            <KeyRound size={15} />{t(busy ? 'Ellenőrzés…' : unlocking ? 'Feloldás és ellenőrzés' : 'Csatlakozás ellenőrzése')}
          </button>
          <a className="button" href={isT3 ? 'https://github.com/pingdotgg/t3code/blob/main/docs/user/remote-access.md' : 'https://openrouter.ai/settings/keys'}
            target="_blank" rel="noreferrer">{t(isT3 ? 'T3 Code súgó' : 'OpenRouter-kulcsok')}</a>
        </div>
      </form>}

      {(session || checked || savedForProvider) && <div className="library-actions">
        {isT3 && session && !replacing && <button type="button" className="button" disabled={busy} onClick={() => setNewPairing(true)}>{t('Újrapárosítás')}</button>}
        {isT3 && replacing && <button type="button" className="button" disabled={busy} onClick={() => {
          setAccessMode(session?.mode ?? 'read');
          setNewPairing(false);
          setPassword('');
          setSecret('');
          setStatus(null);
        }}>{t('Vissza a meglévő kapcsolathoz')}</button>}
        {session && checked && <button type="button" className="button" disabled={busy} onClick={() => void run(() => lockAi(service), 'A kapcsolat zárolva.')}>
          <LockKeyhole size={15} />{t('Zárolás')}
        </button>}
        {(session || checked) && <button type="button" className="button" disabled={busy} onClick={forget}>{t('Kapcsolat elfelejtése')}</button>}
        {savedForProvider && <button type="button" className="button" disabled={busy}
          onClick={() => void run(() => setAiPreference(null), 'Az alapértelmezés törölve.')}>{t('Alapértelmezés törlése')}</button>}
      </div>}
      {status && <small className={`ai-notice ${status.kind}`} role={status.kind === 'error' ? 'alert' : 'status'}>{t(status.copy)}</small>}
      {status?.help && <div className="ai-help">
        <p>{t(status.help.text)}</p>
        <code>{status.help.command}</code>
        <button type="button" className="button" onClick={() => {
          navigator.clipboard.writeText(status.help.command).then(() => setCopied(true), () => {});
        }}>{t(copied ? 'Kimásolva' : 'Parancs másolása')}</button>
      </div>}
    </div>
  </dialog>, document.body);
}

function useAiConnectionStatus() {
  useLanguage();
  useSyncExternalStore(subscribeAiConnection, getAiConnectionRevision);
  const selection = getAiPreference();
  const active = getActiveAiConnection();
  const provider = aiProviders[selection?.provider];
  return {
    active: Boolean(active),
    shortLabel: active ? provider : t('AI inaktív'),
    label: active ? `${provider} · ${active.modelName}`
      : provider ? t('{0} · nincs aktív kapcsolat', provider)
        : t('Nincs beállított alapértelmezett szolgáltató.'),
  };
}

export function AiWorkspaceStatus() {
  const { active, label, shortLabel } = useAiConnectionStatus();
  return <div className="ai-workspace-status" data-active={active} role="status" title={label}>
    <span className="ai-workspace-led" aria-hidden="true" />
    <span className="ai-workspace-label">{label}</span>
    <span className="ai-workspace-short" aria-hidden="true">{shortLabel}</span>
  </div>;
}

export function AiConnectionSettings() {
  const [open, setOpen] = useState(false);
  const { label } = useAiConnectionStatus();
  return <div className="library-settings ai-settings">
    <span>{t('AI-kapcsolatok')}</span>
    <small className="library-note ai-origin">{label}</small>
    <button type="button" className="button" onClick={() => setOpen(true)}><Link2 size={15} />{t('AI-kapcsolatok kezelése')}</button>
    {open && <AiConnectionDialog onClose={() => setOpen(false)} />}
  </div>;
}
