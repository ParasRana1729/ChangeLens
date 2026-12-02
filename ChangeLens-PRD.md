# ChangeLens Product Requirements

Proposed MVP  •  Product owner Paras Rana  •  2 December 2026

> Before pushing a change, a developer wants to know which package test suites to run and what connects each suite to the edit.

Build a local analyzer that compares Git commits in a small TypeScript monorepo. It should produce a reproducible test plan and a browser report that explains the plan. The existing portfolio prototype illustrates the interaction with sample data. The analyzer and its evaluation are planned work.

### Who needs this

The primary user is a contributor to an npm workspace with several packages. They can run every suite, but a small edit often touches only part of the repository. Guessing from filenames can miss a consumer. A reviewer also needs to inspect the same reasoning before accepting a narrower test run.

### What a successful first run looks like

A contributor edits packages/shared/src/types.ts. Both api and ui declare a dependency on shared. ChangeLens recommends the shared, api and ui suites and explains each path. A separate docs-site package stays outside the selection. Editing only the UI button selects just ui.

### First release boundaries

| **Ship in the MVP** | **Defer until the selection rules are validated** |
| --- | --- |
| Local Git comparison, npm workspace discovery and declared package dependencies. | Other package managers, import-level inference, runtime dependency discovery and cross-repository graphs. |
| Package-level recommendations, one explanation per affected suite and a full-suite fallback. | Individual test prediction, coverage-based selection, persistent indexing and SQLite. |
| A CLI summary and a local interactive report generated from the same analysis. | Automatic test execution, hosted accounts, pull-request comments and required CI checks. |

## How ChangeLens makes a recommendation

> Analyze a committed branch against its merge base with a user-specified base ref. Record both immutable commit IDs. Package ownership and dependency declarations come from the analyzed head snapshot.

### Repository contract

Start with one root npm workspace using packages/\*, unique package names, a root test script that runs the entire repository suite, and a test script for each supported package. The v1 owner rule is the package directory. Its src/ and test/ trees are eligible for narrowed recommendations. Every cross-package dependency used by code or tests must be declared in the consuming package manifest.

### Decision order

| **Order** | **Condition** | **User-visible result** |
| --- | --- | --- |
| 1 | Git cannot resolve a ref or merge base, or the snapshot cannot be read. | Return an error with a corrective action. Suppress the test plan. |
| 2 | The comparison contains zero changed files. | Report “No changes” and show the compared commits. |
| 3 | Any file is deleted, renamed, outside eligible trees, or affects a manifest, lockfile or build/test configuration. | Recommend the root full suite if its test script exists. Otherwise report a setup error. Name the triggering path and reason. This overrides narrower matches. |
| 4 | The workspace layout or test setup falls outside the supported contract. | Use the full-suite recommendation when the root suite is defined. Otherwise request a valid root test script. |
| 5 | All changes are eligible additions or edits. | Select each owning package and every direct or transitive consumer. Deduplicate suites, then sort by package name. |

### Evidence for each selected suite

Match local names in dependencies, devDependencies, peerDependencies and optionalDependencies. Follow edges from a changed package to packages that declare it. Stop revisiting a package when traversing a cycle. For each changed file and affected suite, keep one shortest chain. Break ties by file path, then package names in lexical order.

A sample path is packages/shared/src/types.ts → shared → api. Read the last step as “api depends on shared.” A direct edit to api needs only the file and its owning package.

## The contributor experience

> The CLI answers the question in the terminal. The report lets the contributor inspect a recommendation without reading a wall of dependency edges. Both surfaces use one saved analysis result.

### Run an analysis

```bash
changelens analyze --base main --head HEAD --out ./impact
```

Require a local Git repository and an explicit base ref. Default head to HEAD. Read committed objects without checking out another branch. If the working tree is dirty, say that local edits are excluded and identify the analyzed head. Write report files only in the chosen output directory.

### Read and inspect the report

| **Interaction** | **Required behavior** |
| --- | --- |
| Open the report | Show outcome, compared commits, selected suite count and total suite count. Put the recommended suite names or full-suite action above the graph. |
| Choose a changed file | Highlight its owning package and consumers. Update the explanation beside the graph. Keep the overall multi-file test plan visible and stable. |
| Inspect a suite | Identify whether the package changed directly or consumes a changed package. Show the chain as readable text as well as a diagram. |
| Review a fallback | Show the triggering file and reason above the full-suite command. Make clear that a narrower selection could omit affected behavior. |
| Use keyboard or small screen | Every selector and copy control works by keyboard, shows focus, and has a text label. Stack the explanation below the graph on mobile. Support reduced motion. |

### Output contract

Write report.json with a schema version, merge-base and head IDs, changed paths and statuses, outcome, selected packages, evidence paths and fallback reasons. Generate a self-contained report.html that opens locally with the same decisions. Present npm test for a full run or the applicable npm test --workspace \<name\> commands for a narrowed run.

A valid recommendation, including a fallback or empty diff, exits successfully. Invalid inputs and write failures exit nonzero with an actionable message. Generate each report from a complete snapshot and avoid presenting partial output as a successful run.

## Acceptance and release evidence

> Use a checked-in fixture with four packages. Both api and ui consume shared. docs-site is independent. Each package has one test suite, and the root test command runs all four.

| **Scenario** | **Expected decision or observable behavior** |
| --- | --- |
| Edit a UI button | Select ui only. Its path ends at the directly edited package. |
| Edit a shared type | Select shared, api and ui. Both consumer paths cite shared. Exclude docs-site. |
| Add a second affected file | Return the union of affected packages. Each suite appears once. Switching the file filter leaves this union intact. |
| Add an indirect consumer or a cycle | Reach the indirect consumer through its intermediate package. A cycle terminates and produces one entry per suite. |
| Edit UI plus the root test config | Full suite wins. The report names the config file. A deleted source file or changed manifest also triggers fallback. |
| Use identical commits or an invalid base | Identical commits yield “No changes.” An unknown ref yields an error that identifies the ref. |
| Run twice on the same commits | CLI, JSON and HTML agree on suites and reasons. Suite ordering and evidence paths repeat. |

### Proposed release gates

To verify correctness, pass every scenario above. Seed at least three deterministic regressions, including one in a transitive consumer. Run the full suite and the recommended suites at the same head. A full-suite failure that none of the recommended suites catches blocks release. Report the number of seeded cases tested.

For the UI-only fixture, require selection of one of four suites. Record actual selected and full-suite durations separately over five runs on the same machine. Publish the median and analyzer overhead, including the machine and repository size. Use measured durations for any speed claim.

To check usability, ask three developers unfamiliar with the fixture to identify the suite and explain its inclusion. Target at least two correct unaided answers within one minute. Record misunderstood paths or labels and revise the report before the portfolio demo.

## Delivery plan and product risks

> Build the first complete example before expanding repository support. Each milestone ends with something the project owner can run or inspect.

| **Milestone** | **Exit criterion** |
| --- | --- |
| 1  Prove the interaction | Create the four-package fixture and hand-author one example report. A reader can tell why a shared edit reaches api and ui. |
| 2  Replace sample data | Read a real Git comparison and workspace manifests. Generate deterministic JSON for the UI-only, shared-edit and fallback cases. |
| 3  Connect the interface | Render the report from generated JSON. Trace a selected suite by keyboard and copy its command. Verify that opening the HTML requires no server or network connection. |
| 4  Validate and demonstrate | Pass the release gates, record the evaluation results and demo three real commit comparisons, including a full-suite fallback. |

### Risks and release decisions

**Incomplete dependency declarations.**  The graph can miss consumers when a package imports an undeclared dependency. State the manifest assumption in every narrowed report. If a validation case exposes a missed consumer, fix the contract or add a fallback before recommending that repository.

**Repository scripts can do arbitrary work.**  Analyze Git objects and parse manifests as data. Display commands for the developer to run. Escape repository-controlled text in HTML and treat package names as arguments when formatting copyable commands.

**No measurable time saving.**  Small suites may run faster together than separate invocations. Record this result honestly. An explainable plan still has value for local development. Automated CI selection needs evidence from larger repositories.

### Decision after the MVP

Try a second real repository and record why comparisons fall back. If undeclared imports cause missed failures, prioritize import discovery. If most valid changes are eligible but full package suites still dominate runtime, investigate test-level coverage. Keep CI enforcement deferred until shadow runs support it.
