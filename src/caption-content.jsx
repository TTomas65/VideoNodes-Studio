import { t } from './i18n';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, CaseUpper, ChevronDown, Eraser, Italic, Minus, Plus } from 'lucide-react';
import { baseKeymap, splitBlockKeepMarks } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { Fragment, Schema, Slice } from 'prosemirror-model';
import { AllSelection, EditorState, Selection, TextSelection } from 'prosemirror-state';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import 'prosemirror-view/style/prosemirror.css';
import { captionAlignments, captionSize, captionSpacing, captionWeight, maxCaptionLength, readAlignment, readCaptionSpacing, readRunStyle, readTextRuns } from './caption-format';
import { captionFontFamily, fontName } from './caption-fonts';
import { Select } from './fields';

function spanStyle(format) {
  return [
    format.font && `font-family:${captionFontFamily(format.font)}`,
    format.color && `color:${format.color}`,
    format.size && `font-size:${format.size / captionSize.default}em`,
    format.weight && `font-weight:${format.weight}`,
    format.italic && 'font-style:italic',
    format.uppercase && 'text-transform:uppercase',
    format.tracking && `letter-spacing:${Math.max(-.15, format.tracking / (format.size ?? captionSize.default))}em`,
  ].filter(Boolean).join(';');
}

const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: {
      content: 'text*',
      attrs: { align: { default: null }, lineSpacing: { default: 0 } },
      parseDOM: ['p', 'div'].map((tag) => ({ tag, getAttrs: (element) => ({
        align: readAlignment(element.dataset.captionAlign ?? element.style.textAlign),
        lineSpacing: readCaptionSpacing(Number(element.dataset.captionLineSpacing), 'lineSpacing'),
      }) })),
      toDOM: ({ attrs: { align, lineSpacing } }) => ['p', {
        ...(align && { 'data-caption-align': align }),
        ...(lineSpacing && { 'data-caption-line-spacing': lineSpacing }),
        style: [align && `text-align:${align}`, lineSpacing && `--caption-line-spacing:${lineSpacing / captionSize.default}em`].filter(Boolean).join(';'),
      }, 0],
    },
    text: { inline: true },
  },
  marks: {
    format: {
      attrs: { value: { default: {} } },
      toDOM: ({ attrs: { value } }) => ['span', { 'data-caption-style': JSON.stringify(value), style: spanStyle(value) }, 0],
      parseDOM: [{ tag: 'span[data-caption-style]', getAttrs(element) {
        try { return { value: readRunStyle(JSON.parse(element.dataset.captionStyle)) }; }
        catch { return false; }
      } }],
    },
  },
});
const formatMark = schema.marks.format;
const markValue = (marks) => formatMark.isInSet(marks)?.attrs.value ?? {};
const marksFor = (value) => Object.keys(value).length ? [formatMark.create({ value })] : [];

function makeDocument(text, runs, alignments, lineSpacing, materials) {
  let start = 0;
  const marks = readTextRuns(runs, text.length, Boolean(materials));
  const paragraphs = text.split('\n').map((line, index) => {
    const end = start + line.length;
    const nodes = [];
    let cursor = start;
    for (const run of marks) {
      if (run.end <= start) continue;
      if (run.start >= end) break;
      const from = Math.max(start, run.start);
      const to = Math.min(end, run.end);
      if (from >= to) continue;
      if (from > cursor) nodes.push(schema.text(text.slice(cursor, from)));
      nodes.push(schema.text(text.slice(from, to), marksFor(readRunStyle(run))));
      cursor = to;
    }
    if (cursor < end) nodes.push(schema.text(text.slice(cursor, end)));
    start = end + 1;
    return schema.nodes.paragraph.create({ align: alignments?.[index] ?? null,
      lineSpacing: readCaptionSpacing(lineSpacing?.[index], 'lineSpacing') }, nodes);
  });
  return schema.nodes.doc.create(null, paragraphs);
}

function extractDocument(doc, materials) {
  let text = '';
  const runs = [];
  const alignments = {};
  const lineSpacing = {};
  doc.forEach((paragraph, _offset, index) => {
    if (index) text += '\n';
    if (paragraph.attrs.align) alignments[index] = paragraph.attrs.align;
    if (paragraph.attrs.lineSpacing) lineSpacing[index] = paragraph.attrs.lineSpacing;
    paragraph.forEach((node) => {
      const start = text.length;
      text += node.text;
      const value = markValue(node.marks);
      if (Object.keys(value).length) runs.push({ start, end: text.length, ...value });
    });
  });
  return { text, runs: readTextRuns(runs, text.length, Boolean(materials)), alignments, lineSpacing };
}

function selectionFormat(state) {
  if (state.selection.empty) return markValue(state.storedMarks ?? state.selection.$head.marks());
  let first;
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node) => {
    if (node.isText && !first) first = markValue(node.marks);
  });
  return first ?? {};
}

function formatTransaction(state, patch, selection = state.selection) {
  const { from, to, empty } = selection;
  const transaction = state.tr;
  if (!state.selection.eq(selection)) transaction.setSelection(selection);
  const next = (marks) => {
    const current = markValue(marks);
    const changes = typeof patch === 'function' ? patch(current) : patch;
    return changes ? marksFor(readRunStyle({ ...current, ...changes })) : [];
  };
  if (empty) {
    transaction.setStoredMarks(next(state.storedMarks ?? selection.$head.marks()));
  } else {
    state.doc.nodesBetween(from, to, (node, position) => {
      if (!node.isText) return;
      const start = Math.max(from, position);
      const end = Math.min(to, position + node.nodeSize);
      const marks = next(node.marks);
      transaction.removeMark(start, end, formatMark);
      if (marks.length) transaction.addMark(start, end, marks[0]);
    });
  }
  return transaction;
}

function paragraphAlignment({ doc, selection }) {
  const values = new Set();
  const { from, to } = selection.empty ? new AllSelection(doc) : selection;
  doc.nodesBetween(from, to, (node) => { if (node.type === schema.nodes.paragraph) values.add(node.attrs.align); });
  return values.size === 1 ? values.values().next().value : null;
}

function visibleSelection(view) {
  const native = view.dom.ownerDocument.getSelection();
  const { doc, selection } = view.state;
  if (!native?.anchorNode || !native.focusNode || !view.dom.contains(native.anchorNode) || !view.dom.contains(native.focusNode)) {
    return selection;
  }
  const anchor = view.posAtDOM(native.anchorNode, native.anchorOffset);
  const head = view.posAtDOM(native.focusNode, native.focusOffset);
  return TextSelection.between(doc.resolve(anchor), doc.resolve(head));
}

function alignParagraphs(view, align) {
  const selection = visibleSelection(view);
  setParagraphs(view, 'align', align, selection.empty ? new AllSelection(view.state.doc) : selection);
}

function lineSelection(state, selection) {
  if (!selection.empty || !selection.$head.parent.isTextblock) return selection;
  return TextSelection.create(state.doc, selection.$head.start(), selection.$head.end());
}

function selectionMaterial(state) {
  const selection = lineSelection(state, state.selection);
  if (selection.empty) return markValue(state.storedMarks ?? selection.$head.marks()).material ?? '';
  const ids = new Set();
  state.doc.nodesBetween(selection.from, selection.to, (node) => {
    if (node.isText) ids.add(markValue(node.marks).material ?? '');
  });
  return ids.size > 1 ? 'mixed' : ids.values().next().value ?? '';
}

function setParagraphs(view, key, value, selection, focus = true) {
  const { state } = view;
  const { from, to } = selection;
  const transaction = state.tr;
  if (!state.selection.eq(selection)) transaction.setSelection(selection);
  const apply = (node, offset) => {
    if (node.type !== schema.nodes.paragraph) return;
    const next = typeof value === 'function' ? value(node.attrs[key]) : value;
    if (node.attrs[key] !== next) transaction.setNodeMarkup(offset, undefined, { ...node.attrs, [key]: next });
  };
  if (selection.empty && selection.$head.parent.isTextblock) apply(selection.$head.parent, selection.$head.before());
  else state.doc.nodesBetween(from, to, apply);
  if (transaction.docChanged) view.dispatch(transaction);
  if (focus) view.focus();
}

function SizeField({ value, change }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  function commit() {
    const number = Number(draft);
    const next = draft.trim() && Number.isFinite(number)
      ? Math.max(captionSize.min, Math.min(captionSize.max, Math.round(number))) : value;
    setDraft(String(next));
    if (next !== value) change(next);
  }
  return <label className="field">{t("Betűméret")}<span className="unit-field"><input type="number" min={captionSize.min} max={captionSize.max} step="1" value={draft}
      aria-label={t("Betűméret")} title={t("A betűméret Full HD képmérethez viszonyítva")} onChange={(event) => setDraft(event.target.value)} onBlur={commit}
      onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } }} /><span>px</span></span>
  </label>;
}

function SpacingField({ property, label, value, readSelection, onSet, onStep }) {
  const { min, max, step } = captionSpacing[property];
  const [draft, setDraft] = useState(null);
  const selection = useRef(null);
  const confirm = useRef(false);
  function applyDraft(offset, focus) {
    const target = selection.current;
    selection.current = null;
    setDraft(null);
    if (!draft?.trim() || !Number.isFinite(Number(draft))) return false;
    onSet(readCaptionSpacing(Number(draft) + offset, property), target, focus);
    return true;
  }
  function adjust(offset) {
    if (!applyDraft(offset, true)) onStep(offset);
  }
  return <div className="caption-spacing-field">
    <span>{t(label)}</span>
    <div className="caption-spacing-stepper">
      <button type="button" className="icon-button" aria-label={t('{0} csökkentése', t(label))}
        onMouseDown={(event) => event.preventDefault()} onClick={() => adjust(-step)}><Minus size={14} /></button>
      <label className="unit-field"><input type="number" min={min} max={max} step="1" value={draft ?? value} aria-label={t(label)}
        onPointerDown={(event) => { if (event.currentTarget !== event.currentTarget.ownerDocument.activeElement) selection.current = readSelection(); }}
        onFocus={() => { selection.current ??= readSelection(); }} onChange={(event) => setDraft(event.target.value)}
        onBlur={() => { applyDraft(0, confirm.current); confirm.current = false; }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          confirm.current = true;
          event.currentTarget.blur();
        }} /><span>px</span></label>
      <button type="button" className="icon-button" aria-label={t('{0} növelése', t(label))}
        onMouseDown={(event) => event.preventDefault()} onClick={() => adjust(step)}><Plus size={14} /></button>
    </div>
  </div>;
}

const alignmentIcons = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify };

export function CaptionContent({ value, onChange, controller, formatEdit, pickerId, onFormatOpen, materials, maxLength = maxCaptionLength }) {
  const surface = useRef(null);
  const editor = useRef(null);
  const initial = useRef(value);
  const notify = useRef(onChange);
  notify.current = onChange;
  const [format, setFormat] = useState({});
  const [alignment, setAlignment] = useState(null);
  const [material, setMaterial] = useState('');
  const [lineSpacing, setLineSpacing] = useState(0);
  const [limited, setLimited] = useState(false);
  const captionLabel = t('Felirat szövege');
  const trial = useRef(null);
  const fontButton = useRef(null);
  const colorButton = useRef(null);
  const materialTarget = useRef(null);
  const returnFocus = useRef(null);

  useLayoutEffect(() => {
    if (!formatEdit && returnFocus.current) {
      returnFocus.current.focus();
      returnFocus.current = null;
    }
  }, [formatEdit]);

  useEffect(() => {
    const state = EditorState.create({
      doc: makeDocument(initial.current.text, initial.current.runs, initial.current.alignments, initial.current.lineSpacing, materials),
      plugins: [history(), keymap({ Enter: splitBlockKeepMarks, 'Shift-Enter': splitBlockKeepMarks, 'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo }), keymap(baseKeymap)],
    });
    const view = new EditorView(surface.current, {
      state,
      editable: () => !trial.current,
      attributes: { role: 'textbox', 'aria-label': t("Felirat szövege"), 'aria-multiline': 'true' },
      decorations(state) {
        const { from, to, empty } = state.selection;
        const decorations = empty ? [] : [Decoration.inline(from, to, { class: 'caption-selection' })];
        if (materials) state.doc.descendants((node, offset) => {
          if (!node.isText) return;
          const format = markValue(node.marks);
          const color = materials[format.material]?.color;
          if (color && !format.color) decorations.push(Decoration.inline(offset, offset + node.nodeSize, { style: `color:${color}` }));
        });
        if (trial.current?.value) {
          const { property, value, selection: { from, to } } = trial.current;
          const cssValue = property === 'font' ? captionFontFamily(value) : value;
          if (from < to) decorations.push(Decoration.inline(from, to, {
            class: `caption-live-${property}`, style: `--caption-live-${property}:${cssValue}`,
          }));
        }
        return DecorationSet.create(state.doc, decorations);
      },
      clipboardTextParser(text, context) {
        const paragraphs = text.replace(/\r\n?/g, '\n').split('\n')
          .map((line) => schema.nodes.paragraph.create({ align: context.parent.attrs.align ?? null,
            lineSpacing: context.parent.attrs.lineSpacing ?? 0 },
            line ? schema.text(line, context.marks()) : null));
        return Slice.maxOpen(Fragment.fromArray(paragraphs));
      },
      dispatchTransaction(transaction) {
        const length = transaction.doc.content.size - transaction.doc.childCount - 1;
        if (transaction.docChanged && length > maxLength) {
          setLimited(true);
          view.updateState(view.state);
          return;
        }
        const next = view.state.apply(transaction);
        view.updateState(next);
        setFormat(selectionFormat(next));
        setAlignment(paragraphAlignment(next));
        if (materials) setMaterial(selectionMaterial(next));
        setLineSpacing(next.selection.$from.parent.attrs.lineSpacing ?? 0);
        if (transaction.docChanged) {
          setLimited(false);
          notify.current(extractDocument(next.doc, materials));
        }
      },
    });
    setAlignment(paragraphAlignment(state));
    if (materials) setMaterial(selectionMaterial(state));
    setLineSpacing(state.selection.$from.parent.attrs.lineSpacing ?? 0);
    editor.current = view;
    return () => { view.destroy(); editor.current = null; };
  }, []);

  useLayoutEffect(() => {
    editor.current?.setProps({ attributes: { role: 'textbox', 'aria-label': captionLabel, 'aria-multiline': 'true' } });
  }, [captionLabel]);

  useImperativeHandle(controller, () => ({
    replace(text, runs, alignments, lineSpacing) {
      const view = editor.current;
      if (!view) return;
      const next = makeDocument(text, runs, alignments, lineSpacing, materials);
      const transaction = view.state.tr.replaceWith(0, view.state.doc.content.size, next.content);
      trial.current = null;
      view.dispatch(transaction.setSelection(Selection.atStart(transaction.doc)));
    },
    previewFormat(value) {
      const view = editor.current;
      const pending = trial.current;
      if (!view || !pending) return null;
      pending.value = value;
      view.updateState(view.state);
      return extractDocument(formatTransaction(view.state, { [pending.property]: value }, pending.selection).doc, materials).runs;
    },
    finishFormat(value, restoreFocus = true) {
      const view = editor.current;
      if (!view || !trial.current) return;
      const { property, selection } = trial.current;
      trial.current = null;
      if (value) {
        const transaction = formatTransaction(view.state, { [property]: value }, selection);
        if (selection instanceof AllSelection) transaction.setSelection(view.state.selection.map(transaction.doc, transaction.mapping));
        view.dispatch(transaction);
        if (!view.state.doc.textContent) notify.current({ [property]: value });
      } else if (!(selection instanceof AllSelection) && !view.state.selection.eq(selection)) {
        view.dispatch(view.state.tr.setSelection(selection).setMeta('addToHistory', false));
      } else view.updateState(view.state);
      if (restoreFocus) returnFocus.current = property === 'font' ? fontButton.current : colorButton.current;
    },
  }), []);

  const style = (patch, focus = true, target) => {
    const view = editor.current;
    if (!view) return;
    const selection = target?.$from.doc === view.state.doc ? target
      : materials ? lineSelection(view.state, visibleSelection(view)) : view.state.selection;
    view.dispatch(formatTransaction(view.state, patch, selection));
    if (focus) view.focus();
  };
  function selectedTextRange() {
    const view = editor.current;
    return view && lineSelection(view.state, visibleSelection(view));
  }
  function changeSpacing(property, update, selection, focus = true) {
    const view = editor.current;
    if (!view) return;
    if (selection?.$from.doc !== view.state.doc) selection = selectedTextRange();
    if (property === 'lineSpacing') setParagraphs(view, property, update, selection, focus);
    else {
      view.dispatch(formatTransaction(view.state, (current) => ({ tracking: update(current.tracking ?? 0) }), selection));
      if (focus) view.focus();
    }
  }
  const weight = value.weight ?? captionWeight;
  const bold = (format.weight ?? weight) >= 750;
  const fontOpen = formatEdit?.property === 'font';
  const colorOpen = formatEdit?.property === 'color';
  const color = (colorOpen ? formatEdit.candidate : null) ?? format.color ?? materials?.[format.material]?.color ?? value.color;
  const font = (fontOpen ? formatEdit.candidate : null) ?? format.font ?? value.font;
  function startTrial(property, initial) {
    const view = editor.current;
    if (!view) return;
    const selection = visibleSelection(view);
    trial.current = { property, selection: materials ? lineSelection(view.state, selection)
      : selection.empty && view.state.doc.textContent ? new AllSelection(view.state.doc) : selection };
    view.updateState(view.state);
    onFormatOpen(property, initial);
  }
  return <div className="caption-compose">
    <div className="caption-formats" role="group" aria-label={t("Kijelölt szöveg formázása")} inert={formatEdit ? true : undefined}>
      <label className="field">{t("Betűtípus")}<button type="button" className="font-field" aria-label={t("Betűtípus")} aria-expanded={fontOpen}
        aria-controls={fontOpen ? pickerId : undefined} ref={fontButton} onMouseDown={(event) => event.preventDefault()}
        onClick={() => startTrial('font', font)}>
        <span>{fontName(font)}</span><ChevronDown size={13} />
      </button></label>
      <SizeField value={format.size ?? captionSize.default} change={(size) => style({ size }, false)} />
      <label className="field">{t("Szín")}<button type="button" className="color-field" aria-label={t("Betűszín")}
        aria-expanded={colorOpen} aria-controls={colorOpen ? pickerId : undefined} ref={colorButton} onMouseDown={(event) => event.preventDefault()}
        onClick={() => startTrial('color', color)}>
        <span className="color-field-swatch" style={{ background: color }} /><span aria-hidden="true">{color.toUpperCase()}</span>
      </button></label>
      <div className="caption-format-buttons">
        <button type="button" className="icon-button" aria-label={t("Félkövér")} title={t("Félkövér")} aria-pressed={bold}
          onMouseDown={(event) => event.preventDefault()} onClick={() => style({ weight: bold ? 400 : 800 })}><Bold size={17} /></button>
        <button type="button" className="icon-button" aria-label={t("Dőlt")} title={t("Dőlt")} aria-pressed={Boolean(format.italic)}
          onMouseDown={(event) => event.preventDefault()} onClick={() => style({ italic: !format.italic })}><Italic size={17} /></button>
        <button type="button" className="icon-button" aria-label={t("Nagybetűs")} title={t("Nagybetűs")} aria-pressed={Boolean(format.uppercase)}
          onMouseDown={(event) => event.preventDefault()} onClick={() => style({ uppercase: !format.uppercase })}><CaseUpper size={17} /></button>
        <button type="button" className="icon-button" aria-label={t("Formázás törlése")} title={t("Formázás törlése")}
          onMouseDown={(event) => event.preventDefault()} onClick={() => style(null)}><Eraser size={17} /></button>
      </div>
      <div className="caption-line-tools">
        <div className="caption-format-buttons caption-align-buttons" role="group" aria-label={t("Szövegigazítás")}>
          {Object.entries(captionAlignments).map(([key, label]) => {
            const Icon = alignmentIcons[key];
            return <button key={key} type="button" className="icon-button" aria-label={t(label)} title={t(label)}
              aria-pressed={alignment === key} onMouseDown={(event) => event.preventDefault()}
              onClick={() => { if (editor.current) alignParagraphs(editor.current, key); }}><Icon size={17} /></button>;
          })}
        </div>
        <div className="caption-spacing" role="group" aria-label={t('Szövegtávolságok')}>
          {Object.entries({ tracking: 'Betűköz', lineSpacing: 'Sorköz' }).map(([property, label]) => <SpacingField key={property}
            property={property} label={label} value={property === 'tracking' ? format.tracking ?? 0 : lineSpacing} readSelection={selectedTextRange}
            onSet={(next, selection, focus) => changeSpacing(property, () => next, selection, focus)}
            onStep={(step) => changeSpacing(property, (current) => readCaptionSpacing(current + step, property))} />)}
        </div>
      </div>
    </div>
    {materials && <label className="field">{t('Kijelölt szöveg anyaga')}
      <Select aria-label={t('Kijelölt szöveg anyaga')} value={material} disabled={Boolean(formatEdit)}
        onPointerDown={(event) => { if (event.currentTarget !== event.currentTarget.ownerDocument.activeElement) materialTarget.current = selectedTextRange(); }}
        onFocus={() => { materialTarget.current ??= selectedTextRange(); }} onBlur={() => { materialTarget.current = null; }}
        onChange={(event) => style({ material: event.target.value }, true, materialTarget.current)}>
        {material === 'mixed' && <option value="mixed" disabled>{t('Vegyes anyagok')}</option>}
        <option value="">{t('A kártya alapanyaga')}</option>
        {Object.entries(materials).map(([id, { label }]) => <option value={id} key={id}>{t(label)}</option>)}
      </Select>
    </label>}
    <div className="caption-content" ref={surface} style={{ fontFamily: captionFontFamily(value.font), color: value.color, fontWeight: weight }} />
    <div className="caption-count" role={limited ? 'status' : undefined}>{limited ? t("A felirat legfeljebb {0} karakterből állhat.", maxLength) : `${value.text.length} / ${maxLength}`}</div>
  </div>;
}
