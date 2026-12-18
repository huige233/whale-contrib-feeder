export const SPEED_DURATION_SECONDS = Object.freeze({ slow: 32, normal: 20, fast: 12 });

export function buildFeederPlan(calendar, options = {}) {
  const { speed = 'normal', riceMode = true } = options;
  const durationSec = Object.hasOwn(SPEED_DURATION_SECONDS, speed)
    ? SPEED_DURATION_SECONDS[speed] : SPEED_DURATION_SECONDS.normal;
  const totalCells = calendar.weeks.reduce((sum, week) => sum + week.days.length, 0);
  const steps = [];
  const eatEvents = [];
  for (const { weekIndex, days } of calendar.weeks) {
    const facing = weekIndex % 2 === 0 ? 1 : -1;
    for (const { weekday, date, count, level } of facing === 1 ? days : [...days].reverse()) {
      const stepIndex = steps.length;
      const progress = stepIndex / Math.max(1, totalCells - 1);
      const cell = { stepIndex, weekIndex, weekday, progress, count, level };
      steps.push({ ...cell, date, facing });
      if (count > 0) eatEvents.push({ ...cell, spawnsRice: Boolean(riceMode && level >= 2) });
    }
  }
  const activeCells = eatEvents.length;
  const totalContributions = totalCells ? calendar.totalContributions : 0;
  const riceBowls = eatEvents.filter(event => event.spawnsRice).length;
  const ironBowlsStacked = activeCells
    ? Math.min(8, Math.floor(activeCells / 15) + Number(totalContributions > 0)) : 0;
  return {
    steps, eatEvents, durationSec,
    stats: { totalCells, activeCells, totalContributions, riceBowls, ironBowlsStacked }
  };
}
