import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fetchContributionCalendar, loadCalendarFromFile } from './github.mjs';
import { parseOutputSpec, renderFeederSvg, renderPreviewHtml } from './svg.mjs';

export function isMain(moduleUrl) {
  const entry = process.argv[1];
  return Boolean(entry && existsSync(entry) && pathToFileURL(realpathSync(entry)).href === moduleUrl);
}

function writeOutput(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content, 'utf8');
}

export async function generateOutputs(options, deps = {}) {
  const { input, username, token, outputs, previewHtml } = options;
  if (!input && !username) throw new Error('Provide --input or a GitHub username (--user)');
  if (!outputs.length) throw new Error('Missing output path (--out or --outputs)');
  const specs = outputs.map(line => parseOutputSpec(line, options));
  const calendar = input ? loadCalendarFromFile(input)
    : await fetchContributionCalendar({ username, token, fetchImpl: deps.fetchImpl });
  const results = specs.map(spec => {
    const { outPath, theme, character } = spec;
    const svg = renderFeederSvg(calendar, spec);
    writeOutput(outPath, svg);
    return { outPath, theme, character, bytes: Buffer.byteLength(svg) };
  });
  if (previewHtml) {
    const preview = theme => renderFeederSvg(calendar, { ...specs[0], theme });
    writeOutput(previewHtml, renderPreviewHtml({
      lightSvg: preview('light'), darkSvg: preview('dark'), title: `@${calendar.username} · ${specs[0].character}`
    }));
  }
  return { outputs: results };
}

export async function runAction(env = process.env, deps = {}) {
  const outputs = (env.INPUT_OUTPUTS ?? '').split(/\r?\n/).filter(line => line.trim());
  if (!outputs.length) throw new Error('INPUT_OUTPUTS must contain at least one SVG path');
  return generateOutputs({
    username: env.INPUT_GITHUB_USER_NAME?.trim(),
    token: env.INPUT_GITHUB_TOKEN?.trim() || env.GITHUB_TOKEN,
    input: env.INPUT_FIXTURE_JSON?.trim(),
    character: env.INPUT_CHARACTER?.trim() || 'whale',
    speed: env.INPUT_SPEED?.trim() || 'normal',
    riceMode: env.INPUT_RICE_MODE?.trim().toLowerCase() || 'true',
    outputs
  }, deps);
}

if (isMain(import.meta.url)) {
  try {
    const { outputs } = await runAction();
    for (const output of outputs) console.log(`Created ${output.outPath} (${output.bytes} bytes)`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
