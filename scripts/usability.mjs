import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { writeReports } from '../src/write-reports.mjs';

const participantIds = ['P1', 'P2', 'P3'];
const expectedSuites = ['api', 'shared', 'ui'];
const timeLimitMs = 60_000;
const prompt = 'Which test suites would you run for this comparison, and why is api in the plan?';
const usage = `Usage: npm run study -- <prepare|session|status> [--out <directory>]

  prepare  Generate and pin the offline report for the three sessions
  session  Time and record the next participant with the facilitator
  status   Print the study results and release-gate status

Default output directory: ./impact/usability`;

function matchesSuites(suites) {
  const named = [...new Set(suites.map((name) => name.trim().toLowerCase()))].sort();
  return named.length === expectedSuites.length && expectedSuites.every((name, i) => name === named[i]);
}

export function scoreResponse({ suites, correctExplanation, unaided, completed, elapsedMs }) {
  const correctSuites = matchesSuites(suites);
  const onTime = completed === true && Number.isFinite(elapsedMs) && elapsedMs >= 0 && elapsedMs <= timeLimitMs;
  return { correctSuites, onTime, qualifies: correctSuites && correctExplanation === true && unaided === true && onTime };
}

export function summarizeSessions(sessions) {
  const qualifying = sessions.filter((session) => scoreResponse(session).qualifies).length;
  const status = sessions.length < participantIds.length ? 'pending' : qualifying >= 2 ? 'passed' : 'missed';
  return { status, recorded: sessions.length, qualifying };
}

function hashReport(html) {
  return createHash('sha256').update(html).digest('hex');
}

async function prepare(directory) {
  const temporary = await mkdtemp(join(tmpdir(), 'changelens-usability-'));
  try {
    const demo = fileURLToPath(new URL('./demo.mjs', import.meta.url));
    await promisify(execFile)(process.execPath, [demo, temporary], { windowsHide: true });
    const comparison = join(temporary, 'shared-edit');
    const [html, json] = await Promise.all([
      readFile(join(comparison, 'report.html'), 'utf8'),
      readFile(join(comparison, 'report.json'), 'utf8'),
    ]);
    const analysis = JSON.parse(json);
    const apiEvidence = analysis.evidence.find((item) => item.suite === 'api');
    if (analysis.outcome !== 'narrowed' || !matchesSuites(analysis.selectedPackages) ||
        apiEvidence?.file !== 'packages/shared/src/types.ts' || apiEvidence.chain.join('/') !== 'shared/api') {
      throw new Error('The generated shared-edit report does not match the study task. Check the fixture before preparing a study.');
    }

    await mkdir(dirname(directory), { recursive: true });
    try {
      await mkdir(directory);
    } catch (error) {
      if (error.code === 'EEXIST') {
        throw new Error(`A study directory already exists at ${directory}. Use session or status there, or choose another --out for a new study.`);
      }
      throw error;
    }
    await writeReports(directory, html, `${JSON.stringify({ ...analysis, studyReportSha256: hashReport(html) }, null, 2)}\n`);
    console.log(`Study prepared. Open ${join(directory, 'report.html')} for each participant.`);
    console.log('Gate pending. No participant sessions recorded.');
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function readStudy(directory) {
  const reportPath = join(directory, 'report.html');
  let html;
  let pin;
  try {
    [html, pin] = await Promise.all([
      readFile(reportPath, 'utf8'),
      readFile(join(directory, 'report.json'), 'utf8').then(JSON.parse),
    ]);
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`No prepared study at ${directory}. Run npm run study -- prepare with an unused output directory.`);
    throw error;
  }
  const reportHash = hashReport(html);
  if (reportHash !== pin.studyReportSha256) throw new Error('The study report has changed. Restore the pinned report or prepare a study in a new directory.');

  const sessions = [];
  for (const id of participantIds) {
    const path = join(directory, `${id}.json`);
    let record;
    try {
      record = JSON.parse(await readFile(path, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw new Error(`Could not read the session record at ${path}. ${error.message}`, { cause: error });
    }
    if (record.id !== id || record.reportSha256 !== reportHash) {
      throw new Error(`The session record at ${path} belongs to a different participant or report.`);
    }
    sessions.push(record);
  }
  return { reportPath, reportHash, sessions };
}

function printStatus(sessions) {
  const summary = summarizeSessions(sessions);
  console.log(`Gate ${summary.status}. ${summary.qualifying} qualifying answers from ${summary.recorded} of ${participantIds.length} participants.`);
  for (const record of sessions) {
    const score = scoreResponse(record);
    const time = (record.elapsedMs / 1000).toFixed(3);
    const result = score.qualifies ? 'qualifies' : 'does not qualify';
    console.log(`\n${record.id} | ${time} s | ${result}`);
    console.log(`Suites — ${record.suites.join(', ') || '(none)'}`);
    console.log(`Explanation — ${record.explanation || '(none)'}`);
    console.log(`Misunderstood paths or labels — ${record.observation || '(none reported)'}`);
    if (!score.onTime) console.log('The full answer was incomplete at the deadline.');
    if (!record.unaided) console.log('The participant received assistance.');
  }
}

async function confirm(input, question) {
  while (true) {
    const answer = (await input.question(`${question} [y/n] `)).trim().toLowerCase();
    if (answer === 'y' || answer === 'n') return answer === 'y';
  }
}

async function timeResponse(input) {
  const startedAt = new Date().toISOString();
  const start = performance.now();
  try {
    await input.question('Press Enter as soon as the participant finishes answering. ', { signal: AbortSignal.timeout(timeLimitMs) });
    return { startedAt, elapsedMs: Math.ceil(performance.now() - start), completed: true };
  } catch (error) {
    if (error.name !== 'AbortError') throw error;
    console.log('\nOne minute elapsed. Record any partial response given before the deadline.');
    return { startedAt, elapsedMs: timeLimitMs, completed: false };
  }
}

async function runSession(directory, study) {
  const id = participantIds.find((candidate) => !study.sessions.some((record) => record.id === candidate));
  if (!id) throw new Error('All three sessions are recorded. Use status to review the results.');
  if (!stdin.isTTY) throw new Error('Run session in an interactive terminal with a facilitator and a participant.');

  const input = createInterface({ input: stdin, output: stdout });
  try {
    console.log(`\nFacilitator view for ${id}. Keep this terminal out of the participant's view.`);
    if (!await confirm(input, 'Is this a different developer who is unfamiliar with the fixture and agrees to anonymous notes?')) {
      console.log('Session skipped. No response recorded.');
      return;
    }
    console.log(`Participant prompt\n${prompt}`);
    console.log(`Reveal this report in a fresh browser tab when the participant is ready.\n${study.reportPath}`);
    await input.question('Press Enter when you reveal the report. ');
    const timing = await timeResponse(input);

    const suites = (await input.question('Suite names as stated, separated by commas (blank if none) '))
      .split(',').map((name) => name.trim()).filter(Boolean);
    const explanation = (await input.question('Original explanation in the participant’s words (blank if none) ')).trim();
    const unaided = await confirm(input, 'Did the participant answer without hints or help?');
    const correctExplanation = explanation.length > 0 && await confirm(input,
      'Did the original explanation identify api as a consumer of the directly changed shared package?');
    const observation = (await input.question('Paths or labels the participant misunderstood (blank if none) ')).trim();
    const latestReport = await readFile(study.reportPath, 'utf8');
    if (hashReport(latestReport) !== study.reportHash) throw new Error('The report changed during the session. Restore the pinned report and rerun the session.');

    const record = { id, reportSha256: study.reportHash, ...timing, suites, explanation, unaided, correctExplanation, observation };
    await writeFile(join(directory, `${id}.json`), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' });
    printStatus([...study.sessions, record]);
  } finally {
    input.close();
  }
}

async function main(args) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: { out: { type: 'string', default: './impact/usability' }, help: { type: 'boolean', short: 'h' } },
  });
  if (values.help || positionals.length === 0) {
    console.log(usage);
    return;
  }
  const [command] = positionals;
  if (positionals.length !== 1 || !['prepare', 'session', 'status'].includes(command)) throw new Error(usage);
  if (!values.out.trim()) throw new Error('Provide a nonempty --out directory.');
  const directory = resolve(values.out);
  if (command === 'prepare') {
    await prepare(directory);
    return;
  }

  const study = await readStudy(directory);
  if (command === 'status') printStatus(study.sessions);
  else await runSession(directory, study);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(`ChangeLens usability study — ${error.message}`);
    process.exitCode = 1;
  }
}
