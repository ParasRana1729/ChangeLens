# ChangeLens release evidence

Run `npm test` for the acceptance checks and `npm run evaluate` to repeat the seeded failures and five paired timing runs. The checks use fresh local Git histories built from the four-package fixture. All 15 acceptance checks passed.

## Seeded regressions

The base passed its full suite for each of the four cases. At the seeded head, the full suite failed and the recommendation included every failing package. In the transitive case, `app` was the only failing suite and its evidence path was `packages/shared/src/types.ts` → `shared` → `ui` → `app`.

| Regression | Failing suites | Recommended suites |
| --- | --- | --- |
| Disabled state in the UI button | `ui` | `ui` |
| Suite-count pluralization | `api`, `shared`, `ui` | `api`, `shared`, `ui` |
| Shared formatter changes an API badge | `api` | `api`, `shared`, `ui` |
| Shared delimiter changes a transitive view | `app` | `api`, `app`, `shared`, `ui` |

## UI-only benchmark

All five runs used one committed UI edit and selected `ui`, one of four workspace suites. Selected and full-suite times include npm startup. Analyzer overhead includes CLI startup, Git analysis, report generation, and reading the two report files into the benchmark harness.

The machine ran Windows x64 build 26300 with Node.js 26.7.0, npm 11.19.0, and Git 2.55.0.windows.3. It has an Intel Core i5-1240P with 16 logical processors and 15.73 GiB of memory. The analyzed fixture has four packages and 19 tracked files, including 12 TypeScript files, totaling 8,147 bytes.

| Run | Analyzer (ms) | Selected suite (ms) | Analyzer and selected suite (ms) | Full suite (ms) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 889.24 | 943.49 | 1,832.72 | 2,404.97 |
| 2 | 881.25 | 1,034.58 | 1,915.84 | 2,535.98 |
| 3 | 882.74 | 950.20 | 1,832.94 | 2,480.19 |
| 4 | 827.08 | 919.76 | 1,746.84 | 2,514.62 |
| 5 | 871.04 | 922.84 | 1,793.87 | 2,473.32 |
| **Median** | **881.25** | **943.49** | **1,832.72** | **2,480.19** |

On this fixture, the median for analysis and the selected suite was 647.47 ms shorter than the full-suite median. [Raw evaluation results](impact/evaluation.json)

## Demo comparisons

`npm run demo` creates three committed comparisons and writes the reports under `impact/demo`.

| Comparison | Recommendation | Report |
| --- | --- | --- |
| UI button edit | `ui` | [UI-only report](impact/demo/ui-only/report.html) |
| Shared type edit | `api`, `shared`, `ui` | [Shared-edit report](impact/demo/shared-edit/report.html) |
| UI button edit and root TypeScript config edit | `npm test` | [Full-suite report](impact/demo/full-suite/report.html) |

In Chromium with network access disabled, the HTML opened from `file://` with zero resource requests. Keyboard selection kept focus on the graph node and displayed its dependency path. The Copy button pasted the exact workspace command. Selecting the UI file in a multi-file comparison changed the explanation and kept the three-suite plan visible. At 390 pixels wide with reduced motion enabled, the explanation stacked below the graph and the page fit the viewport.

## Usability gate

The study runner is ready. The release gate is pending with zero participant sessions recorded. It requires at least two correct unaided answers within one minute across three developers unfamiliar with the fixture. [Facilitator guide](docs/USABILITY-STUDY.md)

In a separate Gemini 4 Hydrogen High rehearsal, all three sessions found the correct suites and explained why `api` was included. All three flagged the package selector wording and the order of explanations. End-to-end response time remains unverified. [Rehearsal record](docs/HYDROGEN-REHEARSAL.md)

The revised report puts direct edits first in the explanation, labels file ownership and dependency direction, and highlights the explanation for the selected package. All 24 automated tests passed. Offline Chromium checks covered keyboard focus, file filtering, and the mobile layout. The new round is prepared with zero human sessions recorded. [Revised study report](impact/usability-round-2/report.html)

Round 2 with Gemini 4 Hydrogen High met the study target. All three model participants named the correct suites and explained why `api` was included, unaided and within 60 seconds. The human release gate remains pending. [Round 2 results](docs/HYDROGEN-REHEARSAL.md#round-2-on-the-revised-report)

## Production release candidate

The `0.1.0` tarball installs offline and its installed command reports its version and produces both reports from a committed change. The release tarball’s SHA-256 is `96d355c708b8103913ff9e5cda719cc662bf186d7d69d67af3b261e6c6ad0a71`. [Installable tarball](impact/release/changelens-0.1.0.tgz)

All 25 automated tests and the package smoke check passed on Windows with Node.js 26.7.0 and on Arch Linux under WSL with Node.js 26.9.0. On Windows, 12 targeted CLI, report, and study tests and the package smoke check also passed on Node.js 22.23.5 and 24.23.0.

The new Git regression covers histories with multiple equally valid merge bases. The CLI exits with guidance to choose an unambiguous comparison or run the full suite. [Git merge-base documentation](https://git-scm.com/docs/git-merge-base)

Chromium verified that activating “Clear package focus” via Enter restores all explanations and returns keyboard focus to the `api` suite selector. The earlier pinned reports preserve the model study evidence. [Release-candidate study report](impact/usability-release-candidate/report.html)

All nine GitHub Actions jobs passed the acceptance suite and package smoke test on commit `6450bbdae57cbe26f0da8e5d82f1e8200e7ac5f0`, covering Windows, macOS, and Linux across Node.js 22, 24, and 26. The PRD’s human usability study remains pending. [Hosted verification run](https://github.com/ParasRana1729/ChangeLens/actions/runs/46830526025)

The real-workspace pilot ran the recommended and full suites at three pinned heads of `b1ff/atlassian-dc-mcp`. Both runs passed at each head. ChangeLens selected one package for each of two package-local edits and all four packages for an edit to their shared dependency. A tooling change triggered full-suite fallback. [Workspace pilot](docs/WORKSPACE-PILOT.md)

### Public repository compatibility check

ChangeLens analyzed three source or test edits in Alibaba Page Agent and recommended the full suite. The root manifest lists individual workspaces, and four package manifests lack their own `test` script. The output identified both reasons. This check exercised the analyzer and report generation against public Git objects. [Upstream comparison](https://github.com/alibaba/page-agent/compare/6ac7c40b6e6a790d8e93571069e39be41b495859...eb4a0ff1e0661e491588a580b44c1dc232b1fc66) · [Fallback report](impact/release/page-agent/report.html)
