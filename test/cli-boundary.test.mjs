import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { commitAll, createDisposableRepo, editFileRel, runCli, runGit } from './helpers/git-fixture.mjs';

function commitUiChange(repository) {
  runGit(repository, ['switch', '-c', 'ui-change']);
  editFileRel(repository, 'packages/ui/src/button.ts', (source) => `${source}\n// Demonstrate a UI edit.\n`);
  commitAll(repository, 'Edit the UI button');
}

test('multiple best merge bases produce an actionable error without a test plan', () => {
  const repo = createDisposableRepo();
  try {
    const tree = runGit(repo.repoDir, ['rev-parse', 'main^{tree}']).stdout.trim();
    const commit = (message, ...parents) => runGit(repo.repoDir, [
      'commit-tree', tree, ...parents.flatMap((parent) => ['-p', parent]), '-m', message,
    ]).stdout.trim();
    const left = commit('Left ancestor', repo.mainSha);
    const right = commit('Right ancestor', repo.mainSha);
    const base = commit('Merge left and right', left, right);
    const head = commit('Merge right and left', right, left);

    const out = join(repo.tmpDir, 'ambiguous');
    const result = runCli(repo.repoDir, ['analyze', '--base', base, '--head', head, '--out', out]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /multiple merge bases/i);
    assert.match(result.stderr, /npm test/);
    assert.equal(existsSync(out), false);
  } finally {
    repo.cleanup();
  }
});

test('an eligible edit still requires the root test script', () => {
  const repo = createDisposableRepo((directory) => {
    editFileRel(directory, 'package.json', (source) => {
      const manifest = JSON.parse(source);
      delete manifest.scripts.test;
      return `${JSON.stringify(manifest, null, 2)}\n`;
    });
  });
  try {
    commitUiChange(repo.repoDir);
    writeFileSync(join(repo.repoDir, 'git.exe'), 'This repository file is data.\n');
    const out = join(repo.tmpDir, 'output');
    const result = runCli(repo.repoDir, ['analyze', '--base', 'main', '--out', out]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /scripts\.test/);
    assert.equal(existsSync(out), false);
  } finally {
    repo.cleanup();
  }
});

test('a blocked report destination never publishes a partial plan', () => {
  const repo = createDisposableRepo();
  try {
    commitUiChange(repo.repoDir);
    const out = join(repo.tmpDir, 'output');
    mkdirSync(join(out, 'report.html'), { recursive: true });
    const result = runCli(repo.repoDir, ['analyze', '--base', 'main', '--out', out]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /writable --out/);
    assert.equal(result.stdout, '');
    assert.deepEqual(readdirSync(out), ['report.html']);

    const nestedDirectory = join(repo.repoDir, 'packages', 'ui', 'src');
    const retryOut = join(repo.tmpDir, 'retry');
    const retry = runCli(nestedDirectory, ['analyze', '--base', 'main', '--out', retryOut]);
    assert.equal(retry.status, 0, retry.stderr);
    assert.match(retry.stdout, /Selected 1 of 4/);
    assert.equal(existsSync(join(retryOut, 'report.json')), true);
    assert.equal(existsSync(join(retryOut, 'report.html')), true);
  } finally {
    repo.cleanup();
  }
});
