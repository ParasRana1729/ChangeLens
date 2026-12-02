import test from 'node:test';
import assert from 'node:assert/strict';
import { renderActionButton, renderSummaryPanel } from '../src/index.ts';

test('renderActionButton renders accessible button markup', () => {
  const html = renderActionButton({
    label: 'Copy test command',
    action: 'copy',
  });
  assert.equal(
    html,
    '<button type="button" data-action="copy" aria-label="Copy test command">Copy test command</button>',
  );
});

test('renderActionButton marks disabled state', () => {
  const html = renderActionButton({
    label: 'Filter file',
    action: 'filter',
    disabled: true,
  });
  assert.match(html, /disabled aria-disabled="true"/);
});

test('renderSummaryPanel displays shared heading and tone', () => {
  const single = renderSummaryPanel('narrowed', 'ui', 1);
  assert.match(single, /data-tone="info"/);
  assert.match(single, /<h2>ui \(1 suite\)<\/h2>/);
  assert.match(single, /Copy test command/);

  const plural = renderSummaryPanel('narrowed', 'shared', 3);
  assert.match(plural, /<h2>shared \(3 suites\)<\/h2>/);
});
