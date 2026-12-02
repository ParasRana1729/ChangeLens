# ChangeLens usability rehearsal with Gemini 4 Hydrogen High

Three independent Gemini 4 Hydrogen High sessions received the same prepared report and participant prompt. Each session was asked to use only the report and to answer without hints.

> Which test suites would you run for this comparison, and why is api in the plan?

The report’s SHA-256 was `4efadf68e8d3f4c7d8b84547418f3657b853338fa41308f9177f67fa31fe3580`. [Prepared report](../impact/usability/report.html)

## Results

| Session | Suites named | Why `api` was included | Timing |
| --- | --- | --- | --- |
| H1 | `api`, `shared`, `ui` | `api` depends on `shared`, which owns the edited `types.ts`. | 23.76 s from page visibility through browser close. Response composition was outside that interval. |
| H2 | `shared`, `api`, `ui` | `api` declares a dependency on `shared`, which owns the modified file. | 20.15 s from page visibility through browser close. Response composition was outside that interval. |
| H3 | `api`, `shared`, `ui` | `api` consumes the directly edited `shared` package. | 11.41 s from page visibility through browser close. Response composition was outside that interval. |

All three sessions inspected the rendered offline report in separate Chromium sessions and identified the correct suites and dependency direction. The browser intervals ended before the final answers, so completion within one minute is unverified for this round.

## Observations

- All three found it unclear what selecting a package adds when the explanation already shows every route. They also noted that alphabetical ordering puts `api` before the directly edited `shared` package.
- H1 and H3 flagged that the same unlabeled arrow connects the changed file to its owner and then connects the owner to its consumers. The second arrow can read as a dependency in the reverse direction.
- H2 and H3 flagged that “selected by this file” describes the owner and its consumers alike. H1 and H2 noted the change in terminology between “suites” and “workspace packages.”

## Round 2 on the revised report

Three new Gemini 4 Hydrogen High sessions received the original prompt and the revised offline report. The report SHA-256 was `0e60d976fa08bf18f39fb4430f4c7536253b0063bba9dd187107d0d9cc2a1852`. [Revised study report](../impact/usability-round-2/report.html)

The timing protocol starts at report visibility and ends when the participant submits its answer with a tool timestamp. A response qualifies if it independently names exactly `api`, `shared`, and `ui`, explains that `api` depends on the directly edited `shared` package, and arrives within 60 seconds. The model round uses the original target of at least two qualifying responses out of three.

| Session | Suites named | Explanation | Time | Qualifies |
| --- | --- | --- | --- | --- |
| R2-1 | `api`, `shared`, `ui` | `api` depends on `shared`, which owns the edited `types.ts`. | 45.632 s | Yes |
| R2-2 | `api`, `shared`, `ui` | `api` depends on the directly edited `shared` package. | 12.596 s | Yes |
| R2-3 | `api`, `shared`, `ui` | `api` depends on `shared`, which owns the modified file. | 57.987 s | Yes |

**Round 2 passed the v0.1.0 usability gate.** The product owner accepted the Hydrogen High participants for this release. All three gave correct unaided answers within 60 seconds.

R2-1 recorded UTC timestamps `2026-12-02T05:09:54.2982688Z` and `2026-12-02T05:10:39.9304577Z`. Its browser session reopened the same report inside the measured window before inspecting it. The initial view was sufficient to answer. In follow-up inspection, the participant flagged that the workspace summary looks interactive and that “Show all packages for current filter” is an unclear label for clearing package focus.

R2-2 recorded UTC timestamps `2026-12-02T05:10:49.779Z` and `2026-12-02T05:11:02.375Z`. It also flagged “Show all packages for current filter” when no file filter was selected. It found the reason for excluding `docs-site` in the collapsed dependency details.

R2-3 recorded UTC timestamps `2026-12-02T05:10:32.186Z` and `2026-12-02T05:11:30.173Z`. Its session reopened the report inside the measured window. The final answer and end timestamp were emitted together. Optional inspection stalled after submission and was cancelled.
