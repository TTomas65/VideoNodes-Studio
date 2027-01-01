// The full-size code editor of one block: line numbers, the error marked on its line, a preview
// that can be scrubbed, and repair or changes by AI.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { basicSetup, EditorView } from 'codemirror';
import { indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { Prec, StateEffect, StateField } from '@codemirror/state';
import { Decoration, keymap } from '@codemirror/view';
import { Code2, Play, Sparkles, X } from 'lucide-react';
import AiSources from './ai-sources-panel';
import { sourcePayload } from './ai-sources';
import { locale, t } from './i18n';
import { AiProgress, AiStats, useAiRun } from './manim-ai-status';
import { RangeInput } from './range-input';
import { fixThreeWithAi } from './three-ai';
import { checkThreeBlock, closeThreeLayers, composeThreeFrame, subscribeThree, threeErrorText, threeStatus } from './three-runtime';
import { maxThreeCode } from './three-settings';
import './manim.css';

const setMarks = StateEffect.define();
const marks = StateField.define({
  create: () => Decoration.none,
  update(value, transaction) {
    for (const effect of transaction.effects) if (effect.is(setMarks)) return effect.value;
    return value.map(transaction.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

const errorMarks = (document, line) => line && line <= document.lines
  ? Decoration.set([Decoration.line({ class: 'manim-line-error' }).range(document.line(line).from)]) : Decoration.none;

const problemText = (issue) => issue.uiMessage ? t(issue.uiMessage) : issue.message;

export default function ThreeCodeEditor({ cardId, block, assets, width, height, onApply, onClose }) {
  const dialog = useRef(null);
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
  const [time, setTime] = useState(Math.min(2, block.duration / 2));
  const [note, setNote] = useState(null);
  const [instruction, setInstruction] = useState('');
  const [stats, setStats] = useState(null);
  const ai = useAiRun();
  const runtime = useSyncExternalStore(subscribeThree, threeStatus);
  const errorLine = result?.error && ran === code ? result.error.line : null;
  const busy = Boolean(ai.run) || checking;
  // The block alone, from the start, without leaving.
  const alone = (source) => ({ ...block, code: source, start: 0, track: 0, exit: undefined, hidden: false });

  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    view.current = new EditorView({
      doc: block.code,
      parent: host.current,
      extensions: [
        Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { runRef.current(); return true; } }, indentWithTab])),
        basicSetup, javascript(), oneDark, marks,
        EditorView.contentAttributes.of({ 'aria-label': t('Three.js-kód') }),
        EditorView.updateListener.of((update) => { if (update.docChanged) setCode(update.state.doc.toString()); }),
      ],
    });
    view.current.focus();
    return () => view.current.destroy();
  }, []);
  useEffect(() => {
    view.current.dispatch({ effects: setMarks.of(errorMarks(view.current.state.doc, errorLine)) });
  }, [errorLine, ran]);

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
      const found = await checkThreeBlock(alone(source), assets, width, height);
      setResult({ error: found.error ?? null, empty: !found.error && found.coverage < 0.002, unstable: found.deterministic === false });
      if (found.error?.line) goTo(found.error.line);
    } catch (issue) {
      setResult({ error: { message: problemText(issue) } });
    } finally {
      setRan(source);
      setChecking(false);
    }
  }
  runRef.current = run;
  useEffect(() => { run(block.code); }, []);

  useEffect(() => {
    let current = true;
    const context = canvas.current.getContext('2d');
    if (!result || result.error) {
      context.clearRect(0, 0, width, height);
      return undefined;
    }
    composeThreeFrame({ ...assets, tracks: 1, blocks: [alone(ran)] }, Math.min(time, block.duration - 1 / 60), width, height)
      .then((frame) => {
        closeThreeLayers(frame.layers);
        if (!current) return;
        context.clearRect(0, 0, width, height);
        context.drawImage(frame.canvas, 0, 0);
      }, () => {});
    return () => { current = false; };
  }, [result, ran, time]);

  async function aiFix() {
    const controller = new AbortController();
    request.current = controller;
    setNote(null);
    setStats(null);
    ai.begin();
    try {
      const error = result?.error && ran === code ? threeErrorText(result.error) : null;
      const sources = await sourcePayload(cardId);
      const answer = await fixThreeWithAi({ block, sources, code, assets, error, instruction: instruction.trim(), language: locale(),
        width, height, signal: controller.signal, progress: ai.progress });
      if (answer.code.length > maxThreeCode) throw new Error(t('A javított kód túl hosszú.'));
      replace(answer.code);
      setStats(answer.stats);
      setNote({ error: Boolean(answer.error), text: [answer.reply, answer.error && `${t('Még mindig hibás:')} ${answer.error}`,
        t('Az eredeti kód a Ctrl+Z billentyűvel visszaállítható.')].filter(Boolean).join('\n\n') });
      run(answer.code);
    } catch (issue) {
      if (!controller.signal.aborted) setNote({ error: true, text: problemText(issue) });
    } finally {
      request.current = null;
      ai.end();
    }
  }

  const close = () => {
    if (code === block.code || window.confirm(t('A módosítások elvesznek. Bezárod a szerkesztőt?'))) dialog.current.close();
  };

  const verdict = () => {
    if (result.error) return <><span>{threeErrorText(result.error)}</span>
      {errorLine && <button type="button" className="button" onClick={() => goTo(errorLine)}>{t('Ugrás a {0}. sorra', errorLine)}</button>}</>;
    if (result.empty) return t('Lefut, de a mintavett pillanatokban semmi sem látszik.');
    if (result.unstable) return t('Lefut, de ugyanaz az időpont mást rajzol újra: a kép csak az időtől függhet.');
    return t('Hibátlanul lefut.');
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
          <span>{t('{0} sor', code.split('\n').length)}</span>
        </div>
        <div className="manim-code-host" ref={host} />
        <div className="manim-code-result" data-error={Boolean(result?.error)} role="status">
          {checking || !result ? t(runtime === 'loading' ? 'A Three.js indítása…' : 'Az animáció számítása…') : verdict()}
          {ran !== code && !checking && <em>{t('A kód a futtatás óta módosult.')}</em>}
        </div>
      </div>
      <aside className="manim-code-side">
        <canvas ref={canvas} width={width} height={height} aria-label={t('AI Three.js előnézete')} />
        <RangeInput aria-label={t('Előnézet pozíciója')} min={0} max={block.duration} step={0.01} value={time}
          onChange={(event) => setTime(Number(event.target.value))} />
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
        <p className="library-note">{t('A blokk kódja egy függvény törzse: a scene, camera, stage, params, kit, duration és frame nevek használhatók, és egy update(t) függvényt ad vissza.')}</p>
      </aside>
    </div>
    <footer className="gradient-footer">
      <button type="button" className="button" onClick={close}>{t('Mégse')}</button>
      <button type="button" className="button primary" disabled={busy} onClick={() => { onApply(code.slice(0, maxThreeCode)); dialog.current.close(); }}>
        {t('Alkalmazás')}</button>
    </footer>
  </dialog>, document.body);
}
