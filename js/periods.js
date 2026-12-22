import { isoDate, parseDate, addDays, daysBetween, fmtDateShort, earliestInstallDate } from './utils.js';
import { state } from './store.js';

export const PROGRESS_PERIODS = [
  { id: 'week', label: '7 дней', days: 7 },
  { id: 'month', label: '30 дней', days: 30 },
  { id: 'quarter', label: '90 дней', days: 90 },
  { id: 'all', label: 'Всё', days: 0 },
];

export function progressRange(period, to = isoDate(new Date())) {
  const config = PROGRESS_PERIODS.find(p => p.id === period) || PROGRESS_PERIODS[1];
  const from = config.id === 'all'
    ? earliestInstallDate(state.firstInstallDate, state.settings.earlierInstallDate, to)
    : isoDate(addDays(parseDate(to), 1 - config.days));
  return { from, to, days: Math.max(1, daysBetween(parseDate(from), parseDate(to)) + 1), label: config.label };
}

export function periodBins(from, to, max = 12) {
  const days = Math.max(1, daysBetween(parseDate(from), parseDate(to)) + 1);
  const size = Math.max(1, Math.ceil(days / max));
  const bins = [];
  for (let offset = 0; offset < days; offset += size) {
    const start = isoDate(addDays(parseDate(from), offset));
    const end = isoDate(addDays(parseDate(from), Math.min(days - 1, offset + size - 1)));
    const label = days > 366 ? `${start.slice(5, 7)}.${start.slice(2, 4)}` : size === 1 && days <= 7 ? String(Number(start.slice(8))) : fmtDateShort(start);
    bins.push({ from: start, to: end, label });
  }
  return bins;
}
