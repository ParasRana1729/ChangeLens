import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CLI_PATH,
  commitAll,
  createDisposableRepo,
  createTempDir,
  editFileRel,
  listPackageNames,
  measureMs,
  removeTempDir,
  runAnalyze,
  runGit,
  runNpm,
} from './helpers/git-fixture.mjs';
import { evaluateSeededRegressions } from './helpers/regressions.mjs';

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(values) {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

function roundMs(ms) {
  return Math.round(ms * 100) / 100;
}

function collectRepoSize(repoDir) {
  const trackedRaw = runGit(repoDir, ['ls-files']).stdout.trim();
  const trackedFiles = trackedRaw ? trackedRaw.split(/\r?\n/) : [];
  let totalBytes = 0;
  let totalLines = 0;
  let tsFiles = 0;

  for (const relPath of trackedFiles) {
    const absPath = path.join(repoDir, ...relPath.split('/'));
    const content = fs.readFileSync(absPath, 'utf8');
    totalBytes += Buffer.byteLength(content, 'utf8');
    totalLines += content.split(/\r?\n/).length;
    if (relPath.endsWith('.ts')) {
      tsFiles += 1;
    }
  }

  return {
    packageCount: listPackageNames(repoDir).length,
    trackedFileCount: trackedFiles.length,
    tsFileCount: tsFiles,
    totalBytes,
    totalLines,
  };
}

function collectMachineInfo() {
  const cpus = os.cpus();
  return {
    platform: process.platform,
    release: os.release(),
    arch: process.arch,
    nodeVersion: process.version,
    cpuModel: cpus[0]?.model?.trim() ?? 'unknown',
    cpuCores: cpus.length,
    totalMemoryGiB: Math.round((os.totalmem() / (1024 ** 3)) * 100) / 100,
  };
}

export function runUiBenchmark(runsCount = 5) {
  const repo = createDisposableRepo();
  try {
    runGit(repo.repoDir, ['checkout', '-b', 'bench/ui-only']);
    editFileRel(repo.repoDir, 'packages/ui/src/button.ts', (src) =>
      `${src}\nexport const BENCHMARK_BUTTON_VARIANT = 'default';\n`,
    );
    const headSha = commitAll(repo.repoDir, 'feat(ui): benchmark UI-only edit');

    const repoSize = collectRepoSize(repo.repoDir);
    const machine = collectMachineInfo();
    const runs = [];

    for (let i = 1; i <= runsCount; i += 1) {
      const outDir = createTempDir(`changelens-bench-run${i}-`);
      try {
        const analyzed = measureMs(() =>
          runAnalyze(repo.repoDir, { base: 'main', head: 'HEAD', outDir }),
        );
        assert.equal(
          analyzed.value.status,
          0,
          `Analyzer failed on benchmark run ${i}: ${analyzed.value.stderr || analyzed.value.stdout}`,
        );

        const report = analyzed.value.reportJson;
        assert.equal(report.outcome, 'narrowed');
        assert.equal(report.totalSuiteCount, 4);
        assert.deepEqual(
          report.selectedPackages,
          ['ui'],
          'UI-only fixture must select 1 of 4 suites (ui)',
        );

        const selected = measureMs(() => {
          for (const cmd of report.commands) {
            assert.equal(cmd.packageName, 'ui');
            const res = runNpm(repo.repoDir, ['test', '--workspace', cmd.packageName]);
            assert.equal(res.status, 0, `Selected suite failed on run ${i}`);
          }
        });

        const full = measureMs(() => {
          const res = runNpm(repo.repoDir, ['test']);
          assert.equal(res.status, 0, `Full suite failed on run ${i}`);
        });

        runs.push({
          run: i,
          analyzerMs: roundMs(analyzed.elapsedMs),
          selectedMs: roundMs(selected.elapsedMs),
          selectedPlusAnalyzerMs: roundMs(selected.elapsedMs + analyzed.elapsedMs),
          fullMs: roundMs(full.elapsedMs),
        });
      } finally {
        removeTempDir(outDir);
      }
    }

    const analyzerList = runs.map((r) => r.analyzerMs);
    const selectedList = runs.map((r) => r.selectedMs);
    const combinedList = runs.map((r) => r.selectedPlusAnalyzerMs);
    const fullList = runs.map((r) => r.fullMs);

    const medianAnalyzerMs = roundMs(median(analyzerList));
    const medianSelectedMs = roundMs(median(selectedList));
    const medianSelectedPlusAnalyzerMs = roundMs(median(combinedList));
    const medianFullMs = roundMs(median(fullList));

    return {
      fixture: 'fixtures/monorepo (UI-only edit)',
      headSha,
      selectedSuiteCount: 1,
      totalSuiteCount: 4,
      runsCount,
      machine,
      repositorySize: repoSize,
      runs,
      summary: {
        medianAnalyzerMs,
        medianSelectedMs,
        medianSelectedPlusAnalyzerMs,
        medianFullMs,
        meanAnalyzerMs: roundMs(mean(analyzerList)),
        meanSelectedMs: roundMs(mean(selectedList)),
        meanSelectedPlusAnalyzerMs: roundMs(mean(combinedList)),
        meanFullMs: roundMs(mean(fullList)),
        medianSuiteOnlySavingsMs: roundMs(medianFullMs - medianSelectedMs),
        medianNetSavingsWithAnalyzerMs: roundMs(medianFullMs - medianSelectedPlusAnalyzerMs),
      },
    };
  } finally {
    repo.cleanup();
  }
}

export function runEvaluation() {
  if (!fs.existsSync(CLI_PATH)) {
    throw new Error(
      `Missing ChangeLens CLI at ${CLI_PATH}. Run the checks from a complete source checkout.`,
    );
  }

  const seededRegressions = evaluateSeededRegressions({ withAnalyzer: true });
  const benchmark = runUiBenchmark(5);

  return {
    evaluatedAt: new Date().toISOString(),
    seededRegressions: {
      count: seededRegressions.length,
      allCaught: seededRegressions.every((r) => r.fullSuiteFailed && r.recommendedCaught),
      cases: seededRegressions,
    },
    benchmark,
  };
}

function formatTextReport(result) {
  const { seededRegressions, benchmark } = result;
  const lines = [];
  lines.push('ChangeLens Evaluation Report');
  lines.push('============================');
  lines.push('');
  lines.push(`Seeded Regressions Tested: ${seededRegressions.count} (all caught: ${seededRegressions.allCaught})`);
  for (const c of seededRegressions.cases) {
    lines.push(
      `  - ${c.id}: failing=${JSON.stringify(c.failingPackages)} selected=${JSON.stringify(c.selectedPackages)} caught=${c.recommendedCaught}`,
    );
  }
  lines.push('');
  lines.push('Machine & Repository Size');
  lines.push(`  OS: ${benchmark.machine.platform} ${benchmark.machine.release} (${benchmark.machine.arch}), Node ${benchmark.machine.nodeVersion}`);
  lines.push(`  CPU: ${benchmark.machine.cpuModel} (${benchmark.machine.cpuCores} cores), RAM: ${benchmark.machine.totalMemoryGiB} GiB`);
  lines.push(
    `  Repo: ${benchmark.repositorySize.packageCount} packages, ${benchmark.repositorySize.trackedFileCount} tracked files (${benchmark.repositorySize.tsFileCount} .ts), ${benchmark.repositorySize.totalLines} lines (${benchmark.repositorySize.totalBytes} bytes)`,
  );
  lines.push('');
  lines.push(`UI-Only Paired Benchmark (${benchmark.runsCount} runs, ${benchmark.selectedSuiteCount} of ${benchmark.totalSuiteCount} suites selected)`);
  for (const r of benchmark.runs) {
    lines.push(
      `  Run ${r.run}: analyzer=${r.analyzerMs}ms | selected=${r.selectedMs}ms | selected+analyzer=${r.selectedPlusAnalyzerMs}ms | full=${r.fullMs}ms`,
    );
  }
  lines.push('');
  lines.push('Summary Medians');
  lines.push(`  Standalone analyzer overhead (median): ${benchmark.summary.medianAnalyzerMs}ms`);
  lines.push(`  Selected suite only (median):          ${benchmark.summary.medianSelectedMs}ms`);
  lines.push(`  Selected + analyzer (median):          ${benchmark.summary.medianSelectedPlusAnalyzerMs}ms`);
  lines.push(`  Full suite (median):                   ${benchmark.summary.medianFullMs}ms`);
  lines.push(`  Suite-only delta (full - selected):    ${benchmark.summary.medianSuiteOnlySavingsMs}ms`);
  lines.push(`  Net delta (full - (selected+analyzer)): ${benchmark.summary.medianNetSavingsWithAnalyzerMs}ms`);
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const outIdx = args.indexOf('--out');
  const outFile = outIdx >= 0 ? args[outIdx + 1] : null;

  const result = runEvaluation();
  if (outFile) {
    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(path.resolve(outFile), JSON.stringify(result, null, 2) + '\n', 'utf8');
  }

  if (asJson) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    process.stdout.write(formatTextReport(result) + '\n');
  }
}
