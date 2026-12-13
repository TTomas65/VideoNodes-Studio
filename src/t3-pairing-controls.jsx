import { useEffect, useState } from 'react';
import { Copy, Terminal } from 'lucide-react';
import { Select } from './fields';
import { t } from './i18n';
import { t3Access, t3PairCommand } from './t3-access.mjs';

const route = '/api/videonodes/t3-pairing';
const local = new Set(['localhost', '127.0.0.1', '[::1]']);
const states = {
  launched: 'A PowerShell megnyílt. Másold ki belőle a párosítási linket.',
  desktop: 'A T3 Code telepítve van. A Settings → About → t3 command résznél válaszd az Add to PATH lehetőséget.',
  missing: 'A T3 Code parancsa nem található. Telepítsd Windows alatt, majd indítsd el a T3 Code-ot.',
  unsupported: 'A parancsot futtasd a T3 Code gépének termináljában.',
  unavailable: 'A párosítási parancsot a T3 Code gépének termináljában futtasd. A helyi Windows-verzió PowerShellt is meg tud nyitni.',
  busy: 'A PowerShell indítása folyamatban van.',
  error: 'A PowerShell indítása sikertelen. Futtasd a fenti parancsot kézzel.',
};

async function localPairing(method, mode, signal) {
  if (!local.has(location.hostname)) return 'unavailable';
  try {
    const response = await fetch(mode ? `${route}/${mode}` : route, {
      method, signal, cache: 'no-store', headers: { 'X-VideoNodes-Local': 'pairing' },
    });
    const { state } = await response.json();
    return state === 'available' || Object.hasOwn(states, state) ? state : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export function T3PairingControls({ mode, onChange, disabled }) {
  const [installation, setInstallation] = useState(null);
  const [notice, setNotice] = useState('');
  const [launching, setLaunching] = useState(false);
  const command = t3PairCommand(mode);

  useEffect(() => {
    const controller = new AbortController();
    void localPairing('GET', undefined, controller.signal).then((state) => {
      if (!controller.signal.aborted) setInstallation(state);
    });
    return () => controller.abort();
  }, []);

  async function launch() {
    setLaunching(true);
    const state = await localPairing('POST', mode, AbortSignal.timeout(25000));
    if (['desktop', 'missing', 'unsupported', 'unavailable'].includes(state)) setInstallation(state);
    setNotice(states[state]);
    setLaunching(false);
  }

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(command);
      setNotice('A párosítási parancs a vágólapra került.');
    } catch {
      setNotice('Jelöld ki és másold ki a fenti párosítási parancsot.');
    }
  }

  return <div className="ai-pairing-controls">
    <label className="ai-field">
      <span>{t('T3 Code hozzáférési mód')}</span>
      <Select aria-label={t('T3 Code hozzáférési mód')} value={mode} disabled={disabled || launching}
        onChange={(event) => { setNotice(''); onChange(event.target.value); }}>
        {Object.entries(t3Access).map(([id, option]) => <option key={id} value={id}>{t(option.name)}</option>)}
      </Select>
    </label>
    <small className="library-note">{t(t3Access[mode].description)}</small>
    <code className="ai-pair-command">{command}</code>
    <div className="library-actions">
      {local.has(location.hostname) && installation !== 'unsupported' && installation !== 'unavailable'
        && <button type="button" className="button" disabled={disabled || launching} onClick={launch}>
          <Terminal size={15} />{t('Párosítás indítása PowerShellben')}
        </button>}
      <button type="button" className="button" disabled={disabled} onClick={copyCommand}>
        <Copy size={15} />{t('Parancs másolása')}
      </button>
    </div>
    <small className="library-note" role="status">{t(notice || states[installation])}</small>
    {installation === 'missing' && <div className="library-actions">
      <code className="ai-pair-command">winget install T3Tools.T3Code</code>
      <a className="button" href="https://github.com/pingdotgg/t3code/blob/main/docs/user/install.md#desktop-app" target="_blank" rel="noreferrer">{t('Telepítési útmutató')}</a>
    </div>}
  </div>;
}
