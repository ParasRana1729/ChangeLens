import test from 'node:test';
import assert from 'node:assert/strict';
import { buildImpactResponse } from '../src/index.ts';

test('buildImpactResponse formats headline, tone, and consumer badges', () => {
  const response = buildImpactResponse('narrowed', [
    { name: 'shared', selected: true, reason: 'direct' },
    { name: 'api', selected: true, reason: 'consumer' },
  ]);

  assert.equal(response.headline, 'shared (2 suites)');
  assert.equal(response.tone, 'info');
  assert.deepEqual(response.badges, [
    'suite:shared:direct',
    'suite:api:consumer',
  ]);
});

test('buildImpactResponse falls back to repository label when nothing is selected', () => {
  const response = buildImpactResponse('no-changes', [
    { name: 'shared', selected: false, reason: 'unchanged' },
  ]);

  assert.equal(response.headline, 'repository (0 suites)');
  assert.equal(response.tone, 'neutral');
  assert.deepEqual(response.badges, []);
});
