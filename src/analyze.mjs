import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';

const SCHEMA_VERSION = 1;
const REGULAR_FILE_MODES = new Set(['100644', '100755']);
const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];
const OID_PATTERN = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const UNSCOPED_PACKAGE_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
const SCOPED_PACKAGE_NAME_PATTERN = /^@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;

const MANIFEST_BASENAMES = new Set([
  'package.json',
  'npm-shrinkwrap.json',
  '.npmrc',
  '.nvmrc',
  '.node-version',
  'jsr.json',
  'jsr.jsonc',
]);

const LOCKFILE_BASENAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lock',
  'bun.lockb',
  'deno.lock',
]);

const CONFIG_BASENAME_PATTERNS = [
  /^tsconfig(?:\..+)?\.json$/i,
  /^jsconfig(?:\..+)?\.json$/i,
  /^vitest\.(?:config|workspace)\.[^/]+$/i,
  /^jest\.config\.[^/]+$/i,
  /^playwright\.config\.[^/]+$/i,
  /^cypress\.config\.[^/]+$/i,
  /^ava\.config\.[^/]+$/i,
  /^mocha\.config\.[^/]+$/i,
  /^\.mocharc(?:\.[^/]+)?$/i,
  /^karma\.conf\.[^/]+$/i,
  /^uvu\.config\.[^/]+$/i,
  /^web-test-runner\.config\.[^/]+$/i,
  /^test\.config\.[^/]+$/i,
  /^tests\.config\.[^/]+$/i,
  /^vite\.config\.[^/]+$/i,
  /^webpack\.config\.[^/]+$/i,
  /^rollup\.config\.[^/]+$/i,
  /^rolldown\.config\.[^/]+$/i,
  /^esbuild\.config\.[^/]+$/i,
  /^tsup\.config\.[^/]+$/i,
  /^tsdown\.config\.[^/]+$/i,
  /^build\.config\.[^/]+$/i,
  /^unbuild\.config\.[^/]+$/i,
  /^rspack\.config\.[^/]+$/i,
  /^parcel\.config\.[^/]+$/i,
  /^\.parcelrc$/i,
  /^swc\.config\.[^/]+$/i,
  /^\.swcrc$/i,
  /^babel\.config\.[^/]+$/i,
  /^\.babelrc(?:\.[^/]+)?$/i,
  /^postcss\.config\.[^/]+$/i,
  /^tailwind\.config\.[^/]+$/i,
  /^next\.config\.[^/]+$/i,
  /^nuxt\.config\.[^/]+$/i,
  /^astro\.config\.[^/]+$/i,
  /^svelte\.config\.[^/]+$/i,
  /^eslint\.config\.[^/]+$/i,
  /^\.eslintrc(?:\.[^/]+)?$/i,
  /^prettier\.config\.[^/]+$/i,
  /^\.prettierrc(?:\.[^/]+)?$/i,
  /^biome\.jsonc?$/i,
  /^turbo\.json$/i,
  /^nx\.json$/i,
  /^lerna\.json$/i,
  /^pnpm-workspace\.yaml$/i,
];

const utf8FatalDecoder = new TextDecoder('utf-8', { fatal: true });
const gitPathDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function compareLexical(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isSafeNpmPackageName(name) {
  if (typeof name !== 'string' || name.length === 0 || name.length > 214) {
    return false;
  }
  if (name === 'node_modules' || name === 'favicon.ico' || name.includes('..')) {
    return false;
  }
  return UNSCOPED_PACKAGE_NAME_PATTERN.test(name) || SCOPED_PACKAGE_NAME_PATTERN.test(name);
}

function normalizeWorkspaceGlob(entry) {
  if (typeof entry !== 'string') return '';
  let normalized = entry.trim().replaceAll('\\', '/');
  if (normalized.startsWith('./')) {
    normalized = normalized.slice(2);
  }
  if (normalized.endsWith('/') && normalized.length > 1) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

function validateGitRef(ref, label) {
  if (typeof ref !== 'string' || ref.length === 0) {
    throw new Error(
      label === 'base'
        ? 'Missing required "base" Git ref. Pass a base branch, tag, or commit ID (for example, base: "main").'
        : 'Invalid "head" Git ref. Pass a valid branch, tag, or commit ID, or omit to default to "HEAD".',
    );
  }
  if (ref.startsWith('-')) {
    throw new Error(
      `Invalid ${label} Git ref "${ref}": refs cannot start with "-". Provide a valid branch, tag, or commit ID.`,
    );
  }
  if (/\s/.test(ref) || /[\x00-\x1f\x7f]/.test(ref)) {
    throw new Error(
      `Invalid ${label} Git ref "${ref}": refs cannot contain whitespace or control characters.`,
    );
  }
}

let windowsGit;

function gitExecutable() {
  if (process.platform !== 'win32') return 'git';
  if (windowsGit) return windowsGit;

  // An explicit executable path keeps Windows from searching the analyzed directory.
  for (const entry of (process.env.PATH ?? '').split(path.delimiter)) {
    const directory = entry.replace(/^"|"$/g, '');
    if (!path.isAbsolute(directory)) continue;
    const executable = path.join(directory, 'git.exe');
    if (statSync(executable, { throwIfNoEntry: false })?.isFile()) {
      windowsGit = executable;
      return executable;
    }
  }
  throw new Error('Git executable not found in PATH. Install Git and add its executable directory to PATH.');
}

function runGit(cwd, args, { input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(gitExecutable(), ['--no-replace-objects', '--no-optional-locks', ...args], {
      cwd,
      env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '', GIT_TERMINAL_PROMPT: '0' },
      shell: false,
      windowsHide: true,
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });

    const stdoutChunks = [];
    const stderrChunks = [];

    child.stdout.on('data', (chunk) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk) => stderrChunks.push(chunk));
    child.on('error', (error) => {
      if (error && error.code === 'ENOENT') {
        reject(new Error('Git executable not found in PATH. Install Git and ensure "git" is available.'));
        return;
      }
      reject(new Error(`Failed to execute git in "${cwd}": ${error.message}`));
    });

    child.on('close', (code) => {
      resolve({
        code: code ?? 1,
        stdout: Buffer.concat(stdoutChunks),
        stderr: Buffer.concat(stderrChunks).toString('utf8').trim(),
      });
    });

    if (input !== undefined) {
      child.stdin.on('error', (error) => {
        if (error.code !== 'EPIPE') reject(new Error(`Could not pass Git object IDs to git: ${error.message}`));
      });
      child.stdin.end(input);
    }
  });
}

async function resolveGitRepoRoot(cwd) {
  if (!isNonEmptyString(cwd)) {
    throw new Error('Invalid analyze() arguments: "cwd" must be a non-empty directory path.');
  }
  const resolvedCwd = path.resolve(cwd);
  let dirStat;
  try {
    dirStat = await stat(resolvedCwd);
  } catch {
    throw new Error(
      `Repository directory "${resolvedCwd}" does not exist or is not accessible. Pass a valid local Git repository root.`,
    );
  }
  if (!dirStat.isDirectory()) {
    throw new Error(
      `Repository path "${resolvedCwd}" is not a directory. Pass a valid local Git repository root.`,
    );
  }

  const root = await runGit(resolvedCwd, ['rev-parse', '--show-toplevel']);
  if (root.code !== 0) {
    throw new Error(
      `"${resolvedCwd}" is not inside a Git working tree. Initialize or point ChangeLens to a local Git repository root.`,
    );
  }
  return root.stdout.toString('utf8').replace(/\r?\n$/, '');
}

async function resolveCommitRef(cwd, ref, label) {
  const res = await runGit(cwd, [
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${ref}^{commit}`,
  ]);
  if (res.code !== 0) {
    const hint =
      label === 'base'
        ? `Verify that "${ref}" exists (for example, run "git branch -a" or "git fetch").`
        : `Verify that "${ref}" exists and the repository has at least one commit.`;
    throw new Error(`Cannot resolve ${label} ref "${ref}" to a commit in "${cwd}". ${hint}`);
  }
  const oid = res.stdout.toString('utf8').trim();
  if (!OID_PATTERN.test(oid)) {
    throw new Error(`Unexpected commit ID "${oid}" resolved for ${label} ref "${ref}".`);
  }
  return oid;
}

async function resolveMergeBase(cwd, baseCommit, headCommit, baseRef, headRef) {
  const res = await runGit(cwd, ['merge-base', '--all', '--', baseCommit, headCommit]);
  if (res.code !== 0) {
    throw new Error(
      `Cannot find a merge base between base "${baseRef}" (${baseCommit}) and head "${headRef}" (${headCommit}). Verify shared history and fetch more history if the clone is shallow.`,
    );
  }
  const [mergeBase, other] = res.stdout.toString('utf8').trim().split(/\r?\n/);
  if (other) {
    throw new Error(`Multiple merge bases exist between "${baseRef}" and "${headRef}". Use an unambiguous comparison or run the full suite with npm test.`);
  }
  if (!OID_PATTERN.test(mergeBase)) {
    throw new Error(
      `Unexpected merge-base commit ID "${mergeBase}" for base "${baseRef}" and head "${headRef}".`,
    );
  }
  return mergeBase;
}

async function isWorkingTreeDirty(cwd) {
  const filters = await runGit(cwd, [
    'config', '--null', '--name-only', '--get-regexp', '^filter[.].*[.](clean|process|required)$',
  ]);
  if (filters.code !== 0 && filters.code !== 1) {
    throw new Error(`Failed to read Git filter settings in "${cwd}": ${filters.stderr}. Check your Git configuration.`);
  }
  // Inspect the working tree without invoking executable filters or filesystem monitors.
  const disabledFilters = [...new Set(filters.stdout.toString('utf8').split('\0').filter(Boolean))]
    .flatMap((key) => ['-c', `${key}=${key.endsWith('.required') ? 'false' : ''}`]);
  const res = await runGit(cwd, [
    '-c', 'core.fsmonitor=false',
    ...disabledFilters,
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=normal',
    '--no-renames',
    '--ignore-submodules=dirty',
  ]);
  if (res.code !== 0) {
    throw new Error(`Failed to inspect Git working tree status in "${cwd}": ${res.stderr}`);
  }
  return res.stdout.length > 0;
}

function splitNullRecords(buffer) {
  const records = [];
  let start = 0;
  while (start < buffer.length) {
    const nulIndex = buffer.indexOf(0, start);
    if (nulIndex === -1) throw new Error('Git returned an incomplete snapshot record. Verify the local Git objects.');
    try {
      records.push(gitPathDecoder.decode(buffer.subarray(start, nulIndex)));
    } catch (error) {
      throw new Error('A snapshot path is not valid UTF-8. Rename the path to valid UTF-8 and commit the change before analyzing.', { cause: error });
    }
    start = nulIndex + 1;
  }
  return records;
}

async function readChangedFiles(cwd, mergeBase, headCommit) {
  const res = await runGit(cwd, [
    '-c',
    'core.quotePath=false',
    '-c',
    'diff.renames=true',
    '-c',
    'diff.relative=false',
    '-c',
    'diff.ignoreSubmodules=none',
    'diff-tree',
    '--raw',
    '--no-ext-diff',
    '--no-textconv',
    '--diff-algorithm=myers',
    '-l0',
    '--no-commit-id',
    '-r',
    '-M',
    '-z',
    mergeBase,
    headCommit,
  ]);
  if (res.code !== 0) {
    throw new Error(
      `Failed to compare Git trees between ${mergeBase} and ${headCommit}: ${res.stderr || 'git diff-tree failed'}. Verify repository objects are intact.`,
    );
  }

  const tokens = splitNullRecords(res.stdout);
  const changed = [];
  let i = 0;
  while (i < tokens.length) {
    const header = tokens[i];
    if (!header.startsWith(':')) {
      throw new Error(`Unexpected git diff-tree record format while reading ${mergeBase}..${headCommit}.`);
    }
    const parts = header.slice(1).split(' ');
    if (parts.length < 5) {
      throw new Error(`Malformed git diff-tree metadata record while reading ${mergeBase}..${headCommit}.`);
    }
    const [srcMode, dstMode, , , rawStatus] = parts;
    const status = rawStatus[0];
    if (status === 'R' || status === 'C') {
      const previousPath = tokens[i + 1];
      const filePath = tokens[i + 2];
      if (previousPath === undefined || filePath === undefined) {
        throw new Error(`Truncated rename/copy diff record while reading ${mergeBase}..${headCommit}.`);
      }
      changed.push({
        path: filePath,
        status,
        previousPath,
        srcMode,
        dstMode,
      });
      i += 3;
    } else {
      const filePath = tokens[i + 1];
      if (filePath === undefined) {
        throw new Error(`Truncated diff record while reading ${mergeBase}..${headCommit}.`);
      }
      changed.push({
        path: filePath,
        status,
        srcMode,
        dstMode,
      });
      i += 2;
    }
  }

  changed.sort(
    (a, b) =>
      compareLexical(a.path, b.path) ||
      compareLexical(a.status, b.status) ||
      compareLexical(a.previousPath ?? '', b.previousPath ?? ''),
  );
  return changed;
}

async function listTreeEntries(cwd, treeish, pathFilter) {
  const args = ['-c', 'core.quotePath=false', 'ls-tree', '-z', treeish];
  if (pathFilter !== undefined) {
    args.push('--', pathFilter);
  }
  const res = await runGit(cwd, args);
  if (res.code !== 0) {
    throw new Error(
      `Failed to read Git tree object "${treeish}": ${res.stderr || 'git ls-tree failed'}. Verify repository objects are intact.`,
    );
  }
  const entries = [];
  for (const token of splitNullRecords(res.stdout)) {
    const tabIdx = token.indexOf('\t');
    if (tabIdx === -1) continue;
    const meta = token.slice(0, tabIdx).split(' ');
    const name = token.slice(tabIdx + 1);
    if (meta.length !== 3) continue;
    entries.push({
      mode: meta[0],
      type: meta[1],
      oid: meta[2],
      name,
    });
  }
  return entries;
}

async function readGitBlobs(cwd, oids) {
  const uniqueOids = [...new Set(oids)];
  const blobs = new Map();
  if (uniqueOids.length === 0) {
    return blobs;
  }

  const input = `${uniqueOids.join('\n')}\n`;
  const res = await runGit(cwd, ['cat-file', '--batch'], { input });
  if (res.code !== 0) {
    throw new Error(
      `Failed to read Git blob objects: ${res.stderr || 'git cat-file --batch failed'}.`,
    );
  }

  const buf = res.stdout;
  let offset = 0;
  while (offset < buf.length) {
    const nl = buf.indexOf(0x0a, offset);
    if (nl === -1) {
      throw new Error('Malformed header in git cat-file --batch output.');
    }
    const headerLine = buf.subarray(offset, nl).toString('utf8').replace(/\r$/, '');
    offset = nl + 1;
    const parts = headerLine.split(' ');
    if (parts.length === 2 && parts[1] === 'missing') {
      throw new Error(`Missing Git object ${parts[0]} when reading repository snapshot.`);
    }
    if (parts.length !== 3) {
      throw new Error(`Unexpected git cat-file --batch header: "${headerLine}".`);
    }
    const [oid, type, sizeStr] = parts;
    const size = Number.parseInt(sizeStr, 10);
    if (!Number.isFinite(size) || size < 0 || offset + size > buf.length) {
      throw new Error(`Invalid object size in git cat-file --batch for ${oid}.`);
    }
    if (type !== 'blob') {
      throw new Error(`Expected blob for Git object ${oid}, got "${type}".`);
    }
    blobs.set(oid, buf.subarray(offset, offset + size));
    offset += size;
    if (buf[offset] === 0x0d && buf[offset + 1] === 0x0a) {
      offset += 2;
    } else if (buf[offset] === 0x0a) {
      offset += 1;
    }
  }
  return blobs;
}

function parseJsonManifestBuffer(buffer, manifestPath) {
  if (buffer.includes(0)) {
    return { error: `Manifest "${manifestPath}" contains binary/NUL bytes and is not valid JSON.` };
  }
  let text;
  try {
    text = utf8FatalDecoder.decode(buffer);
  } catch {
    return { error: `Manifest "${manifestPath}" is not valid UTF-8.` };
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { error: `Manifest "${manifestPath}" contains invalid JSON: ${err.message}` };
  }
  if (!isPlainObject(parsed)) {
    return { error: `Manifest "${manifestPath}" must parse to a JSON object.` };
  }
  return { data: parsed };
}

function classifySpecialPath(filePath) {
  const segments = filePath.split('/');
  const basename = segments[segments.length - 1];
  const lowerBase = basename.toLowerCase();

  if (MANIFEST_BASENAMES.has(lowerBase)) {
    return { kind: 'manifest', label: 'Manifest file' };
  }
  if (LOCKFILE_BASENAMES.has(lowerBase)) {
    return { kind: 'lockfile', label: 'Lockfile' };
  }
  for (const pattern of CONFIG_BASENAME_PATTERNS) {
    if (pattern.test(basename)) {
      return { kind: 'config', label: 'Build or test configuration' };
    }
  }
  return null;
}

function matchEligiblePackageFile(filePath, dirToPackageName) {
  const parts = filePath.split('/');
  if (parts.length < 4 || parts[0] !== 'packages') {
    return null;
  }
  if (parts[2] !== 'src' && parts[2] !== 'test') {
    return null;
  }
  const pkgDir = `packages/${parts[1]}`;
  return dirToPackageName.get(pkgDir) ?? null;
}

async function inspectWorkspaceSnapshot(cwd, headCommit) {
  const rootEntries = await listTreeEntries(cwd, headCommit);
  const rootByName = new Map(rootEntries.map((entry) => [entry.name, entry]));

  const contractIssues = [];
  const blobOidsToRead = [];

  const rootPkgEntry = rootByName.get('package.json');
  if (!rootPkgEntry) {
    contractIssues.push({
      path: 'package.json',
      reason: 'Root package.json is missing at the analyzed head commit.',
    });
  } else if (rootPkgEntry.type !== 'blob' || !REGULAR_FILE_MODES.has(rootPkgEntry.mode)) {
    contractIssues.push({
      path: 'package.json',
      reason: 'Root package.json must be a regular file, not a symlink or directory.',
    });
  } else {
    blobOidsToRead.push(rootPkgEntry.oid);
  }

  const packagesRootEntry = rootByName.get('packages');
  const candidatePackageDirs = [];

  if (!packagesRootEntry) {
    contractIssues.push({
      path: 'packages',
      reason: 'Workspace directory "packages/" does not exist at the analyzed head commit.',
    });
  } else if (packagesRootEntry.type !== 'tree') {
    contractIssues.push({
      path: 'packages',
      reason: '"packages" must be a directory, not a file or symlink.',
    });
  } else {
    const pkgChildren = await listTreeEntries(cwd, packagesRootEntry.oid);
    for (const child of pkgChildren) {
      const childPath = `packages/${child.name}`;
      if (child.type === 'tree') {
        candidatePackageDirs.push({ name: child.name, directory: childPath, oid: child.oid });
      } else if (child.mode === '120000' || child.mode === '160000') {
        contractIssues.push({
          path: childPath,
          reason: `Workspace entry "${childPath}" must be a directory, not a symlink or submodule.`,
        });
      }
    }
    if (candidatePackageDirs.length === 0) {
      contractIssues.push({
        path: 'packages',
        reason: 'No workspace package directories found under "packages/*".',
      });
    }
  }

  const packageDirInspections = await Promise.all(
    candidatePackageDirs.map(async (dirInfo) => {
      const entries = await listTreeEntries(cwd, dirInfo.oid);
      const byName = new Map(entries.map((e) => [e.name, e]));
      return { ...dirInfo, byName };
    }),
  );

  for (const dirInfo of packageDirInspections) {
    const pkgJsonEntry = dirInfo.byName.get('package.json');
    const manifestPath = `${dirInfo.directory}/package.json`;
    if (!pkgJsonEntry) {
      contractIssues.push({
        path: manifestPath,
        reason: `Workspace directory "${dirInfo.directory}" is missing package.json.`,
      });
    } else if (pkgJsonEntry.type !== 'blob' || !REGULAR_FILE_MODES.has(pkgJsonEntry.mode)) {
      contractIssues.push({
        path: manifestPath,
        reason: `Package manifest "${manifestPath}" must be a regular file, not a symlink or directory.`,
      });
    } else {
      blobOidsToRead.push(pkgJsonEntry.oid);
    }

    for (const treeName of ['src', 'test']) {
      const subEntry = dirInfo.byName.get(treeName);
      if (subEntry && subEntry.type !== 'tree') {
        contractIssues.push({
          path: `${dirInfo.directory}/${treeName}`,
          reason: `Eligible directory "${dirInfo.directory}/${treeName}" must be a directory, not a file or symlink.`,
        });
      }
    }
  }

  const blobs = await readGitBlobs(cwd, blobOidsToRead);

  let hasRootTest = false;
  if (rootPkgEntry && blobs.has(rootPkgEntry.oid)) {
    const parsedRoot = parseJsonManifestBuffer(blobs.get(rootPkgEntry.oid), 'package.json');
    if (parsedRoot.error) {
      contractIssues.push({ path: 'package.json', reason: parsedRoot.error });
    } else {
      const rootPkg = parsedRoot.data;
      hasRootTest = isPlainObject(rootPkg.scripts) && isNonEmptyString(rootPkg.scripts.test);
      if (!hasRootTest) {
        contractIssues.push({ path: 'package.json', reason: 'Root package.json is missing a valid "scripts.test" script.' });
      }
      if (rootPkg.packageManager !== undefined &&
          (typeof rootPkg.packageManager !== 'string' || !/^npm@\S+$/.test(rootPkg.packageManager))) {
        contractIssues.push({ path: 'package.json', reason: 'Root package.json must use npm as its package manager.' });
      }

      if (!Array.isArray(rootPkg.workspaces) || rootPkg.workspaces.length !== 1) {
        contractIssues.push({
          path: 'package.json',
          reason: 'Root package.json must declare "workspaces": ["packages/*"].',
        });
      } else if (normalizeWorkspaceGlob(rootPkg.workspaces[0]) !== 'packages/*') {
        contractIssues.push({
          path: 'package.json',
          reason: `The workspace glob "${String(rootPkg.workspaces[0])}" is unsupported. Set "workspaces" to ["packages/*"] for narrowed recommendations.`,
        });
      }
    }
  }

  const nameToRecords = new Map();

  for (const dirInfo of packageDirInspections) {
    const pkgJsonEntry = dirInfo.byName.get('package.json');
    if (!pkgJsonEntry || !blobs.has(pkgJsonEntry.oid)) continue;

    const manifestPath = `${dirInfo.directory}/package.json`;
    const parsedPkg = parseJsonManifestBuffer(blobs.get(pkgJsonEntry.oid), manifestPath);
    if (parsedPkg.error) {
      contractIssues.push({ path: manifestPath, reason: parsedPkg.error });
      continue;
    }

    const pkg = parsedPkg.data;
    if (pkg.workspaces !== undefined) {
      contractIssues.push({
        path: manifestPath,
        reason: `Nested "workspaces" configuration in "${manifestPath}" is not supported.`,
      });
    }

    if (!isSafeNpmPackageName(pkg.name)) {
      contractIssues.push({
        path: manifestPath,
        reason: `Package name ${JSON.stringify(pkg.name)} in "${manifestPath}" is invalid or unsafe for workspace commands.`,
      });
      continue;
    }

    const hasTest = isPlainObject(pkg.scripts) && isNonEmptyString(pkg.scripts.test);
    if (!hasTest) {
      contractIssues.push({
        path: manifestPath,
        reason: `Package "${pkg.name}" in "${manifestPath}" is missing a valid "scripts.test" script.`,
      });
    }

    const record = {
      name: pkg.name,
      directory: dirInfo.directory,
      hasTest,
      manifestPath,
      pkg,
    };
    const existing = nameToRecords.get(pkg.name);
    if (existing) {
      existing.push(record);
    } else {
      nameToRecords.set(pkg.name, [record]);
    }
  }

  const uniquePackages = [];
  for (const [pkgName, records] of nameToRecords.entries()) {
    if (records.length > 1) {
      for (const dup of records) {
        contractIssues.push({
          path: dup.manifestPath,
          reason: `Duplicate workspace package name "${pkgName}" found in "${dup.manifestPath}".`,
        });
      }
      continue;
    }
    uniquePackages.push(records[0]);
  }

  uniquePackages.sort(
    (a, b) => compareLexical(a.name, b.name) || compareLexical(a.directory, b.directory),
  );

  const knownPackageNames = new Set(uniquePackages.map((p) => p.name));
  const dirToPackageName = new Map(uniquePackages.map((p) => [p.directory, p.name]));

  const dependencyEdges = [];
  const edgeKeys = new Set();

  for (const pkgRecord of uniquePackages) {
    for (const field of DEPENDENCY_FIELDS) {
      const section = pkgRecord.pkg[field];
      if (section === undefined) continue;
      if (!isPlainObject(section)) {
        contractIssues.push({
          path: pkgRecord.manifestPath,
          reason: `Field "${field}" in "${pkgRecord.manifestPath}" must be an object.`,
        });
        continue;
      }
      for (const depName of Object.keys(section)) {
        if (!knownPackageNames.has(depName) || depName === pkgRecord.name) {
          continue;
        }
        const key = `${depName}\0${pkgRecord.name}`;
        if (!edgeKeys.has(key)) {
          edgeKeys.add(key);
          dependencyEdges.push({ dependency: depName, consumer: pkgRecord.name });
        }
      }
    }
  }

  dependencyEdges.sort(
    (a, b) =>
      compareLexical(a.dependency, b.dependency) || compareLexical(a.consumer, b.consumer),
  );

  const packages = uniquePackages.map(({ name, directory, hasTest }) => ({
    name,
    directory,
    hasTest,
  }));
  const totalSuiteCount = packages.filter((p) => p.hasTest).length;

  return {
    hasRootTest,
    packages,
    totalSuiteCount,
    dependencies: dependencyEdges,
    dirToPackageName,
    contractIssues,
  };
}

function evaluateChangedFilesForFallbacks(changedFiles, dirToPackageName) {
  const fileFallbacks = [];
  const ownedFiles = [];

  for (const file of changedFiles) {
    if (file.status === 'D') {
      fileFallbacks.push({
        path: file.path,
        reason: 'File was deleted.',
      });
      continue;
    }
    if (file.status === 'R') {
      fileFallbacks.push({
        path: file.path,
        reason: `File was renamed from "${file.previousPath}".`,
      });
      continue;
    }
    if (file.status === 'C') {
      fileFallbacks.push({
        path: file.path,
        reason: `File was copied from "${file.previousPath}".`,
      });
      continue;
    }
    if (file.status === 'T') {
      fileFallbacks.push({
        path: file.path,
        reason: 'Git file type changed.',
      });
      continue;
    }
    if (file.status !== 'A' && file.status !== 'M') {
      fileFallbacks.push({
        path: file.path,
        reason: `Git status "${file.status}" is unsupported.`,
      });
      continue;
    }

    const modeInvalid =
      !REGULAR_FILE_MODES.has(file.dstMode) ||
      (file.status === 'M' && !REGULAR_FILE_MODES.has(file.srcMode));
    if (modeInvalid) {
      const modeDesc =
        file.dstMode === '120000' || file.srcMode === '120000'
          ? 'symlink'
          : file.dstMode === '160000' || file.srcMode === '160000'
            ? 'submodule/gitlink'
            : `non-regular Git mode (${file.dstMode})`;
      fileFallbacks.push({
        path: file.path,
        reason: `Change involves a ${modeDesc}.`,
      });
      continue;
    }

    const special = classifySpecialPath(file.path);
    if (special) {
      fileFallbacks.push({
        path: file.path,
        reason: `${special.label} changed.`,
      });
      continue;
    }

    const owner = matchEligiblePackageFile(file.path, dirToPackageName);
    if (!owner) {
      fileFallbacks.push({
        path: file.path,
        reason: 'File is outside the eligible package src/ and test/ trees.',
      });
      continue;
    }

    ownedFiles.push({ path: file.path, owner });
  }

  return { fileFallbacks, ownedFiles };
}

function deduplicateAndSortReasons(reasons) {
  const seen = new Set();
  const unique = [];
  for (const item of reasons) {
    const key = `${item.path}\0${item.reason}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  }
  unique.sort((a, b) => compareLexical(a.path, b.path) || compareLexical(a.reason, b.reason));
  return unique;
}

function computeShortestChainsFromOwner(ownerName, consumersOf) {
  // Consumers are pre-sorted lexically, so BFS visits depth levels in strict lexical chain order.
  // The first visit to any package is therefore guaranteed to be the lexically smallest shortest chain.
  const chains = new Map();
  chains.set(ownerName, [ownerName]);
  const queue = [[ownerName]];
  let headIdx = 0;

  while (headIdx < queue.length) {
    const currentChain = queue[headIdx++];
    const currentPkg = currentChain[currentChain.length - 1];
    const consumers = consumersOf.get(currentPkg);
    if (!consumers) continue;
    for (const consumer of consumers) {
      if (chains.has(consumer)) continue;
      const nextChain = [...currentChain, consumer];
      chains.set(consumer, nextChain);
      queue.push(nextChain);
    }
  }

  return chains;
}

export async function analyze(options) {
  if (!isPlainObject(options)) {
    throw new Error('Invalid analyze() arguments: expected an options object { cwd, base, head? }.');
  }
  const { cwd, base, head = 'HEAD' } = options;

  const resolvedCwd = await resolveGitRepoRoot(cwd);
  validateGitRef(base, 'base');
  validateGitRef(head, 'head');

  const headCommit = await resolveCommitRef(resolvedCwd, head, 'head');
  const baseCommit = await resolveCommitRef(resolvedCwd, base, 'base');
  const mergeBase = await resolveMergeBase(resolvedCwd, baseCommit, headCommit, base, head);

  const [dirty, rawChangedFiles, workspace] = await Promise.all([
    isWorkingTreeDirty(resolvedCwd),
    readChangedFiles(resolvedCwd, mergeBase, headCommit),
    inspectWorkspaceSnapshot(resolvedCwd, headCommit),
  ]);

  const changedFiles = rawChangedFiles.map(({ path: filePath, status, previousPath }) =>
    previousPath !== undefined ? { path: filePath, status, previousPath } : { path: filePath, status },
  );

  // Decision Order 2: Zero changed files beats Order 3 and Order 4.
  if (changedFiles.length === 0) {
    return {
      schemaVersion: SCHEMA_VERSION,
      mergeBase,
      head: headCommit,
      changedFiles: [],
      outcome: 'no-changes',
      packages: workspace.packages,
      selectedPackages: [],
      evidence: [],
      fallbackReasons: [],
      dependencies: workspace.dependencies,
      totalSuiteCount: workspace.totalSuiteCount,
      dirty,
    };
  }

  const { fileFallbacks, ownedFiles } = evaluateChangedFilesForFallbacks(
    rawChangedFiles,
    workspace.dirToPackageName,
  );

  const combinedReasons = deduplicateAndSortReasons([
    ...fileFallbacks,
    ...workspace.contractIssues,
  ]);

  // Decision Order 3 & 4: Fallbacks or contract violations -> full suite if root test exists, else setup error.
  if (combinedReasons.length > 0) {
    if (!workspace.hasRootTest) {
      const primary = fileFallbacks[0] ?? combinedReasons[0];
      throw new Error(
        `Cannot narrow test selection (${primary.path}: ${primary.reason}), and root "package.json" does not define a valid "scripts.test" script for full-suite fallback. Add a valid root "scripts.test" script in package.json.`,
      );
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      mergeBase,
      head: headCommit,
      changedFiles,
      outcome: 'full',
      packages: workspace.packages,
      selectedPackages: [],
      evidence: [],
      fallbackReasons: combinedReasons,
      dependencies: workspace.dependencies,
      totalSuiteCount: workspace.totalSuiteCount,
      dirty,
    };
  }

  // Decision Order 5: All changes are eligible additions/edits within a valid workspace contract.
  const consumersOf = new Map();
  for (const edge of workspace.dependencies) {
    let list = consumersOf.get(edge.dependency);
    if (!list) {
      list = [];
      consumersOf.set(edge.dependency, list);
    }
    list.push(edge.consumer);
  }
  for (const list of consumersOf.values()) {
    list.sort(compareLexical);
  }

  const chainsByOwner = new Map();
  const selectedSet = new Set();
  const evidence = [];

  for (const { path: filePath, owner } of ownedFiles) {
    let chains = chainsByOwner.get(owner);
    if (!chains) {
      chains = computeShortestChainsFromOwner(owner, consumersOf);
      chainsByOwner.set(owner, chains);
    }
    for (const [suite, chain] of chains.entries()) {
      selectedSet.add(suite);
      evidence.push({
        file: filePath,
        suite,
        chain: [...chain],
      });
    }
  }

  const selectedPackages = [...selectedSet].sort(compareLexical);
  evidence.sort(
    (a, b) => compareLexical(a.file, b.file) || compareLexical(a.suite, b.suite),
  );

  return {
    schemaVersion: SCHEMA_VERSION,
    mergeBase,
    head: headCommit,
    changedFiles,
    outcome: 'narrowed',
    packages: workspace.packages,
    selectedPackages,
    evidence,
    fallbackReasons: [],
    dependencies: workspace.dependencies,
    totalSuiteCount: workspace.totalSuiteCount,
    dirty,
  };
}
