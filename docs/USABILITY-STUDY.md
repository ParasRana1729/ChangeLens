# ChangeLens usability study

Use three different developers who are unfamiliar with the fixture. Ask for permission to keep anonymous notes. Schedule each developer separately and keep the facilitator terminal private. The study uses the same offline report for all three sessions.

## Prepare the report

```sh
npm run study -- prepare
```

Preparation generates the shared-edit comparison from real Git commits and saves the study copy under `impact/usability`. The runner checks that the report stays identical across sessions. Keep `report.html`, `report.json`, and the resulting participant JSON files together.

## Run each session

```sh
npm run study -- session
```

1. Confirm that this is a different developer who is unfamiliar with the fixture and agrees to anonymous notes.
2. Read the prompt below and reveal `report.html` in a fresh browser tab. Press Enter in the facilitator terminal as you reveal it. The participant can use the report and answer out loud.
3. Let the participant work independently. Press Enter as soon as the full answer is given. At one minute the runner ends the timed attempt. Record any partial answer the participant gave before the deadline.
4. Record the suites and the participant’s original explanation. After the timed attempt, ask which paths or labels they found hard to interpret. Record their wording or the label and what they thought it meant. Use only the assigned IDs `P1`, `P2`, and `P3` in the study records.

Read this prompt to each participant.

> Which test suites would you run for this comparison, and why is api in the plan?

## Score and review

An answer qualifies when the participant independently completes it within 60 seconds, names exactly `api`, `shared`, and `ui`, and explains that `api` depends on the directly changed `shared` package. Score the explanation given during the timed attempt. Later comments can explain confusion and inform revisions.

```sh
npm run study -- status
```

The gate stays pending until all three sessions are saved. At least two answers must qualify for the gate to pass. Review misunderstood labels and paths alongside the answers, record the resulting report revisions in the release evidence, and make those revisions before the portfolio demo.

## Run a new round after revisions

Use a new output directory to keep the earlier report and its evidence together. Prepare the new report once, run `session` with each of the three developers, and review the gate from the same directory.

```sh
npm run study -- prepare --out ./impact/usability-round-2
npm run study -- session --out ./impact/usability-round-2
npm run study -- status --out ./impact/usability-round-2
```
