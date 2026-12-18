export const CHARACTER_IDS = Object.freeze(['whale', 'claude', 'gpt', 'gemini', 'kimi', 'qwen', 'grok', 'glm']);

function character(id, label, zhName, accent, secondary, hairColor, eyeColor, tagline) {
  return Object.freeze({ id, label, zhName, accent, secondary, hairColor, eyeColor, tagline });
}

export const CHARACTERS = Object.freeze({
  whale: character('whale', 'Whale', '肥鱼', '#329bea', '#bdeeff', '#236bb1', '#103554', '一口一格，游遍全年'),
  claude: character('claude', 'Claude', 'Claude娘', '#e67b50', '#ffdfac', '#bc513a', '#773025', '顶着小太阳开饭'),
  gpt: character('gpt', 'GPT', 'GPT娘', '#159e85', '#a7f6cc', '#12655e', '#084c51', '薄荷团子双倍饭量'),
  gemini: character('gemini', 'Gemini', 'Gemini娘', '#7571ef', '#feb4ea', '#51479f', '#38337c', '追着双星吃夜宵'),
  kimi: character('kimi', 'Kimi', 'Kimi娘', '#3e84ed', '#b6f8ff', '#20365c', '#123b72', '月牙发卡亮起来'),
  qwen: character('qwen', 'Qwen', 'Qwen娘', '#a16de8', '#ffda8e', '#6c4099', '#542574', '蝴蝶结里藏米粒'),
  grok: character('grok', 'Grok', 'Grok娘', '#4f5a70', '#f4f8ff', '#25273a', '#262537', '闪电速食中'),
  glm: character('glm', 'GLM', 'GLM娘', '#16aaba', '#c2f9ee', '#216580', '#184759', '戴好耳机听米饭跳舞')
});

export function resolveCharacter(id, { strict = false } = {}) {
  const key = String(id ?? '').trim().toLowerCase() || 'whale';
  if (Object.hasOwn(CHARACTERS, key)) return CHARACTERS[key];
  if (strict) throw new Error(`Unknown character "${id}". Choose ${CHARACTER_IDS.join(', ')}`);
  return CHARACTERS.whale;
}

function mouth(centerX, centerY) {
  return `<g transform="translate(${centerX} ${centerY})"><g class="chomp"><ellipse rx="2" ry="1.7" fill="#672842"/><ellipse cy=".8" rx="1.3" ry=".7" fill="#ff8496"/></g></g>`;
}

function whale({ accent, secondary, eyeColor, hairColor }) {
  return `<g stroke="${eyeColor}" stroke-width=".85" stroke-linejoin="round">
    <g class="tail-wag"><path fill="${accent}" d="M-8 2Q-14 2-16-6Q-10-7-10-3Q-10-9-5-10Q-3-5-8 2Z"/></g>
    <path fill="${accent}" d="M-12 0Q-7 2-5-4C0-15 16-10 15 1C14 14-10 13-12 0Z"/>
    <path fill="${secondary}" stroke="none" d="M-8 5Q-3 7 4 4Q11 1 14 3C12 11-3 12-8 5Z"/>
    <path fill="${hairColor}" d="M3 4Q-4 2-4 8Q1 9 3 4Z"/>
    <path fill="none" stroke="${secondary}" stroke-width="1.7" stroke-linecap="round" d="M1-9Q0-14-3-13M2-10Q3-15 6-14M-3-5L0-7"/>
    <circle cx="7" cy="-2" r="1.8" fill="${eyeColor}"/>
    <circle cx="7.5" cy="-2.6" r=".7" stroke="none" fill="white"/>
    <ellipse cx="6" cy="1.6" rx="2.2" ry="1.1" stroke="none" fill="#ff98a6"/>
  </g>${mouth(12, 1)}`;
}

function hairstyle({ id, accent, secondary, hairColor }) {
  switch (id) {
    case 'claude':
      return `<path fill="${accent}" d="M-10-5Q-15-1-12 5L-7 8L-5-4M9-5Q15 0 12 5L8 8L6-4"/>
        <path fill="${secondary}" d="M-8-15L-7-11L-3-13L-5-9L-1-7L-6-7L-6-3L-9-6L-13-4L-11-8L-15-10L-10-10Z"/>`;
    case 'gpt':
      return `<g fill="${accent}" stroke="${secondary}" stroke-width="1.3"><circle cx="-10" cy="-9" r="4.6"/><circle cx="10" cy="-9" r="4.6"/></g>
        <path fill="${secondary}" d="M-4-12Q-4-6 0-9Q4-6 4-12Q0-13 0-10Z"/>`;
    case 'gemini':
      return `<path fill="${accent}" d="M-9-11Q-18-9-13 1L-15 9Q-6 6-9-4M9-10Q18-8 13 1L15 9Q6 6 9-4"/>
        <path fill="${secondary}" d="M-8-16Q-7-10-2-10Q-7-9-8-4Q-9-9-14-10Q-9-10-8-16M8-12L9-9L12-8L9-7L8-4L7-7L4-8L7-9Z"/>`;
    case 'kimi':
      return `<path fill="${hairColor}" d="M-11-7Q-15 0-13 10L-8 8L-8-5M11-7Q15 0 13 10L8 8L8-5"/>
        <path fill="${secondary}" d="M-5-14A5 5 0 1 0-3-6Q-11-7-5-14Z"/>`;
    case 'qwen':
      return `<path fill="${secondary}" d="M-2-11Q-14-20-12-9L-10-5L-2-9L5-5Q11-17-2-11Z"/>
        <circle cx="-2" cy="-10" r="2.4" fill="${accent}"/>
        <path stroke="${hairColor}" stroke-width="4" stroke-dasharray="3 1" d="M-10 1L-12 13M10 1L12 13"/>`;
    case 'grok':
      return `<path fill="${hairColor}" d="M-10-5L-15-13L-5-10L0-16L6-10L14-12L11-4L6-7L-4-5Z"/>
        <path fill="${secondary}" d="M4-14L-2-8H2L-2-2L8-10H4Z"/>`;
    case 'glm':
      return `<path fill="none" stroke="${secondary}" stroke-width="2" d="M-12-1C-13-18 13-18 12-1"/>
        <g fill="${accent}" stroke="${secondary}"><rect x="-14" y="-5" width="5" height="9" rx="2"/><rect x="9" y="-5" width="5" height="9" rx="2"/></g>`;
  }
}

function chibi(character) {
  const { accent, secondary, hairColor, eyeColor } = character;
  return `<g stroke="${eyeColor}" stroke-width=".8" stroke-linejoin="round">
    <g fill="${hairColor}"><ellipse class="foot" cx="-3" cy="13" rx="2.3" ry="2"/><ellipse class="foot" cx="3" cy="13" rx="2.3" ry="2"/></g>
    <path fill="${accent}" d="M-5 4L-10 9L-7 11L-5 9L-6 12Q0 14 6 12L5 9L8 10L10 7L5 4Z"/>
    <path fill="${secondary}" d="M-4 6L0 11L4 6Z"/>
    <rect x="-11" y="-13" width="22" height="20" rx="9" fill="${hairColor}"/>
    <path fill="#ffe0ca" d="M-9-3Q-5-4-4-8L-2-4L1-7Q4-3 9-4V0C9 9-9 9-9 0Z"/>
  </g>${hairstyle(character)}
  <g fill="${eyeColor}"><ellipse cx="-3.6" cy="-.5" rx="1.55" ry="2.1"/><ellipse cx="4.5" cy="-.5" rx="1.55" ry="2.1"/></g>
  <g fill="white"><circle cx="-3.1" cy="-1.3" r=".7"/><circle cx="5" cy="-1.3" r=".7"/></g>
  <g fill="#ff9a99"><ellipse cx="-6" cy="2" rx="1.7" ry="1"/><ellipse cx="6.5" cy="2" rx="1.7" ry="1"/></g>
  ${mouth(1, 3)}`;
}

export function renderMascotSvg(characterId, options = {}) {
  const character = resolveCharacter(characterId, { strict: true });
  const sprite = character.id === 'whale' ? whale(character) : chibi(character);
  const stack = Array.from({ length: Math.min(8, options.bowls ?? 0) }, (_, index) =>
    `<g class="iron-bowl" transform="translate(0 ${-16 - index * 2})"><path d="M-6 0H6Q5 4 0 4Q-5 4-6 0Z" fill="#97a8bd" stroke="#36465a" stroke-width=".7"/><ellipse rx="6" ry="1.35" fill="#e5ecf3" stroke="#53647c" stroke-width=".6"/></g>`
  ).join('');
  return `<g class="mascot-sprite">${sprite}<g class="stack">${stack}</g></g>`;
}
