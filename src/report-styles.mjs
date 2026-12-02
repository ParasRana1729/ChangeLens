/**
 * Returns the self-contained CSS for the ChangeLens HTML report.
 * Uses a cool off-white canvas, midnight blue ink, blue-violet selection,
 * restrained amber fallback accents, and pure CSS border connectors.
 * @returns {string}
 */
export function getReportStyles() {
  return `
:root {
  --canvas: #F6F8FC;
  --surface: #FFFFFF;
  --surface-muted: #F0F4FA;
  --ink: #0F1D3A;
  --ink-secondary: #425270;
  --ink-muted: #60708C;
  --line: #DCE3F0;
  --line-strong: #B8C4D9;
  --accent: #4F46E5;
  --accent-strong: #3730A3;
  --accent-soft: #EEF2FF;
  --accent-border: #C7D2FE;
  --amber-ink: #92400E;
  --amber-accent: #D97706;
  --amber-soft: #FFFBEB;
  --amber-border: #FDE68A;
  --font-sans: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace;
}

*, *::before, *::after {
  box-sizing: border-box;
}

html {
  background: var(--canvas);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 16px;
  line-height: 1.5;
  -webkit-text-size-adjust: 100%;
}

body {
  margin: 0;
  padding: 24px 32px 48px;
  max-width: 1140px;
}

code, pre, .mono {
  font-family: var(--font-mono);
  font-size: 0.84em;
}

button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}

button:focus-visible,
summary:focus-visible,
a:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* Header */
.report-header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 24px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.brand {
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--ink);
}

.commit-pair {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  font-size: 0.8125rem;
  color: var(--ink-secondary);
}

.commit-id {
  display: inline-block;
  padding: 1px 6px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 4px;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.dirty-notice {
  margin-top: 14px;
  padding: 10px 14px;
  background: var(--amber-soft);
  border: 1px solid var(--amber-border);
  border-left: 3px solid var(--amber-accent);
  border-radius: 4px;
  font-size: 0.875rem;
  color: var(--amber-ink);
}

/* Recommendation Hero */
.recommendation {
  margin-top: 18px;
  padding: 20px 22px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 6px;
}

.recommendation.is-full {
  border-left: 4px solid var(--amber-accent);
}

.recommendation.is-narrowed {
  border-left: 4px solid var(--accent);
}

.recommendation.is-empty {
  border-left: 4px solid var(--line-strong);
}

.rec-top {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 16px;
}

.rec-title {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 650;
  line-height: 1.25;
  letter-spacing: -0.02em;
  color: var(--ink);
}

.rec-count {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink-secondary);
  font-family: var(--font-mono);
}

.rec-summary {
  margin: 6px 0 0;
  font-size: 0.9375rem;
  color: var(--ink-secondary);
  max-width: 72ch;
}

/* Fallback block above command */
.fallback-box {
  margin-top: 14px;
  padding: 12px 14px;
  background: var(--amber-soft);
  border: 1px solid var(--amber-border);
  border-radius: 4px;
  color: var(--amber-ink);
}

.fallback-lead {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 600;
}

.fallback-list {
  margin: 8px 0 0;
  padding-left: 18px;
  font-size: 0.875rem;
}

.fallback-list li + li {
  margin-top: 4px;
}

.fallback-path {
  font-family: var(--font-mono);
  font-weight: 600;
  overflow-wrap: anywhere;
}

/* Suite pills in stable recommendation */
.suite-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 14px;
}

.suite-strip-label {
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ink-secondary);
  margin-right: 4px;
}

.suite-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--accent-strong);
  transition: background-color 120ms ease, border-color 120ms ease;
}

.suite-chip:hover {
  background: #E0E7FF;
  border-color: var(--accent);
}

.suite-chip[aria-pressed="true"] {
  background: var(--accent);
  border-color: var(--accent);
  color: #FFFFFF;
}

/* Commands */
.commands-block {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.commands-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.commands-heading {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--ink);
}

.command-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.command-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 8px 10px;
  background: var(--surface-muted);
  border: 1px solid var(--line);
  border-radius: 4px;
}

.command-code {
  font-family: var(--font-mono);
  font-size: 0.84375rem;
  color: var(--ink);
  overflow-wrap: anywhere;
  user-select: all;
}

.copy-btn {
  flex-shrink: 0;
  padding: 4px 10px;
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ink);
  transition: border-color 120ms ease, background-color 120ms ease;
}

.copy-btn:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-strong);
}

.copy-btn.is-copied {
  border-color: var(--accent);
  background: var(--accent);
  color: #FFFFFF;
}

/* Interactive Section */
.workspace-section {
  margin-top: 22px;
}

.section-heading {
  margin: 0 0 10px;
  font-size: 1rem;
  font-weight: 650;
  color: var(--ink);
}

.file-controls {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.file-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  padding: 6px 11px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 0.8125rem;
  color: var(--ink-secondary);
  text-align: left;
  transition: border-color 120ms ease, background-color 120ms ease;
}

.file-btn:hover {
  border-color: var(--line-strong);
  color: var(--ink);
}

.file-btn[aria-pressed="true"] {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent-strong);
  font-weight: 600;
}

.file-btn.is-fallback[aria-pressed="true"] {
  background: var(--amber-soft);
  border-color: var(--amber-accent);
  color: var(--amber-ink);
}

.file-btn-path {
  font-family: var(--font-mono);
  overflow-wrap: anywhere;
}

.status-tag {
  flex-shrink: 0;
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 0.72rem;
  font-weight: 600;
  background: var(--surface-muted);
  color: var(--ink-secondary);
  border: 1px solid var(--line);
}

.status-tag.is-amber {
  background: var(--amber-soft);
  color: var(--amber-ink);
  border-color: var(--amber-border);
}

/* Split Graph + Explanation */
.analysis-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 16px 18px;
  min-width: 0;
}

.panel-title {
  margin: 0 0 4px;
  font-size: 0.9375rem;
  font-weight: 650;
  color: var(--ink);
}

.panel-subtitle {
  margin: 0 0 14px;
  font-size: 0.8125rem;
  color: var(--ink-muted);
}

/* Branching Route Diagram */
.route-group + .route-group {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px dashed var(--line);
}

.route-file-node {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
  padding: 6px 10px;
  background: var(--surface-muted);
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ink);
  max-width: 100%;
  overflow-wrap: anywhere;
}

.route-file-node.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-strong);
}

.route-file-node.is-fallback {
  border-color: var(--amber-accent);
  background: var(--amber-soft);
  color: var(--amber-ink);
}

.route-tree {
  list-style: none;
  margin: 0;
  padding: 0 0 0 22px;
}

.route-branch {
  position: relative;
  padding-top: 9px;
}

.route-branch::before {
  content: "";
  position: absolute;
  left: -14px;
  top: 0;
  bottom: 0;
  width: 1.5px;
  background: var(--line-strong);
}

.route-branch:last-child::before {
  bottom: auto;
  height: 24px;
}

.route-branch::after {
  content: "";
  position: absolute;
  left: -14px;
  top: 23px;
  width: 14px;
  height: 1.5px;
  background: var(--line-strong);
}

.route-branch.is-highlighted::before,
.route-branch.is-highlighted::after {
  background: var(--accent);
}

.route-branch.is-fallback::before,
.route-branch.is-fallback::after {
  background: var(--amber-accent);
}

.route-node-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}

.route-arrow {
  color: var(--line-strong);
  font-size: 0.75rem;
  line-height: 1;
  user-select: none;
}

.route-branch.is-highlighted > .route-node-row > .route-arrow {
  color: var(--accent);
}

.route-branch.is-fallback > .route-node-row > .route-arrow {
  color: var(--amber-accent);
}

.pkg-node {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ink);
  transition: border-color 120ms ease, background-color 120ms ease;
}

.pkg-node.is-selected {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent-strong);
}

.pkg-node.is-focused,
.pkg-node[aria-pressed="true"] {
  background: var(--accent);
  border-color: var(--accent);
  color: #FFFFFF;
}

.pkg-node.is-fallback-target {
  background: var(--amber-soft);
  border-color: var(--amber-accent);
  color: var(--amber-ink);
}

.pkg-node:hover {
  border-color: var(--accent);
}

.route-role {
  font-size: 0.78rem;
  color: var(--ink-muted);
}

.cycle-note {
  display: inline-block;
  margin-left: 2px;
  padding: 1px 6px;
  border-radius: 3px;
  background: var(--surface-muted);
  border: 1px solid var(--line);
  font-size: 0.75rem;
  font-family: var(--font-mono);
  color: var(--ink-secondary);
}

/* Workspace Coverage Strip */
.workspace-coverage {
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.coverage-label {
  margin: 0 0 8px;
  font-size: 0.8125rem;
  font-weight: 600;
  color: var(--ink-secondary);
}

.coverage-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.coverage-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border-radius: 4px;
  border: 1px solid var(--line);
  background: var(--surface-muted);
  font-size: 0.8rem;
  color: var(--ink-muted);
}

.coverage-pill.is-here {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent-strong);
}

.coverage-pill.is-other {
  background: #F5F7FF;
  border-color: var(--line-strong);
  color: var(--ink-secondary);
}

.coverage-pill.is-full {
  background: var(--amber-soft);
  border-color: var(--amber-border);
  color: var(--amber-ink);
}

.coverage-pill-name {
  font-family: var(--font-mono);
  font-weight: 600;
}

/* Explanation Panel */
.explain-card + .explain-card {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.explain-card.is-focused {
  padding: 12px 14px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  border-left: 3px solid var(--accent);
  border-radius: 6px;
}

.explain-card.is-focused .explain-pkg {
  color: var(--accent-strong);
}

.explain-card.is-focused .explain-kind:not(.is-amber):not(.is-muted) {
  background: var(--accent);
  border-color: var(--accent);
  color: #FFFFFF;
}

.explain-card.is-focused .chain-item,
.explain-card.is-focused .explain-cmd {
  background: var(--surface);
  border-color: var(--accent-border);
}

.explain-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
}

.explain-pkg {
  font-family: var(--font-mono);
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ink);
}

.explain-kind {
  padding: 1px 7px;
  border-radius: 3px;
  font-size: 0.75rem;
  font-weight: 600;
  background: var(--accent-soft);
  color: var(--accent-strong);
  border: 1px solid var(--accent-border);
}

.explain-kind.is-amber {
  background: var(--amber-soft);
  color: var(--amber-ink);
  border-color: var(--amber-border);
}

.explain-kind.is-muted {
  background: var(--surface-muted);
  color: var(--ink-secondary);
  border-color: var(--line);
}

.explain-text {
  margin: 6px 0 0;
  font-size: 0.875rem;
  color: var(--ink-secondary);
  max-width: 65ch;
}

.chain-list {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.chain-item {
  padding: 6px 9px;
  background: var(--surface-muted);
  border: 1px solid var(--line);
  border-radius: 4px;
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--ink);
  overflow-wrap: anywhere;
}

.explain-cmd {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  background: var(--surface-muted);
  border: 1px solid var(--line);
  border-radius: 4px;
}

/* Footer & Reference */
.report-footer {
  margin-top: 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.assumption-note {
  padding: 10px 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 4px;
  font-size: 0.84375rem;
  color: var(--ink-secondary);
}

.ref-details {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 10px 14px;
  font-size: 0.84375rem;
}

.ref-details summary {
  font-weight: 600;
  color: var(--ink);
  cursor: pointer;
}

.ref-table {
  width: 100%;
  border-collapse: collapse;
  margin-top: 10px;
  font-size: 0.8125rem;
}

.ref-table th,
.ref-table td {
  text-align: left;
  padding: 6px 8px;
  border-top: 1px solid var(--line);
  vertical-align: top;
}

.ref-table th {
  color: var(--ink-secondary);
  font-weight: 600;
}

@media (max-width: 860px) {
  body {
    padding: 16px 14px 36px;
  }

  .recommendation,
  .panel {
    padding: 14px;
  }

  .rec-title {
    font-size: 1.25rem;
  }

  .analysis-grid {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    transition: none !important;
    animation: none !important;
    scroll-behavior: auto !important;
  }
}
`;
}
