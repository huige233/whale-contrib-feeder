import { readFileSync } from 'node:fs';

const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];

function countValue(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Expected a non-negative integer contribution count');
  }
  return value;
}

export function normalizeCalendar(raw, fallbackUsername = 'unknown') {
  const user = raw?.data?.user;
  const calendar = user?.contributionsCollection?.contributionCalendar ?? raw;
  if (!Array.isArray(calendar?.weeks)) throw new Error('Missing contribution calendar weeks');

  let total = 0;
  const weeks = calendar.weeks.map((week, weekIndex) => {
    if (!Array.isArray(week?.contributionDays)) throw new Error(`Invalid week ${weekIndex}`);
    const days = week.contributionDays.map((day, index) => {
      const count = countValue(day.contributionCount);
      total += count;
      const rank = levels.indexOf(day.contributionLevel);
      const level = rank >= 0 ? rank : [1, 3, 6, 10].filter(min => count >= min).length;
      const weekday = day.weekday ?? index;
      if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
        throw new Error(`Invalid weekday in week ${weekIndex}`);
      }
      return { date: String(day.date), count, level, weekday };
    });
    return { weekIndex, days };
  });
  return {
    username: String(user?.login || calendar.username || fallbackUsername),
    totalContributions: weeks.length ? countValue(calendar.totalContributions ?? total) : 0,
    weeks
  };
}

export function loadCalendarFromFile(filePath) {
  return normalizeCalendar(JSON.parse(readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')));
}

const query = `query Feeder($username: String!) {
  user(login: $username) {
    login
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionCount contributionLevel } }
      }
    }
  }
}`;

export async function fetchContributionCalendar({ username, token, fetchImpl = globalThis.fetch }) {
  if (!username?.trim()) throw new Error('GitHub username is required');
  if (!token?.trim()) throw new Error('GitHub token is required (--token or GITHUB_TOKEN)');
  const response = await fetchImpl('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token.trim()}`,
      'User-Agent': 'whale-contrib-feeder',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ query, variables: { username: username.trim() } })
  });
  if (!response.ok) throw new Error(`GitHub GraphQL HTTP ${response.status} ${response.statusText ?? ''}`);
  const raw = await response.json();
  if (raw.errors?.length) throw new Error(`GitHub GraphQL error: ${raw.errors.map(error => error.message).join(', ')}`);
  if (!raw.data?.user) throw new Error(`GitHub user not found: ${username}`);
  return normalizeCalendar(raw, username);
}
