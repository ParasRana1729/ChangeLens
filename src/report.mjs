import {
  escapeHtml,
  normalizeAnalysis,
  safeJsonForScript,
} from './report-escape.mjs';
import { getReportStyles } from './report-styles.mjs';
import {
  buildReportModel,
  describeChainRelation,
  formatChainPlainText,
} from './report-tree.mjs';
import { getReportClientScript } from './report-client.mjs';

function formatSuiteCountText(selected, total) {
  const noun = total === 1 ? 'suite' : 'suites';
  return `${selected} of ${total} ${noun}`;
}

function renderSsrBranch(node, analysis, selectedSet, parentName = null) {
  const relationText = node.isDirect
    ? `file belongs to ${node.name} · direct edit`
    : `depends on ${parentName} · ${node.depth > 1 ? 'transitive consumer' : 'consumer'}`;
  const roleFull = analysis.outcome === 'narrowed' && selectedSet.has(node.name)
    ? `${relationText} · selected`
    : relationText;
  const highlightedClass = selectedSet.has(node.name) || analysis.outcome === 'full'
    ? ' is-highlighted'
    : '';
  const pkgClass = selectedSet.has(node.name) ? 'pkg-node is-selected' : 'pkg-node';
  const cycleHtml = node.cycleBackTargets && node.cycleBackTargets.length > 0
    ? `<span class="cycle-note">${escapeHtml(`↻ cycle to ${node.cycleBackTargets.join(', ')} (stopped)`)}</span>`
    : '';
  const childrenHtml = node.children && node.children.length > 0
    ? `<ul class="route-tree">${node.children.map((c) => renderSsrBranch(c, analysis, selectedSet, node.name)).join('')}</ul>`
    : '';

  return `<li class="route-branch${highlightedClass}">`
    + `<div class="route-node-row">`
    + `<span class="route-arrow" aria-hidden="true">&#x25B8;</span>`
    + `<button type="button" class="${pkgClass}" data-pkg-node="${escapeHtml(node.name)}" aria-pressed="false">${escapeHtml(node.name)}</button>`
    + `<span class="route-role">${escapeHtml(roleFull)}</span>`
    + cycleHtml
    + `</div>`
    + childrenHtml
    + `</li>`;
}

function renderSsrFileGroup(entry, analysis, selectedSet) {
  const headerClass = entry.fallbackReason ? 'route-file-node is-fallback' : 'route-file-node is-active';
  const badgeClass = entry.fallbackReason ? 'status-tag is-amber' : 'status-tag';

  let branchesHtml = '';
  if (entry.fallbackReason) {
    branchesHtml += `<ul class="route-tree"><li class="route-branch is-fallback"><div class="route-node-row">`
      + `<span class="route-arrow" aria-hidden="true">&#x25B8;</span>`
      + `<span class="pkg-node is-fallback-target">Full suite required</span>`
      + `<span class="route-role">${escapeHtml(entry.fallbackReason)}</span>`
      + `</div></li></ul>`;
  }
  if (entry.roots.length > 0) {
    branchesHtml += `<ul class="route-tree">${entry.roots.map((r) => renderSsrBranch(r, analysis, selectedSet)).join('')}</ul>`;
  } else if (!entry.fallbackReason) {
    branchesHtml += `<ul class="route-tree"><li class="route-branch"><div class="route-node-row">`
      + `<span class="route-arrow" aria-hidden="true">&#x25B8;</span>`
      + `<span class="route-role">No affected package suites from this file.</span>`
      + `</div></li></ul>`;
  }

  return `<div class="route-group">`
    + `<div class="${headerClass}">`
    + `<span class="${badgeClass}">${escapeHtml(entry.statusLabel)}</span>`
    + `<span>${escapeHtml(entry.displayPath)}</span>`
    + `</div>`
    + branchesHtml
    + `</div>`;
}

function renderSsrWorkspaceCoverage(analysis, model, selectedSet, visibleEntries) {
  if (analysis.packages.length === 0) return '';
  const visibleSet = new Set();
  const visibleDirect = new Set();
  const visibleConsumer = new Set();
  for (const entry of visibleEntries) {
    for (const suite of entry.affectedSuites) visibleSet.add(suite);
    for (const ev of entry.evidence ?? []) {
      if (!ev.suite) continue;
      visibleSet.add(ev.suite);
      if (Array.isArray(ev.chain) && ev.chain.length === 1) {
        visibleDirect.add(ev.suite);
      } else if (Array.isArray(ev.chain) && ev.chain.length > 1) {
        visibleConsumer.add(ev.suite);
      }
    }
  }

  const pills = analysis.packages.map((pkg) => {
    let cls = 'coverage-pill';
    let label = 'outside plan';
    if (!pkg.hasTest) {
      label = 'no test script';
    } else if (analysis.outcome === 'full') {
      cls += ' is-full';
      label = visibleSet.has(pkg.name) ? 'affected here (full run)' : 'included (full run)';
    } else if (visibleSet.has(pkg.name)) {
      cls += ' is-here';
      const isDir = visibleDirect.has(pkg.name);
      const isCons = visibleConsumer.has(pkg.name);
      if (isDir && isCons) {
        label = 'direct edit & consumer · selected';
      } else if (isDir) {
        label = 'direct edit · selected';
      } else if (isCons) {
        label = 'consumer · selected';
      } else {
        label = 'selected';
      }
    } else if (selectedSet.has(pkg.name)) {
      cls += ' is-other';
      label = 'selected via other file';
    }
    return `<span class="${cls}"><span class="coverage-pill-name">${escapeHtml(pkg.name)}</span><span>${escapeHtml(label)}</span></span>`;
  }).join('');

  return `<div class="workspace-coverage"><p class="coverage-label">Workspace packages (test suites)</p><div class="coverage-list">${pills}</div></div>`;
}

function renderSsrFallbackCard(reasons, title = 'Full-suite fallback', badge = 'Overrides narrowed matches') {
  const reasonsHtml = reasons.length > 0
    ? `<ul class="chain-list">${reasons.map((r) => {
        const text = r.path ? `${r.path} — ${r.reason}` : r.reason;
        return `<li class="chain-item">${escapeHtml(text)}</li>`;
      }).join('')}</ul>`
    : '';
  return `<div class="explain-card">`
    + `<div class="explain-header"><span class="explain-pkg">${escapeHtml(title)}</span><span class="explain-kind is-amber">${escapeHtml(badge)}</span></div>`
    + `<p class="explain-text">At least one change falls outside narrowed package eligibility, so a narrower selection could miss affected behavior.</p>`
    + reasonsHtml
    + `</div>`;
}

function renderSsrExplanation(analysis, model) {
  if (analysis.outcome === 'no-changes' || model.fileEntries.length === 0) {
    return `<h3 class="panel-title">Explanation</h3>`
      + `<p class="panel-subtitle">Empty diff</p>`
      + `<p class="explain-text">Merge base and head point to the same snapshot, so zero suites are needed.</p>`;
  }

  if (model.defaultFile !== '__all__') {
    const activeEntry = model.fileEntries.find((f) => f.path === model.defaultFile) ?? model.fileEntries[0];
    const subtitle = `${escapeHtml(activeEntry.displayPath)} (${escapeHtml(activeEntry.statusLabel)})`;
    const parts = [];

    if (activeEntry.fallbackReason) {
      parts.push(
        `<div class="explain-card">`
        + `<div class="explain-header"><span class="explain-pkg">Triggers full-suite fallback</span><span class="explain-kind is-amber">Full suite</span></div>`
        + `<p class="explain-text">${escapeHtml(activeEntry.fallbackReason)}. A narrower selection could omit affected behavior.</p>`
        + `</div>`
      );
    } else if (analysis.outcome === 'full' && model.extraFallbackReasons.length > 0) {
      parts.push(renderSsrFallbackCard(model.extraFallbackReasons));
    }

    if (activeEntry.evidence.length > 0) {
      for (const ev of activeEntry.evidence) {
        const badge = ev.chain.length <= 1 ? 'Direct edit' : 'Consumes changed package';
        parts.push(
          `<div class="explain-card">`
          + `<div class="explain-header"><span class="explain-pkg">${escapeHtml(ev.suite)}</span><span class="explain-kind">${escapeHtml(badge)}</span></div>`
          + `<p class="explain-text">${escapeHtml(describeChainRelation(ev.chain))}</p>`
          + `<ul class="chain-list"><li class="chain-item">${escapeHtml(formatChainPlainText(ev.file, ev.chain))}</li></ul>`
          + `</div>`
        );
      }
    } else if (!activeEntry.fallbackReason && !(analysis.outcome === 'full' && model.extraFallbackReasons.length > 0)) {
      parts.push(`<p class="explain-text">This file does not map to an affected package test suite.</p>`);
    }

    if (analysis.outcome === 'narrowed' && model.orderedSelectedPackages.length > activeEntry.affectedSuites.length) {
      const otherList = model.orderedSelectedPackages.filter((name) => !activeEntry.affectedSuites.includes(name));
      if (otherList.length > 0) {
        parts.push(
          `<div class="explain-card"><p class="explain-text">${escapeHtml(`Still included from other changed files: ${otherList.join(', ')}.`)}</p></div>`
        );
      }
    }

    return `<h3 class="panel-title">Explanation</h3><p class="panel-subtitle">${subtitle}</p>${parts.join('')}`;
  }

  const subtitle = `All changed files (${model.fileEntries.length})`;
  const cards = [];
  if (analysis.outcome === 'full') {
    cards.push(renderSsrFallbackCard(analysis.fallbackReasons));
  }

  for (const pkgName of model.orderedSelectedPackages) {
    const summary = model.suiteSummaries[pkgName];
    if (!summary) continue;
    const isDirect = summary.directFiles.length > 0;
    const isConsumer = summary.consumerEntries.length > 0;
    const badge = isDirect && isConsumer
      ? 'Direct edit & consumer'
      : isDirect
        ? 'Direct edit'
        : 'Consumes changed package';
    const primaryEntry = isDirect
      ? summary.allEntries.find((ev) => ev.chain.length === 1) ?? summary.allEntries[0]
      : summary.allEntries[0];
    const desc = isDirect && isConsumer
      ? `${pkgName} owns a changed file directly and also depends on another changed package.`
      : primaryEntry
        ? describeChainRelation(primaryEntry.chain)
        : '';
    const chainsHtml = summary.allEntries.length > 0
      ? `<ul class="chain-list">${summary.allEntries.map((ev) => (
          `<li class="chain-item">${escapeHtml(formatChainPlainText(ev.file, ev.chain))}</li>`
        )).join('')}</ul>`
      : '';

    cards.push(
      `<div class="explain-card">`
      + `<div class="explain-header"><span class="explain-pkg">${escapeHtml(pkgName)}</span><span class="explain-kind">${escapeHtml(badge)}</span></div>`
      + (desc ? `<p class="explain-text">${escapeHtml(desc)}</p>` : '')
      + chainsHtml
      + `</div>`
    );
  }

  return `<h3 class="panel-title">Explanation</h3><p class="panel-subtitle">${subtitle}</p>${cards.join('')}`;
}

function renderRecommendationSection(analysis) {
  let recClass = 'recommendation';
  let title = '';
  let summary = '';

  if (analysis.outcome === 'full') {
    recClass += ' is-full';
    title = 'Run full suite';
  } else if (analysis.outcome === 'no-changes') {
    recClass += ' is-empty';
    title = 'No changes';
    summary = 'No files changed between the merge base and analyzed head. No package test suites need to run.';
  } else {
    recClass += ' is-narrowed';
    const n = analysis.selectedSuiteCount;
    title = `Run ${n} ${n === 1 ? 'suite' : 'suites'}`;
    summary = 'Selected suites cover every directly modified package and all declared direct or transitive consumers.';
  }

  const countText = formatSuiteCountText(analysis.selectedSuiteCount, analysis.totalSuiteCount);

  let fallbackBoxHtml = '';
  if (analysis.outcome === 'full') {
    const items = analysis.fallbackReasons.map((fb) => {
      const pathPart = fb.path ? `<span class="fallback-path">${escapeHtml(fb.path)}</span> — ` : '';
      return `<li>${pathPart}${escapeHtml(fb.reason)}</li>`;
    }).join('');
    fallbackBoxHtml = `<div class="fallback-box" role="note">`
      + `<p class="fallback-lead">A narrower selection could omit affected behavior.</p>`
      + (items ? `<ul class="fallback-list">${items}</ul>` : '')
      + `</div>`;
  }

  let suiteStripHtml = '';
  if (analysis.outcome === 'narrowed' && analysis.selectedPackages.length > 0) {
    const chips = analysis.selectedPackages.map((name) => (
      `<button type="button" class="suite-chip" data-suite-chip="${escapeHtml(name)}" aria-pressed="false">${escapeHtml(name)}</button>`
    )).join('');
    suiteStripHtml = `<div class="suite-strip" aria-label="Recommended suites">`
      + `<span class="suite-strip-label">Selected suites</span>${chips}`
      + `</div>`;
  }

  let commandsHtml = '';
  if (analysis.commands.length > 0) {
    const copyAllBtn = analysis.commands.length > 1
      ? `<button type="button" class="copy-btn" data-copy-action="all">Copy all commands</button>`
      : '';
    const rows = analysis.commands.map((cmd, index) => {
      const label = cmd.packageName
        ? `Copy command for ${cmd.packageName}`
        : 'Copy full-suite command';
      return `<div class="command-row">`
        + `<code class="command-code">${escapeHtml(cmd.command)}</code>`
        + `<button type="button" class="copy-btn" data-copy-action="${index}" aria-label="${escapeHtml(label)}">Copy</button>`
        + `</div>`;
    }).join('');

    commandsHtml = `<div class="commands-block">`
      + `<div class="commands-header">`
      + `<h2 class="commands-heading">${analysis.commands.length === 1 ? 'Command to run' : 'Commands to run'}</h2>`
      + copyAllBtn
      + `</div>`
      + `<div class="command-list">${rows}</div>`
      + `</div>`;
  } else if (analysis.outcome !== 'no-changes') {
    commandsHtml = `<div class="commands-block"><p class="explain-text">No runnable test command was provided for this outcome.</p></div>`;
  }

  return `<section class="${recClass}" aria-labelledby="rec-heading">`
    + `<div class="rec-top">`
    + `<h1 id="rec-heading" class="rec-title">${escapeHtml(title)}</h1>`
    + `<span class="rec-count">${escapeHtml(countText)}</span>`
    + `</div>`
    + (summary ? `<p class="rec-summary">${escapeHtml(summary)}</p>` : '')
    + fallbackBoxHtml
    + suiteStripHtml
    + commandsHtml
    + `</section>`;
}

function renderFileControls(model) {
  if (model.fileEntries.length === 0) return '';

  const buttons = [];
  if (model.fileEntries.length > 1) {
    buttons.push(
      `<button type="button" class="file-btn" data-file-value="__all__" aria-pressed="true">`
      + `<span>All changed files (${model.fileEntries.length})</span>`
      + `</button>`
    );
  }

  for (const entry of model.fileEntries) {
    const isDefault = model.defaultFile === entry.path;
    const cls = entry.fallbackReason ? 'file-btn is-fallback' : 'file-btn';
    const fbTag = entry.fallbackReason ? `<span class="status-tag is-amber">fallback</span>` : '';
    buttons.push(
      `<button type="button" class="${cls}" data-file-value="${escapeHtml(entry.path)}" aria-pressed="${isDefault ? 'true' : 'false'}">`
      + `<span class="status-tag">${escapeHtml(entry.statusLabel)}</span>`
      + `<span class="file-btn-path">${escapeHtml(entry.displayPath)}</span>`
      + fbTag
      + `</button>`
    );
  }

  return `<div id="file-controls" class="file-controls" role="group" aria-label="Changed files">${buttons.join('')}</div>`;
}

function renderFooter(analysis) {
  const assumptionHtml = analysis.assumption
    ? `<div class="assumption-note">${escapeHtml(analysis.assumption)}</div>`
    : '';

  let referenceHtml = '';
  if (analysis.packages.length > 0 || analysis.dependencies.length > 0) {
    const pkgRows = analysis.packages.map((pkg) => {
      const deps = analysis.dependencies
        .filter((d) => d.consumer === pkg.name)
        .map((d) => d.dependency);
      const depText = deps.length > 0 ? deps.join(', ') : 'none';
      const testText = pkg.hasTest ? 'yes' : 'no';
      return `<tr>`
        + `<td><code>${escapeHtml(pkg.name)}</code></td>`
        + `<td><code>${escapeHtml(pkg.directory)}</code></td>`
        + `<td>${escapeHtml(testText)}</td>`
        + `<td><code>${escapeHtml(depText)}</code></td>`
        + `</tr>`;
    }).join('');

    referenceHtml = `<details class="ref-details">`
      + `<summary>Workspace packages and declared dependencies (${analysis.packages.length})</summary>`
      + `<table class="ref-table">`
      + `<thead><tr><th>Package</th><th>Directory</th><th>Test script</th><th>Depends on</th></tr></thead>`
      + `<tbody>${pkgRows}</tbody>`
      + `</table>`
      + `</details>`;
  }

  if (!assumptionHtml && !referenceHtml) return '';
  return `<footer class="report-footer">${assumptionHtml}${referenceHtml}</footer>`;
}

/**
 * Renders a self-contained, file://-compatible HTML report from a ChangeLens analysis object.
 * @param {Record<string, any>} rawAnalysis
 * @returns {string}
 */
export function renderReport(rawAnalysis) {
  const analysis = normalizeAnalysis(rawAnalysis);
  const model = buildReportModel(analysis);
  const selectedSet = new Set(analysis.selectedPackages);

  const pageTitle = analysis.outcome === 'full'
    ? `ChangeLens Report — Full suite (${analysis.selectedSuiteCount} of ${analysis.totalSuiteCount})`
    : analysis.outcome === 'no-changes'
      ? `ChangeLens Report — No changes (0 of ${analysis.totalSuiteCount})`
      : `ChangeLens Report — ${analysis.selectedSuiteCount} of ${analysis.totalSuiteCount} suites`;

  const dirtyHtml = analysis.dirty
    ? `<div class="dirty-notice" role="note">Working tree has uncommitted changes. The analysis excludes local edits and uses committed head <code>${escapeHtml(analysis.head)}</code>.</div>`
    : '';

  const initialVisibleEntries = model.defaultFile === '__all__'
    ? model.fileEntries
    : model.fileEntries.filter((entry) => entry.path === model.defaultFile);

  const showExtraFallbacks = (model.defaultFile === '__all__' || model.fileEntries.length === 0)
    && model.extraFallbackReasons.length > 0;

  const extraFallbackHtml = showExtraFallbacks
    ? model.extraFallbackReasons.map((fb) => (
        `<div class="route-group">`
        + `<div class="route-file-node is-fallback"><span class="status-tag is-amber">fallback</span><span>${escapeHtml(fb.path || 'workspace')}</span></div>`
        + `<ul class="route-tree"><li class="route-branch is-fallback"><div class="route-node-row">`
        + `<span class="route-arrow" aria-hidden="true">&#x25B8;</span>`
        + `<span class="route-role">${escapeHtml(fb.reason)}</span>`
        + `</div></li></ul></div>`
      )).join('')
    : '';

  const initialGraphGroups = analysis.outcome === 'no-changes' || (model.fileEntries.length === 0 && model.extraFallbackReasons.length === 0)
    ? `<p class="explain-text">No changed files between merge-base and head.</p>`
    : initialVisibleEntries.map((entry) => renderSsrFileGroup(entry, analysis, selectedSet)).join('') + extraFallbackHtml;

  const initialGraphHtml = `<h3 class="panel-title">Impact routes</h3>`
    + (analysis.outcome === 'narrowed' ? `<p class="panel-subtitle">Select a package to focus its explanation.</p>` : '')
    + initialGraphGroups
    + renderSsrWorkspaceCoverage(analysis, model, selectedSet, initialVisibleEntries);

  const initialExplainHtml = renderSsrExplanation(analysis, model);
  const embeddedJson = safeJsonForScript({ analysis, model });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
<style>${getReportStyles()}</style>
</head>
<body>
<header class="report-header">
  <div class="brand">ChangeLens</div>
  <div class="commit-pair">
    <span>Merge base <code class="commit-id">${escapeHtml(analysis.mergeBase)}</code></span>
    <span aria-hidden="true">&#x2192;</span>
    <span>Head <code class="commit-id">${escapeHtml(analysis.head)}</code></span>
  </div>
</header>
${dirtyHtml}
<main>
  ${renderRecommendationSection(analysis)}
  <section class="workspace-section" aria-labelledby="trace-heading">
    <h2 id="trace-heading" class="section-heading">Changed files and dependency paths</h2>
    ${renderFileControls(model)}
    <div class="analysis-grid">
      <div id="route-graph" class="panel" aria-label="Branching dependency route diagram">
        ${initialGraphHtml}
      </div>
      <aside id="explanation-panel" class="panel" aria-label="Suite selection explanation">
        ${initialExplainHtml}
      </aside>
    </div>
  </section>
</main>
${renderFooter(analysis)}
<div id="live-status" class="sr-only" aria-live="polite"></div>
<script type="application/json" id="changelens-data">${embeddedJson}</script>
<script>${getReportClientScript()}</script>
</body>
</html>
`;
}
