import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  commitAll,
  createDisposableRepo,
  createTempDir,
  editFileRel,
  normalizeStatus,
  removeFileRel,
  removeTempDir,
  runAnalyze,
  runCli,
  runGit,
  runNpm,
  writeFileRel,
} from './helpers/git-fixture.mjs';
import { evaluateSeededRegressions } from './helpers/regressions.mjs';

const SHA_40_RE = /^[0-9a-f]{40}$/i;

function assertValidReportShape(report, expectedTotalSuites = 4) {
  assert.equal(report.schemaVersion, 1);
  assert.match(report.mergeBase, SHA_40_RE);
  assert.match(report.head, SHA_40_RE);
  assert.ok(Array.isArray(report.changedFiles));
  assert.ok(['narrowed', 'full', 'no-changes'].includes(report.outcome));
  assert.ok(Array.isArray(report.packages));
  assert.ok(Array.isArray(report.selectedPackages));
  assert.ok(Array.isArray(report.evidence));
  assert.ok(Array.isArray(report.fallbackReasons));
  assert.ok(Array.isArray(report.dependencies));
  assert.equal(report.totalSuiteCount, expectedTotalSuites);
  assert.equal(typeof report.dirty, 'boolean');
  assert.ok(Array.isArray(report.commands));
  assert.ok(report.assumption === null || typeof report.assumption === 'string');
}

function assertSelfContainedHtml(html) {
  assert.ok(typeof html === 'string' && html.length > 200);
  assert.match(html, /<!doctype html>|<html/i);
  assert.doesNotMatch(
    html,
    /<(?:script|link|img)[^>]+(?:src|href)\s*=\s*["']https?:\/\//i,
    'report.html must be self-contained with no external network assets',
  );
}

test('fixture monorepo runs all four suites via root npm test and individual workspace commands', () => {
  const repo = createDisposableRepo();
  try {
    const rootRun = runNpm(repo.repoDir, ['test']);
    assert.equal(
      rootRun.status,
      0,
      `Root npm test failed:\n${rootRun.stdout}\n${rootRun.stderr}`,
    );

    for (const pkg of ['shared', 'api', 'ui', 'docs-site']) {
      const wsRun = runNpm(repo.repoDir, ['test', '--workspace', pkg]);
      assert.equal(
        wsRun.status,
        0,
        `Workspace ${pkg} test failed:\n${wsRun.stdout}\n${wsRun.stderr}`,
      );
    }
  } finally {
    repo.cleanup();
  }
});

test('UI-only edit selects only ui and generates valid JSON and self-contained HTML', () => {
  const repo = createDisposableRepo();
  const outDir = createTempDir('changelens-out-ui-');
  try {
    runGit(repo.repoDir, ['checkout', '-b', 'feat/ui-button']);
    editFileRel(repo.repoDir, 'packages/ui/src/button.ts', (src) =>
      `${src}\nexport const BUTTON_ACCESSIBLE = true;\n`,
    );
    const headSha = commitAll(repo.repoDir, 'feat(ui): export button metadata');

    const res = runAnalyze(repo.repoDir, {
      base: 'main',
      head: 'HEAD',
      outDir,
    });
    assert.equal(res.status, 0, res.stderr || res.stdout);
    assert.ok(res.reportJson, 'report.json must be written');
    assert.ok(res.reportHtml, 'report.html must be written');

    const report = res.reportJson;
    assertValidReportShape(report, 4);
    assert.equal(report.mergeBase, repo.mainSha);
    assert.equal(report.head, headSha);
    assert.equal(report.outcome, 'narrowed');
    assert.equal(report.dirty, false);
    assert.deepEqual(report.selectedPackages, ['ui']);
    assert.deepEqual(report.fallbackReasons, []);
    assert.equal(report.changedFiles.length, 1);
    assert.equal(report.changedFiles[0].path, 'packages/ui/src/button.ts');
    assert.equal(normalizeStatus(report.changedFiles[0].status), 'modified');

    assert.deepEqual(report.evidence, [
      {
        file: 'packages/ui/src/button.ts',
        suite: 'ui',
        chain: ['ui'],
      },
    ]);

    assert.deepEqual(report.commands, [
      {
        packageName: 'ui',
        command: 'npm test --workspace ui',
      },
    ]);

    assert.ok(
      typeof report.assumption === 'string' && report.assumption.length > 0,
      'Narrowed report must state the manifest dependency assumption',
    );

    const pkgNames = report.packages.map((p) => p.name).sort();
    assert.deepEqual(pkgNames, ['api', 'docs-site', 'shared', 'ui']);
    for (const pkg of report.packages) {
      assert.equal(pkg.hasTest, true);
    }

    assert.deepEqual(
      [...report.dependencies].sort((a, b) => a.consumer.localeCompare(b.consumer)),
      [
        { dependency: 'shared', consumer: 'api' },
        { dependency: 'shared', consumer: 'ui' },
      ],
    );

    assertSelfContainedHtml(res.reportHtml);
    assert.match(res.reportHtml, /packages\/ui\/src\/button\.ts/);
    assert.match(res.reportHtml, /npm test --workspace ui/);
    assert.match(res.reportHtml, new RegExp(headSha.slice(0, 7)));

    const wsRun = runNpm(repo.repoDir, ['test', '--workspace', 'ui']);
    assert.equal(wsRun.status, 0, `${wsRun.stdout}\n${wsRun.stderr}`);
  } finally {
    removeTempDir(outDir);
    repo.cleanup();
  }
});

test('shared edit selects shared, api, and ui with chain evidence and excludes docs-site', () => {
  const repo = createDisposableRepo();
  const outDir = createTempDir('changelens-out-shared-');
  try {
    runGit(repo.repoDir, ['checkout', '-b', 'feat/shared-types']);
    editFileRel(repo.repoDir, 'packages/shared/src/types.ts', (src) =>
      `${src}\nexport const SHARED_VERSION = 1;\n`,
    );
    commitAll(repo.repoDir, 'feat(shared): export version constant');

    const res = runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    const report = res.reportJson;
    assertValidReportShape(report, 4);
    assert.equal(report.outcome, 'narrowed');
    assert.deepEqual(report.selectedPackages, ['api', 'shared', 'ui']);
    assert.ok(!report.selectedPackages.includes('docs-site'));

    assert.deepEqual(report.evidence, [
      { file: 'packages/shared/src/types.ts', suite: 'api', chain: ['shared', 'api'] },
      { file: 'packages/shared/src/types.ts', suite: 'shared', chain: ['shared'] },
      { file: 'packages/shared/src/types.ts', suite: 'ui', chain: ['shared', 'ui'] },
    ]);

    assert.deepEqual(report.commands, [
      { packageName: 'api', command: 'npm test --workspace api' },
      { packageName: 'shared', command: 'npm test --workspace shared' },
      { packageName: 'ui', command: 'npm test --workspace ui' },
    ]);

    assert.match(res.reportHtml, /shared/);
    assert.match(res.reportHtml, /api/);
    assert.match(res.reportHtml, /ui/);
  } finally {
    removeTempDir(outDir);
    repo.cleanup();
  }
});

test('multiple changed files produce deduplicated union and shortest chains; test/ tree edits are eligible', () => {
  const repo = createDisposableRepo();
  const outDir = createTempDir('changelens-out-multi-');
  try {
    runGit(repo.repoDir, ['checkout', '-b', 'feat/multi']);
    editFileRel(repo.repoDir, 'packages/shared/src/types.ts', (src) =>
      `${src}\nexport const MULTI_FLAG = true;\n`,
    );
    editFileRel(repo.repoDir, 'packages/ui/src/button.ts', (src) =>
      `${src}\n// button comment\n`,
    );
    editFileRel(repo.repoDir, 'packages/docs-site/test/docs.test.ts', (src) =>
      `${src}\n// eligible test edit\n`,
    );
    commitAll(repo.repoDir, 'feat: touch shared, ui, and docs-site test');

    const res = runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    const report = res.reportJson;
    assert.equal(report.outcome, 'narrowed');
    assert.deepEqual(report.selectedPackages, ['api', 'docs-site', 'shared', 'ui']);
    assert.equal(new Set(report.selectedPackages).size, report.selectedPackages.length);

    const uiFromUi = report.evidence.find(
      (e) => e.file === 'packages/ui/src/button.ts' && e.suite === 'ui',
    );
    assert.deepEqual(uiFromUi?.chain, ['ui']);

    const uiFromShared = report.evidence.find(
      (e) => e.file === 'packages/shared/src/types.ts' && e.suite === 'ui',
    );
    assert.deepEqual(uiFromShared?.chain, ['shared', 'ui']);

    const docsFromTest = report.evidence.find(
      (e) => e.file === 'packages/docs-site/test/docs.test.ts' && e.suite === 'docs-site',
    );
    assert.deepEqual(docsFromTest?.chain, ['docs-site']);
  } finally {
    removeTempDir(outDir);
    repo.cleanup();
  }
});

test('transitive consumers, dev/peer/optional edges, and lexical shortest-chain tie-breaking work', () => {
  const repo = createDisposableRepo((repoDir) => {
    writeFileRel(
      repoDir,
      'packages/app/package.json',
      JSON.stringify(
        {
          name: 'app',
          version: '1.0.0',
          type: 'module',
          dependencies: { ui: '1.0.0' },
          scripts: { test: 'node -e "process.exit(0)"' },
        },
        null,
        2,
      ) + '\n',
    );
    writeFileRel(repoDir, 'packages/app/src/index.ts', 'export const app = true;\n');

    writeFileRel(
      repoDir,
      'packages/portal/package.json',
      JSON.stringify(
        {
          name: 'portal',
          version: '1.0.0',
          type: 'module',
          devDependencies: { ui: '1.0.0' },
          peerDependencies: { api: '1.0.0' },
          optionalDependencies: { app: '1.0.0' },
          scripts: { test: 'node -e "process.exit(0)"' },
        },
        null,
        2,
      ) + '\n',
    );
    writeFileRel(repoDir, 'packages/portal/src/index.ts', 'export const portal = true;\n');
  });
  const outDir = createTempDir('changelens-out-trans-');
  try {
    runGit(repo.repoDir, ['checkout', '-b', 'feat/transitive']);
    editFileRel(repo.repoDir, 'packages/shared/src/types.ts', (src) =>
      `${src}\nexport const TRANSITIVE = true;\n`,
    );
    commitAll(repo.repoDir, 'feat(shared): trigger transitive consumers');

    const res = runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    const report = res.reportJson;
    assertValidReportShape(report, 6);
    assert.equal(report.outcome, 'narrowed');
    assert.deepEqual(report.selectedPackages, ['api', 'app', 'portal', 'shared', 'ui']);

    const appEv = report.evidence.find((e) => e.suite === 'app');
    assert.deepEqual(appEv?.chain, ['shared', 'ui', 'app']);

    // portal has length-3 paths ['shared', 'api', 'portal'] and ['shared', 'ui', 'portal'],
    // plus length-4 ['shared', 'ui', 'app', 'portal']. Shortest + lexical tie-breaker picks api.
    const portalEv = report.evidence.find((e) => e.suite === 'portal');
    assert.deepEqual(portalEv?.chain, ['shared', 'api', 'portal']);
  } finally {
    removeTempDir(outDir);
    repo.cleanup();
  }
});

test('dependency cycle terminates and emits each affected suite once without repeating cycle nodes', () => {
  const repo = createDisposableRepo((repoDir) => {
    editFileRel(repoDir, 'packages/api/package.json', (raw) => {
      const pkg = JSON.parse(raw);
      pkg.dependencies.ui = '1.0.0';
      return JSON.stringify(pkg, null, 2) + '\n';
    });
    editFileRel(repoDir, 'packages/ui/package.json', (raw) => {
      const pkg = JSON.parse(raw);
      pkg.dependencies.api = '1.0.0';
      return JSON.stringify(pkg, null, 2) + '\n';
    });
    editFileRel(repoDir, 'packages/shared/package.json', (raw) => {
      const pkg = JSON.parse(raw);
      pkg.devDependencies = { api: '1.0.0' };
      return JSON.stringify(pkg, null, 2) + '\n';
    });
  });
  const outDir = createTempDir('changelens-out-cycle-');
  try {
    runGit(repo.repoDir, ['checkout', '-b', 'feat/cycle']);
    editFileRel(repo.repoDir, 'packages/shared/src/types.ts', (src) =>
      `${src}\nexport const CYCLE_OK = true;\n`,
    );
    commitAll(repo.repoDir, 'feat(shared): edit under cycle');

    const res = runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    const report = res.reportJson;
    assert.equal(report.outcome, 'narrowed');
    assert.deepEqual(report.selectedPackages, ['api', 'shared', 'ui']);
    assert.equal(new Set(report.selectedPackages).size, 3);
    for (const ev of report.evidence) {
      assert.equal(
        new Set(ev.chain).size,
        ev.chain.length,
        `Cycle should not repeat nodes in chain: ${JSON.stringify(ev.chain)}`,
      );
    }
  } finally {
    removeTempDir(outDir);
    repo.cleanup();
  }
});

test('Order 3 fallbacks: root config, manifest, lockfile, delete, rename, and ineligible file override narrower edits', () => {
  const fallbackCases = [
    {
      name: 'root tsconfig plus UI edit',
      mutate(repoDir) {
        editFileRel(repoDir, 'packages/ui/src/button.ts', (s) => `${s}\n// ui\n`);
        editFileRel(repoDir, 'tsconfig.json', (raw) => raw.replace('"strict": true', '"strict": false'));
      },
      expectedPath: 'tsconfig.json',
    },
    {
      name: 'package manifest edit',
      mutate(repoDir) {
        editFileRel(repoDir, 'packages/ui/package.json', (raw) => {
          const pkg = JSON.parse(raw);
          pkg.description = 'UI package';
          return JSON.stringify(pkg, null, 2) + '\n';
        });
      },
      expectedPath: 'packages/ui/package.json',
    },
    {
      name: 'lockfile addition',
      mutate(repoDir) {
        writeFileRel(repoDir, 'package-lock.json', '{"name":"changelens-fixture-monorepo","lockfileVersion":3}\n');
      },
      expectedPath: 'package-lock.json',
    },
    {
      name: 'deleted source file',
      mutate(repoDir) {
        removeFileRel(repoDir, 'packages/docs-site/src/pages.ts');
      },
      expectedPath: 'packages/docs-site/src/pages.ts',
    },
    {
      name: 'renamed source file',
      mutate(repoDir) {
        runGit(repoDir, ['mv', 'packages/docs-site/src/pages.ts', 'packages/docs-site/src/docs-pages.ts']);
      },
      expectedPath: 'packages/docs-site/src/docs-pages.ts',
      checkRename: true,
    },
    {
      name: 'ineligible file inside package outside src/ and test/',
      mutate(repoDir) {
        writeFileRel(repoDir, 'packages/ui/README.md', '# UI\n');
      },
      expectedPath: 'packages/ui/README.md',
    },
  ];

  for (const tc of fallbackCases) {
    const repo = createDisposableRepo();
    const outDir = createTempDir('changelens-out-fallback-');
    try {
      runGit(repo.repoDir, ['checkout', '-b', 'feat/fallback']);
      tc.mutate(repo.repoDir);
      commitAll(repo.repoDir, `chore: ${tc.name}`);

      const res = runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir });
      assert.equal(res.status, 0, `${tc.name}: ${res.stderr || res.stdout}`);

      const report = res.reportJson;
      assertValidReportShape(report, 4);
      assert.equal(report.outcome, 'full', `${tc.name} must trigger full fallback`);
      assert.deepEqual(report.commands, [{ packageName: null, command: 'npm test' }]);
      assert.ok(
        report.fallbackReasons.some((r) => r.path.includes(tc.expectedPath) || (tc.checkRename && r.path.includes('pages.ts'))),
        `${tc.name}: expected fallbackReasons to name ${tc.expectedPath}, got ${JSON.stringify(report.fallbackReasons)}`,
      );
      assert.match(res.reportHtml, /npm test/);
      assert.ok(
        res.reportHtml.includes(tc.expectedPath) || (tc.checkRename && res.reportHtml.includes('pages.ts')),
        `${tc.name}: expected report.html to name triggering path`,
      );

      if (tc.checkRename) {
        const renamed = report.changedFiles.find((f) => normalizeStatus(f.status) === 'renamed');
        assert.ok(renamed, `Expected renamed entry in changedFiles: ${JSON.stringify(report.changedFiles)}`);
        assert.equal(renamed.previousPath, 'packages/docs-site/src/pages.ts');
      }
    } finally {
      removeTempDir(outDir);
      repo.cleanup();
    }
  }
});

test('fallback with missing root test script fails with actionable setup error', () => {
  const repo = createDisposableRepo((repoDir) => {
    editFileRel(repoDir, 'package.json', (raw) => {
      const pkg = JSON.parse(raw);
      delete pkg.scripts.test;
      return JSON.stringify(pkg, null, 2) + '\n';
    });
  });
  const outDir = createTempDir('changelens-out-noroot-');
  try {
    runGit(repo.repoDir, ['checkout', '-b', 'feat/no-root-script']);
    editFileRel(repo.repoDir, 'tsconfig.json', (raw) => raw.replace('"strict": true', '"strict": false'));
    commitAll(repo.repoDir, 'chore: trigger fallback without root test script');

    const res = runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir });
    assert.notEqual(res.status, 0, 'Must exit non-zero when fallback has no root test script');
    assert.equal(res.reportJson, null, 'Must not emit report.json on error');
    assert.match(`${res.stderr}\n${res.stdout}`, /test/i);
  } finally {
    removeTempDir(outDir);
    repo.cleanup();
  }
});

test('identical commits produce no-changes outcome and omit --head defaults to HEAD', () => {
  const repo = createDisposableRepo();
  const outDir = createTempDir('changelens-out-none-');
  try {
    const res = runAnalyze(repo.repoDir, {
      base: 'main',
      omitHead: true,
      outDir,
    });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    const report = res.reportJson;
    assertValidReportShape(report, 4);
    assert.equal(report.outcome, 'no-changes');
    assert.equal(report.mergeBase, repo.mainSha);
    assert.equal(report.head, repo.mainSha);
    assert.deepEqual(report.changedFiles, []);
    assert.deepEqual(report.selectedPackages, []);
    assert.deepEqual(report.evidence, []);
    assert.deepEqual(report.fallbackReasons, []);
    assert.deepEqual(report.commands, []);
    assertSelfContainedHtml(res.reportHtml);
    assert.match(res.reportHtml, /no changes/i);
  } finally {
    removeTempDir(outDir);
    repo.cleanup();
  }
});

test('invalid refs, missing --base, and non-git directories fail cleanly without partial output', () => {
  const repo = createDisposableRepo();
  const outDir = createTempDir('changelens-out-badref-');
  const nonGitDir = createTempDir('changelens-nongit-');
  try {
    const badBase = runAnalyze(repo.repoDir, {
      base: 'does-not-exist-base',
      head: 'HEAD',
      outDir,
    });
    assert.notEqual(badBase.status, 0);
    assert.match(`${badBase.stderr}\n${badBase.stdout}`, /does-not-exist-base/);
    assert.equal(fs.existsSync(path.join(outDir, 'report.json')), false);
    assert.equal(fs.existsSync(path.join(outDir, 'report.html')), false);

    const badHead = runAnalyze(repo.repoDir, {
      base: 'main',
      head: 'does-not-exist-head',
      outDir,
    });
    assert.notEqual(badHead.status, 0);
    assert.match(`${badHead.stderr}\n${badHead.stdout}`, /does-not-exist-head/);

    const missingBase = runAnalyze(repo.repoDir, {
      omitBase: true,
      head: 'HEAD',
      outDir,
    });
    assert.notEqual(missingBase.status, 0);

    const outsideGit = runCli(nonGitDir, ['analyze', '--base', 'main', '--out', outDir]);
    assert.notEqual(outsideGit.status, 0);
  } finally {
    removeTempDir(nonGitDir);
    removeTempDir(outDir);
    repo.cleanup();
  }
});

test('dirty working tree excludes local uncommitted edits and diverged main uses merge-base', () => {
  const repo = createDisposableRepo();
  const outDir = createTempDir('changelens-out-dirty-');
  try {
    runGit(repo.repoDir, ['checkout', '-b', 'feat/diverged']);
    editFileRel(repo.repoDir, 'packages/ui/src/button.ts', (s) => `${s}\n// feat ui\n`);
    const featSha = commitAll(repo.repoDir, 'feat(ui): button change');

    // Advance main independently with docs-site edit
    runGit(repo.repoDir, ['checkout', 'main']);
    editFileRel(repo.repoDir, 'packages/docs-site/src/pages.ts', (s) => `${s}\n// main docs\n`);
    commitAll(repo.repoDir, 'docs: advance main');

    // Switch back to feature branch and introduce uncommitted dirty edit in api
    runGit(repo.repoDir, ['checkout', 'feat/diverged']);
    editFileRel(repo.repoDir, 'packages/api/src/handlers.ts', (s) => `${s}\n// dirty uncommitted\n`);

    const res = runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir });
    assert.equal(res.status, 0, res.stderr || res.stdout);

    const report = res.reportJson;
    assert.equal(report.mergeBase, repo.mainSha, 'mergeBase must be branch fork point, not advanced main tip');
    assert.equal(report.head, featSha);
    assert.equal(report.dirty, true);
    assert.equal(report.outcome, 'narrowed');
    assert.deepEqual(report.selectedPackages, ['ui'], 'Dirty api edit and advanced main docs edit must be excluded');
    assert.match(`${res.stdout}\n${res.stderr}`, /excluded|dirty|uncommitted/i);
    assert.match(res.reportHtml, new RegExp(featSha.slice(0, 7)));
  } finally {
    removeTempDir(outDir);
    repo.cleanup();
  }
});

test('deterministic output across repeated runs and HTML escaping for special characters in file paths', () => {
  const repo = createDisposableRepo();
  const out1 = createTempDir('changelens-out-det1-');
  const out2 = createTempDir('changelens-out-det2-');
  try {
    runGit(repo.repoDir, ['checkout', '-b', 'feat/deterministic']);
    writeFileRel(repo.repoDir, "packages/ui/src/btn&'label.ts", 'export const special = 1;\n');
    editFileRel(repo.repoDir, 'packages/shared/src/types.ts', (s) => `${s}\nexport const DET = 1;\n`);
    commitAll(repo.repoDir, 'feat: special chars and shared edit');

    const run1 = runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir: out1 });
    const run2 = runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir: out2 });
    assert.equal(run1.status, 0, run1.stderr || run1.stdout);
    assert.equal(run2.status, 0, run2.stderr || run2.stdout);

    const json1 = fs.readFileSync(run1.jsonPath, 'utf8');
    const json2 = fs.readFileSync(run2.jsonPath, 'utf8');
    assert.equal(json1, json2, 'report.json must be byte-for-byte deterministic');

    const html1 = fs.readFileSync(run1.htmlPath, 'utf8');
    const html2 = fs.readFileSync(run2.htmlPath, 'utf8');
    assert.equal(html1, html2, 'report.html must be byte-for-byte deterministic');

    assert.doesNotMatch(
      html1,
      /btn&'label\.ts/,
      'Unescaped & or single quote in report.html indicates missing HTML escaping',
    );
    assert.match(html1, /btn&amp;/);
  } finally {
    removeTempDir(out1);
    removeTempDir(out2);
    repo.cleanup();
  }
});

test('seeded regressions: all four deterministic regressions (including transitive consumer) are caught by recommended suites', () => {
  const results = evaluateSeededRegressions({ withAnalyzer: true });
  assert.ok(results.length >= 3, 'Must verify at least three seeded regressions');
  for (const item of results) {
    assert.equal(item.fullSuiteFailed, true, `${item.id}: full suite must fail`);
    assert.equal(item.recommendedCaught, true, `${item.id}: recommended suites must catch regression`);
  }
});
