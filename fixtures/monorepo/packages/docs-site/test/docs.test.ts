import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDocsNav } from '../src/pages.ts';

test('buildDocsNav formats markdown anchor links', () => {
  const nav = buildDocsNav([
    { slug: 'getting-started', title: 'Getting Started', summary: 'Intro' },
    { slug: 'cli', title: 'CLI Reference', summary: 'Commands' },
  ]);

  assert.deepEqual(nav, [
    '[Getting Started](#getting-started)',
    '[CLI Reference](#cli)',
  ]);
});
