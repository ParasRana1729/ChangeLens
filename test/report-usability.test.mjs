import assert from 'node:assert/strict';
import test from 'node:test';
import { renderReport } from '../src/report.mjs';

const MERGE_BASE = '1111111111111111111111111111111111111111';
const HEAD = '2222222222222222222222222222222222222222';

function makeAnalysis(overrides = {}) {
  return {
    schemaVersion: 1,
    mergeBase: MERGE_BASE,
    head: HEAD,
    changedFiles: [{ path: 'packages/shared/src/types.ts', status: 'M' }],
    outcome: 'narrowed',
    packages: [
      { name: 'api', directory: 'packages/api', hasTest: true },
      { name: 'docs-site', directory: 'packages/docs-site', hasTest: true },
      { name: 'shared', directory: 'packages/shared', hasTest: true },
      { name: 'ui', directory: 'packages/ui', hasTest: true },
    ],
    selectedPackages: ['api', 'shared', 'ui'],
    evidence: [
      { file: 'packages/shared/src/types.ts', suite: 'api', chain: ['shared', 'api'] },
      { file: 'packages/shared/src/types.ts', suite: 'shared', chain: ['shared'] },
      { file: 'packages/shared/src/types.ts', suite: 'ui', chain: ['shared', 'ui'] },
    ],
    fallbackReasons: [],
    dependencies: [
      { dependency: 'shared', consumer: 'api' },
      { dependency: 'shared', consumer: 'ui' },
    ],
    totalSuiteCount: 4,
    dirty: false,
    commands: [
      { packageName: 'api', command: 'npm test --workspace api' },
      { packageName: 'shared', command: 'npm test --workspace shared' },
      { packageName: 'ui', command: 'npm test --workspace ui' },
    ],
    assumption: 'The plan assumes each consuming package declares every cross-package dependency used by its code or tests.',
    ...overrides,
  };
}

function makeTransitiveAnalysis() {
  return makeAnalysis({
    packages: [
      { name: 'api', directory: 'packages/api', hasTest: true },
      { name: 'app', directory: 'packages/app', hasTest: true },
      { name: 'docs-site', directory: 'packages/docs-site', hasTest: true },
      { name: 'shared', directory: 'packages/shared', hasTest: true },
      { name: 'ui', directory: 'packages/ui', hasTest: true },
    ],
    selectedPackages: ['api', 'app', 'shared', 'ui'],
    evidence: [
      { file: 'packages/shared/src/types.ts', suite: 'api', chain: ['shared', 'api'] },
      { file: 'packages/shared/src/types.ts', suite: 'app', chain: ['shared', 'ui', 'app'] },
      { file: 'packages/shared/src/types.ts', suite: 'shared', chain: ['shared'] },
      { file: 'packages/shared/src/types.ts', suite: 'ui', chain: ['shared', 'ui'] },
    ],
    dependencies: [
      { dependency: 'shared', consumer: 'api' },
      { dependency: 'shared', consumer: 'ui' },
      { dependency: 'ui', consumer: 'app' },
    ],
    totalSuiteCount: 5,
    commands: [
      { packageName: 'api', command: 'npm test --workspace api' },
      { packageName: 'app', command: 'npm test --workspace app' },
      { packageName: 'shared', command: 'npm test --workspace shared' },
      { packageName: 'ui', command: 'npm test --workspace ui' },
    ],
  });
}

function makeMixedAllFilesAnalysis() {
  return makeAnalysis({
    changedFiles: [
      { path: 'packages/shared/src/types.ts', status: 'M' },
      { path: 'packages/ui/src/button.ts', status: 'M' },
    ],
    packages: [
      { name: 'api', directory: 'packages/api', hasTest: true },
      { name: 'app', directory: 'packages/app', hasTest: true },
      { name: 'docs-site', directory: 'packages/docs-site', hasTest: true },
      { name: 'shared', directory: 'packages/shared', hasTest: true },
      { name: 'ui', directory: 'packages/ui', hasTest: true },
    ],
    selectedPackages: ['api', 'app', 'shared', 'ui'],
    evidence: [
      { file: 'packages/shared/src/types.ts', suite: 'api', chain: ['shared', 'api'] },
      { file: 'packages/shared/src/types.ts', suite: 'app', chain: ['shared', 'ui', 'app'] },
      { file: 'packages/shared/src/types.ts', suite: 'shared', chain: ['shared'] },
      { file: 'packages/shared/src/types.ts', suite: 'ui', chain: ['shared', 'ui'] },
      { file: 'packages/ui/src/button.ts', suite: 'app', chain: ['ui', 'app'] },
      { file: 'packages/ui/src/button.ts', suite: 'ui', chain: ['ui'] },
    ],
    dependencies: [
      { dependency: 'shared', consumer: 'api' },
      { dependency: 'shared', consumer: 'ui' },
      { dependency: 'ui', consumer: 'app' },
    ],
    totalSuiteCount: 5,
    commands: [
      { packageName: 'api', command: 'npm test --workspace api' },
      { packageName: 'app', command: 'npm test --workspace app' },
      { packageName: 'shared', command: 'npm test --workspace shared' },
      { packageName: 'ui', command: 'npm test --workspace ui' },
    ],
  });
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripScriptsAndStyles(html) {
  return html
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function htmlToText(fragment) {
  const withBreaks = fragment
    .replace(/<(?:br|\/p|\/li|\/div|\/h[1-6]|\/tr|\/section|\/aside)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(withBreaks)
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function extractElementById(html, id) {
  const visible = stripScriptsAndStyles(html);
  const openRe = new RegExp(`<([a-z0-9]+)\\b[^>]*\\bid=["']${escapeRegExp(id)}["'][^>]*>`, 'i');
  const openMatch = openRe.exec(visible);
  if (!openMatch) return '';
  const tagName = openMatch[1].toLowerCase();
  const start = openMatch.index;
  const tagRe = new RegExp(`<\\/?${tagName}\\b[^>]*>`, 'gi');
  tagRe.lastIndex = openMatch.index + openMatch[0].length;
  let depth = 1;
  let match;
  while ((match = tagRe.exec(visible)) !== null) {
    if (match[0].startsWith('</')) {
      depth -= 1;
      if (depth === 0) {
        return visible.slice(start, match.index + match[0].length);
      }
    } else if (!match[0].endsWith('/>')) {
      depth += 1;
    }
  }
  return visible.slice(start);
}

function extractRecommendationSection(html) {
  const visible = stripScriptsAndStyles(html);
  const match = /<section\b[^>]*\bclass=["'][^"']*\brecommendation\b[^"']*["'][^>]*>[\s\S]*?<\/section>/i.exec(visible);
  return match ? match[0] : visible;
}

function extractExplanationSuiteOrder(explanationHtml, expectedPackages) {
  const pkgSet = new Set(expectedPackages);
  const ordered = [];
  const pkgClassRe = /<([a-z0-9]+)\b[^>]*\bclass=["'][^"']*\bexplain-pkg\b[^"']*["'][^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = pkgClassRe.exec(explanationHtml)) !== null) {
    const label = htmlToText(match[2]).trim();
    if (pkgSet.has(label) && !ordered.includes(label)) {
      ordered.push(label);
    }
  }
  if (ordered.length === expectedPackages.length) {
    return ordered;
  }

  // Fallback if class names change: inspect plain text with slash-delimited paths stripped.
  const textWithoutPaths = htmlToText(explanationHtml).replace(
    /[a-z0-9._-]+(?:\/[a-z0-9._-]+)+/gi,
    ' ',
  );
  return [...expectedPackages]
    .map((pkg) => {
      const m = new RegExp(`(?:^|\\s)${escapeRegExp(pkg)}(?=\\s|:|\\b)`, 'm').exec(textWithoutPaths);
      return { pkg, index: m ? m.index : Number.POSITIVE_INFINITY };
    })
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.pkg);
}

function assertAppearsBefore(order, earlier, later, context) {
  const earlierIdx = order.indexOf(earlier);
  const laterIdx = order.indexOf(later);
  assert.notEqual(earlierIdx, -1, `${context}: expected ${earlier} in [${order.join(', ')}]`);
  assert.notEqual(laterIdx, -1, `${context}: expected ${later} in [${order.join(', ')}]`);
  assert.ok(
    earlierIdx < laterIdx,
    `${context}: expected ${earlier} before ${later}, got [${order.join(', ')}]`,
  );
}

function assertAlphabeticalCommandOrder(html, expectedPackages) {
  const recText = htmlToText(extractRecommendationSection(html));
  const sorted = [...expectedPackages].sort((a, b) => a.localeCompare(b));
  let previousIndex = -1;
  for (const pkg of sorted) {
    const cmd = `npm test --workspace ${pkg}`;
    const idx = recText.indexOf(cmd);
    assert.notEqual(idx, -1, `Expected command "${cmd}" in recommendation section`);
    assert.ok(
      idx > previousIndex,
      `Expected alphabetical command order [${sorted.join(', ')}], but "${cmd}" appeared out of order`,
    );
    previousIndex = idx;
  }
}

test('one-file report puts direct edit before consumers, states ownership and dependency direction in plain language, and keeps alphabetical commands', () => {
  const html = renderReport(makeAnalysis());
  assert.doesNotMatch(html, /<(?:script|link|img)[^>]+(?:src|href)\s*=\s*["']https?:\/\//i);

  const explanationHtml = extractElementById(html, 'explanation-panel');
  assert.ok(explanationHtml, 'Expected #explanation-panel in rendered HTML');
  const explainText = htmlToText(explanationHtml);

  const order = extractExplanationSuiteOrder(explanationHtml, ['api', 'shared', 'ui']);
  assertAppearsBefore(order, 'shared', 'api', 'one-file explanation');
  assertAppearsBefore(order, 'shared', 'ui', 'one-file explanation');

  assert.match(explainText, /packages\/shared\/src\/types\.ts/);
  assert.match(
    explainText,
    /\bshared\b[^\n]*\bowns\b|\bowns\b[^\n]*\bchanged file\b|\b(?:owned by|belongs to)\b[^\n]*\bshared\b/i,
    'Expected plain-language file ownership for shared',
  );
  assert.match(
    explainText,
    /\bapi\b[^\n]*(?:\bdepends on\b|\bdeclares a dependency on\b|\bconsumes\b)[^\n]*\bshared\b|\bshared\b[^\n]*(?:\bconsumed by\b|\bdepended on by\b)[^\n]*\bapi\b/i,
    'Expected plain-language dependency direction from api to shared',
  );
  assert.match(
    explainText,
    /\bui\b[^\n]*(?:\bdepends on\b|\bdeclares a dependency on\b|\bconsumes\b)[^\n]*\bshared\b|\bshared\b[^\n]*(?:\bconsumed by\b|\bdepended on by\b)[^\n]*\bui\b/i,
    'Expected plain-language dependency direction from ui to shared',
  );
  assert.doesNotMatch(
    explainText,
    /packages\/shared\/src\/types\.ts\s*(?:→|->)\s*shared\s*(?:→|->)\s*(?:api|ui)/,
    'Explanation must not connect file -> owner -> consumer with identical unlabeled arrows',
  );

  assertAlphabeticalCommandOrder(html, ['api', 'shared', 'ui']);
});

test('one-file report with transitive consumer puts direct edit first and explains transitive dependency direction cleanly', () => {
  const html = renderReport(makeTransitiveAnalysis());
  const explanationHtml = extractElementById(html, 'explanation-panel');
  assert.ok(explanationHtml, 'Expected #explanation-panel in rendered HTML');
  const explainText = htmlToText(explanationHtml);

  const order = extractExplanationSuiteOrder(explanationHtml, ['api', 'app', 'shared', 'ui']);
  assertAppearsBefore(order, 'shared', 'api', 'transitive one-file explanation');
  assertAppearsBefore(order, 'shared', 'app', 'transitive one-file explanation');
  assertAppearsBefore(order, 'shared', 'ui', 'transitive one-file explanation');

  assert.match(explainText, /packages\/shared\/src\/types\.ts/);
  assert.match(
    explainText,
    /\bapp\b[^\n]*(?:\bdepends on\b|\bdeclares a dependency on\b|\bconsumes\b)[^\n]*\bui\b|\bui\b[^\n]*(?:\bconsumed by\b|\bdepended on by\b)[^\n]*\bapp\b/i,
    'Expected plain-language transitive dependency direction from app to ui',
  );
  assert.match(
    explainText,
    /\bapp\b[\s\S]*\bshared\b|\bshared\b[\s\S]*\bapp\b/i,
    'Expected transitive explanation to connect app back to direct edit in shared',
  );
  assert.doesNotMatch(
    explainText,
    /packages\/shared\/src\/types\.ts\s*(?:→|->)\s*shared\s*(?:→|->)\s*ui\s*(?:→|->)\s*app/,
    'Transitive explanation must not rely on bare unlabeled multi-hop arrows',
  );

  assertAlphabeticalCommandOrder(html, ['api', 'app', 'shared', 'ui']);
});

test('all-files report puts direct edits before pure consumers, covers mixed direct/consumer usage, and keeps evidence and alphabetical commands', () => {
  const html = renderReport(makeMixedAllFilesAnalysis());
  const explanationHtml = extractElementById(html, 'explanation-panel');
  assert.ok(explanationHtml, 'Expected #explanation-panel in rendered HTML');
  const explainText = htmlToText(explanationHtml);

  const order = extractExplanationSuiteOrder(explanationHtml, ['api', 'app', 'shared', 'ui']);
  assertAppearsBefore(order, 'shared', 'api', 'all-files explanation');
  assertAppearsBefore(order, 'shared', 'app', 'all-files explanation');
  assertAppearsBefore(order, 'ui', 'api', 'all-files mixed direct/consumer explanation');
  assertAppearsBefore(order, 'ui', 'app', 'all-files mixed direct/consumer explanation');

  assert.match(explainText, /packages\/shared\/src\/types\.ts/);
  assert.match(explainText, /packages\/ui\/src\/button\.ts/);
  assert.match(
    explainText,
    /\bui\b[\s\S]*(?:direct edit|owns[^\n]*changed file)[\s\S]*(?:consumer|depends on|consumes)|(?:direct edit[^\n]*consumer|direct edit\s*&\s*consumer)/i,
    'Expected mixed direct/consumer usage for ui to explain both direct ownership and consumer impact',
  );

  const recText = htmlToText(extractRecommendationSection(html));
  assert.doesNotMatch(recText, /docs-site/);
  assertAlphabeticalCommandOrder(html, ['api', 'app', 'shared', 'ui']);
});

test('narrowed reports give a clear suite focus instruction and avoid ambiguous package or selected-by-this-file labels', () => {
  for (const [label, analysis] of [
    ['one-file', makeAnalysis()],
    ['all-files', makeMixedAllFilesAnalysis()],
  ]) {
    const html = renderReport(analysis);
    const visibleText = htmlToText(stripScriptsAndStyles(html));

    assert.doesNotMatch(
      visibleText,
      /Select a package to inspect its shortest path\./i,
      `${label}: old ambiguous package prompt should be replaced`,
    );
    assert.doesNotMatch(
      visibleText,
      /\bselected by this file\b/i,
      `${label}: should not describe both owners and consumers as "selected by this file"`,
    );
    assert.match(
      visibleText,
      /(?:select|click|choose)\s+(?:a|any)\s+(?:suite|package)\b[^\n]*(?:focus|filter|isolat|highlight|only|command|explanation)|\bfocus\b[^\n]*(?:suite|package)\b/i,
      `${label}: expected a clear focus instruction`,
    );
  }
});

test('renderReport preserves full-suite fallback, no-changes output, determinism, and HTML escaping', () => {
  const fullHtml = renderReport(
    makeAnalysis({
      outcome: 'full',
      changedFiles: [{ path: 'tsconfig.json', status: 'M' }],
      selectedPackages: [],
      evidence: [],
      fallbackReasons: [{ path: 'tsconfig.json', reason: 'Root configuration file changed.' }],
      commands: [{ packageName: null, command: 'npm test' }],
      assumption: null,
    }),
  );
  const fullText = htmlToText(stripScriptsAndStyles(fullHtml));
  assert.match(fullText, /tsconfig\.json/);
  assert.match(fullText, /Root configuration file changed\./);
  assert.match(fullText, /npm test/);

  const emptyHtml = renderReport(
    makeAnalysis({
      changedFiles: [],
      outcome: 'no-changes',
      selectedPackages: [],
      evidence: [],
      fallbackReasons: [],
      commands: [],
      assumption: null,
    }),
  );
  const emptyText = htmlToText(stripScriptsAndStyles(emptyHtml));
  assert.match(emptyText, /No changes/i);
  assert.doesNotMatch(emptyText, /npm test --workspace/);

  const escapingInput = makeAnalysis({
    changedFiles: [{ path: "packages/shared/src/a&'<b>.ts", status: 'M' }],
    evidence: [
      { file: "packages/shared/src/a&'<b>.ts", suite: 'api', chain: ['shared', 'api'] },
      { file: "packages/shared/src/a&'<b>.ts", suite: 'shared', chain: ['shared'] },
    ],
    selectedPackages: ['api', 'shared'],
    commands: [
      { packageName: 'api', command: 'npm test --workspace api' },
      { packageName: 'shared', command: 'npm test --workspace shared' },
    ],
  });
  const first = renderReport(escapingInput);
  const second = renderReport(escapingInput);
  assert.equal(first, second, 'renderReport output must be deterministic');
  assert.doesNotMatch(stripScriptsAndStyles(first), /a&'<b>\.ts/);
  assert.match(stripScriptsAndStyles(first), /a&amp;&#39;&lt;b&gt;\.ts/);
});
