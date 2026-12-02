import assert from 'node:assert/strict';
import path from 'node:path';
import {
  commitAll,
  createDisposableRepo,
  createTempDir,
  editFileRel,
  listPackageNames,
  removeTempDir,
  runAnalyze,
  runGit,
  runNpm,
  writeFileRel,
} from './git-fixture.mjs';

export const SEEDED_REGRESSIONS = [
  {
    id: 'direct-ui-button',
    description: 'Direct edit in packages/ui/src/button.ts breaks disabled aria attribute',
    expectedSelected: ['ui'],
    expectedFailingPackages: ['ui'],
    setupMain: null,
    applyRegression(repoDir) {
      editFileRel(repoDir, 'packages/ui/src/button.ts', (src) =>
        src.replace(
          "const disabledAttr = props.disabled ? ' disabled aria-disabled=\"true\"' : '';",
          "const disabledAttr = props.disabled ? ' disabled' : '';",
        ),
      );
    },
  },
  {
    id: 'shared-plural-format',
    description: 'Edit in packages/shared/src/types.ts breaks plural formatting across shared, api, and ui',
    expectedSelected: ['api', 'shared', 'ui'],
    expectedFailingPackages: ['api', 'shared', 'ui'],
    setupMain: null,
    applyRegression(repoDir) {
      editFileRel(repoDir, 'packages/shared/src/types.ts', (src) =>
        src.replace(
          "const noun = suiteCount === 1 ? 'suite' : 'suites';",
          "const noun = 'suite';",
        ),
      );
    },
  },
  {
    id: 'shared-consumer-only-badge',
    description: 'Edit in packages/shared/src/types.ts leaves shared tests green while breaking api consumer tests',
    expectedSelected: ['api', 'shared', 'ui'],
    expectedFailingPackages: ['api'],
    setupMain: null,
    applyRegression(repoDir) {
      editFileRel(repoDir, 'packages/shared/src/types.ts', (src) =>
        src.replace(
          "export const CONSUMER_BADGE_PREFIX = 'suite';",
          "export const CONSUMER_BADGE_PREFIX = 'pkg';",
        ),
      );
    },
  },
  {
    id: 'transitive-shared-ui-app',
    description: 'Edit in packages/shared/src/types.ts propagates through ui and breaks transitive consumer app only',
    expectedSelected: ['api', 'app', 'shared', 'ui'],
    expectedFailingPackages: ['app'],
    expectedEvidenceChain: {
      file: 'packages/shared/src/types.ts',
      suite: 'app',
      chain: ['shared', 'ui', 'app'],
    },
    setupMain(repoDir) {
      editFileRel(repoDir, 'packages/shared/src/types.ts', (src) =>
        `${src}\nexport function formatChainDelimiter(): string {\n  return ' -> ';\n}\n`,
      );
      editFileRel(repoDir, 'packages/shared/src/index.ts', (src) =>
        src.replace(
          '  outcomeTone,\n} from \'./types.ts\';',
          '  outcomeTone,\n  formatChainDelimiter,\n} from \'./types.ts\';',
        ),
      );
      editFileRel(repoDir, 'packages/ui/src/index.ts', (src) =>
        `${src}\nimport { formatChainDelimiter } from '../../shared/src/types.ts';\nexport function renderBreadcrumbs(items: string[]): string {\n  return items.join(formatChainDelimiter());\n}\n`,
      );
      writeFileRel(
        repoDir,
        'packages/app/package.json',
        JSON.stringify(
          {
            name: 'app',
            version: '1.0.0',
            type: 'module',
            dependencies: {
              ui: '1.0.0',
            },
            scripts: {
              test: 'node --experimental-strip-types --test test/app.test.ts',
            },
          },
          null,
          2,
        ) + '\n',
      );
      writeFileRel(
        repoDir,
        'packages/app/src/main.ts',
        [
          "import { renderBreadcrumbs } from '../../ui/src/index.ts';",
          '',
          'export function formatTrace(chain: string[]): string {',
          '  return renderBreadcrumbs(chain);',
          '}',
          '',
        ].join('\n'),
      );
      writeFileRel(
        repoDir,
        'packages/app/test/app.test.ts',
        [
          "import test from 'node:test';",
          "import assert from 'node:assert/strict';",
          "import { formatTrace } from '../src/main.ts';",
          '',
          "test('formatTrace joins transitive chain with arrow delimiter', () => {",
          "  assert.equal(formatTrace(['shared', 'ui', 'app']), 'shared -> ui -> app');",
          '});',
          '',
        ].join('\n'),
      );
    },
    applyRegression(repoDir) {
      editFileRel(repoDir, 'packages/shared/src/types.ts', (src) =>
        src.replace("return ' -> ';", "return ' / ';"),
      );
    },
  },
];

/**
 * Verifies every seeded regression at base (green) and head (red),
 * running the analyzer, the full suite, and the recommended suites.
 */
export function evaluateSeededRegressions(options = {}) {
  const { withAnalyzer = true } = options;
  const results = [];

  for (const scenario of SEEDED_REGRESSIONS) {
    const repo = createDisposableRepo(scenario.setupMain);
    const outDir = createTempDir(`changelens-seed-${scenario.id}-`);

    try {
      const baseFull = runNpm(repo.repoDir, ['test']);
      assert.equal(
        baseFull.status,
        0,
        `Base main should pass for ${scenario.id}, got:\n${baseFull.stdout}\n${baseFull.stderr}`,
      );

      runGit(repo.repoDir, ['checkout', '-b', `seed/${scenario.id}`]);
      scenario.applyRegression(repo.repoDir);
      const headSha = commitAll(repo.repoDir, `test: seed regression ${scenario.id}`);

      const allPackages = listPackageNames(repo.repoDir);
      const packageFailures = [];
      for (const pkgName of allPackages) {
        const wsRes = runNpm(repo.repoDir, ['test', '--workspace', pkgName]);
        if (wsRes.status !== 0) {
          packageFailures.push(pkgName);
        }
      }

      assert.deepEqual(
        packageFailures.sort(),
        [...scenario.expectedFailingPackages].sort(),
        `Unexpected failing packages for ${scenario.id}`,
      );

      const fullRun = runNpm(repo.repoDir, ['test']);
      assert.notEqual(
        fullRun.status,
        0,
        `Full suite must fail for seeded regression ${scenario.id}`,
      );

      let analysis = null;
      let recommendedCaught = null;

      if (withAnalyzer) {
        const analyzed = runAnalyze(repo.repoDir, {
          base: 'main',
          head: 'HEAD',
          outDir,
        });
        assert.equal(
          analyzed.status,
          0,
          `Analyzer failed for ${scenario.id}: ${analyzed.stderr || analyzed.stdout}`,
        );
        analysis = analyzed.reportJson;
        assert.ok(analysis, `Missing report.json for ${scenario.id}`);
        assert.equal(analysis.outcome, 'narrowed');
        assert.deepEqual(
          analysis.selectedPackages,
          scenario.expectedSelected,
          `Selected packages mismatch for ${scenario.id}`,
        );

        if (scenario.expectedEvidenceChain) {
          const match = analysis.evidence.find(
            (e) =>
              e.file === scenario.expectedEvidenceChain.file &&
              e.suite === scenario.expectedEvidenceChain.suite,
          );
          assert.ok(match, `Missing transitive evidence for ${scenario.id}`);
          assert.deepEqual(match.chain, scenario.expectedEvidenceChain.chain);
        }

        // Every full-suite failing package must be in selectedPackages
        for (const failingPkg of packageFailures) {
          assert.ok(
            analysis.selectedPackages.includes(failingPkg),
            `Missed full-suite failure in ${failingPkg} for ${scenario.id}`,
          );
        }

        // Run the recommended suites at the same HEAD and ensure at least one fails
        const recommendedOutcomes = [];
        for (const pkgName of analysis.selectedPackages) {
          const res = runNpm(repo.repoDir, ['test', '--workspace', pkgName]);
          recommendedOutcomes.push({ pkgName, exitCode: res.status });
        }
        recommendedCaught = recommendedOutcomes.some((r) => r.exitCode !== 0);
        assert.equal(
          recommendedCaught,
          true,
          `Recommended suites did not catch failure for ${scenario.id}`,
        );
      }

      results.push({
        id: scenario.id,
        description: scenario.description,
        headSha,
        failingPackages: packageFailures.sort(),
        selectedPackages: analysis ? analysis.selectedPackages : null,
        fullSuiteFailed: fullRun.status !== 0,
        recommendedCaught,
      });
    } finally {
      removeTempDir(outDir);
      repo.cleanup();
    }
  }

  return results;
}
