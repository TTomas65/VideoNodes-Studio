// The font of one block: a shipped one, or a file of the user's own.
import { useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { t } from './i18n';
import { builtinManimFonts, manimFontAccept, maxManimFonts, readManimFontFile } from './manim-fonts';

export default function ManimFontField({ value, fonts, onChange, onUpload, onRemove }) {
  const input = useRef(null);
  const [error, setError] = useState(null);
  const own = [...new Set(fonts.map(({ family }) => family))];
  const unknown = value && !own.includes(value) && !builtinManimFonts.includes(value);

  async function upload(event) {
    const files = [...event.target.files];
    event.target.value = '';
    setError(null);
    try {
      for (const file of files) {
        if (fonts.length >= maxManimFonts) throw new Error(t('Legfeljebb {0} betűfájl tölthető fel.', maxManimFonts));
        onUpload(await readManimFontFile(file));
      }
    } catch (issue) { setError(issue.uiMessage ? t(issue.uiMessage) : issue.message); }
  }

  return <div className="manim-font">
    <label className="field">{t('Betűtípus')}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('Alapértelmezett (New Computer Modern)')}</option>
        <optgroup label={t('Beépített')}>
          {builtinManimFonts.slice(1).map((family) => <option key={family} value={family}>{family}</option>)}
        </optgroup>
        {own.length > 0 && <optgroup label={t('Feltöltött')}>
          {own.map((family) => <option key={family} value={family}>{family}</option>)}
        </optgroup>}
        {unknown && <option value={value}>{value}</option>}
      </select>
    </label>
    <div className="manim-row">
      <button type="button" className="button" onClick={() => input.current.click()}><Upload size={14} /> {t('Betűfájl feltöltése')}</button>
      {own.includes(value) && <button type="button" className="button" onClick={() => onRemove(value)}>
        <Trash2 size={14} /> {t('Betűtípus eltávolítása')}</button>}
    </div>
    <input ref={input} type="file" hidden multiple accept={manimFontAccept} onChange={upload} />
    <p className="library-note">{t('A Text szövegekre hat, a képletekre (Tex, MathTex) nem. A kódban megadott font= elsőbbséget élvez.')}</p>
    {error && <p className="manim-error" role="alert">{error}</p>}
  </div>;
}
