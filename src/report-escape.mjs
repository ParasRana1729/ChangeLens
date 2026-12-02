/**
 * Escapes HTML special characters in repository-controlled strings.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Serializes data for safe embedding inside a `<script type="application/json">` tag.
 * Escapes `<`, `>`, `&`, and JS line/paragraph separators so repository text
 * cannot break out of the script element.
 * @param {unknown} value
 * @returns {string}
 */
export function safeJsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const STATUS_LABELS = new Map([
  ['A', 'added'],
  ['M', 'modified'],
  ['D', 'deleted'],
  ['R', 'renamed'],
  ['C', 'copied'],
  ['T', 'type-changed'],
  ['U', 'unmerged'],
  ['added', 'added'],
  ['modified', 'modified'],
  ['deleted', 'deleted'],
  ['renamed', 'renamed'],
]);

/**
 * Formats a Git file status code or word into a readable lowercase label.
 * @param {string | undefined} status
 * @returns {string}
 */
export function formatStatusLabel(status) {
  const raw = String(status ?? '').trim();
  if (!raw) return 'changed';
  if (STATUS_LABELS.has(raw)) return STATUS_LABELS.get(raw);
  if (raw.startsWith('R')) return 'renamed';
  if (raw.startsWith('C')) return 'copied';
  return raw.toLowerCase();
}

/**
 * Formats a changed file's path, including previousPath for renames.
 * @param {{ path: string, status?: string, previousPath?: string }} file
 * @returns {string}
 */
export function formatChangedFilePath(file) {
  if (file.previousPath) {
    return `${file.previousPath} → ${file.path}`;
  }
  return String(file.path ?? '');
}

/**
 * Normalizes the analysis object with safe defaults and derives suite counts
 * matching the ChangeLens contract (full selects totalSuiteCount,
 * narrowed selects selectedPackages.length, no-changes selects 0).
 * @param {Record<string, any>} analysis
 */
export function normalizeAnalysis(analysis) {
  if (!analysis || typeof analysis !== 'object' || Array.isArray(analysis)) {
    throw new TypeError('renderReport expects an analysis object.');
  }
  if (analysis.schemaVersion !== undefined && analysis.schemaVersion !== 1) {
    throw new Error(`Unsupported analysis schemaVersion: ${analysis.schemaVersion}`);
  }

  const packages = Array.isArray(analysis.packages) ? analysis.packages : [];
  const selectedPackages = Array.isArray(analysis.selectedPackages) ? analysis.selectedPackages : [];
  const changedFiles = Array.isArray(analysis.changedFiles) ? analysis.changedFiles : [];
  const evidence = Array.isArray(analysis.evidence) ? analysis.evidence : [];
  const fallbackReasons = Array.isArray(analysis.fallbackReasons) ? analysis.fallbackReasons : [];
  const dependencies = Array.isArray(analysis.dependencies) ? analysis.dependencies : [];
  const commands = Array.isArray(analysis.commands) ? analysis.commands : [];
  const outcome = analysis.outcome === 'full' || analysis.outcome === 'no-changes'
    ? analysis.outcome
    : 'narrowed';

  const totalSuiteCount = typeof analysis.totalSuiteCount === 'number'
    ? analysis.totalSuiteCount
    : packages.filter((pkg) => pkg && pkg.hasTest !== false).length;

  let selectedSuiteCount = 0;
  if (outcome === 'full') {
    selectedSuiteCount = totalSuiteCount;
  } else if (outcome === 'narrowed') {
    selectedSuiteCount = selectedPackages.length;
  }

  const assumption = typeof analysis.assumption === 'string' && analysis.assumption.trim().length > 0
    ? analysis.assumption.trim()
    : (outcome === 'narrowed'
      ? 'Narrowed selection relies on dependencies declared in package manifests.'
      : null);

  return {
    schemaVersion: 1,
    mergeBase: String(analysis.mergeBase ?? ''),
    head: String(analysis.head ?? ''),
    changedFiles: changedFiles.map((f) => ({
      path: String(f?.path ?? ''),
      status: String(f?.status ?? ''),
      ...(f?.previousPath ? { previousPath: String(f.previousPath) } : {}),
    })),
    outcome,
    packages: packages.map((p) => ({
      name: String(p?.name ?? ''),
      directory: String(p?.directory ?? ''),
      hasTest: p?.hasTest !== false,
    })),
    selectedPackages: selectedPackages.map((name) => String(name)),
    evidence: evidence.map((e) => ({
      file: String(e?.file ?? ''),
      suite: String(e?.suite ?? ''),
      chain: Array.isArray(e?.chain) ? e.chain.map((step) => String(step)) : [],
    })),
    fallbackReasons: fallbackReasons.map((r) => ({
      path: String(r?.path ?? ''),
      reason: String(r?.reason ?? ''),
    })),
    dependencies: dependencies.map((d) => ({
      dependency: String(d?.dependency ?? ''),
      consumer: String(d?.consumer ?? ''),
    })),
    totalSuiteCount,
    selectedSuiteCount,
    dirty: Boolean(analysis.dirty),
    commands: commands.map((c) => ({
      packageName: c?.packageName == null ? null : String(c.packageName),
      command: String(c?.command ?? ''),
    })),
    assumption,
  };
}
