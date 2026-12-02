import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scoreResponse, summarizeSessions } from '../scripts/usability.mjs';

const response = {
  suites: ['ui', 'API', 'shared'],
  correctExplanation: true,
  unaided: true,
  completed: true,
  elapsedMs: 60_000,
};

test('a correct, unaided response completed at exactly one minute qualifies', () => {
  assert.deepEqual(scoreResponse(response), { correctSuites: true, onTime: true, qualifies: true });
});

test('missing or extra suites, a wrong explanation, or assistance blocks qualification', () => {
  for (const differences of [
    { suites: ['api', 'shared'] },
    { suites: [...response.suites, 'docs-site'] },
    { correctExplanation: false },
    { unaided: false },
  ]) {
    assert.equal(scoreResponse({ ...response, ...differences }).qualifies, false);
  }
});

test('late or unfinished responses do not qualify', () => {
  for (const differences of [{ elapsedMs: 60_001 }, { completed: false }]) {
    const score = scoreResponse({ ...response, ...differences });
    assert.equal(score.onTime, false);
    assert.equal(score.qualifies, false);
  }
});

test('the gate waits for three sessions and requires two qualifying answers', () => {
  const missed = { ...response, correctExplanation: false };
  assert.deepEqual(summarizeSessions([]), { status: 'pending', recorded: 0, qualifying: 0 });
  assert.deepEqual(summarizeSessions([response, response]), { status: 'pending', recorded: 2, qualifying: 2 });
  assert.deepEqual(summarizeSessions([response, missed, response]), { status: 'passed', recorded: 3, qualifying: 2 });
  assert.deepEqual(summarizeSessions([missed, response, missed]), { status: 'missed', recorded: 3, qualifying: 1 });
});
