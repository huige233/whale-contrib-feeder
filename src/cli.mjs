#!/usr/bin/env node
import { generateOutputs, isMain } from './action.mjs';
import { CHARACTER_IDS, resolveCharacter } from './characters.mjs';
import { SPEED_DURATION_SECONDS } from './path.mjs';
import { THEMES } from './svg.mjs';

const usage = `Usage: whale-contrib-feeder (--input <path> | --user <username>) (--out <path> | --outputs <spec>) [options]

  --input <path>          Read a local calendar JSON file
  --user <username>       Fetch contributions from GitHub
  --token <token>         GitHub API token (defaults to GITHUB_TOKEN)
  --out <path>            Write one SVG
  --outputs <spec>        Repeat or separate lines: path.svg?palette=dark&character=claude
  --theme light|dark      Default palette (light)
  --character <id>        ${CHARACTER_IDS.join(', ')} (default whale)
  --speed slow|normal|fast  Loop speed (normal)
  --no-rice               Disable floating rice bowls
  --preview-html <path>   Write a standalone light/dark preview
  --help                  Show usage`;

const flags = {
  '--input': 'input', '--user': 'username', '--token': 'token', '--out': 'out',
  '--outputs': 'outputs', '--theme': 'theme', '--character': 'character',
  '--speed': 'speed', '--preview-html': 'previewHtml'
};

export function parseCliArgs(argv) {
  const options = { outputs: [], theme: 'light', character: 'whale', speed: 'normal', riceMode: true };
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index];
    if (flag === '--help') return { help: true };
    if (flag === '--no-rice') {
      options.riceMode = false;
      continue;
    }
    if (!Object.hasOwn(flags, flag)) throw new Error(`Unknown flag: ${flag}`);
    const value = argv[++index];
    if (!value?.trim() || value.startsWith('--')) throw new Error(`Missing value for ${flag}`);
    if (flag === '--outputs') {
      options.outputs.push(...value.split(/\r?\n/).filter(line => line.trim()));
    } else {
      options[flags[flag]] = value;
    }
  }
  if (options.out) options.outputs.unshift(options.out);
  options.character = resolveCharacter(options.character, { strict: true }).id;
  if (!Object.hasOwn(THEMES, options.theme)) throw new Error(`Invalid theme: ${options.theme}`);
  if (!Object.hasOwn(SPEED_DURATION_SECONDS, options.speed)) throw new Error(`Invalid speed: ${options.speed}`);
  return options;
}

export async function runCli(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  try {
    const options = parseCliArgs(argv);
    if (options.help) {
      stdout.write(`${usage}\n`);
      return 0;
    }
    options.token ??= (io.env ?? process.env).GITHUB_TOKEN;
    const { outputs } = await generateOutputs(options, io);
    for (const output of outputs) stdout.write(`Created ${output.outPath} (${output.bytes} bytes)\n`);
    return 0;
  } catch (error) {
    stderr.write(`whale-contrib-feeder: ${error.message}\n`);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = await runCli(process.argv.slice(2));
