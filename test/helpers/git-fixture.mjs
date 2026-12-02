import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const REPO_ROOT = path.resolve(__dirname, '..', '..');
export const FIXTURE_DIR = path.join(REPO_ROOT, 'fixtures', 'monorepo');
export const CLI_PATH = path.join(REPO_ROOT, 'bin', 'changelens.mjs');

const GIT_ENV_OVERRIDES = {
  GIT_AUTHOR_NAME: 'ChangeLens Test',
  GIT_AUTHOR_EMAIL: 'test@changelens.local',
  GIT_COMMITTER_NAME: 'ChangeLens Test',
  GIT_COMMITTER_EMAIL: 'test@changelens.local',
  GIT_TERMINAL_PROMPT: '0',
};

export function cleanChildEnv(baseEnv = process.env, extra = {}) {
  const env = { ...baseEnv, ...extra };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_TEST_WORKER_ID;
  return env;
}

export function runProcess(command, args, options = {}) {
  const {
    cwd = REPO_ROOT,
    env = cleanChildEnv(),
    shell = false,
  } = options;

  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    shell,
    windowsHide: true,
  });

  if (result.error) {
    throw result.error;
  }

  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

export function runGit(repoDir, args) {
  const fullArgs = [
    '-c', 'user.name=ChangeLens Test',
    '-c', 'user.email=test@changelens.local',
    '-c', 'init.defaultBranch=main',
    '-c', 'core.autocrlf=false',
    ...args,
  ];

  const res = runProcess('git', fullArgs, {
    cwd: repoDir,
    env: { ...process.env, ...GIT_ENV_OVERRIDES },
    shell: false,
  });

  if (res.status !== 0) {
    throw new Error(
      `git ${args.join(' ')} failed (${res.status}):\n${res.stderr || res.stdout}`,
    );
  }
  return res;
}

export function runNpm(repoDir, args) {
  const env = cleanChildEnv();
  if (process.platform === 'win32') {
    const comspec = process.env.ComSpec || 'cmd.exe';
    return runProcess(comspec, ['/d', '/s', '/c', 'npm', ...args], {
      cwd: repoDir,
      env,
      shell: false,
    });
  }
  return runProcess('npm', args, {
    cwd: repoDir,
    env,
    shell: false,
  });
}

function copyFixtureTree(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'impact' || entry.name === '.git') {
      continue;
    }
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyFixtureTree(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function writeFileRel(repoDir, relPath, content) {
  const absPath = path.join(repoDir, ...relPath.split('/'));
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, content, 'utf8');
}

export function readFileRel(repoDir, relPath) {
  const absPath = path.join(repoDir, ...relPath.split('/'));
  return fs.readFileSync(absPath, 'utf8');
}

export function editFileRel(repoDir, relPath, transform) {
  const prev = readFileRel(repoDir, relPath);
  const next = transform(prev);
  assert.notEqual(next, prev, `Expected editFileRel to change ${relPath}`);
  writeFileRel(repoDir, relPath, next);
}

export function removeFileRel(repoDir, relPath) {
  const absPath = path.join(repoDir, ...relPath.split('/'));
  fs.unlinkSync(absPath);
}

export function commitAll(repoDir, message) {
  runGit(repoDir, ['add', '-A']);
  runGit(repoDir, ['commit', '-m', message]);
  return runGit(repoDir, ['rev-parse', 'HEAD']).stdout.trim();
}

export function createTempDir(prefix = 'changelens-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function removeTempDir(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
}

/**
 * Builds a disposable local Git repository copied from fixtures/monorepo
 * without touching the project checkout or requiring global Git config.
 */
export function createDisposableRepo(mutateMain = null) {
  const tmpDir = createTempDir('changelens-repo-');
  const repoDir = path.join(tmpDir, 'repo');
  copyFixtureTree(FIXTURE_DIR, repoDir);

  runGit(repoDir, ['init', '-b', 'main']);
  let mainSha = commitAll(repoDir, 'chore: initial monorepo fixture');

  if (mutateMain) {
    mutateMain(repoDir);
    const status = runGit(repoDir, ['status', '--porcelain']).stdout.trim();
    if (status.length > 0) {
      mainSha = commitAll(repoDir, 'chore: extend fixture on main');
    }
  }

  return {
    tmpDir,
    repoDir,
    mainSha,
    cleanup() {
      removeTempDir(tmpDir);
    },
  };
}

export function runCli(repoDir, args) {
  if (!fs.existsSync(CLI_PATH)) {
    throw new Error(
      `Missing ChangeLens CLI at ${CLI_PATH}. Run the checks from a complete source checkout.`,
    );
  }
  return runProcess(process.execPath, [CLI_PATH, ...args], {
    cwd: repoDir,
    env: cleanChildEnv(),
    shell: false,
  });
}

export function runAnalyze(repoDir, options = {}) {
  const {
    base = 'main',
    head = 'HEAD',
    outDir = path.join(repoDir, 'impact'),
    omitBase = false,
    omitHead = false,
  } = options;

  const args = ['analyze'];
  if (!omitBase && base !== null) {
    args.push('--base', base);
  }
  if (!omitHead && head !== null) {
    args.push('--head', head);
  }
  if (outDir !== null) {
    args.push('--out', outDir);
  }

  const res = runCli(repoDir, args);
  const jsonPath = outDir ? path.join(outDir, 'report.json') : null;
  const htmlPath = outDir ? path.join(outDir, 'report.html') : null;

  let reportJson = null;
  if (jsonPath && fs.existsSync(jsonPath)) {
    reportJson = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  }

  let reportHtml = null;
  if (htmlPath && fs.existsSync(htmlPath)) {
    reportHtml = fs.readFileSync(htmlPath, 'utf8');
  }

  return {
    ...res,
    outDir,
    jsonPath,
    htmlPath,
    reportJson,
    reportHtml,
  };
}

export function normalizeStatus(status) {
  const value = String(status).toUpperCase();
  if (value === 'M' || value === 'MODIFIED') return 'modified';
  if (value === 'A' || value === 'ADDED') return 'added';
  if (value === 'D' || value === 'DELETED') return 'deleted';
  if (value.startsWith('R') || value === 'RENAMED') return 'renamed';
  return String(status).toLowerCase();
}

export function listPackageNames(repoDir) {
  const packagesDir = path.join(repoDir, 'packages');
  return fs
    .readdirSync(packagesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const pkgJson = JSON.parse(
        fs.readFileSync(path.join(packagesDir, d.name, 'package.json'), 'utf8'),
      );
      return pkgJson.name;
    })
    .sort();
}

export function measureMs(fn) {
  const start = process.hrtime.bigint();
  const value = fn();
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  return { value, elapsedMs };
}
