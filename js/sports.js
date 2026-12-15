/* ============================================================
   Спорт: футбол, волейбол, теннис и т.д.
   Каждый вид спорта даёт нагрузку на группы мышц для аналитики.
   ============================================================ */

/* load — распределение нагрузки по группам (0–1), сумма не обязана быть 1 */
export const SPORTS = [
  { id: 'sport-football', name: 'Футбол', load: { legs: 1.0, glutes: 0.5, core: 0.6, cardio: 1.0, back: 0.2 }, dist: true, time: true },
  { id: 'sport-volleyball', name: 'Волейбол', load: { shoulders: 0.8, legs: 0.7, core: 0.6, arms: 0.5, cardio: 0.8 }, dist: false, time: true },
  { id: 'sport-basketball', name: 'Баскетбол', load: { legs: 0.9, glutes: 0.6, shoulders: 0.6, core: 0.5, cardio: 0.9 }, dist: false, time: true },
  { id: 'sport-tennis', name: 'Теннис', load: { arms: 0.9, shoulders: 0.8, core: 0.7, legs: 0.6, cardio: 0.7 }, dist: false, time: true },
  { id: 'sport-table-tennis', name: 'Настольный теннис', load: { arms: 0.6, shoulders: 0.5, core: 0.4, cardio: 0.4 }, dist: false, time: true },
  { id: 'sport-badminton', name: 'Бадминтон', load: { arms: 0.7, shoulders: 0.7, legs: 0.6, core: 0.5, cardio: 0.8 }, dist: false, time: true },
  { id: 'sport-hockey', name: 'Хоккей', load: { legs: 0.9, glutes: 0.7, back: 0.6, core: 0.6, cardio: 1.0 }, dist: false, time: true },
  { id: 'sport-swimming', name: 'Плавание', load: { back: 0.8, shoulders: 0.9, core: 0.6, arms: 0.6, cardio: 0.9 }, dist: true, time: true },
  { id: 'sport-running', name: 'Бег на улице', load: { legs: 1.0, glutes: 0.6, core: 0.4, cardio: 1.0 }, dist: true, time: true },
  { id: 'sport-cycling', name: 'Велосипед', load: { legs: 0.9, glutes: 0.6, cardio: 0.9 }, dist: true, time: true },
  // Условные веса карты нагрузки; не измерение фактической интенсивности.
  // Контекст групп мышц: https://www.bhs.org.uk/go-riding-and-learn/stable-mates/rider-fitness/
  { id: 'sport-equestrian', name: 'Конный спорт', load: { core: 0.9, back: 0.6, glutes: 0.5, legs: 0.6, cardio: 0.6 }, dist: true, time: true },
  { id: 'sport-cross-country-skiing', name: 'Беговые лыжи', load: { legs: 0.9, glutes: 0.6, core: 0.7, back: 0.7, shoulders: 0.5, arms: 0.6, cardio: 1.0 }, dist: true, time: true },
  { id: 'sport-skiing', name: 'Лыжи / сноуборд', load: { legs: 0.8, glutes: 0.5, core: 0.6, cardio: 0.8 }, dist: false, time: true },
  { id: 'sport-martial', name: 'Единоборства', load: { shoulders: 0.7, arms: 0.6, core: 0.8, legs: 0.6, cardio: 0.9 }, dist: false, time: true },
  { id: 'sport-gym-dance', name: 'Танцы / аэробика', load: { legs: 0.7, core: 0.6, glutes: 0.4, cardio: 0.9 }, dist: false, time: true },
  { id: 'sport-hiking', name: 'Поход / ходьба', load: { legs: 0.9, glutes: 0.5, cardio: 0.7 }, dist: true, time: true },
  { id: 'sport-yoga', name: 'Йога / растяжка', load: { core: 0.6, back: 0.5, legs: 0.4, shoulders: 0.4 }, dist: false, time: true },
  { id: 'sport-other', name: 'Другой спорт', load: { legs: 0.5, core: 0.5, cardio: 0.5 }, dist: false, time: true },
];

/* интенсивность вида спорта: 0..1 (сколько нагрузки за минуту) */
export const SPORT_INTENSITY = {
  'sport-football': 0.9,
  'sport-volleyball': 0.85,
  'sport-basketball': 0.9,
  'sport-tennis': 0.75,
  'sport-table-tennis': 0.6,
  'sport-badminton': 0.75,
  'sport-hockey': 0.95,
  'sport-swimming': 0.85,
  'sport-running': 0.85,
  'sport-cycling': 0.8,
  'sport-equestrian': 0.6,
  'sport-cross-country-skiing': 0.9,
  'sport-skiing': 0.75,
  'sport-martial': 0.9,
  'sport-gym-dance': 0.7,
  'sport-hiking': 0.65,
  'sport-yoga': 0.35,
  'sport-other': 0.6,
};
export function sportIntensity(id) {
  return SPORT_INTENSITY[id] ?? 0.6;
}

export const SPORTS_BY_ID = new Map(SPORTS.map((s) => [s.id, s]));

export function isSport(ex) {
  if (!ex) return false;
  return ex.group === 'sport' || ex.id?.startsWith('sport-');
}

export function sportOf(ex) {
  if (!ex) return null;
  return SPORTS_BY_ID.get(ex.id) || null;
}

/** Эквивалент «подходов» для спорта: 1 подход ≈ 5 минут нагрузки */
export const MINUTES_PER_SET = 5;

export function sportScore(minutes) {
  return Math.max(0.5, minutes / MINUTES_PER_SET);
}
