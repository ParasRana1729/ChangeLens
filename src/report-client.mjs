/**
 * Returns the self-contained browser script for interactive filtering,
 * suite inspection, keyboard navigation, and file://-safe clipboard copy.
 * All DOM updates use createElement/textContent (never innerHTML).
 * @returns {string}
 */
export function getReportClientScript() {
  return `(function () {
  var dataEl = document.getElementById('changelens-data');
  if (!dataEl) return;

  var payload;
  try {
    payload = JSON.parse(dataEl.textContent || '{}');
  } catch (err) {
    return;
  }

  var analysis = payload.analysis || {};
  var model = payload.model || {};
  var fileEntries = Array.isArray(model.fileEntries) ? model.fileEntries : [];
  var extraFallbacks = Array.isArray(model.extraFallbackReasons) ? model.extraFallbackReasons : [];
  var suiteSummaries = model.suiteSummaries || {};
  var commandByPkg = model.commandByPkg || {};
  var selectedPackages = Array.isArray(analysis.selectedPackages) ? analysis.selectedPackages : [];
  var orderedSelectedPackages = Array.isArray(model.orderedSelectedPackages)
    ? model.orderedSelectedPackages
    : selectedPackages;
  var packages = Array.isArray(analysis.packages) ? analysis.packages : [];

  var selectedSet = Object.create(null);
  for (var i = 0; i < selectedPackages.length; i += 1) {
    selectedSet[selectedPackages[i]] = true;
  }

  var state = {
    activeFile: model.defaultFile || '__all__',
    activeSuite: null
  };

  var fileControlsEl = document.getElementById('file-controls');
  var routeGraphEl = document.getElementById('route-graph');
  var explanationEl = document.getElementById('explanation-panel');
  var liveEl = document.getElementById('live-status');
  var suiteChipEls = Array.prototype.slice.call(document.querySelectorAll('[data-suite-chip]'));

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function announce(msg) {
    if (liveEl) liveEl.textContent = msg;
  }

  function copyText(text, button) {
    function markCopied() {
      if (button) {
        var orig = button.getAttribute('data-orig-label') || button.textContent;
        button.setAttribute('data-orig-label', orig);
        button.textContent = 'Copied';
        button.classList.add('is-copied');
        window.setTimeout(function () {
          button.textContent = orig;
          button.classList.remove('is-copied');
        }, 1600);
      }
      announce('Copied command to clipboard.');
    }

    function execCopySync() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (e) {
        ok = false;
      }
      document.body.removeChild(ta);
      if (button) button.focus();
      return ok;
    }

    function selectAdjacentCode() {
      if (button && button.parentElement) {
        var codeEl = button.parentElement.querySelector('code');
        if (codeEl && window.getSelection) {
          var range = document.createRange();
          range.selectNodeContents(codeEl);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }
      announce('Clipboard unavailable; command text selected for manual copy.');
    }

    var isLocalFile = window.location && window.location.protocol === 'file:';
    if (isLocalFile || !window.isSecureContext) {
      if (execCopySync()) {
        markCopied();
        return;
      }
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(markCopied, function () {
        if (execCopySync()) {
          markCopied();
        } else {
          selectAdjacentCode();
        }
      });
      return;
    }

    if (execCopySync()) {
      markCopied();
    } else {
      selectAdjacentCode();
    }
  }

  function wireStaticCopyButtons() {
    var btns = document.querySelectorAll('[data-copy-action]');
    for (var i = 0; i < btns.length; i += 1) {
      (function (btn) {
        btn.addEventListener('click', function () {
          var mode = btn.getAttribute('data-copy-action');
          var cmds = Array.isArray(analysis.commands) ? analysis.commands : [];
          if (mode === 'all') {
            var allText = cmds.map(function (c) { return c.command; }).join('\\n');
            copyText(allText, btn);
            return;
          }
          var idx = parseInt(mode, 10);
          if (!isNaN(idx) && cmds[idx]) {
            copyText(cmds[idx].command, btn);
          }
        });
      })(btns[i]);
    }
  }

  function describeChain(chain) {
    if (!chain || chain.length === 0) return 'Selected by analysis.';
    if (chain.length === 1) return chain[0] + ' owns the changed file directly.';
    if (chain.length === 2) return chain[1] + ' depends on ' + chain[0] + ', which owns the changed file.';
    var last = chain[chain.length - 1];
    var prev = chain[chain.length - 2];
    return last + ' depends on ' + prev + ', transitively reaching the direct edit owned by ' + chain[0] + '.';
  }

  function formatChainText(filePath, chain) {
    var steps = Array.isArray(chain) ? chain.filter(Boolean) : [];
    if (steps.length === 0) return String(filePath || '');
    var parts = [filePath + ' belongs to ' + steps[0]];
    for (var i = 1; i < steps.length; i += 1) {
      parts.push(steps[i] + ' depends on ' + steps[i - 1]);
    }
    return parts.join('; ');
  }

  function branchContainsSuite(node, suiteName) {
    if (!suiteName) return false;
    if (node.name === suiteName) return true;
    var children = node.children || [];
    for (var i = 0; i < children.length; i += 1) {
      if (branchContainsSuite(children[i], suiteName)) return true;
    }
    return false;
  }

  function syncControlsState() {
    if (fileControlsEl) {
      var fBtns = fileControlsEl.querySelectorAll('[data-file-value]');
      for (var i = 0; i < fBtns.length; i += 1) {
        var val = fBtns[i].getAttribute('data-file-value');
        fBtns[i].setAttribute('aria-pressed', val === state.activeFile ? 'true' : 'false');
      }
    }
    for (var j = 0; j < suiteChipEls.length; j += 1) {
      var chipName = suiteChipEls[j].getAttribute('data-suite-chip');
      suiteChipEls[j].setAttribute('aria-pressed', chipName === state.activeSuite ? 'true' : 'false');
    }
  }

  function selectSuite(pkgName) {
    if (!pkgName) return;
    state.activeSuite = state.activeSuite === pkgName ? null : pkgName;
    syncControlsState();
    renderInteractive();
    if (state.activeSuite) {
      announce('Focused explanation for ' + state.activeSuite + '.');
    } else {
      announce('Cleared package focus.');
    }
  }

  function selectFile(fileValue) {
    state.activeFile = fileValue;
    // Keep activeSuite only if relevant, otherwise reset to show file summary cleanly
    if (state.activeSuite && fileValue !== '__all__') {
      var entry = findFileEntry(fileValue);
      if (entry && entry.affectedSuites.indexOf(state.activeSuite) === -1) {
        state.activeSuite = null;
      }
    }
    syncControlsState();
    renderInteractive();
    announce(fileValue === '__all__' ? 'Showing all changed files.' : 'Showing paths for ' + fileValue + '.');
  }

  function findFileEntry(filePath) {
    for (var i = 0; i < fileEntries.length; i += 1) {
      if (fileEntries[i].path === filePath) return fileEntries[i];
    }
    return null;
  }

  function renderTreeBranch(node, parentName) {
    var li = el('li', 'route-branch');
    var isHighlighted = !state.activeSuite || branchContainsSuite(node, state.activeSuite);
    if (isHighlighted && (selectedSet[node.name] || analysis.outcome === 'full' || state.activeSuite === node.name)) {
      li.classList.add('is-highlighted');
    }

    var row = el('div', 'route-node-row');
    row.appendChild(el('span', 'route-arrow', '\\u25b8'));
    row.lastChild.setAttribute('aria-hidden', 'true');

    var btn = el('button', 'pkg-node', node.name);
    btn.type = 'button';
    btn.setAttribute('data-pkg-node', node.name);
    var isFocused = state.activeSuite === node.name;
    btn.setAttribute('aria-pressed', isFocused ? 'true' : 'false');
    if (selectedSet[node.name]) btn.classList.add('is-selected');
    if (isFocused) btn.classList.add('is-focused');
    btn.addEventListener('click', function () {
      var buttons = routeGraphEl.querySelectorAll('[data-pkg-node]');
      var index = Array.prototype.indexOf.call(buttons, btn);
      var restoreFocus = document.activeElement === btn;
      selectSuite(node.name);
      if (restoreFocus) {
        var replacement = routeGraphEl.querySelectorAll('[data-pkg-node]')[index];
        if (replacement) replacement.focus({ preventScroll: true });
      }
    });
    row.appendChild(btn);

    var relationText = node.isDirect
      ? ('file belongs to ' + node.name + ' \\u00b7 direct edit')
      : ('depends on ' + parentName + ' \\u00b7 ' + (node.depth > 1 ? 'transitive consumer' : 'consumer'));
    var roleText = (analysis.outcome === 'narrowed' && selectedSet[node.name])
      ? (relationText + ' \\u00b7 selected')
      : relationText;
    row.appendChild(el('span', 'route-role', roleText));

    if (node.cycleBackTargets && node.cycleBackTargets.length > 0) {
      var cycleMsg = '\\u21bb cycle to ' + node.cycleBackTargets.join(', ') + ' (stopped)';
      row.appendChild(el('span', 'cycle-note', cycleMsg));
    }

    li.appendChild(row);

    if (node.children && node.children.length > 0) {
      var ul = el('ul', 'route-tree');
      for (var i = 0; i < node.children.length; i += 1) {
        ul.appendChild(renderTreeBranch(node.children[i], node.name));
      }
      li.appendChild(ul);
    }

    return li;
  }

  function renderFileGroup(entry) {
    var group = el('div', 'route-group');
    var fileHeader = el('div', 'route-file-node');
    if (entry.fallbackReason) {
      fileHeader.classList.add('is-fallback');
    } else {
      fileHeader.classList.add('is-active');
    }

    var badgeClass = entry.fallbackReason ? 'status-tag is-amber' : 'status-tag';
    fileHeader.appendChild(el('span', badgeClass, entry.statusLabel));
    fileHeader.appendChild(el('span', null, entry.displayPath));
    group.appendChild(fileHeader);

    if (entry.fallbackReason) {
      var fbUl = el('ul', 'route-tree');
      var fbLi = el('li', 'route-branch is-fallback');
      var fbRow = el('div', 'route-node-row');
      var fbArrow = el('span', 'route-arrow', '\\u25b8');
      fbArrow.setAttribute('aria-hidden', 'true');
      fbRow.appendChild(fbArrow);
      fbRow.appendChild(el('span', 'pkg-node is-fallback-target', 'Full suite required'));
      fbRow.appendChild(el('span', 'route-role', entry.fallbackReason));
      fbLi.appendChild(fbRow);
      fbUl.appendChild(fbLi);
      group.appendChild(fbUl);
    }

    if (entry.roots && entry.roots.length > 0) {
      var ul = el('ul', 'route-tree');
      for (var i = 0; i < entry.roots.length; i += 1) {
        ul.appendChild(renderTreeBranch(entry.roots[i], null));
      }
      group.appendChild(ul);
    } else if (!entry.fallbackReason) {
      var emptyUl = el('ul', 'route-tree');
      var emptyLi = el('li', 'route-branch');
      var emptyRow = el('div', 'route-node-row');
      var emptyArrow = el('span', 'route-arrow', '\\u25b8');
      emptyArrow.setAttribute('aria-hidden', 'true');
      emptyRow.appendChild(emptyArrow);
      emptyRow.appendChild(el('span', 'route-role', 'No affected package suites from this file.'));
      emptyLi.appendChild(emptyRow);
      emptyUl.appendChild(emptyLi);
      group.appendChild(emptyUl);
    }

    return group;
  }

  function renderWorkspaceCoverage(visibleEntries) {
    if (packages.length === 0) return null;

    var visibleSet = Object.create(null);
    var visibleDirect = Object.create(null);
    var visibleConsumer = Object.create(null);
    for (var i = 0; i < visibleEntries.length; i += 1) {
      var suites = visibleEntries[i].affectedSuites || [];
      for (var j = 0; j < suites.length; j += 1) {
        visibleSet[suites[j]] = true;
      }
      var evList = visibleEntries[i].evidence || [];
      for (var e = 0; e < evList.length; e += 1) {
        var ev = evList[e];
        if (!ev || !ev.suite) continue;
        visibleSet[ev.suite] = true;
        if (Array.isArray(ev.chain) && ev.chain.length === 1) {
          visibleDirect[ev.suite] = true;
        } else if (Array.isArray(ev.chain) && ev.chain.length > 1) {
          visibleConsumer[ev.suite] = true;
        }
      }
    }

    var wrap = el('div', 'workspace-coverage');
    wrap.appendChild(el('p', 'coverage-label', 'Workspace packages (test suites)'));
    var list = el('div', 'coverage-list');

    for (var k = 0; k < packages.length; k += 1) {
      var pkg = packages[k];
      var pill = el('span', 'coverage-pill');
      var statusText = 'outside plan';
      if (!pkg.hasTest) {
        statusText = 'no test script';
      } else if (analysis.outcome === 'full') {
        pill.classList.add('is-full');
        statusText = visibleSet[pkg.name] ? 'affected here (full run)' : 'included (full run)';
      } else if (visibleSet[pkg.name]) {
        pill.classList.add('is-here');
        var isDir = Boolean(visibleDirect[pkg.name]);
        var isCons = Boolean(visibleConsumer[pkg.name]);
        if (isDir && isCons) {
          statusText = 'direct edit & consumer \\u00b7 selected';
        } else if (isDir) {
          statusText = 'direct edit \\u00b7 selected';
        } else if (isCons) {
          statusText = 'consumer \\u00b7 selected';
        } else {
          statusText = 'selected';
        }
      } else if (selectedSet[pkg.name]) {
        pill.classList.add('is-other');
        statusText = 'selected via other file';
      }
      pill.appendChild(el('span', 'coverage-pill-name', pkg.name));
      pill.appendChild(el('span', null, statusText));
      list.appendChild(pill);
    }

    wrap.appendChild(list);
    return wrap;
  }

  function renderGraph(visibleEntries) {
    if (!routeGraphEl) return;
    routeGraphEl.textContent = '';

    routeGraphEl.appendChild(el('h3', 'panel-title', 'Impact routes'));
    if (analysis.outcome === 'narrowed') {
      routeGraphEl.appendChild(el('p', 'panel-subtitle', 'Select a package to focus its explanation.'));
    }

    if (analysis.outcome === 'no-changes' || (fileEntries.length === 0 && extraFallbacks.length === 0)) {
      routeGraphEl.appendChild(el('p', 'explain-text', 'No changed files between merge-base and head.'));
    } else {
      for (var i = 0; i < visibleEntries.length; i += 1) {
        routeGraphEl.appendChild(renderFileGroup(visibleEntries[i]));
      }
      if ((state.activeFile === '__all__' || fileEntries.length === 0) && extraFallbacks.length > 0) {
        for (var j = 0; j < extraFallbacks.length; j += 1) {
          var fbCard = el('div', 'route-group');
          var fbNode = el('div', 'route-file-node is-fallback');
          fbNode.appendChild(el('span', 'status-tag is-amber', 'fallback'));
          fbNode.appendChild(el('span', null, extraFallbacks[j].path || 'workspace'));
          fbCard.appendChild(fbNode);
          var fbTree = el('ul', 'route-tree');
          var fbBr = el('li', 'route-branch is-fallback');
          var fbRow = el('div', 'route-node-row');
          var fbArrow = el('span', 'route-arrow', '\\u25b8');
          fbArrow.setAttribute('aria-hidden', 'true');
          fbRow.appendChild(fbArrow);
          fbRow.appendChild(el('span', 'route-role', extraFallbacks[j].reason));
          fbBr.appendChild(fbRow);
          fbTree.appendChild(fbBr);
          fbCard.appendChild(fbTree);
          routeGraphEl.appendChild(fbCard);
        }
      }
    }

    var cov = renderWorkspaceCoverage(visibleEntries);
    if (cov) routeGraphEl.appendChild(cov);
  }

  function renderCommandSnippet(cmdText, label) {
    var box = el('div', 'explain-cmd');
    box.appendChild(el('code', 'command-code', cmdText));
    var btn = el('button', 'copy-btn', 'Copy');
    btn.type = 'button';
    btn.setAttribute('aria-label', label);
    btn.addEventListener('click', function () {
      copyText(cmdText, btn);
    });
    box.appendChild(btn);
    return box;
  }

  function renderSuiteFocusCard(pkgName, visibleEntries) {
    var card = el('div', 'explain-card is-focused');
    var header = el('div', 'explain-header');
    header.appendChild(el('span', 'explain-pkg', pkgName));

    var visiblePaths = Object.create(null);
    for (var i = 0; i < visibleEntries.length; i += 1) {
      visiblePaths[visibleEntries[i].path] = true;
    }

    var summary = suiteSummaries[pkgName];
    var matching = [];
    if (summary && Array.isArray(summary.allEntries)) {
      for (var j = 0; j < summary.allEntries.length; j += 1) {
        if (state.activeFile === '__all__' || visiblePaths[summary.allEntries[j].file]) {
          matching.push(summary.allEntries[j]);
        }
      }
    }

    var isDirect = matching.some(function (m) { return m.chain.length === 1; });
    var isConsumer = matching.some(function (m) { return m.chain.length > 1; });
    var kindLabel = 'Not affected by selection';
    var kindClass = 'explain-kind is-muted';

    if (isDirect && isConsumer) {
      kindLabel = 'Direct edit & consumer';
      kindClass = 'explain-kind';
    } else if (isDirect) {
      kindLabel = 'Direct edit';
      kindClass = 'explain-kind';
    } else if (isConsumer) {
      kindLabel = 'Consumes changed package';
      kindClass = 'explain-kind';
    } else if (analysis.outcome === 'full') {
      kindLabel = 'Included in full suite';
      kindClass = 'explain-kind is-amber';
    } else if (selectedSet[pkgName]) {
      kindLabel = 'Selected via other file';
      kindClass = 'explain-kind';
    }

    header.appendChild(el('span', kindClass, kindLabel));
    card.appendChild(header);

    if (matching.length > 0) {
      var leadText = (isDirect && isConsumer)
        ? (pkgName + ' owns a changed file directly and also depends on another changed package.')
        : describeChain(matching[0].chain);
      card.appendChild(el('p', 'explain-text', leadText));
      var ul = el('ul', 'chain-list');
      for (var k = 0; k < matching.length; k += 1) {
        var text = formatChainText(matching[k].file, matching[k].chain);
        ul.appendChild(el('li', 'chain-item', text));
      }
      card.appendChild(ul);
    } else if (summary && summary.allEntries && summary.allEntries.length > 0) {
      card.appendChild(el('p', 'explain-text', pkgName + ' is not reached by the filtered file, but remains in the multi-file plan from another changed file:'));
      var otherUl = el('ul', 'chain-list');
      for (var m = 0; m < summary.allEntries.length; m += 1) {
        otherUl.appendChild(el('li', 'chain-item', formatChainText(summary.allEntries[m].file, summary.allEntries[m].chain)));
      }
      card.appendChild(otherUl);
    } else if (analysis.outcome === 'full') {
      card.appendChild(el('p', 'explain-text', 'No narrower path points to ' + pkgName + ' alone, but the full-suite fallback runs all repository tests.'));
    } else {
      card.appendChild(el('p', 'explain-text', pkgName + ' has no dependency path from the changed files and stays outside this run.'));
    }

    var pkgCmd = commandByPkg[pkgName];
    if (pkgCmd && analysis.outcome === 'narrowed') {
      card.appendChild(renderCommandSnippet(pkgCmd, 'Copy command for ' + pkgName));
    }

    var clearBtn = el('button', 'copy-btn', 'Clear package focus');
    clearBtn.type = 'button';
    clearBtn.style.marginTop = '12px';
    clearBtn.addEventListener('click', function () {
      selectSuite(pkgName);
      var suiteChip = Array.prototype.find.call(suiteChipEls, function (chip) {
        return chip.getAttribute('data-suite-chip') === pkgName;
      });
      if (suiteChip) {
        suiteChip.focus();
      } else if (routeGraphEl) {
        var pkgBtns = routeGraphEl.querySelectorAll('[data-pkg-node]');
        for (var b = 0; b < pkgBtns.length; b += 1) {
          if (pkgBtns[b].getAttribute('data-pkg-node') === pkgName) {
            pkgBtns[b].focus();
            break;
          }
        }
      }
    });
    card.appendChild(clearBtn);

    return card;
  }

  function renderFallbackCard(reasons) {
    var fbCard = el('div', 'explain-card');
    var fbHead = el('div', 'explain-header');
    fbHead.appendChild(el('span', 'explain-pkg', 'Full-suite fallback'));
    fbHead.appendChild(el('span', 'explain-kind is-amber', 'Overrides narrowed matches'));
    fbCard.appendChild(fbHead);
    fbCard.appendChild(el('p', 'explain-text', 'At least one change falls outside narrowed package eligibility, so a narrower selection could miss affected behavior.'));
    if (reasons.length > 0) {
      var fbList = el('ul', 'chain-list');
      for (var r = 0; r < reasons.length; r += 1) {
        fbList.appendChild(el('li', 'chain-item', (reasons[r].path ? reasons[r].path + ' \\u2014 ' : '') + reasons[r].reason));
      }
      fbCard.appendChild(fbList);
    }
    return fbCard;
  }

  function renderExplanation(visibleEntries) {
    if (!explanationEl) return;
    explanationEl.textContent = '';

    explanationEl.appendChild(el('h3', 'panel-title', 'Explanation'));

    if (state.activeSuite) {
      explanationEl.appendChild(el('p', 'panel-subtitle', 'Focused on ' + state.activeSuite));
      explanationEl.appendChild(renderSuiteFocusCard(state.activeSuite, visibleEntries));
      return;
    }

    if (analysis.outcome === 'no-changes' || fileEntries.length === 0) {
      explanationEl.appendChild(el('p', 'panel-subtitle', 'Empty diff'));
      explanationEl.appendChild(el('p', 'explain-text', 'Merge base and head point to the same snapshot, so zero suites are needed.'));
      return;
    }

    if (state.activeFile === '__all__') {
      explanationEl.appendChild(el('p', 'panel-subtitle', 'All changed files (' + fileEntries.length + ')'));

      if (analysis.outcome === 'full') {
        var fbReasons = Array.isArray(analysis.fallbackReasons) ? analysis.fallbackReasons : [];
        explanationEl.appendChild(renderFallbackCard(fbReasons));
      }

      for (var i = 0; i < orderedSelectedPackages.length; i += 1) {
        var pkgName = orderedSelectedPackages[i];
        var summary = suiteSummaries[pkgName];
        if (!summary) continue;
        var hasDirect = summary.directFiles && summary.directFiles.length > 0;
        var hasConsumer = summary.consumerEntries && summary.consumerEntries.length > 0;
        var kindBadge = hasDirect && hasConsumer
          ? 'Direct edit & consumer'
          : (hasDirect ? 'Direct edit' : 'Consumes changed package');
        var card = el('div', 'explain-card');
        var head = el('div', 'explain-header');
        head.appendChild(el('span', 'explain-pkg', pkgName));
        head.appendChild(el('span', 'explain-kind', kindBadge));
        card.appendChild(head);
        if (summary.allEntries.length > 0) {
          var leadText = hasDirect && hasConsumer
            ? (pkgName + ' owns a changed file directly and also depends on another changed package.')
            : describeChain(summary.allEntries[0].chain);
          card.appendChild(el('p', 'explain-text', leadText));
          var ul = el('ul', 'chain-list');
          for (var j = 0; j < summary.allEntries.length; j += 1) {
            ul.appendChild(el('li', 'chain-item', formatChainText(summary.allEntries[j].file, summary.allEntries[j].chain)));
          }
          card.appendChild(ul);
        }
        explanationEl.appendChild(card);
      }
      return;
    }

    var activeEntry = findFileEntry(state.activeFile);
    if (!activeEntry) return;
    explanationEl.appendChild(el('p', 'panel-subtitle', activeEntry.displayPath + ' (' + activeEntry.statusLabel + ')'));

    if (activeEntry.fallbackReason) {
      var fbFileCard = el('div', 'explain-card');
      var fbFileHead = el('div', 'explain-header');
      fbFileHead.appendChild(el('span', 'explain-pkg', 'Triggers full-suite fallback'));
      fbFileHead.appendChild(el('span', 'explain-kind is-amber', 'Full suite'));
      fbFileCard.appendChild(fbFileHead);
      fbFileCard.appendChild(el('p', 'explain-text', activeEntry.fallbackReason + '. A narrower selection could omit affected behavior.'));
      explanationEl.appendChild(fbFileCard);
    } else if (analysis.outcome === 'full' && extraFallbacks.length > 0) {
      explanationEl.appendChild(renderFallbackCard(extraFallbacks));
    }

    if (activeEntry.evidence.length > 0) {
      for (var k = 0; k < activeEntry.evidence.length; k += 1) {
        var ev = activeEntry.evidence[k];
        var evCard = el('div', 'explain-card');
        var evHead = el('div', 'explain-header');
        evHead.appendChild(el('span', 'explain-pkg', ev.suite));
        evHead.appendChild(el('span', 'explain-kind', ev.chain.length <= 1 ? 'Direct edit' : 'Consumes changed package'));
        evCard.appendChild(evHead);
        evCard.appendChild(el('p', 'explain-text', describeChain(ev.chain)));
        var evList = el('ul', 'chain-list');
        evList.appendChild(el('li', 'chain-item', formatChainText(ev.file, ev.chain)));
        evCard.appendChild(evList);
        explanationEl.appendChild(evCard);
      }
    } else if (!activeEntry.fallbackReason && !(analysis.outcome === 'full' && extraFallbacks.length > 0)) {
      explanationEl.appendChild(el('p', 'explain-text', 'This file does not map to an affected package test suite.'));
    }

    if (analysis.outcome === 'narrowed' && orderedSelectedPackages.length > activeEntry.affectedSuites.length) {
      var otherList = orderedSelectedPackages.filter(function (name) {
        return activeEntry.affectedSuites.indexOf(name) === -1;
      });
      if (otherList.length > 0) {
        var otherCard = el('div', 'explain-card');
        otherCard.appendChild(el('p', 'explain-text', 'Still included from other changed files: ' + otherList.join(', ') + '.'));
        explanationEl.appendChild(otherCard);
      }
    }
  }

  function renderInteractive() {
    var visibleEntries = state.activeFile === '__all__'
      ? fileEntries
      : fileEntries.filter(function (f) { return f.path === state.activeFile; });

    renderGraph(visibleEntries);
    renderExplanation(visibleEntries);
  }

  function wireFileControls() {
    if (!fileControlsEl) return;
    var btns = Array.prototype.slice.call(fileControlsEl.querySelectorAll('[data-file-value]'));
    for (var i = 0; i < btns.length; i += 1) {
      (function (btn, idx) {
        btn.addEventListener('click', function () {
          selectFile(btn.getAttribute('data-file-value'));
        });
        btn.addEventListener('keydown', function (event) {
          var nextIdx = -1;
          if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            nextIdx = (idx + 1) % btns.length;
          } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            nextIdx = (idx - 1 + btns.length) % btns.length;
          } else if (event.key === 'Home') {
            nextIdx = 0;
          } else if (event.key === 'End') {
            nextIdx = btns.length - 1;
          }
          if (nextIdx >= 0) {
            event.preventDefault();
            btns[nextIdx].focus();
            selectFile(btns[nextIdx].getAttribute('data-file-value'));
          }
        });
      })(btns[i], i);
    }
  }

  function wireSuiteChips() {
    for (var i = 0; i < suiteChipEls.length; i += 1) {
      (function (chip) {
        chip.addEventListener('click', function () {
          selectSuite(chip.getAttribute('data-suite-chip'));
        });
      })(suiteChipEls[i]);
    }
  }

  wireStaticCopyButtons();
  wireFileControls();
  wireSuiteChips();
  syncControlsState();
  renderInteractive();
})();`;
}
