import { formatChangedFilePath, formatStatusLabel } from './report-escape.mjs';

function compareLexical(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareEvidenceEntries(a, b) {
  const aDirect = Array.isArray(a.chain) && a.chain.length === 1 ? 0 : 1;
  const bDirect = Array.isArray(b.chain) && b.chain.length === 1 ? 0 : 1;
  if (aDirect !== bDirect) return aDirect - bDirect;
  return (
    compareLexical(a.suite ?? '', b.suite ?? '')
    || compareLexical(a.file ?? '', b.file ?? '')
    || compareLexical((a.chain ?? []).join('\0'), (b.chain ?? []).join('\0'))
  );
}

/**
 * Builds a deterministic prefix tree (trie) of package nodes from a single
 * changed file's evidence entries, annotating cycle back-edges from `dependencies`.
 *
 * @param {Array<{ file: string, suite: string, chain: string[] }>} fileEvidence
 * @param {Array<{ dependency: string, consumer: string }>} dependencies
 */
function buildTrieRoots(fileEvidence, dependencies) {
  const roots = [];
  const rootMap = new Map();

  // Map dependency -> Set<consumer> for cycle back-edge annotations
  const consumersByDep = new Map();
  for (const edge of dependencies) {
    if (!edge.dependency || !edge.consumer) continue;
    let set = consumersByDep.get(edge.dependency);
    if (!set) {
      set = new Set();
      consumersByDep.set(edge.dependency, set);
    }
    set.add(edge.consumer);
  }

  for (const entry of fileEvidence) {
    const chain = Array.isArray(entry.chain) ? entry.chain.filter(Boolean) : [];
    if (chain.length === 0) continue;

    let levelList = roots;
    let levelMap = rootMap;
    let current = null;

    for (let i = 0; i < chain.length; i += 1) {
      const pkgName = chain[i];
      let node = levelMap.get(pkgName);
      if (!node) {
        node = {
          name: pkgName,
          depth: i,
          isDirect: i === 0,
          isSelectedTarget: false,
          chains: [],
          cycleBackTargets: [],
          children: [],
          _childMap: new Map(),
        };
        levelMap.set(pkgName, node);
        levelList.push(node);
      }

      if (i === chain.length - 1) {
        node.isSelectedTarget = true;
        node.chains.push(chain);
      }

      current = node;
      levelList = node.children;
      levelMap = node._childMap;
    }
  }

  // Annotate cycle back-edges and strip internal maps
  function finalize(node, ancestors) {
    const nextAncestors = [...ancestors, node.name];
    const declaredConsumers = consumersByDep.get(node.name);
    if (declaredConsumers) {
      const childNames = new Set(node.children.map((c) => c.name));
      const cycleTargets = [];
      for (const consumer of declaredConsumers) {
        if (nextAncestors.includes(consumer) && !childNames.has(consumer)) {
          cycleTargets.push(consumer);
        }
      }
      cycleTargets.sort();
      node.cycleBackTargets = cycleTargets;
    }

    node.children = node.children
      .map((child) => finalize(child, nextAncestors))
      .sort((a, b) => compareLexical(a.name, b.name));
    delete node._childMap;
    return node;
  }

  return roots
    .map((root) => finalize(root, []))
    .sort((a, b) => compareLexical(a.name, b.name));
}

/**
 * Formats an evidence chain as an explicit plain-text route in route order.
 * @param {string} filePath
 * @param {string[]} chain
 * @returns {string}
 */
export function formatChainPlainText(filePath, chain) {
  const steps = Array.isArray(chain) ? chain.filter(Boolean) : [];
  if (steps.length === 0) return String(filePath ?? '');
  const parts = [`${filePath} belongs to ${steps[0]}`];
  for (let i = 1; i < steps.length; i += 1) {
    parts.push(`${steps[i]} depends on ${steps[i - 1]}`);
  }
  return parts.join('; ');
}

/**
 * Produces a plain-English explanation of an evidence chain.
 * @param {string[]} chain
 * @returns {string}
 */
export function describeChainRelation(chain) {
  if (!Array.isArray(chain) || chain.length === 0) {
    return 'Selected by analysis.';
  }
  if (chain.length === 1) {
    return `${chain[0]} owns the changed file directly.`;
  }
  if (chain.length === 2) {
    return `${chain[1]} depends on ${chain[0]}, which owns the changed file.`;
  }
  const last = chain[chain.length - 1];
  const prev = chain[chain.length - 2];
  return `${last} depends on ${prev}, transitively reaching the direct edit owned by ${chain[0]}.`;
}

/**
 * Builds the deterministic view model used for both initial SSR HTML
 * and interactive client-side filtering/inspection.
 *
 * @param {ReturnType<import('./report-escape.mjs').normalizeAnalysis>} analysis
 */
export function buildReportModel(analysis) {
  const fallbackByPath = new Map();
  for (const fb of analysis.fallbackReasons) {
    if (!fb.path) continue;
    const existing = fallbackByPath.get(fb.path);
    fallbackByPath.set(fb.path, existing ? `${existing}; ${fb.reason}` : fb.reason);
  }

  const evidenceByFile = new Map();
  const evidenceBySuite = new Map();
  for (const item of analysis.evidence) {
    if (!item.file) continue;
    let list = evidenceByFile.get(item.file);
    if (!list) {
      list = [];
      evidenceByFile.set(item.file, list);
    }
    list.push(item);

    if (item.suite) {
      let suiteList = evidenceBySuite.get(item.suite);
      if (!suiteList) {
        suiteList = [];
        evidenceBySuite.set(item.suite, suiteList);
      }
      suiteList.push(item);
    }
  }

  const commandByPkg = new Map();
  for (const cmd of analysis.commands) {
    if (cmd.packageName) {
      commandByPkg.set(cmd.packageName, cmd.command);
    }
  }

  const fileEntries = analysis.changedFiles.map((file, index) => {
    const rawEvidence = evidenceByFile.get(file.path) ?? [];
    const fileEvidence = [...rawEvidence].sort(compareEvidenceEntries);
    const roots = buildTrieRoots(fileEvidence, analysis.dependencies);
    const affectedSet = new Set();
    for (const item of fileEvidence) {
      if (item.suite) affectedSet.add(item.suite);
    }
    const affectedSuites = Array.from(affectedSet).sort(compareLexical);

    return {
      index,
      path: file.path,
      displayPath: formatChangedFilePath(file),
      status: file.status,
      statusLabel: formatStatusLabel(file.status),
      previousPath: file.previousPath ?? null,
      fallbackReason: fallbackByPath.get(file.path) ?? null,
      roots,
      evidence: fileEvidence,
      affectedSuites,
    };
  });

  // Also capture any fallback reason whose path is not present in changedFiles
  const extraFallbackReasons = analysis.fallbackReasons.filter(
    (fb) => !analysis.changedFiles.some((f) => f.path === fb.path)
  );

  // Suite summaries across all changed files
  const suiteSummaries = {};
  const selectedSet = new Set(analysis.selectedPackages);
  const allPackageNames = new Set([
    ...analysis.packages.map((p) => p.name),
    ...analysis.selectedPackages,
  ]);

  for (const pkgName of allPackageNames) {
    if (!pkgName) continue;
    const entries = [...(evidenceBySuite.get(pkgName) ?? [])].sort(compareEvidenceEntries);
    const directFiles = [];
    const consumerEntries = [];

    for (const entry of entries) {
      if (entry.chain.length === 1) {
        directFiles.push(entry.file);
      } else if (entry.chain.length > 1) {
        consumerEntries.push(entry);
      }
    }

    suiteSummaries[pkgName] = {
      name: pkgName,
      isSelected: analysis.outcome === 'full' ? true : selectedSet.has(pkgName),
      isDirect: directFiles.length > 0,
      isConsumer: consumerEntries.length > 0,
      directFiles,
      consumerEntries,
      allEntries: entries,
      command: commandByPkg.get(pkgName) ?? null,
    };
  }

  // Display order for visible explanations: directly changed packages (including mixed)
  // before consumer-only packages, preserving deterministic lexical ties.
  const orderedSelectedPackages = [...analysis.selectedPackages].sort((a, b) => {
    const aDirect = suiteSummaries[a]?.isDirect ? 0 : 1;
    const bDirect = suiteSummaries[b]?.isDirect ? 0 : 1;
    if (aDirect !== bDirect) return aDirect - bDirect;
    return compareLexical(a, b);
  });

  const defaultFile = fileEntries.length === 1 ? fileEntries[0].path : '__all__';

  return {
    fileEntries,
    extraFallbackReasons,
    suiteSummaries,
    orderedSelectedPackages,
    defaultFile,
    commandByPkg: Object.fromEntries(commandByPkg),
  };
}
