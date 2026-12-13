import { formatNumber } from './i18n';

export function tickLabel(time, step) {
  const minutes = Math.floor(time / 60 + 1e-7);
  const rest = time - minutes * 60;
  const digits = step >= 1 ? 0 : Math.ceil(-Math.log10(step));
  return `${String(minutes).padStart(2, '0')}:${formatNumber(rest, { minimumIntegerDigits: 2, minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
