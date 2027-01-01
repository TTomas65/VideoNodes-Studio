// The controls a block of the AI Three.js card declares with params(), for pictures and sounds alike.
const maxValues = 20000;

/** The values of those controls as they are stored: plain JSON only. */
export function readValues(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entries = Object.entries(value).filter(([key, item]) => /^[A-Za-z_]\w{0,39}$/.test(key) && key !== '__proto__'
    && (typeof item === 'boolean' || Number.isFinite(item) || typeof item === 'string'));
  const kept = Object.fromEntries(entries.slice(0, 60).map(([key, item]) => [key, typeof item === 'string' ? item.slice(0, 2000) : item]));
  return entries.length && JSON.stringify(kept).length <= maxValues ? kept : null;
}

/** Reads one params() schema into `found` and returns the values the code gets. */
export function describeControls(schema, given, found) {
  const values = {};
  for (const [key, raw] of Object.entries(schema ?? {})) {
    const spec = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : { value: raw };
    const base = spec.value ?? '';
    const type = spec.type ?? (spec.options ? 'select' : typeof base === 'number' ? 'number' : typeof base === 'boolean' ? 'check'
      : /^#[0-9a-f]{6}$/i.test(base) ? 'color' : /\n/.test(base) ? 'lines' : 'text');
    const own = given?.[key];
    const value = own !== undefined && typeof own === typeof base ? own : base;
    values[key] = value;
    const control = { key, type, label: String(spec.label ?? key), value, initial: base };
    if (type === 'number') {
      const top = Math.max(Math.abs(base) * 3, 10);
      control.min = Number.isFinite(spec.min) ? spec.min : Math.min(0, -top * (base < 0));
      control.max = Number.isFinite(spec.max) ? spec.max : top;
      control.step = Number.isFinite(spec.step) ? spec.step : Number.isInteger(base) ? 1 : 0.05;
    }
    if (type === 'select') {
      control.options = (Array.isArray(spec.options) ? spec.options.map((option) => [option, option]) : Object.entries(spec.options ?? {}))
        .map(([option, name]) => [String(option), String(name)]);
    }
    const index = found.findIndex((item) => item.key === key);
    if (index < 0) found.push(control);
    else found[index] = control;
  }
  return values;
}
