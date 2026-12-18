import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchContributionCalendar, loadCalendarFromFile, normalizeCalendar } from '../src/github.mjs';
import { buildFeederPlan } from '../src/path.mjs';
import { CHARACTER_IDS, CHARACTERS, resolveCharacter } from '../src/characters.mjs';
import { parseOutputSpec, renderFeederSvg, THEMES } from '../src/svg.mjs';
import { parseCliArgs, runCli } from '../src/cli.mjs';
import { runAction } from '../src/action.mjs';

const fixture = fileURLToPath(new URL('../fixtures/sample-calendar.json', import.meta.url));
const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const sample = loadCalendarFromFile(fixture);
const empty = normalizeCalendar({ weeks: [] });
const graph = {
  data: { user: { login: 'octo', contributionsCollection: { contributionCalendar: {
    totalContributions: 17,
    weeks: [{ contributionDays: [
      { date: '2026-05-01', weekday: 5, contributionCount: 7, contributionLevel: 'FIRST_QUARTILE' },
      { date: '2026-05-02', weekday: 6, contributionCount: 10, contributionLevel: 'SECOND_QUARTILE' }
    ] }]
  } } } }
};

function tempFolder(context) {
  const folder = mkdtempSync(join(tmpdir(), 'whale-feeder-'));
  context.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

function calendarOf(...weeks) {
  return normalizeCalendar({
    weeks: weeks.map(counts => ({
      contributionDays: counts.map((contributionCount, index) => ({ date: `day-${index}`, contributionCount }))
    }))
  }, 'fixture');
}

test('GraphQL levels and first partial week retain their original positions', () => {
  assert.deepEqual(normalizeCalendar(graph), {
    username: 'octo', totalContributions: 17,
    weeks: [{ weekIndex: 0, days: [
      { date: '2026-05-01', weekday: 5, count: 7, level: 1 },
      { date: '2026-05-02', weekday: 6, count: 10, level: 2 }
    ] }]
  });
});

test('flat calendars compute totals, fallback login, levels and empty weeks', () => {
  const calendar = calendarOf([0, 1, 2, 3, 5, 6, 9], [10, 24]);
  assert.equal(calendar.username, 'fixture');
  assert.equal(calendar.totalContributions, 60);
  assert.deepEqual(calendar.weeks.flatMap(week => week.days.map(day => day.level)), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.deepEqual(empty, { username: 'unknown', totalContributions: 0, weeks: [] });
  assert.throws(() => normalizeCalendar({}), /weeks/);
});

test('fixture spans 53 consecutive weeks and includes all five levels', () => {
  assert.equal(sample.username, 'huige233');
  assert.equal(sample.weeks.length, 53);
  const days = sample.weeks.flatMap(week => week.days);
  assert.equal(days.length, 371);
  assert.deepEqual(days.slice(0, 5).map(day => day.level), [0, 1, 2, 3, 4]);
  days.forEach((day, index) => {
    assert.equal(Date.parse(day.date), Date.parse(days[0].date) + index * 86400000);
    assert.equal(new Date(day.date).getUTCDay(), day.weekday);
  });
});

test('GraphQL client sends variables and handles credentials, HTTP and API errors offline', async () => {
  const credentials = { username: 'octo', token: 'example' };
  const calendar = await fetchContributionCalendar({
    ...credentials,
    fetchImpl: async (url, request) => {
      assert.equal(url, 'https://api.github.com/graphql');
      assert.equal(request.method, 'POST');
      assert.equal(request.headers.Authorization, 'Bearer example');
      assert.equal(request.headers['User-Agent'], 'whale-contrib-feeder');
      assert.deepEqual(JSON.parse(request.body).variables, { username: 'octo' });
      return { ok: true, json: async () => graph };
    }
  });
  assert.deepEqual(calendar, normalizeCalendar(graph));
  await assert.rejects(fetchContributionCalendar({}), /username/);
  await assert.rejects(fetchContributionCalendar({ username: 'octo', token: ' ' }), /token/);
  await assert.rejects(fetchContributionCalendar({
    ...credentials, fetchImpl: async () => ({ ok: false, status: 403 })
  }), /403/);
  await assert.rejects(fetchContributionCalendar({
    ...credentials, fetchImpl: async () => ({ ok: true, json: async () => ({ errors: [{ message: 'no access' }] }) })
  }), /no access/);
});

const coordinates = cell => [cell.weekIndex, cell.weekday];

function checkHunt(calendar, plan) {
  const { gridCells, steps, eatEvents, stats } = plan;
  assert.deepEqual(gridCells, calendar.weeks.flatMap(({ weekIndex, days }) =>
    days.map(day => ({ weekIndex, ...day }))));
  const remaining = new Map(gridCells.filter(cell => cell.count > 0 && cell.level >= 1)
    .map(cell => [coordinates(cell).join(','), cell]));
  assert.equal(stats.activeCells, remaining.size);
  assert.equal(eatEvents.length, remaining.size);
  let eaten = 0;
  let facing = 1;
  steps.forEach((step, index) => {
    assert.equal(step.stepIndex, index);
    assert.equal(step.progress, index / Math.max(1, steps.length - 1));
    if (index) {
      const dx = step.weekIndex - steps[index - 1].weekIndex;
      const dy = step.weekday - steps[index - 1].weekday;
      assert.equal(Math.abs(dx) + Math.abs(dy), 1);
      assert.deepEqual([step.dx, step.dy], [dx, dy]);
    }
    facing = step.dx || facing;
    assert.deepEqual([step.facing, step.angle], [facing, step.dy * 22]);
    const key = coordinates(step).join(',');
    const food = remaining.get(key);
    const targetLevel = Math.min(...[...remaining.values()].map(cell => cell.level));
    assert.equal(step.ate, food?.level === targetLevel);
    if (step.ate) {
      const { weekIndex, weekday, count, level } = food;
      assert.deepEqual(eatEvents[eaten++], {
        stepIndex: index, weekIndex, weekday, progress: step.progress, count, level, spawnsRice: level >= 2
      });
      remaining.delete(key);
    }
  });
  assert.equal(remaining.size, 0);
}

test('four-way hunts eat each cell on its first eligible arrival, including partial weeks', () => {
  const calendar = calendarOf([0, 1, 4], [9, 0, 3], [0, 1]);
  const plan = buildFeederPlan(calendar, { speed: 'fast' });
  checkHunt(calendar, plan);
  const { steps, eatEvents, stats, durationSec, stepDurationSec } = plan;
  assert.equal(durationSec, 12);
  assert.equal(stepDurationSec, 12 * .92 / 8);
  assert.deepEqual(steps.map(coordinates), [[0, 1], [1, 1], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1], [0, 0], [1, 0]]);
  assert.deepEqual([steps[0].dx, steps[0].dy], [1, 0]);
  assert.deepEqual(eatEvents.map(event => event.stepIndex), [0, 2, 4, 5, 8]);
  assert.deepEqual(stats, { totalCells: 8, activeCells: 5, totalContributions: 18, riceBowls: 3, ironBowlsStacked: 1 });
  assert.equal(buildFeederPlan(calendar, { riceMode: false }).stats.riceBowls, 0);
  assert.equal(buildFeederPlan(calendar, { speed: 'other' }).durationSec, 20);
  assert.equal(buildFeederPlan(calendarOf(Array(7).fill(1), Array(7).fill(1), [1])).stats.ironBowlsStacked, 2);
  const partial = normalizeCalendar(graph);
  checkHunt(partial, buildFeederPlan(partial));
  assert.deepEqual(buildFeederPlan(partial).steps.map(coordinates), [[0, 5], [0, 6]]);
});

test('all 53 weeks are hunted orthogonally in complete light-to-dark waves', () => {
  const plan = buildFeederPlan(sample);
  checkHunt(sample, plan);
  assert.equal(plan.eatEvents.length, plan.stats.activeCells);
  for (let index = 1; index < plan.eatEvents.length; index++) {
    assert.ok(plan.eatEvents[index].level >= plan.eatEvents[index - 1].level);
  }
  assert.equal(plan.stats.ironBowlsStacked, 8);
});

test('the lightest available target sets the starting row even on a darker tile', () => {
  const calendar = calendarOf([10, 10], [0, 3]);
  const plan = buildFeederPlan(calendar);
  checkHunt(calendar, plan);
  assert.deepEqual(coordinates(plan.steps[0]), [0, 1]);
  assert.equal(plan.steps[0].ate, false);
  assert.deepEqual(plan.eatEvents.map(event => event.level), [2, 4, 4]);
});

test('an open detour avoids a level-4 tile until the level-1 target is eaten', () => {
  const calendar = calendarOf([0], [10], [1]);
  const plan = buildFeederPlan(calendar);
  checkHunt(calendar, plan);
  assert.deepEqual(plan.steps.map(coordinates), [[0, 0], [0, 1], [1, 1], [2, 1], [2, 0], [1, 0]]);
  assert.deepEqual(plan.eatEvents.map(event => event.level), [1, 4]);
});

test('a U-turn takes priority over crossing a darker tile', () => {
  const calendar = calendarOf([1, 0, 1], [1, 10], [10]);
  const plan = buildFeederPlan(calendar);
  checkHunt(calendar, plan);
  assert.deepEqual(plan.steps.slice(0, 5).map(coordinates), [[0, 0], [1, 0], [0, 0], [0, 1], [0, 2]]);
});

test('an enclosed level-1 island is eaten before any of its level-4 walls', () => {
  const calendar = calendarOf([0], [0, 10], [10, 1, 10], [0, 10]);
  const plan = buildFeederPlan(calendar);
  checkHunt(calendar, plan);
  assert.deepEqual(plan.steps.slice(0, 3).map(coordinates), [[0, 1], [1, 1], [2, 1]]);
  assert.equal(plan.steps[1].ate, false);
  assert.deepEqual(plan.eatEvents.map(event => event.level), [1, 4, 4, 4, 4]);
});

test('two clusters separated by ten quiet weeks use a straight crossing', () => {
  const calendar = calendarOf([0, 0, 1, 2, 0, 0, 0], ...Array(10).fill(Array(7).fill(0)),
    [0, 0, 0, 1, 4, 0, 0]);
  const plan = buildFeederPlan(calendar);
  checkHunt(calendar, plan);
  assert.equal(plan.eatEvents.length, 4);
  assert.ok(plan.steps.length < plan.stats.totalCells / 5);
  assert.deepEqual(plan.steps.slice(1, -1).map(coordinates), Array.from({ length: 12 }, (_, week) => [week, 3]));
});

test('ties within a wave prefer earlier coordinates, with a detour instead of a U-turn', () => {
  const calendar = calendarOf([1, 9], [1, 1], [0, 1]);
  const plan = buildFeederPlan(calendar);
  checkHunt(calendar, plan);
  assert.deepEqual(plan.eatEvents.map(coordinates), [[0, 0], [1, 0], [1, 1], [2, 1], [0, 1]]);
  assert.equal(plan.steps.length, 8);
  assert.notDeepEqual(coordinates(plan.steps[4]), coordinates(plan.steps[2]));
  assert.deepEqual(buildFeederPlan(calendarOf([1, 1], [1])).eatEvents.map(coordinates),
    [[0, 0], [0, 1], [1, 0]]);
  assert.deepEqual(buildFeederPlan(calendarOf([0, 1], [1, 0, 1])).eatEvents.map(coordinates),
    [[0, 1], [1, 0], [1, 2]]);
});

test('a single-column dead end allows reversal when it is the only way back to food', async () => {
  const source = readFileSync(new URL('../src/path.mjs', import.meta.url), 'utf8');
  const { hunt } = await import(`data:text/javascript,${encodeURIComponent(`${source}\nexport { hunt };`)}`);
  const active = new Map([2, 5, 6].map(weekday => [`0,${weekday}`, { weekIndex: 0, weekday, level: 1 }]));
  const steps = hunt({ weekIndex: 0, weekday: 5 }, 0, active);
  assert.deepEqual(steps.map(step => step.weekday), [5, 6, 5, 4, 3, 2]);
  assert.deepEqual(steps.filter(step => step.ate).map(step => step.weekday), [5, 6, 2]);
});

test('empty, quiet and single-day plans are safe', () => {
  assert.deepEqual(buildFeederPlan(empty, { speed: 'slow' }), {
    gridCells: [], steps: [], eatEvents: [], durationSec: 32, stepDurationSec: 0,
    stats: { totalCells: 0, activeCells: 0, totalContributions: 0, riceBowls: 0, ironBowlsStacked: 0 }
  });
  const quiet = buildFeederPlan(calendarOf([0], [0], [0]));
  assert.deepEqual(quiet.steps.map(coordinates), [[0, 3], [1, 3], [2, 3]]);
  assert.deepEqual(quiet.eatEvents, []);
  assert.equal(quiet.stats.ironBowlsStacked, 0);
  assert.deepEqual(buildFeederPlan(calendarOf([0])).steps.map(coordinates), [[0, 0]]);
  const single = buildFeederPlan(calendarOf([1]));
  assert.equal(single.steps[0].progress, 0);
  assert.equal(single.stepDurationSec, 0);
  assert.deepEqual([single.steps[0].dx, single.steps[0].dy], [1, 0]);
  assert.doesNotMatch(renderFeederSvg(empty), /NaN|undefined|class="iron-bowl"|class="trail-/);
  assert.doesNotMatch(renderFeederSvg(calendarOf([1])), /class="trail-/);
});

function checkSvg(svg, character, theme) {
  assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.endsWith('</svg>'));
  const stack = [];
  for (const [, closing, tag, selfClosing] of svg.matchAll(/<(\/?)(\w+)\b[^<>]*?(\/?)>/g)) {
    if (closing) assert.equal(stack.pop(), tag);
    else if (!selfClosing) stack.push(tag);
  }
  assert.deepEqual(stack, []);
  assert.ok(svg.includes('@keyframes mascot-move'));
  assert.ok(svg.includes(CHARACTERS[character].zhName));
  assert.ok(svg.includes(theme === 'dark' ? '#0d1117' : '#ffffff'));
  assert.ok(!/<script|<image|javascript:|\bon\w+\s*=|href\s*=|url\(|https?:\/\//i.test(svg.replace('http://www.w3.org/2000/svg', '')));
  assert.ok(Buffer.byteLength(svg) < 180000);
}

for (const character of CHARACTER_IDS) {
  for (const theme of ['light', 'dark']) {
    test(`self-contained animated SVG for ${character} in ${theme}`, () => {
      const svg = renderFeederSvg(sample, { theme, character });
      checkSvg(svg, character, theme);
      assert.equal(svg.match(/class="rice-pop"/g).length, 24);
      assert.equal(svg.match(/class="iron-bowl"/g).length, 8);
      assert.equal(svg.match(/@keyframes eat\d+/g).length, buildFeederPlan(sample).stats.activeCells);
      assert.equal(svg.match(/class="trail-dot trail-[123]"/g).length, 3);
      assert.equal(svg.includes('class="tail-wag"'), character === 'whale');
    });
  }
}

test('movement retains every grid corner and aims along the outgoing segment', () => {
  const { steps } = buildFeederPlan(sample);
  const svg = renderFeederSvg(sample);
  const movement = svg.split('@keyframes mascot-move{')[1].split('@keyframes face{')[0];
  const frames = [...movement.matchAll(/([\d.]+)%\{transform:translate\((\d+)px,(\d+)px\)\}/g)]
    .map(([, progress, left, top]) => [Number(progress), Number(left), Number(top)]);
  const turns = steps.filter((step, index) => {
    const before = steps[index - 1];
    const after = steps[index + 1];
    return !before || !after || step.weekIndex * 2 !== before.weekIndex + after.weekIndex ||
      step.weekday * 2 !== before.weekday + after.weekday;
  });
  assert.ok(turns.length > 60);
  const expected = turns.map(step => [
    Number((3 + 92 * step.progress).toFixed(3)), 34 + step.weekIndex * 15, 90 + step.weekday * 15
  ]);
  assert.deepEqual(frames, [[0, ...expected[0].slice(1)], ...expected, [100, ...expected.at(-1).slice(1)]]);
  const face = svg.split('@keyframes face{')[1].split('}}')[0];
  for (const step of turns.slice(1, -1)) {
    const next = steps[step.stepIndex + 1];
    const arrival = Number((3 + 92 * step.progress).toFixed(3));
    assert.ok(face.includes(`${arrival}%{transform:scaleX(${next.facing}) rotate(${next.angle}deg)`));
  }
  assert.ok(svg.includes('animation-timing-function:steps(1,end)'));
});

test('all calendar tiles render once and each pop starts at its exact arrival', () => {
  const { gridCells, eatEvents } = buildFeederPlan(sample);
  const svg = renderFeederSvg(sample);
  const tiles = svg.split('<g class="grid">')[1].split('</g>')[0].match(/<rect [^>]+\/>/g);
  assert.equal(tiles.length, gridCells.length);
  const rules = new Map([...svg.matchAll(/@keyframes eat(\d+)\{(.+?\}\})/g)]
    .map(([, index, rule]) => [Number(index), rule]));
  assert.equal(rules.size, eatEvents.length);
  gridCells.forEach(({ weekIndex, weekday, level }, index) => {
    const event = eatEvents.find(food => food.weekIndex === weekIndex && food.weekday === weekday);
    const fill = THEMES.light.levels[level];
    const animation = event ? ` style="animation-name:eat${event.stepIndex}"` : '';
    assert.equal(tiles[index], `<rect x="${28 + weekIndex * 15}" y="${84 + weekday * 15}" fill="${fill}"${animation}/>`);
    if (!event) return;
    const at = offset => Number((3 + 92 * event.progress + offset).toFixed(3));
    const full = `{fill:${fill};transform:scale(1)}`;
    assert.equal(rules.get(event.stepIndex),
      `0%,${at(0)}%${full}${at(.35)}%{transform:scale(1.22)}${at(.95)}%,98.5%{fill:${THEMES.light.eatenFill};transform:scale(0.88)}100%${full}}`);
  });
});

test('bubbles and sparkles follow the swimmer at one-step intervals and respect reduced motion', () => {
  const { stepDurationSec } = buildFeederPlan(sample, { speed: 'slow' });
  for (const character of ['whale', 'gemini']) {
    const svg = renderFeederSvg(sample, { character, speed: 'slow' });
    const trail = svg.split('<g class="swimmer">')[0].split('<g class="trail-vis">')[1];
    const dots = [...trail.matchAll(/class="trail-dot trail-(\d)" style="animation-delay:(\d+)ms"><circle r="([\d.]+)" ([^>]+)/g)];
    assert.equal(dots.length, 3);
    const { accent, secondary } = CHARACTERS[character];
    dots.forEach(([, number, delay, radius, paint], index) => {
      assert.equal(Number(number), index + 1);
      assert.equal(Number(delay), Math.round((index + 1) * stepDurationSec * 1000));
      assert.equal(Number(radius), (character === 'whale' ? [4.4, 3.3, 2.2] : [4, 3, 2])[index]);
      assert.ok(paint.includes(character === 'whale' ? `fill="${secondary}" stroke="${accent}"` : `fill="${accent}"`));
    });
    assert.ok(svg.includes('.swimmer,.trail-dot{animation-name:mascot-move'));
    assert.ok(svg.includes('@media(prefers-reduced-motion:reduce){*{animation:none!important}}'));
  }
});

test('untrusted text stays escaped and rice mode can be disabled', () => {
  const svg = renderFeederSvg({ ...sample, username: `huige<script>&"test' onclick="javascript:` }, { riceMode: false });
  checkSvg(svg, 'whale', 'light');
  assert.ok(svg.includes('huige&lt;script&gt;&amp;&quot;test&apos;'));
  assert.ok(!svg.includes('class="rice-pop"'));
  assert.ok(svg.includes('🍚 x0'));
});

test('output overrides, defaults and strict character selection', () => {
  assert.deepEqual(parseOutputSpec('dist/out.svg?palette=github-dark&character=claude&speed=fast&rice=false'), {
    outPath: 'dist/out.svg', theme: 'dark', character: 'claude', speed: 'fast', riceMode: false
  });
  assert.deepEqual(parseOutputSpec('out.svg?palette=github-light', { character: 'GPT', riceMode: false }), {
    outPath: 'out.svg', theme: 'light', character: 'gpt', speed: 'normal', riceMode: false
  });
  assert.equal(resolveCharacter('other').id, 'whale');
  assert.throws(() => parseOutputSpec('out.svg?character=constructor'), /Unknown character/);
  assert.throws(() => parseOutputSpec('out.svg?rice=maybe'), /rice/);
});

test('CLI parses repeated specs and reports invalid input without writing files', async () => {
  const options = parseCliArgs(['--outputs', 'one.svg\ntwo.svg', '--outputs', 'three.svg', '--no-rice']);
  assert.deepEqual(options.outputs, ['one.svg', 'two.svg', 'three.svg']);
  assert.equal(options.riceMode, false);
  for (const args of [['--unknown'], ['--input', fixture], ['--out', 'unused.svg'], ['--theme', 'other']]) {
    let message = '';
    assert.equal(await runCli(args, { stderr: { write: text => { message += text; } } }), 1);
    assert.ok(message.includes('whale-contrib-feeder:'));
  }
});

test('CLI generates a dark Gemini SVG, both preview themes and rejects invalid characters', context => {
  const folder = tempFolder(context);
  const out = join(folder, 'out.svg');
  const preview = join(folder, 'preview.html');
  const args = [cli, '--input', fixture, '--out', out, '--theme', 'dark', '--character'];
  const result = spawnSync(process.execPath, [...args, 'gemini', '--preview-html', preview], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  checkSvg(readFileSync(out, 'utf8'), 'gemini', 'dark');
  const images = [...readFileSync(preview, 'utf8').matchAll(/base64,([^"]+)"/g)];
  assert.equal(images.length, 2);
  images.forEach(([, data], index) => checkSvg(Buffer.from(data, 'base64').toString(), 'gemini', index ? 'dark' : 'light'));
  const invalid = spawnSync(process.execPath, [...args, 'missing'], { encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Unknown character/);
});

test('Action generates both multiline outputs offline with accurate byte counts', async context => {
  const folder = tempFolder(context);
  const light = join(folder, 'nested', 'light.svg');
  const dark = join(folder, 'nested', 'dark.svg');
  const { outputs } = await runAction({
    INPUT_FIXTURE_JSON: fixture, INPUT_GITHUB_USER_NAME: 'huige233',
    INPUT_OUTPUTS: `  ${light}\r\n\n${dark}?palette=github-dark&character=claude\n`
  });
  assert.equal(outputs.length, 2);
  for (const [index, outPath] of [light, dark].entries()) {
    const svg = readFileSync(outPath, 'utf8');
    const character = index ? 'claude' : 'whale';
    const theme = index ? 'dark' : 'light';
    checkSvg(svg, character, theme);
    assert.deepEqual(outputs[index], { outPath, theme, character, bytes: Buffer.byteLength(svg) });
  }
});
