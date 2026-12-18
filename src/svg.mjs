import { renderMascotSvg, resolveCharacter } from './characters.mjs';
import { buildFeederPlan, SPEED_DURATION_SECONDS } from './path.mjs';

export const THEMES = Object.freeze({
  light: {
    card: '#ffffff', border: '#d8dee4', text: '#1f2937', muted: '#59697a', eatenFill: '#e1e7eb',
    levels: ['#eff2f5', '#9be9a8', '#40c463', '#30a14e', '#216e39']
  },
  dark: {
    card: '#0d1117', border: '#30363d', text: '#f0f6fc', muted: '#a4b1c0', eatenFill: '#28313b',
    levels: ['#161b22', '#0e4429', '#006d32', '#26a641', '#39d353']
  }
});

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;', '=': '&#61;', ':': '&#58;' };

function escapeText(value) {
  return String(value).toWellFormed().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replace(/[&<>"'=:]/g, symbol => entities[symbol]);
}

export function parseOutputSpec(specLine, defaults = {}) {
  const [path, query] = specLine.trim().split('?', 2);
  const outPath = path.trim();
  if (!outPath) throw new Error('Missing output path');
  const params = new URLSearchParams(query);
  const palette = params.get('palette') ?? defaults.theme ?? 'light';
  const theme = palette.replace(/^github-/, '');
  const character = resolveCharacter(params.get('character') ?? defaults.character, { strict: true }).id;
  const speed = params.get('speed') ?? defaults.speed ?? 'normal';
  const rice = params.get('rice') ?? String(defaults.riceMode ?? true);
  if (!Object.hasOwn(THEMES, theme)) throw new Error(`Invalid theme or palette: ${palette}`);
  if (!Object.hasOwn(SPEED_DURATION_SECONDS, speed)) throw new Error(`Invalid speed: ${speed}`);
  if (!['true', 'false'].includes(rice)) throw new Error(`Invalid rice setting: ${rice}`);
  return { outPath, theme, character, speed, riceMode: rice === 'true' };
}

const positionX = step => 34 + step.weekIndex * 15;
const positionY = step => 90 + step.weekday * 15;
const time = progress => 3 + 92 * progress;
const percent = value => `${Number(value.toFixed(3))}%`;

function sample(items, limit) {
  if (items.length <= limit) return items;
  return Array.from({ length: limit }, (_, index) =>
    items[Math.round(index * (items.length - 1) / (limit - 1))]);
}

function movement(steps) {
  const turns = [];
  let facing = '0%{transform:scaleX(1)}';
  for (const [index, step] of steps.entries()) {
    const next = steps[index + 1];
    if (!next || step.weekIndex === next.weekIndex) continue;
    const progress = (step.progress + next.progress) / 2;
    turns.push({
      progress,
      left: (positionX(step) + positionX(next)) / 2,
      top: (positionY(step) + positionY(next)) / 2 + step.facing * 7.5
    });
    facing += `${percent(time(progress))}{transform:scaleX(${next.facing})}`;
  }
  const point = step => ({ progress: step.progress, left: positionX(step), top: positionY(step) });
  const first = point(steps[0]);
  const last = point(steps.at(-1));
  const frames = [first, ...sample(turns, 58), last].map(({ progress, left, top }) =>
    `${percent(time(progress))}{transform:translate(${left}px,${top}px)}`).join('');
  return `@keyframes mascot-move{0%{transform:translate(${first.left}px,${first.top}px)}${frames}100%{transform:translate(${last.left}px,${last.top}px)}}
    @keyframes face{${facing}100%{transform:scaleX(${steps.at(-1).facing})}}`;
}

function renderTiles(steps, theme) {
  const rules = [];
  const tiles = steps.map(step => {
    const name = `eat${step.stepIndex}`;
    const start = time(step.progress);
    const active = step.count > 0 && step.level >= 1;
    if (active) {
      rules.push(`@keyframes ${name}{${percent(start)}{fill:${theme.levels[step.level]};transform:scale(1)}${percent(start + .4)}{transform:scale(1.2)}${percent(start + 1.1)},100%{fill:${theme.eatenFill};transform:scale(.91)}}`);
    }
    const animation = active ? ` style="animation-name:${name}"` : '';
    return `<rect x="${positionX(step) - 6}" y="${positionY(step) - 6}" fill="${theme.levels[step.level]}"${animation}/>`;
  });
  return { css: rules.join(''), grid: tiles.join('') };
}

function renderRice(eatEvents, durationSec) {
  return sample(eatEvents.filter(event => event.spawnsRice), 24).map(event => {
    const delay = Math.round(time(event.progress) * durationSec * 10);
    return `<g transform="translate(${positionX(event)} ${positionY(event)})"><g class="rice-pop" style="animation-delay:${delay}ms">
      <path fill="white" stroke="#7185a4" d="M-7 0Q-8-4-5-4Q-4-7-1-6Q2-9 4-5Q7-5 7 0Z"/>
      <path fill="#fafcff" stroke="#496287" d="M-8 0H8Q6 6 2 6V7H-2V6Q-6 6-8 0Z"/>
      <path fill="none" stroke="#598fee" stroke-width="2" d="M-7 2H7"/>
      <path fill="#ffbf45" d="M8-10L9-7L12-6L9-5L8-2L7-5L4-6L7-7Z"/>
    </g></g>`;
  }).join('');
}

function stackRules({ stats, eatEvents }) {
  return Array.from({ length: stats.ironBowlsStacked }, (_, index) => {
    const event = eatEvents[Math.max(0, index * 15 - 1)];
    return `.iron-bowl:nth-child(${index + 1}){animation-name:stack${index}}
      @keyframes stack${index}{0%,${percent(time(event.progress))}{opacity:0}${percent(time(event.progress) + .6)},100%{opacity:1}}`;
  }).join('');
}

export function renderFeederSvg(calendar, options = {}) {
  const theme = THEMES[options.theme ?? 'light'];
  if (!Object.hasOwn(THEMES, options.theme ?? 'light')) throw new Error('Invalid theme');
  const character = resolveCharacter(options.character, { strict: true });
  const plan = buildFeederPlan(calendar, options);
  const { steps, eatEvents, stats, durationSec } = plan;
  const width = 848 + Math.max(0, calendar.weeks.length - 53) * 15;
  const username = escapeText(calendar.username);
  const name = escapeText(character.zhName);
  const { css, grid } = renderTiles(steps, theme);
  const origin = steps[0] ?? { weekIndex: 0, weekday: 3, progress: 0, facing: 1 };
  const mascot = renderMascotSvg(character.id, { bowls: stats.ironBowlsStacked });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="216" viewBox="0 0 ${width} 216" role="img" aria-labelledby="title">
<title id="title">@${username} · ${escapeText(character.label)} · ${name} · ${escapeText(character.tagline)}</title>
<style>
text{font-family:system-ui,sans-serif;font-size:14px;fill:${theme.text}}
.grid rect,.swimmer,.direction,.iron-bowl,.rice-pop{animation:${durationSec}s linear infinite;animation-name:none}
.grid rect{width:12px;height:12px;rx:3px;transform-box:fill-box;transform-origin:center}
.swimmer{animation-name:mascot-move;transform:translate(${positionX(origin)}px,${positionY(origin)}px)}
.direction{animation-name:face;animation-timing-function:steps(1,end)}
.chomp{animation:chomp .28s ease-in-out infinite alternate}
.foot{animation:walk .24s ease-in-out infinite alternate}
.foot+.foot{animation-delay:-.24s}
.rice-pop{opacity:0;animation-name:rice-pop}
@keyframes chomp{from{transform:scaleY(.2)}to{transform:scaleY(1.3)}}
@keyframes walk{to{transform:translateY(-3px)}}
@keyframes rice-pop{0%{opacity:0;transform:scale(.4)}1%{opacity:1;transform:translateY(-19px) scale(1.15)}4%,100%{opacity:0;transform:translateY(-40px) scale(.8)}}
${movement(steps.length ? steps : [origin])}
${css}${stackRules(plan)}
@media(prefers-reduced-motion:reduce){.grid rect,.swimmer,.direction,.chomp,.foot,.rice-pop,.iron-bowl{animation:none!important}}
</style>
<rect width="${width - 1}" height="215" x=".5" y=".5" rx="15" fill="${theme.card}" stroke="${theme.border}"/>
<rect x="24" y="15" width="104" height="30" rx="15" fill="${character.accent}" opacity=".18"/>
<circle cx="39" cy="30" r="4" fill="${character.accent}"/>
<text x="83" y="35" font-weight="700" text-anchor="middle">${name}</text>
<text x="141" y="35" font-weight="600"${calendar.username.length > 28 ? ' textLength="235" lengthAdjust="spacingAndGlyphs"' : ''}>@${username}</text>
<text x="${width - 204}" y="35" text-anchor="end" style="fill:${theme.muted}">${escapeText(stats.totalContributions)} contributions</text>
<text x="${width - 28}" y="35" text-anchor="end" font-weight="600">🍚 x${stats.riceBowls} · 铁盆 x${stats.ironBowlsStacked}</text>
<path d="M24 55H${width - 24}" stroke="${theme.border}"/>
<g class="grid">${grid}</g>
<g class="swimmer"><g class="direction">${mascot}</g></g>
${renderRice(eatEvents, durationSec)}
</svg>`;
}

export function renderPreviewHtml({ lightSvg, darkSvg, title = 'Whale Contribution Feeder' }) {
  const panel = (label, svg) => `<figure><figcaption>${label}</figcaption><img alt="${label}" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"></figure>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(title)}</title><style>
body{font:16px system-ui;background:#edf2f7;color:#21314b;margin:4vw}main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2vw}
figure{margin:0}figcaption{margin-bottom:12px}img{width:100%;height:auto}@media(max-width:900px){main{grid-template-columns:1fr}}
</style></head><body><h1>${escapeText(title)}</h1><main>${panel('Light', lightSvg)}${panel('Dark', darkSvg)}</main></body></html>`;
}
