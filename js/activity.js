import { num, fmt } from './utils.js';

// Единицы сохранены явно: спорт/тренажёры — минуты, короткие удержания — секунды.
export function durationUnit(ex) {
  return ex?.durationUnit || (ex?.group === 'core' || ['burpee', 'mountain-climber', 'sprint'].includes(ex?.id) ? 'sec' : 'min');
}

export function setMinutes(set, ex) {
  if (!ex?.time && !ex?.sport) return 0;
  const value = Math.max(0, num(set.duration));
  return (set.durationUnit || durationUnit(ex)) === 'sec' ? value / 60 : value;
}

export function activityMinutes(workout, item, ex) {
  if (ex?.sport && workout.items?.length === 1 && num(workout.durationMin) > 0) return num(workout.durationMin);
  return (item.sets || []).filter(s => s.done).reduce((n, s) => n + setMinutes(s, ex), 0);
}

export function alignSportDuration(workout, minutes) {
  const item = workout.items?.length === 1 ? workout.items[0] : null;
  if (!item?.exerciseId?.startsWith('sport-')) return;
  const sets = item.sets || [];
  const total = sets.reduce((n, s) => n + num(s.duration), 0);
  sets.forEach((s, i) => {
    s.duration = total > 0 ? num(s.duration) / total * minutes : i === 0 ? minutes : 0;
    s.durationUnit = 'min';
  });
}

export function formatSet(set, ex) {
  if (ex?.time || ex?.sport) {
    const unit = set.durationUnit || durationUnit(ex);
    return `${num(set.weight) > 0 ? fmt(set.weight) + ' кг · ' : ''}${fmt(set.duration, 2)} ${unit === 'sec' ? 'сек' : 'мин'}${num(set.distance) > 0 ? ' · ' + fmt(set.distance, 2) + ' км' : ''}`;
  }
  return `${fmt(set.weight)} × ${num(set.reps)}`;
}
