import { useCallback, useLayoutEffect, useRef, useState } from 'react';

const limit = 40;
const sameList = (left, right, matches) => left.length === right.length && left.every((item, index) =>
  item === right[index] || matches(item, right[index]));

function sameGraph(before, after) {
  return before.wireStyle === after.wireStyle
    && sameList(before.nodes, after.nodes, (a, b) => a.id === b.id && a.type === b.type && a.data === b.data
      && a.width === b.width && a.pinned === b.pinned && a.position.x === b.position.x && a.position.y === b.position.y)
    && sameList(before.edges, after.edges, (a, b) => a.id === b.id && a.source === b.source && a.target === b.target
      && a.sourceHandle === b.sourceHandle && a.targetHandle === b.targetHandle && a.type === b.type)
    && sameList(before.groups, after.groups, (a, b) => a.id === b.id && a.name === b.name && a.color === b.color
      && a.opacity === b.opacity && sameList(a.members, b.members, () => false));
}

export function useGraphHistory({ nodes, edges, groups, wireStyle }, moving, restore) {
  const [available, setAvailable] = useState({ undo: false, redo: false });
  const items = useRef({ past: [], future: [], latest: null, applying: false });
  const restoreSnapshot = useRef(restore);
  const inGesture = useRef(moving);
  restoreSnapshot.current = restore;
  inGesture.current = moving;

  const updateAvailability = useCallback(() => {
    const { past, future } = items.current;
    const undo = past.length > 0;
    const redo = future.length > 0;
    setAvailable(old => old.undo === undo && old.redo === redo ? old : { undo, redo });
  }, []);

  useLayoutEffect(() => {
    if (moving) return;
    const history = items.current;
    const previous = history.latest;
    const next = { nodes, edges, groups, wireStyle };
    history.latest = next;
    if (!history.applying && previous && !sameGraph(previous, next)) {
      history.past = [...history.past.slice(1 - limit), previous];
      history.future = [];
    }
    history.applying = false;
    updateAvailability();
  }, [nodes, edges, groups, wireStyle, moving, updateAvailability]);

  const step = useCallback((redo = false) => {
    const history = items.current;
    if (inGesture.current || history.applying) return;
    const source = redo ? history.future : history.past;
    const target = redo ? history.past : history.future;
    const snapshot = source.pop();
    if (!snapshot) return;
    target.push(history.latest);
    history.applying = true;
    restoreSnapshot.current(snapshot);
    updateAvailability();
  }, [updateAvailability]);

  function reset() {
    items.current = { past: [], future: [], latest: null, applying: false };
    updateAvailability();
  }

  return { canUndo: available.undo && !moving, canRedo: available.redo && !moving, step, reset };
}
