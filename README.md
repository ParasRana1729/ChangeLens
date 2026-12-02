# ChangeLens

**See which test suites a Git change affects.** ChangeLens recommends npm workspace tests and explains why each suite is in the plan. Read the result in your terminal, open the interactive report offline, or use the JSON output in your own tooling.

[Download v0.1.0](https://github.com/ParasRana1729/ChangeLens/releases/tag/v0.1.0) · [Try the demo](#try-the-demo) · [See the release evidence](RELEASE-EVIDENCE.md)

![A change to packages/shared/src/types.ts selects shared, api, and ui. The file belongs to shared, both api and ui depend on shared, and docs-site stays outside the plan.](docs/media/shared-impact-diagram.png)

## Try the demo

Use Node.js 22.18 or later and Git. The demo creates three Git comparisons in a disposable four-package workspace. It needs no project dependencies.

```sh
git clone https://github.com/ParasRana1729/ChangeLens.git
cd ChangeLens
npm run demo
```

Open `impact/demo/shared-edit/report.html` in your browser. Select `api` in the dependency tree to see why it was selected and copy its test command. Use **Clear package focus** to see all the explanations again.

<details>
<summary>Watch the report walkthrough</summary>

![Screen recording of selecting api, clearing package focus, and selecting ui in the offline ChangeLens report.](docs/media/report-walkthrough.gif)

[View a still image of the report](docs/media/shared-impact.png)

</details>

| Example | Expected recommendation | Generated report |
| --- | --- | --- |
| Edit the UI button | Run `ui`. | `impact/demo/ui-only/report.html` |
| Edit the shared type | Run `api`, `shared`, and `ui`. | `impact/demo/shared-edit/report.html` |
| Edit the UI button and root TypeScript config | Run the full suite with `npm test`. | `impact/demo/full-suite/report.html` |

[See how the fallback report explains the `tsconfig.json` change](docs/media/full-suite-fallback.png).

## Use it in your workspace

Install the released tarball and check the installed version.

```sh
npm install --global https://github.com/ParasRana1729/ChangeLens/releases/download/v0.1.0/changelens-0.1.0.tgz
changelens --version
```

From the root of the workspace you want to analyze, compare your committed change against a base branch, tag, or commit.

```sh
changelens analyze --base main --head HEAD --out ./impact
```

`--base` is required. `--head` defaults to `HEAD` and `--out` defaults to `./impact`. ChangeLens compares the resolved head with its merge base and reports when local edits are excluded. If a shallow clone lacks the necessary history, fetch the base and its ancestry before retrying.

- **`report.html`** shows the overall plan, per-file routes, suite explanations, and copyable commands. Open it directly from disk.
- **`report.json`** uses schema version `1` and records immutable commit IDs, changed paths and statuses, selected packages, evidence, fallback reasons, and commands. Its outcome is `narrowed`, `full`, or `no-changes`.

Run the recommended test commands at the analyzed head. An unchanged snapshot requires no tests. Full-suite recommendations use the root `npm test` command. Invalid comparisons and failed writes exit with an error.

## Supported workspaces

Use an npm workspace with `"workspaces": ["packages/*"]`, unique package names, a root `test` script that runs the full suite, and a `test` script in each package. Package-level selection applies to additions and modifications in each package’s `src/` and `test/` directories. Declare all cross-package dependencies used by code or tests in the consuming package’s manifest.

ChangeLens reads Git objects and declarations in `dependencies`, `devDependencies`, `peerDependencies`, and `optionalDependencies` from the committed head. Deletions, renames, manifest or configuration changes, changes outside the eligible trees, and unsupported workspace layouts can trigger a full-suite recommendation. The report explains the reason for each fallback.

## Verification

The release passed the test suite and package-install checks on Windows, macOS, and Linux. The real-workspace pilot ran the recommended and full suites at the same three commits. Both runs passed at every tested head. [Hosted checks](https://github.com/ParasRana1729/ChangeLens/actions/runs/46844150717) · [Workspace pilot](docs/WORKSPACE-PILOT.md)

Run the checks from a ChangeLens checkout.

```sh
npm test
npm run verify:package
npm run evaluate
```

[Release evidence](RELEASE-EVIDENCE.md) · [Usability study guide](docs/USABILITY-STUDY.md) · [Product requirements](ChangeLens-PRD.md)
