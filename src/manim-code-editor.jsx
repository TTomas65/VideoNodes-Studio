// The full-size code editor of one block: line numbers, coloured structure, the error marked
// on its line, built-in and AI repair, and splitting into several blocks.
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { basicSetup, EditorView } from 'codemirror';
import { indentWithTab } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { indentUnit } from '@codemirror/language';
import { oneDark } from '@codemirror/theme-one-dark';
import { Prec, StateEffect, StateField } from '@codemirror/state';
import { Decoration, keymap } from '@codemirror/view';
import { Code2, Play, Scissors, Sparkles, Wand2, X } from 'lucide-react';
import { formatNumber, locale, t } from './i18n';
import { analyzeManimCode, fixManimCode, splitManimCode } from './manim-code';
import { sourcePayload } from './ai-sources';
import AiSources from './ai-sources-panel';
import { fixManimWithAi } from './manim-ai';
import { manimSpec } from './manim-fonts';
import { AiProgress, AiStats, useAiRun } from './manim-ai-status';
import { loadManimFilm, manimErrorText, manimFrameAt, manimStatus, subscribeManim } from './manim-runtime';
import { maxManimCode } from './manim-settings';
import { RangeInput } from './range-input';
import './manim.css';

export const partColors = ['#61afef', '#e5c07b', '#98c379', '#c678dd', '#e06c75', '#56b6c2', '#d19a66', '#b9a8f0'];

const setMarks = StateEffect.define();
const marks = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    for (const effect of transaction.effects) if (effect.is(setMarks)) return effect.value;
    return value.map(transaction.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

// One decoration per line: the colour of its part, and the line the error is on.
function lineMarks(document, analysis, errorLine) {
  const colors = new Map();
  for (const part of analysis.parts) {
    for (const [from, to] of part.lines) for (let line = from; line <= to; line++) colors.set(line + 1, partColors[part.index % partColors.length]);
  }
  const ranges = [];
  for (let number = 1; number <= document.lines; number++) {
    const color = colors.get(number);
    const error = number === errorLine;
    if (!color && !error) continue;
    ranges.push(Decoration.line({ class: error ? 'manim-line-error' : 'manim-line-part',
      attributes: color ? { style: `--part: ${color}` } : {} }).range(document.line(number).from));
  }
  return Decoration.set(ranges);
}

export default function ManimCodeEditor({ cardId, block, assets, width, height, canSplit, onApply, onSplit, onClose }) {
  const dialog = useRef(null);
  const spec = (source) => manimSpec({ ...block, code: source }, assets);
  const host = useRef(null);
  const view = useRef(null);
  const canvas = useRef(null);
  const request = useRef(null);
  const runRef = useRef(null);
  const heading = useId();
  const [code, setCode] = useState(block.code);
  const [ran, setRan] = useState(block.code);
  const [result, setResult] = useState(null);
  const [checking, setChecking] = useState(false);
  const [time, setTime] = useState(0);
  const [note, setNote] = useState(null);
  const [instruction, setInstruction] = useState('');
  const [stats, setStats] = useState(null);
  const ai = useAiRun();
  const runtime = useSyncExternalStore(subscribeManim, manimStatus);
  const analysis = useMemo(() => analyzeManimCode(code), [code]);
  const errorLine = result?.error && ran === code ? result.error.line : null;
  const busy = Boolean(ai.run) || checking;

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    view.current = new EditorView({
      doc: block.code,
      parent: host.current,
      extensions: [
        Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { runRef.current(); return true; } }, indentWithTab])),
        basicSetup, python(), indentUnit.of('    '), oneDark, marks,
        EditorView.contentAttributes.of({ 'aria-label': t('ManimGX-kód') }),
        EditorView.updateListener.of((update) => { if (update.docChanged) setCode(update.state.doc.toString()); }),
      ],
    });
    view.current.focus();
    return () => view.current.destroy();
  }, []);
  useEffect(() => {
    view.current.dispatch({ effects: setMarks.of(lineMarks(view.current.state.doc, analysis, errorLine)) });
  }, [analysis, errorLine]);

  const replace = (next) => view.current.dispatch({ changes: { from: 0, to: view.current.state.doc.length, insert: next } });

  function goTo(line) {
    const { doc } = view.current.state;
    const at = doc.line(Math.max(1, Math.min(doc.lines, line))).from;
    view.current.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'center' }) });
    view.current.focus();
  }

  async function run(source = view.current.state.doc.toString()) {
    setChecking(true);
    try {
      const film = await loadManimFilm(spec(source), width, height);
      setRan(source);
      setResult(film.error ? { error: film.error } : { duration: film.duration });
      setTime(film.error ? 0 : film.duration);
      if (film.error?.line) goTo(film.error.line);
    } catch (issue) {
      setResult({ error: { message: issue.message } });
      setRan(source);
    } finally { setChecking(false); }
  }
  runRef.current = run;
  useEffect(() => { run(block.code); }, []);

  useEffect(() => {
    const context = canvas.current.getContext('2d');
    context.clearRect(0, 0, width, height);
    if (!result || result.error) return;
    const frame = manimFrameAt(spec(ran), time, width, height);
    if (frame) context.drawImage(frame, 0, 0);
  }, [result, ran, time]);

  function quickFix() {
    const fixed = fixManimCode(code);
    if (fixed.code === code) {
      setNote({ text: t('A beépített javító nem talált javítanivalót.') });
      return;
    }
    replace(fixed.code);
    setNote({ text: `${t('Elvégzett javítások (visszavonás: Ctrl+Z):')}\n${fixed.changes.map((change) => `• ${t(change)}`).join('\n')}` });
    run(fixed.code);
  }

  async function aiFix() {
    const controller = new AbortController();
    request.current = controller;
    setNote(null);
    setStats(null);
    ai.begin();
    try {
      const error = result?.error && ran === code ? manimErrorText(result.error) : null;
      const sources = await sourcePayload(cardId);
      const answer = await fixManimWithAi({ sources, code, font: block.font, assets, error, instruction: instruction.trim(), language: locale(),
        width, height, signal: controller.signal, progress: ai.progress });
      if (answer.code.length > maxManimCode) throw new Error(t('A javított kód túl hosszú.'));
      replace(answer.code);
      setStats(answer.stats);
      setNote({ error: Boolean(answer.error), text: [answer.reply, answer.error && `${t('Még mindig hibás:')} ${answer.error}`,
        t('Az eredeti kód a Ctrl+Z billentyűvel visszaállítható.')].filter(Boolean).join('\n\n') });
      run(answer.code);
    } catch (issue) {
      if (!controller.signal.aborted) setNote({ error: true, text: issue.uiMessage ? t(issue.uiMessage) : issue.message });
    } finally {
      request.current = null;
      ai.end();
    }
  }

  async function split() {
    setChecking(true);
    setNote({ text: t('Felbontás: a részek időzítésének mérése…') });
    try {
      const parts = await splitManimCode(code, async (source) => {
        const film = await loadManimFilm(spec(source), width, height);
        if (film.error) throw new Error(manimErrorText(film.error));
        return film.duration;
      });
      if (!parts) throw new Error(t('Nincs külön választható rész ebben a kódban.'));
      for (const part of parts) {
        const film = await loadManimFilm(spec(part.code), width, height);
        if (film.error) throw new Error(`${part.name}: ${manimErrorText(film.error)}`);
      }
      const list = parts.map((part) => `• ${part.name}`).join('\n');
      if (!window.confirm(t('A blokk helyett {0} új blokk készül, külön sávokon, az eredeti időzítéssel:', parts.length) + `\n\n${list}`)) {
        setNote(null);
        return;
      }
      onSplit(parts, code);
      dialog.current.close();
    } catch (issue) {
      setNote({ error: true, text: `${t('A felbontás nem sikerült.')} ${issue.message}` });
    } finally { setChecking(false); }
  }

  const close = () => {
    if (code === block.code || window.confirm(t('A módosítások elvesznek. Bezárod a szerkesztőt?'))) dialog.current.close();
  };

  return createPortal(<dialog ref={dialog} className="gradient-dialog layer-effect-dialog manim-code-dialog" aria-labelledby={heading}
    onClose={(event) => { event.stopPropagation(); onClose(); }}
    onCancel={(event) => { event.preventDefault(); event.stopPropagation(); close(); }}
    onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
    <header className="gradient-header">
      <Code2 size={19} /><h2 id={heading}>{t('Kódszerkesztő')} · {block.name}</h2>
      <button type="button" className="icon-button" aria-label={t('Bezárás')} onClick={close}><X size={18} /></button>
    </header>
    <div className="manim-code-workspace">
      <div className="manim-code-main">
        <div className="manim-code-tools">
          <button type="button" className="button primary" disabled={busy} onClick={() => run()} title="Ctrl+Enter">
            <Play size={14} /> {t('Futtatás')}</button>
          <button type="button" className="button" disabled={busy} onClick={quickFix}><Wand2 size={14} /> {t('Gyors javítás')}</button>
          <button type="button" className="button" disabled={busy || !canSplit || !analysis.plain || analysis.parts.length < 2} onClick={split}
            title={t('A független részeket külön blokkokra bontja')}><Scissors size={14} /> {t('Felbontás blokkokra')}</button>
          <span>{t('{0} sor', code.split('\n').length)}</span>
        </div>
        <div className="manim-code-host" ref={host} />
        <div className="manim-code-result" data-error={Boolean(result?.error)} role="status">
          {checking || !result ? t(runtime === 'loading' ? 'A ManimGX indítása… (néhány másodperc)' : 'Az animáció számítása…')
            : result.error ? <><span>{manimErrorText(result.error)}</span>
              {errorLine && <button type="button" className="button" onClick={() => goTo(errorLine)}>{t('Ugrás a {0}. sorra', errorLine)}</button>}</>
              : t('Hibátlanul lefut · {0} mp', formatNumber(result.duration, { maximumFractionDigits: 2 }))}
          {ran !== code && !checking && <em>{t('A kód a futtatás óta módosult.')}</em>}
        </div>
      </div>
      <aside className="manim-code-side">
        <canvas ref={canvas} width={width} height={height} aria-label={t('AI ManimGX előnézete')} />
        <RangeInput aria-label={t('Előnézet pozíciója')} min={0} max={result?.duration || 1} step={0.01} value={time}
          disabled={!result?.duration} onChange={(event) => setTime(Number(event.target.value))} />
        <section>
          <h3>{t('A kód felépítése')}</h3>
          {analysis.parts.map((part) => <button type="button" className="manim-part" key={part.index}
            style={{ '--part': partColors[part.index % partColors.length] }} onClick={() => goTo(part.lines[0][0] + 1)}>
            <strong>{t('{0}. rész', part.index + 1)}</strong><span>{part.title}</span>
            <small>{t('sorok: {0}', part.lines.map(([from, to]) => from === to ? from + 1 : `${from + 1}–${to + 1}`).join(', '))}</small>
          </button>)}
          <p className="library-note">{t(!analysis.parts.length ? 'Még nincs elemezhető rész.'
            : !analysis.plain ? 'A saját osztályt vagy több függvényt tartalmazó kód nem bontható fel automatikusan.'
              : analysis.parts.length < 2 ? 'A kód egyetlen összefüggő rész.'
                : 'A színek a független részeket jelölik; a jelöletlen sorok közösek.')}</p>
        </section>
        <section>
          <h3>{t('AI hibajavítás és átalakítás')}</h3>
          <label className="field">{t('Kiegészítő kérés (nem kötelező)')}
            <textarea rows={3} value={instruction} onChange={(event) => setInstruction(event.target.value)} />
          </label>
          <AiSources cardId={cardId} />
          {ai.run ? <><AiProgress run={ai.run} />
            <button type="button" className="button" onClick={() => request.current?.abort()}><X size={14} /> {t('Megszakítás')}</button></>
            : <button type="button" className="button" disabled={checking || !code.trim()} onClick={aiFix}><Sparkles size={14} /> {t('AI javítás')}</button>}
        </section>
        {note && <p className="manim-code-note" data-error={Boolean(note.error)} role="status">{note.text}</p>}
        {stats && <AiStats stats={stats} />}
      </aside>
    </div>
    <footer className="gradient-footer">
      <button type="button" className="button" onClick={close}>{t('Mégse')}</button>
      <button type="button" className="button primary" disabled={busy} onClick={() => { onApply(code.slice(0, maxManimCode)); dialog.current.close(); }}>
        {t('Alkalmazás')}</button>
    </footer>
  </dialog>, document.body);
}
