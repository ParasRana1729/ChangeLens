# ChangeLens real-workspace production pilot

ChangeLens (`bin/changelens.mjs`) was evaluated against an independently maintained public npm workspace that satisfies the supported v1 contract (`"workspaces": ["packages/*"]`, unique package names, a root `test` script, a `test` script in every workspace package, and eligible `src/` / `test/` source trees).

## Selected target repository

- **Repository:** [b1ff/atlassian-dc-mcp](https://github.com/b1ff/atlassian-dc-mcp) (`https://github.com/b1ff/atlassian-dc-mcp.git`)
- **Inspected tip commit:** `8d19b65783ace3045f53dfc77a7cb20ebb4bfcfd` (`chore(release): publish v0.43.2`)
- **Workspace configuration:**
  - Root `package.json`: `"workspaces": ["packages/*"]`, `"scripts.test": "npm run test --workspaces"`, `package-lock.json` present.
  - Four workspace packages under `packages/*`, each with `src/` (containing `src/__tests__/*.test.ts`) and its own `scripts.test`:
    - `@atlassian-dc-mcp/bitbucket` (`packages/bitbucket`, `jest`)
    - `@atlassian-dc-mcp/common` (`packages/common`, `jest --passWithNoTests`)
    - `@atlassian-dc-mcp/confluence` (`packages/confluence`, `jest --passWithNoTests`)
    - `@atlassian-dc-mcp/jira` (`packages/jira`, `jest`)
  - Declared internal dependency edges: `@atlassian-dc-mcp/bitbucket` → `@atlassian-dc-mcp/common`, `@atlassian-dc-mcp/confluence` → `@atlassian-dc-mcp/common`, and `@atlassian-dc-mcp/jira` → `@atlassian-dc-mcp/common`.
- **Pre-execution setup and environment inspection:**
  - Inspected root `package.json`, `packages/*/package.json`, `.npmrc`, `jest.config.js` / `jest.shared.config.js`, and `.github/workflows/npm-publish.yml`.
  - Every package's Jest config maps `^@atlassian-dc-mcp/common$` directly to `<rootDir>/../common/src/index.ts`, so `npm test` and `npm test --workspace <name>` execute against live TypeScript sources without requiring a pre-test build step or external authenticated services.
  - On non-elevated Windows without Developer Mode (`Node.js v26.7.0`, `npm 11.19.0`), running `npm test` at `8d19b65783ace3045f53dfc77a7cb20ebb4bfcfd` passed `@atlassian-dc-mcp/bitbucket` (13/13 suites, 257/257 tests) and failed 1 `fs.symlinkSync` test (`EPERM: operation not permitted, symlink`) in each of `common` (14/15 suites), `confluence` (4/5 suites), and `jira` (7/8 suites).
  - To isolate and execute all four workspace suites cleanly without Windows symlink restrictions, each pinned head commit was exported via `git archive` into a disposable directory under `/tmp/pilot-case{1,2,3}` inside WSL2 Arch Linux (`Linux 6.18.33.2-microsoft-standard-WSL2`, `Node.js v26.9.0`, `npm 12.0.2`), with pinned lockfile dependencies installed via `npm ci --ignore-scripts`. ChangeLens analysis ran natively on Windows (`Node.js v26.7.0`, `Git 2.55.0.windows.3`) against the disposable Git clone, writing reports outside the ChangeLens repository.

## Analyzed comparisons and paired execution results

Three eligible real changes (covering two single-package narrowed selections and one shared-package consumer fan-out) plus one real configuration/manifest fallback were analyzed at pinned Git commits. Recommended and full-suite runs were executed sequentially at the exact same head commit for all three eligible changes.

| Case | Base SHA (`--base`) | Head SHA (`--head`) | ChangeLens outcome & plan | Analyzer (ms) | Recommended run | Full-suite run (`npm test`) |
| --- | --- | --- | --- | ---: | --- | --- |
| 1. Bitbucket PR #104 (`bitbucket` only, 5 files in `packages/bitbucket/src/`) | `a9afeea8e81e21b106a9dd58f43314298291e9bb` | `ecef646187e62c2ebebd33bd4f54d11dcf3b5aa0` | `narrowed` (1 of 4 suites): `npm test --workspace "@atlassian-dc-mcp/bitbucket"` | 1,450.67 | Exit 0 in 50,562.12 ms (`13/13` suites, `257/257` tests) | Exit 0 in 100,094.84 ms (`41/41` suites, `551/551` tests across all 4 packages) |
| 2. Jira empty-body fix (`jira` only, 2 files in `packages/jira/src/`) | `f93c381c998f5294cc2fa6f75ae3bf6b977a44ef` | `3c55b591bd75ad850d8952d566277ba151b905d2` | `narrowed` (1 of 4 suites): `npm test --workspace "@atlassian-dc-mcp/jira"` | 1,735.63 | Exit 0 in 16,358.35 ms (`5/5` suites, `37/37` tests) | Exit 0 in 61,895.27 ms (`24/24` suites, `298/298` tests across all 4 packages) |
| 3. Attachment label fix (`common` shared package, 2 files in `packages/common/src/`) | `512ea7c317d4a2587eb1523499d6ba4f7f6d7dac` | `c1c1169f68838351e7855e4c6591835fffdfa2ad` | `narrowed` (4 of 4 suites via consumer edges): `bitbucket`, `common`, `confluence`, `jira` | 1,426.70 | Exit 0 in 96,451.49 ms across 4 commands (`35/35` suites, `443/443` tests) | Exit 0 in 55,364.48 ms (`35/35` suites, `443/443` tests across all 4 packages) |
| 4. TypeScript 7 tooling PR #106 (manifests, lockfile, Jest/TS configs, `src/`) | `649087bba396b1a0d2fa8fd38400d5c3dba9904e` | `1af1305a7054794583db63da7dd0e7944749dc79` | `full` (`npm test`; 16 fallback reasons named) | — | Not run separately (plan is `npm test`) | — |

### Per-case notes and evidence

1. **Case 1 — Bitbucket PR #104** ([commit comparison](https://github.com/b1ff/atlassian-dc-mcp/compare/a9afeea8e81e21b106a9dd58f43314298291e9bb...ecef646187e62c2ebebd33bd4f54d11dcf3b5aa0)):
   - Changed files (`M`/`A` only): `packages/bitbucket/src/__tests__/bitbucket-service.test.ts`, `packages/bitbucket/src/__tests__/register-pr-comments-tool.test.ts`, `packages/bitbucket/src/bitbucket-service.ts`, `packages/bitbucket/src/index.ts`, `packages/bitbucket/src/register-pr-comments-tool.ts`.
   - Recommended command `npm test --workspace "@atlassian-dc-mcp/bitbucket"` passed all 13 suites / 257 tests in 50,562.12 ms (analyzer + recommended = 52,012.79 ms vs 100,094.84 ms full suite, saving 48,082.05 ms).
   - Full suite `npm test` passed: `bitbucket` (13/13 suites, 257/257 tests), `common` (15/15 suites, 150/150 tests), `confluence` (5/5 suites, 46/46 tests), `jira` (8/8 suites, 98/98 tests).
2. **Case 2 — Jira empty-response fix** ([commit](https://github.com/b1ff/atlassian-dc-mcp/commit/3c55b591bd75ad850d8952d566277ba151b905d2)):
   - Changed files (`A`/`M` only): `packages/jira/src/__tests__/response-body.test.ts`, `packages/jira/src/jira-client/core/request.ts`.
   - Recommended command `npm test --workspace "@atlassian-dc-mcp/jira"` passed all 5 suites / 37 tests in 16,358.35 ms (analyzer + recommended = 18,093.98 ms vs 61,895.27 ms full suite, saving 43,801.29 ms).
   - Full suite `npm test` passed: `bitbucket` (6/6 suites, 142/142 tests), `common` (10/10 suites, 94/94 tests), `confluence` (3/3 suites, 25/25 tests), `jira` (5/5 suites, 37/37 tests).
3. **Case 3 — Shared `common` attachment label fix** ([commit](https://github.com/b1ff/atlassian-dc-mcp/commit/c1c1169f68838351e7855e4c6591835fffdfa2ad)):
   - Changed files (`M` only): `packages/common/src/__tests__/attachment-tool-response.test.ts`, `packages/common/src/attachment-tool-response.ts`.
   - Evidence chains included both direct ownership (`@atlassian-dc-mcp/common`) and declared 1-hop consumers (`@atlassian-dc-mcp/common → @atlassian-dc-mcp/bitbucket`, `@atlassian-dc-mcp/common → @atlassian-dc-mcp/confluence`, `@atlassian-dc-mcp/common → @atlassian-dc-mcp/jira`).
   - Running the 4 recommended commands separately took 96,451.49 ms total (`bitbucket`: 28,575.73 ms / 10 suites / 212 tests; `common`: 29,076.36 ms / 13 suites / 143 tests; `confluence`: 15,530.68 ms / 5 suites / 33 tests; `jira`: 23,268.72 ms / 7 suites / 55 tests), compared to 55,364.48 ms for a single root `npm test` (`35/35` suites, `443/443` tests). This directly reflects the PRD risk note that separate workspace invocations carry higher per-invocation overhead than a single `npm test` run when every package in the workspace is affected.
4. **Case 4 — Fallback check on PR #106** ([commit comparison](https://github.com/b1ff/atlassian-dc-mcp/compare/649087bba396b1a0d2fa8fd38400d5c3dba9904e...1af1305a7054794583db63da7dd0e7944749dc79)):
   - Output `full` (`npm test`) and enumerated all 16 triggering paths across `.npmrc`, `package.json`, `package-lock.json`, `tsconfig.json`, `packages/*/package.json`, `packages/*/jest.config.js`, `README.md`, `jest.shared.config.js`, `mcp-live-debug.js`, and `nodemon.json`.

## Other public candidates inspected

Before selecting `b1ff/atlassian-dc-mcp`, several other independently maintained public npm workspaces were inspected:

| Repository | Contract / environment observation |
| --- | --- |
| [re-rxjs/react-rxjs](https://github.com/re-rxjs/react-rxjs) | Matches `packages/*` + per-package `vitest` scripts (`@react-rxjs/core`, `@react-rxjs/dom`, `@react-rxjs/utils`), but package `exports` point to built `./dist/` artifacts, so `npm test` fails in `dom` and `utils` unless `npm run build` runs first; also only 1 recent eligible `src/`-only commit (`0c251ef`) before the Vitest migration (`39f9a74`). |
| [eslint/js](https://github.com/eslint/js) & [eslint/rewrite](https://github.com/eslint/rewrite) | Match `packages/*` + per-package `test` scripts, but source/test code lives in `lib/` and `tests/` (plural) rather than `src/` and `test/`, so eligible code/test edits fall back to `npm test`. |
| [cedricdelpoux/google-docs-sync](https://github.com/cedricdelpoux/google-docs-sync) | Matches `packages/*` + per-package `test` scripts (6 packages), but CI targets `ubuntu-latest` (Node 22/24); Windows test run failed on POSIX path assumptions (`'images/foo'` vs `'images\foo'`, `fileURLToPath`) and `mkdir -p` in `google-oauth2-env-vars`. |
| [nidhi-singh02/agent-router](https://github.com/nidhi-singh02/agent-router) | Matches `packages/*` + per-package `vitest --run` scripts, but requires `npm run build` for `@agent-router/hermes-heartbeat` (`./dist/index.js`) and has Linux-only test assumptions (`cwd: "/tmp"`, `\n` line endings). |

## Release evidence

The recommended and full suites both passed on all three tested heads. All four analysis reports were reproduced from the pinned Git commits, including the tooling change that triggered full-suite fallback. The paired timings are single observations per head. The separate seeded checks in ChangeLens exercise detection of known failures. [Seeded regression and release evidence](../RELEASE-EVIDENCE.md)

Hosted verification passed across Windows, macOS, and Linux with Node.js 22, 24, and 26. The v0.1.0 usability gate also passed with three qualifying Gemini 4 Hydrogen High sessions, which the product owner accepted as study participants for this release. [Hosted verification](https://github.com/ParasRana1729/ChangeLens/actions/runs/46830883736) · [Usability study](HYDROGEN-REHEARSAL.md#round-2-on-the-revised-report)
