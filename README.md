# ChangeLens

ChangeLens recommends which npm workspace test suites to run for a committed Git change and shows the shortest dependency paths behind the plan. It writes a JSON result and a self-contained HTML report.

## Analyze a change

Use Node.js 22.18 or later and Git. For production use, choose a supported Node.js LTS release. From the root of the npm workspace you want to analyze, run the CLI with the path to this project. [Node.js release schedule](https://nodejs.org/en/about/previous-releases)

```sh
node /path/to/ChangeLens/bin/changelens.mjs analyze --base main --head HEAD --out ./impact
```

To make `changelens` available on your PATH, run `npm install --global .` from the ChangeLens project. Then run this from the workspace you want to analyze.

```sh
changelens analyze --base main --head HEAD --out ./impact
```

To install a release tarball, run `npm install --global ./changelens-0.1.0.tgz`. Use `changelens --version` to confirm which build is on your PATH.

Specify `--base` for every analysis. `--head` defaults to `HEAD` and `--out` defaults to `./impact`. Commit the changes you want included. ChangeLens compares the resolved head to its merge base and reports when local edits are excluded. Run the recommended commands from the workspace root at the analyzed commit.

Open `impact/report.html` directly in a browser. Choose a changed file to highlight its package and the packages that depend on it. Select a suite to read its dependency path, or use its copy button to copy the test command. The test plan above the graph applies to the entire comparison.

## Supported workspaces

Use one root npm workspace with `packages/*`, unique package names, a root `test` script that runs the full suite, and a `test` script in each supported package. Additions and edits under each package's `src/` and `test/` directories are eligible for a package-level plan. Declare every cross-package dependency used by code or tests in the consuming manifest. The analyzer reads `dependencies`, `devDependencies`, `peerDependencies`, and `optionalDependencies` from the committed head.

Deletions, renames, manifest or configuration changes, and files outside the eligible trees trigger a full-suite recommendation. ChangeLens also recommends the full suite if it finds an unsupported workspace layout and a root test script. The report identifies the paths and reasons. Invalid comparisons, ambiguous merge bases, and failed writes exit with an error. For a shallow clone with missing history, fetch the base and enough ancestry to resolve the merge base before retrying. The analyzer reads Git objects and displays test commands for you to run.

The machine-readable `report.json` uses schema version 1. It includes immutable commit IDs, changes with Git statuses, package and dependency records, selected packages, each changed file's shortest chain to each affected suite, fallback reasons, and executable command strings. It uses `narrowed`, `full`, and `no-changes` as outcome values. A `full` result supplies the root `npm test` command.

## Fixture and evaluation

The [shared-edit example](examples/shared-edit.md) shows the explanation for the four-package fixture. Run the automated checks from the ChangeLens project.

```sh
npm test
npm run verify:package
npm run evaluate
npm run demo
```

The tests build temporary Git histories from the fixture. Package verification installs a tarball offline and runs the installed command against a committed change. The evaluation exercises seeded failures and measures the UI-only comparison over five runs. The demo writes three reports under `impact/demo` for a UI edit, a shared type edit, and an edit that requires the full suite. Pass a different destination with `npm run demo -- ./another-directory`. [Release evidence](RELEASE-EVIDENCE.md)

## Usability study

Prepare the offline report, record one timed attempt per developer, and review the gate from the project directory.

```sh
npm run study -- prepare
npm run study -- session
npm run study -- status
```

Run `session` once with each of the three developers. The facilitator guide includes the prompt, rubric, and instructions for recording misunderstood paths and labels. [Facilitator guide](docs/USABILITY-STUDY.md)
