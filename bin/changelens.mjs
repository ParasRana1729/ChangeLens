#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { analyze, isSafeNpmPackageName } from '../src/analyze.mjs';
import { renderReport } from '../src/report.mjs';
import { writeReports } from '../src/write-reports.mjs';

const usage = `Usage: changelens analyze --base <ref> [--head <ref>] [--out <directory>]

Compare a committed head with its merge base and recommend npm workspace suites.

  --base <ref>       Required base branch, tag, or commit
  --head <ref>       Committed head to analyze (default: HEAD)
  --out <directory>  Report directory (default: ./impact)
  -h, --help         Show this help
  -v, --version      Print the installed version`;

const manifestAssumption = 'The plan assumes each consuming package declares every cross-package dependency used by its code or tests.';

function readOptions(args) {
  if (args.length === 1 && ['-h', '--help'].includes(args[0])) return null;
  const [action, ...flags] = args;
  if (action !== 'analyze') {
    throw new Error(action ? `Unknown command ${JSON.stringify(action)}. Run changelens --help.` : 'Specify a command. Run changelens --help.');
  }
  if (flags.length === 1 && ['-h', '--help'].includes(flags[0])) return null;

  const options = new Map();
  for (let index = 0; index < flags.length; index++) {
    const flag = flags[index];
    const equals = flag.indexOf('=');
    const key = equals === -1 ? flag : flag.slice(0, equals);
    if (!['--base', '--head', '--out'].includes(key)) {
      throw new Error(`Unknown option ${JSON.stringify(flag)}. Run changelens analyze --help.`);
    }
    const value = equals === -1 ? flags[index + 1] : flag.slice(equals + 1);
    if (!value || !value.trim() || (equals === -1 && value.startsWith('--'))) {
      throw new Error(`Provide a value for ${key}. Run changelens analyze --help.`);
    }
    if (options.has(key)) throw new Error(`Specify ${key} only once.`);
    if (equals === -1) index++;
    options.set(key, value);
  }
  if (!options.has('--base')) throw new Error('Provide an explicit base ref, for example --base main.');
  return {
    base: options.get('--base'),
    head: options.get('--head') ?? 'HEAD',
    out: resolve(options.get('--out') ?? './impact'),
  };
}

function workspaceCommand(name) {
  if (!isSafeNpmPackageName(name)) {
    throw new Error(`Change ${JSON.stringify(name)} to a supported npm workspace package name.`);
  }
  const argument = name.startsWith('@') ? `"${name}"` : name;
  return { packageName: name, command: `npm test --workspace ${argument}` };
}

function terminalText(value) {
  return value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (character) =>
    `\\u{${character.codePointAt(0).toString(16)}}`);
}

function showSummary(analysis, out) {
  const lines = [`Merge base  ${analysis.mergeBase}`, `Head        ${analysis.head}`];
  if (analysis.dirty) lines.push(`Working tree has local edits. They are excluded from analyzed head ${analysis.head}.`);

  if (analysis.outcome === 'no-changes') {
    lines.push('No changes', `Selected 0 of ${analysis.totalSuiteCount} package suites.`);
  } else if (analysis.outcome === 'full') {
    lines.push(`Run the full suite (${analysis.totalSuiteCount} declared package suites).`);
    for (const { path, reason } of analysis.fallbackReasons) {
      lines.push(`  ${path} — ${reason}`);
    }
    lines.push('A narrower selection could omit affected behavior.', `  ${analysis.commands[0].command}`);
  } else {
    lines.push(`Selected ${analysis.selectedPackages.length} of ${analysis.totalSuiteCount} package suites.`);
    for (const { packageName, command } of analysis.commands) {
      const evidence = analysis.evidence.reduce((shortest, candidate) => {
        if (candidate.suite !== packageName) return shortest;
        if (!shortest || candidate.chain.length < shortest.chain.length) return candidate;
        if (candidate.chain.length === shortest.chain.length && candidate.file < shortest.file) return candidate;
        return shortest;
      }, null);
      lines.push(`  ${command}`);
      if (evidence) lines.push(`    ${[evidence.file, ...evidence.chain].join(' → ')}`);
    }
    lines.push(analysis.assumption);
  }

  lines.push(`Reports written to ${out}`);
  console.log(lines.map(terminalText).join('\n'));
}

async function main(args) {
  if (args.length === 1 && ['-v', '--version'].includes(args[0])) {
    const manifest = await readFile(new URL('../package.json', import.meta.url), 'utf8');
    console.log(JSON.parse(manifest).version);
    return;
  }
  const options = readOptions(args);
  if (!options) {
    console.log(usage);
    return;
  }

  const { out, ...refs } = options;
  const result = await analyze({ cwd: process.cwd(), ...refs });
  const commands = result.outcome === 'full'
    ? [{ packageName: null, command: 'npm test' }]
    : result.selectedPackages.map(workspaceCommand);
  const analysis = {
    ...result,
    commands,
    assumption: result.outcome === 'narrowed' ? manifestAssumption : null,
  };

  await writeReports(out, renderReport(analysis), `${JSON.stringify(analysis, null, 2)}\n`);
  showSummary(analysis, out);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(`ChangeLens: ${terminalText(error.message)}`);
  process.exitCode = 1;
}
