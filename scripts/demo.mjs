import { execFileSync } from 'node:child_process';
import { appendFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixture = fileURLToPath(new URL('../fixtures/monorepo/', import.meta.url));
const cli = fileURLToPath(new URL('../bin/changelens.mjs', import.meta.url));
const out = resolve(process.argv[2] ?? './impact/demo');
const repository = await mkdtemp(join(tmpdir(), 'changelens-demo-'));
const gitEnvironment = { ...process.env };
for (const variable of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS']) {
  delete gitEnvironment[variable];
}
gitEnvironment.GIT_AUTHOR_DATE = '2026-12-02T00:00:00Z';
gitEnvironment.GIT_COMMITTER_DATE = gitEnvironment.GIT_AUTHOR_DATE;

function git(...args) {
  return execFileSync('git', [
    '-c', 'user.name=ChangeLens Fixture',
    '-c', 'user.email=fixture@example.invalid',
    '-c', 'core.autocrlf=false',
    '-c', 'commit.gpgSign=false',
    ...args,
  ], { cwd: repository, env: gitEnvironment, stdio: ['ignore', 'pipe', 'pipe'] });
}

function commit(message) {
  git('add', '--all');
  git('commit', '--quiet', '-m', message);
}

async function edit(relativePath, comment) {
  await appendFile(join(repository, relativePath), `\n// ${comment}\n`);
}

async function comparison(name, change) {
  git('switch', '--quiet', '--detach', 'main');
  await change();
  commit(name);
  console.log(`\n${name}`);
  execFileSync(process.execPath, [
    cli, 'analyze', '--base', 'main', '--head', 'HEAD', '--out', join(out, name),
  ], { cwd: repository, env: gitEnvironment, stdio: 'inherit' });
}

try {
  await cp(fixture, repository, {
    recursive: true,
    filter: (source) => !['.git', 'node_modules'].includes(basename(source)),
  });
  git('init', '--quiet', '--initial-branch=main', '--template=');
  commit('Four-package fixture');

  await comparison('ui-only', () => edit('packages/ui/src/button.ts', 'Demonstrate a UI-only edit.'));
  await comparison('shared-edit', () => edit('packages/shared/src/types.ts', 'Demonstrate a shared type edit.'));
  await comparison('full-suite', async () => {
    await edit('packages/ui/src/button.ts', 'Demonstrate an eligible edit alongside a configuration change.');
    const configPath = join(repository, 'tsconfig.json');
    const config = JSON.parse(await readFile(configPath, 'utf8'));
    config.compilerOptions.strict = !config.compilerOptions.strict;
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`);
  });
} catch (error) {
  console.error(`ChangeLens demo failed. ${error.message}`);
  process.exitCode = 1;
} finally {
  await rm(repository, { recursive: true, force: true });
}
