import { captionEffects, defaultCaptionLinePresentation, maxPhaseSeconds, readCaptionLinePresentation } from './caption-motion';
import { Seconds, Select } from './fields';
import { t } from './i18n';

export function CaptionLineFields({ value = defaultCaptionLinePresentation, extensions, onChange }) {
  return <LinePresentationFields value={value} middleEffects={captionEffects('middle', extensions)} exitEffects={captionEffects('exit', extensions)}
    maxSeconds={maxPhaseSeconds} onChange={(patch) => onChange(readCaptionLinePresentation({ ...value, ...patch }, extensions))} />;
}

export function LinePresentationFields({ value, middleEffects, exitEffects, maxSeconds, traversal = false, onChange: change }) {
  const { mode, holdSeconds, middleEffect, exitEffect, exitSeconds, delaySeconds } = value;
  return <>
    <label className="field">{t('Sorok megjelenítése')}
      <Select aria-label={t('Sorok megjelenítése')} value={mode} onChange={(event) => change({ mode: event.target.value })}>
        <option value="multiline">{t('Többsoros megjelenítés')}</option>
        <option value="staggered">{t('Többsoros megjelenítés soronként')}</option>
        <option value="sequential">{t('Egysoros megjelenítés')}</option>
      </Select>
    </label>
    {mode === 'sequential' && !traversal && <>
      <div className="caption-phase-field">
        <label className="field">{t('Sor fennmaradása')}
          <Select aria-label={t('Sor fennmaradása')} value={middleEffect} onChange={(event) => change({ middleEffect: event.target.value })}>
            {Object.entries(middleEffects).map(([effect, label]) => <option key={effect} value={effect}>{t(label)}</option>)}
          </Select>
        </label>
        <Seconds label={t('Sor fennmaradásának időtartama')} value={holdSeconds} min={0} max={maxSeconds}
          onChange={(next) => { if (next !== holdSeconds) change({ holdSeconds: next }); }} />
      </div>
      <div className="caption-phase-field">
        <label className="field">{t('Sor eltűnése')}
          <Select aria-label={t('Sor eltűnése')} value={exitEffect} onChange={(event) => change({ exitEffect: event.target.value })}>
            {Object.entries(exitEffects).map(([effect, label]) => <option key={effect} value={effect}>{t(label)}</option>)}
          </Select>
        </label>
        <Seconds label={t('Sor eltűnésének időtartama')} value={exitEffect === 'none' ? 0 : exitSeconds}
          min={exitEffect === 'none' ? 0 : 0.1} max={maxSeconds} disabled={exitEffect === 'none'}
          onChange={(next) => { if (next !== exitSeconds) change({ exitSeconds: next }); }} />
      </div>
    </>}
    {mode === 'staggered' && <label className="field field-inline">{t('Késleltetés a sorok között')}
      <Seconds label={t('Késleltetés a sorok között')} value={delaySeconds} min={0} max={maxSeconds}
        onChange={(next) => { if (next !== delaySeconds) change({ delaySeconds: next }); }} />
    </label>}
  </>;
}
