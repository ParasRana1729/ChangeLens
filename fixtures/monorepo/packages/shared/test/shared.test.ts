import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatImpactLabel,
  normalizePackageId,
  outcomeTone,
} from '../src/types.ts';

test('normalizePackageId trims and lowercases package names', () => {
  assert.equal(normalizePackageId('  UI '), 'ui');
  assert.equal(normalizePackageId('docs-site'), 'docs-site');
});

test('formatImpactLabel formats singular and plural suite counts', () => {
  assert.equal(formatImpactLabel('ui', 1), 'ui (1 suite)');
  assert.equal(formatImpactLabel('shared', 3), 'shared (3 suites)');
});

test('outcomeTone maps outcomes to expected badge tones', () => {
  assert.equal(outcomeTone('narrowed'), 'info');
  assert.equal(outcomeTone('full'), 'warning');
  assert.equal(outcomeTone('no-changes'), 'neutral');
});
