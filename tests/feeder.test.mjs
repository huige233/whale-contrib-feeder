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
import { parseOutputSpec, renderFeederSvg } from '../src/svg.mjs';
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

test('serpentine steps increase monotonically and schedule only active cells', () => {
  const calendar = calendarOf([0, 1, 4], [9, 0, 3], [0, 1]);
  const { steps, eatEvents, stats, durationSec } = buildFeederPlan(calendar, { speed: 'fast' });
  assert.equal(durationSec, 12);
  assert.deepEqual(steps.map(step => step.weekday), [0, 1, 2, 2, 1, 0, 0, 1]);
  assert.deepEqual(steps.map(step => step.facing), [1, 1, 1, -1, -1, -1, 1, 1]);
  steps.forEach((step, index) => assert.equal(step.progress, index / 7));
  assert.deepEqual(eatEvents.map(event => event.stepIndex), [1, 2, 3, 5, 7]);
  assert.deepEqual(stats, { totalCells: 8, activeCells: 5, totalContributions: 18, riceBowls: 3, ironBowlsStacked: 1 });
  assert.equal(buildFeederPlan(calendar, { riceMode: false }).stats.riceBowls, 0);
  assert.equal(buildFeederPlan(calendar, { speed: 'other' }).durationSec, 20);
  assert.equal(buildFeederPlan(calendarOf(Array(7).fill(1), Array(7).fill(1), [1])).stats.ironBowlsStacked, 2);
  assert.equal(buildFeederPlan(sample).stats.ironBowlsStacked, 8);
});

test('empty, quiet and single-day plans are safe', () => {
  assert.deepEqual(buildFeederPlan(empty, { speed: 'slow' }), {
    steps: [], eatEvents: [], durationSec: 32,
    stats: { totalCells: 0, activeCells: 0, totalContributions: 0, riceBowls: 0, ironBowlsStacked: 0 }
  });
  assert.equal(buildFeederPlan(calendarOf([0])).stats.ironBowlsStacked, 0);
  assert.equal(buildFeederPlan(calendarOf([1])).steps[0].progress, 0);
  assert.doesNotMatch(renderFeederSvg(empty), /NaN|undefined|class="iron-bowl"/);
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
  assert.ok(Buffer.byteLength(svg) < 120000);
}

for (const character of CHARACTER_IDS) {
  for (const theme of ['light', 'dark']) {
    test(`self-contained animated SVG for ${character} in ${theme}`, () => {
      const svg = renderFeederSvg(sample, { theme, character });
      checkSvg(svg, character, theme);
      assert.equal(svg.match(/class="rice-pop"/g).length, 24);
      assert.equal(svg.match(/class="iron-bowl"/g).length, 8);
      assert.equal(svg.match(/@keyframes eat\d+/g).length, buildFeederPlan(sample).stats.activeCells);
      assert.ok(svg.split('@keyframes mascot-move')[1].split('@keyframes face')[0].match(/%/g).length <= 60);
    });
  }
}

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
