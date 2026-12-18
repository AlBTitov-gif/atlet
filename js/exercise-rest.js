// null наследует интервал. В старых программах ноль также означал общий таймер.
export function restValue(value) {
  if (value === 'off') return value;
  const seconds = Number(value);
  return Number.isInteger(seconds) && seconds >= 5 && seconds <= 900 ? seconds : null;
}

export function restFor(item, profile, defaultSec = profile.restSec) {
  return restValue(item.sessionRest) ?? restValue(item.rest)
    ?? restValue(profile.exerciseRest?.[item.exerciseId]) ?? restValue(defaultSec) ?? 90;
}
