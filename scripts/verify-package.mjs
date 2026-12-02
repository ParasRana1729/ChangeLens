import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import {
  cleanChildEnv, commitAll, createDisposableRepo, editFileRel, REPO_ROOT, runGit, runProcess,
} from '../test/helpers/git-fixture.mjs';

const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Run npm run verify:package so the smoke test uses the active npm installation.');

function checked(result) {
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

const fixture = createDisposableRepo();
try {
  const npm = (args) => checked(runProcess(process.execPath, [npmCli, ...args], { cwd: REPO_ROOT }));
  const metadata = JSON.parse(npm(['pack', '--json', '--pack-destination', fixture.tmpDir]));
  const entries = Array.isArray(metadata) ? metadata : Object.values(metadata);
  assert.equal(entries.length, 1, 'Expected npm pack to produce one package.');
  const [packed] = entries;
  const tarball = join(fixture.tmpDir, packed.filename);
  const installDir = join(fixture.tmpDir, 'installation');
  npm(['install', '--prefix', installDir, '--offline', '--ignore-scripts', '--no-audit', '--no-fund', tarball]);

  const bin = join(installDir, 'node_modules', '.bin');
  const env = cleanChildEnv();
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
  env[pathKey] = `${bin}${delimiter}${env[pathKey] ?? ''}`;
  const options = { cwd: fixture.repoDir, env };
  const cli = (args) => checked(process.platform === 'win32'
    ? runProcess(env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', 'changelens', ...args], options)
    : runProcess(join(bin, 'changelens'), args, options));

  assert.equal(cli(['--version']).trim(), packed.version);
  runGit(fixture.repoDir, ['switch', '-c', 'package-smoke']);
  editFileRel(fixture.repoDir, 'packages/ui/src/button.ts', (source) => `${source}\n// Package smoke test.\n`);
  const head = commitAll(fixture.repoDir, 'Edit UI for installed CLI smoke test');
  assert.match(cli(['analyze', '--base', 'main']), /Selected 1 of 4 package suites/);

  const reportDir = join(fixture.repoDir, 'impact');
  const report = JSON.parse(readFileSync(join(reportDir, 'report.json'), 'utf8'));
  assert.equal(report.head, head);
  assert.deepEqual(report.selectedPackages, ['ui']);
  assert.match(readFileSync(join(reportDir, 'report.html'), 'utf8'), /npm test --workspace ui/);
  console.log(`Installed changelens ${packed.version} from a tarball and verified both reports.`);
} finally {
  fixture.cleanup();
}
