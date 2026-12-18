export const SPEED_DURATION_SECONDS = Object.freeze({ slow: 32, normal: 20, fast: 12 });

const cellKey = cell => `${cell.weekIndex},${cell.weekday}`;
const byPosition = (left, right) => left.weekIndex - right.weekIndex || left.weekday - right.weekday;

function nearestPath(head, directions, { maxWeek, targetKeys }, blocked, higherBlocked) {
  const visited = new Set([cellKey(head)]);
  let frontier = [head];
  while (frontier.length) {
    const next = [];
    let target;
    for (const current of frontier) {
      for (const [dx, dy] of directions) {
        const weekIndex = current.weekIndex + dx;
        const weekday = current.weekday + dy;
        if (weekIndex < 0 || weekIndex > maxWeek || weekday < 0 || weekday > 6) continue;
        if (current === head && blocked && weekIndex === blocked.weekIndex && weekday === blocked.weekday) continue;
        const key = `${weekIndex},${weekday}`;
        if (visited.has(key) || higherBlocked?.(key)) continue;
        visited.add(key);
        const node = { weekIndex, weekday, parent: current };
        next.push(node);
        if (targetKeys.has(key) && (!target || byPosition(node, target) < 0)) target = node;
      }
    }
    if (target) {
      const path = [];
      for (let node = target; node !== head; node = node.parent) {
        path.push({ weekIndex: node.weekIndex, weekday: node.weekday });
      }
      return path.reverse();
    }
    frontier = next;
  }
}

function idleSwim(gridCells, maxWeek) {
  if (!maxWeek) return gridCells.slice(0, 1);
  return Array.from({ length: maxWeek + 1 }, (_, weekIndex) => ({ weekIndex, weekday: 3 }));
}

function hunt(start, maxWeek, active) {
  const remaining = new Set(active.keys());
  const minLevel = () => Math.min(...[...remaining].map(key => active.get(key).level));
  const body = [start];
  const startKey = cellKey(start);
  const rawSteps = [{ ...start, ate: active.get(startKey)?.level === minLevel() && remaining.delete(startKey) }];
  let curDx = 1;
  let curDy = 0;
  while (remaining.size) {
    const targetLevel = minLevel();
    const targetKeys = new Set([...remaining].filter(key => active.get(key).level === targetLevel));
    const higherBlocked = key => remaining.has(key) && active.get(key).level > targetLevel;
    const grid = { maxWeek, targetKeys };
    const directions = [[curDx, curDy], [-curDy, curDx], [curDy, -curDx], [-curDx, -curDy]];
    const path = nearestPath(body[0], directions, grid, body[1], higherBlocked)
      ?? nearestPath(body[0], directions, grid, undefined, higherBlocked)
      ?? nearestPath(body[0], directions, grid, body[1])
      ?? nearestPath(body[0], directions, grid);
    if (!path) throw new Error('Unreachable contribution cell');
    for (const cell of path) {
      curDx = cell.weekIndex - body[0].weekIndex;
      curDy = cell.weekday - body[0].weekday;
      if (Math.abs(curDx) + Math.abs(curDy) !== 1) throw new Error('Invalid swimming step');
      body.unshift(cell);
      if (body.length > 4) body.pop();
      const key = cellKey(cell);
      const ate = remaining.has(key) && active.get(key).level <= targetLevel && remaining.delete(key);
      rawSteps.push({ ...cell, ate });
    }
  }
  return rawSteps;
}

export function buildFeederPlan(calendar, options = {}) {
  const { speed = 'normal', riceMode = true } = options;
  const durationSec = Object.hasOwn(SPEED_DURATION_SECONDS, speed)
    ? SPEED_DURATION_SECONDS[speed] : SPEED_DURATION_SECONDS.normal;
  const gridCells = calendar.weeks.flatMap(({ weekIndex, days }) =>
    days.map(({ weekday, date, count, level }) => ({ weekIndex, weekday, date, count, level })));
  const cells = new Map(gridCells.map(cell => [cellKey(cell), cell]));
  const active = new Map([...cells].filter(([, cell]) => cell.count > 0 && cell.level >= 1));
  const activeCells = active.size;
  const maxWeek = Math.max(0, ...gridCells.map(cell => cell.weekIndex));
  const firstTarget = [...active.values()].sort((left, right) => left.level - right.level || byPosition(left, right))[0];
  const rawSteps = firstTarget ? hunt({ weekIndex: 0, weekday: firstTarget.weekday }, maxWeek, active)
    : idleSwim(gridCells, maxWeek);
  const eatEvents = [];
  let facing = 1;
  const steps = rawSteps.map((step, stepIndex) => {
    const { weekIndex, weekday, ate = false } = step;
    const { count = 0, level = 0 } = cells.get(cellKey(step)) ?? {};
    const progress = stepIndex / Math.max(1, rawSteps.length - 1);
    const from = rawSteps[stepIndex - 1] ?? step;
    const to = stepIndex ? step : rawSteps[1];
    const dx = to ? to.weekIndex - from.weekIndex : 1;
    const dy = to ? to.weekday - from.weekday : 0;
    facing = dx || facing;
    const arrival = { stepIndex, weekIndex, weekday, progress, count, level };
    if (ate) {
      eatEvents.push({ ...arrival, spawnsRice: Boolean(riceMode && level >= 2) });
    }
    return { ...arrival, dx, dy, facing, angle: dy * 22, ate };
  });
  const stepDurationSec = steps.length > 1 ? durationSec * .92 / (steps.length - 1) : 0;
  const totalContributions = activeCells ? calendar.totalContributions : 0;
  const riceBowls = eatEvents.filter(event => event.spawnsRice).length;
  const ironBowlsStacked = activeCells
    ? Math.min(8, Math.floor(activeCells / 15) + Number(totalContributions > 0)) : 0;
  return {
    gridCells, steps, eatEvents, durationSec, stepDurationSec,
    stats: { totalCells: gridCells.length, activeCells, totalContributions, riceBowls, ironBowlsStacked }
  };
}
