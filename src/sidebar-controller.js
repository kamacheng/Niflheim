/* Sidebar orchestration: pane headers, compact navigation tools, fades, auto-reveal and image click editors. */
const SidebarController = (() => {
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined' ? NiflheimI18n.t(key, values) : String(key));
  function isGhostSidebarView(plugin, type, leaf, tab) {
    if (!type || type === 'deferred' || type === 'empty') return false;
    const workspace = plugin.app?.workspace;
    if (workspace && workspace.layoutReady === false) return false;
    if (leaf?.view?.getIcon?.() === 'lucide-ghost') return true;
    if (tab?.querySelector?.('svg.lucide-ghost')) return true;
    if (leaf?.view?.containerEl?.querySelector?.('.mod-unknown')) return true;
    const registry = plugin.app?.viewRegistry;
    if (typeof registry?.getViewCreatorByType === 'function') return !registry.getViewCreatorByType(type);
    return false;
  }

  function clearHiddenTabs(root) {
    for (const tab of root?.querySelectorAll?.('.workspace-tab-header.tp-hidden-tab, .workspace-tab-header.tp-ghost-tab') || []) {
      tab.classList.remove('tp-hidden-tab', 'tp-ghost-tab');
      tab.removeAttribute('aria-hidden');
    }
  }

  function syncSidebarHeaders(plugin, options = {}) {
    const hosts = new Set(document.querySelectorAll('.workspace-split:is(.mod-left-split,.mod-right-split) .workspace-tab-header-container'));
    for (const host of plugin.sidebarHosts) if (!hosts.has(host)) {
      if (plugin.menuHost === host) plugin.closeMenu();
      clearHiddenTabs(host);
      host.classList.remove('tp-pane-header');
      plugin.sidebarHosts.delete(host);
    }
    const hidden = new Set(Array.isArray(plugin.toolbarPrefs?.hiddenSidebarViews) ? plugin.toolbarPrefs.hiddenSidebarViews : []);
    const workspace = plugin.app?.workspace;
    const leafByTab = new Map();
    if (workspace && typeof workspace.iterateAllLeaves === 'function') {
      workspace.iterateAllLeaves(leaf => {
        const root = leaf?.getRoot?.();
        if (leaf?.tabHeaderEl && (root === workspace.leftSplit || root === workspace.rightSplit)) leafByTab.set(leaf.tabHeaderEl, leaf);
      });
    }
    for (const host of hosts) {
      host.classList.add('tp-pane-header');
      plugin.sidebarHosts.add(host);
      const tabs = [...(host.querySelectorAll?.('.workspace-tab-header') || [])];
      for (const tab of tabs) {
        const type = tab.dataset?.type || '';
        const leaf = leafByTab.get(tab);
        const isGhost = isGhostSidebarView(plugin, type, leaf, tab);
        const isHidden = Boolean(type && (hidden.has(type) || isGhost));
        tab.classList.toggle('tp-hidden-tab', isHidden);
        tab.classList.toggle('tp-ghost-tab', isGhost);
        if (isHidden) tab.setAttribute('aria-hidden', 'true');
        else tab.removeAttribute('aria-hidden');
      }
      const active = tabs.find(tab => tab.classList.contains('is-active'));
      if ((options.switchActive || active?.classList.contains('tp-ghost-tab')) && !plugin.focusMode?.active) {
        if (active?.classList.contains('tp-hidden-tab')) {
          const fallback = tabs.find(tab => !tab.classList.contains('tp-hidden-tab'));
          if (fallback) {
            const type = fallback.dataset?.type;
            const leaf = leafByTab.get(fallback) || (type && workspace?.getLeavesOfType?.(type)?.find(item => item.tabHeaderEl === fallback));
            if (typeof leaf?.parent?.setActiveLeaf === 'function') leaf.parent.setActiveLeaf(leaf, { focus: false });
            else fallback.click?.();
          } else if (options.notifyEmpty && typeof plugin.notify === 'function') {
            plugin.notify(t('该侧栏组已无其他可见页签，可随时在设置中恢复。'));
          }
        }
      }
    }
  }

  function collectSidebarPanels(plugin, toolbarModel) {
    const hidden = new Set(Array.isArray(plugin.toolbarPrefs?.hiddenSidebarViews) ? plugin.toolbarPrefs.hiddenSidebarViews : []);
    const workspace = plugin.app?.workspace;
    const known = plugin.knownSidebarMeta ||= new Map();
    const result = { left: [], right: [], available: [], orphan: [] };
    const seenAll = new Set();
    const ghosts = new Map();
    const readSide = (side, split) => {
      if (!workspace || !split) return;
      const leaves = [];
      // IMPORTANT: Obsidian's iterateLeaves stops early if callback returns truthy (e.g. Array.push length).
      if (typeof workspace.iterateAllLeaves === 'function') {
        workspace.iterateAllLeaves(leaf => {
          if (leaf.getRoot?.() === split || split.containerEl?.contains?.(leaf.containerEl)) leaves.push(leaf);
        });
      } else if (typeof workspace.iterateLeaves === 'function') {
        workspace.iterateLeaves(split, leaf => { leaves.push(leaf); });
      }
      const seenSide = new Set();
      const extractIcon = (leaf, tab, type) => {
        const fromView = leaf?.view?.getIcon?.();
        if (typeof fromView === 'string' && fromView) return fromView;
        const svgCls = tab?.querySelector?.('svg')?.getAttribute?.('class') || '';
        const match = svgCls.match(/lucide-([\w-]+)/);
        if (match) return match[1];
        return toolbarModel?.sidebarPanelIcon ? toolbarModel.sidebarPanelIcon(type) : 'layout-panel-left';
      };
      const pushEntry = (type, rawTitle, icon, leaf, tab) => {
        if (!type || type === 'deferred' || type === 'empty' || seenSide.has(type)) return;
        seenSide.add(type);
        seenAll.add(type);
        if (isGhostSidebarView(plugin, type, leaf, tab)) {
          if (!ghosts.has(type)) {
            const cached = known.get(type);
            const title = toolbarModel?.displayName ? toolbarModel.displayName(type, cached?.title || rawTitle || type) : (cached?.title || rawTitle || type);
            const source = toolbarModel?.sidebarPanelSource ? toolbarModel.sidebarPanelSource(type) : t('第三方插件');
            ghosts.set(type, { type, title, source, side, icon: 'ghost', hidden: hidden.has(type), hasLeaf: true, stale: true });
          }
          return;
        }
        const title = toolbarModel?.displayName ? toolbarModel.displayName(type, rawTitle || type) : (rawTitle || type);
        const source = toolbarModel?.sidebarPanelSource ? toolbarModel.sidebarPanelSource(type) : t('第三方插件');
        const resolvedIcon = icon || known.get(type)?.icon || (toolbarModel?.sidebarPanelIcon ? toolbarModel.sidebarPanelIcon(type) : 'layout-panel-left');
        known.set(type, { title, side, icon: resolvedIcon });
        result[side].push({ type, title, source, side, icon: resolvedIcon, hidden: hidden.has(type) });
      };
      for (const leaf of leaves) {
        const type = leaf.tabHeaderEl?.dataset?.type
          || leaf.getViewState?.()?.type
          || leaf.view?.getViewType?.()
          || '';
        const rawTitle = leaf.getDisplayText?.()
          || leaf.view?.getDisplayText?.()
          || leaf.tabHeaderEl?.querySelector?.('.workspace-tab-header-inner-title')?.textContent?.trim()
          || leaf.tabHeaderEl?.getAttribute?.('aria-label')
          || type;
        pushEntry(type, rawTitle, extractIcon(leaf, leaf.tabHeaderEl, type), leaf, leaf.tabHeaderEl);
      }
      if (typeof document !== 'undefined') {
        const splitClass = side === 'left' ? '.mod-left-split' : '.mod-right-split';
        for (const tab of document.querySelectorAll(`.workspace-split${splitClass} .workspace-tab-header`)) {
          const type = tab.dataset?.type || '';
          const rawTitle = tab.querySelector?.('.workspace-tab-header-inner-title')?.textContent?.trim()
            || tab.getAttribute?.('aria-label')
            || type;
          pushEntry(type, rawTitle, extractIcon(null, tab, type), null, tab);
        }
      }
    };
    readSide('left', workspace?.leftSplit);
    readSide('right', workspace?.rightSplit);

    // Discover registered sidebar-capable views not currently open (e.g., re-enabled third-party plugins).
    const seenMain = new Set();
    if (workspace?.rootSplit) {
      const recordMain = leaf => {
        const type = leaf?.tabHeaderEl?.dataset?.type || leaf?.getViewState?.()?.type || leaf?.view?.getViewType?.() || '';
        if (type && type !== 'deferred' && type !== 'empty') seenMain.add(type);
      };
      if (typeof workspace.iterateAllLeaves === 'function') {
        workspace.iterateAllLeaves(leaf => {
          if (leaf?.getRoot?.() === workspace.rootSplit) recordMain(leaf);
        });
      } else if (typeof workspace.iterateLeaves === 'function') {
        workspace.iterateLeaves(workspace.rootSplit, leaf => { recordMain(leaf); });
      }
    }
    const registry = plugin.app?.viewRegistry;
    const viewTypes = registry?.viewByType ? Object.keys(registry.viewByType) : [];
    const extTypes = registry?.typeByExtension ? Object.values(registry.typeByExtension) : [];
    const manifests = plugin.app?.plugins?.manifests ? Object.values(plugin.app.plugins.manifests) : [];
    const matchManifest = type => manifests.find(m => m?.id && (type === m.id || type.startsWith(m.id + '-') || type.startsWith(m.id + ':')));
    const openManifestIds = new Set([...seenAll].map(type => matchManifest(type)?.id).filter(Boolean));
    const seenAvailable = new Set();
    for (const type of viewTypes) {
      if (seenAll.has(type) || seenMain.has(type) || seenAvailable.has(type)) continue;
      if (toolbarModel?.isSidebarCandidate && !toolbarModel.isSidebarCandidate(type, extTypes)) continue;
      seenAvailable.add(type);
      const cached = known.get(type);
      const matchedManifest = matchManifest(type);
      const knownTitle = toolbarModel?.displayName ? toolbarModel.displayName(type, '') : '';
      const manifestTitle = matchedManifest?.name && !openManifestIds.has(matchedManifest.id) ? matchedManifest.name : '';
      const title = cached?.title || (knownTitle && knownTitle !== type ? knownTitle : '') || manifestTitle || type;
      const source = toolbarModel?.sidebarPanelSource ? toolbarModel.sidebarPanelSource(type) : t('第三方插件');
      const side = cached?.side || (toolbarModel?.defaultSidebarSide ? toolbarModel.defaultSidebarSide(type) : 'right');
      const icon = cached?.icon || (toolbarModel?.sidebarPanelIcon ? toolbarModel.sidebarPanelIcon(type) : 'layout-panel-left');
      result.available.push({ type, title, source, side, icon, hidden: true, unopened: true });
    }

    for (const item of ghosts.values()) result.orphan.push(item);

    for (const type of hidden) {
      if (seenAll.has(type) || seenAvailable.has(type)) continue;
      const cached = known.get(type);
      const title = toolbarModel?.displayName ? toolbarModel.displayName(type, cached?.title || type) : (cached?.title || type);
      const source = toolbarModel?.sidebarPanelSource ? toolbarModel.sidebarPanelSource(type) : t('第三方插件');
      const icon = cached?.icon || (toolbarModel?.sidebarPanelIcon ? toolbarModel.sidebarPanelIcon(type) : 'layout-panel-left');
      result.orphan.push({ type, title, source, icon, hidden: true, hasLeaf: false, stale: true });
    }
    return result;
  }

  function detachGhostSidebarViews(plugin, types) {
    const workspace = plugin.app?.workspace;
    const targets = new Set(Array.isArray(types) ? types : [...(types || [])]);
    if (!workspace || !targets.size) return 0;
    const leaves = [];
    const collect = split => {
      if (!split) return;
      if (typeof workspace.iterateLeaves === 'function') workspace.iterateLeaves(split, leaf => { leaves.push(leaf); });
    };
    if (typeof workspace.iterateAllLeaves === 'function') {
      workspace.iterateAllLeaves(leaf => {
        const root = leaf?.getRoot?.();
        if (root === workspace.leftSplit || root === workspace.rightSplit) leaves.push(leaf);
      });
    } else {
      collect(workspace.leftSplit);
      collect(workspace.rightSplit);
    }
    let detached = 0;
    for (const leaf of leaves) {
      const type = leaf.tabHeaderEl?.dataset?.type
        || leaf.getViewState?.()?.type
        || leaf.view?.getViewType?.()
        || '';
      if (!type || !targets.has(type)) continue;
      if (!isGhostSidebarView(plugin, type, leaf, leaf.tabHeaderEl)) continue;
      try {
        leaf.detach?.();
        detached++;
      } catch { /* Ignore detach errors on already-removed leaves. */ }
    }
    return detached;
  }

  async function openSidebarPanel(plugin, type, preferredSide) {
    const workspace = plugin.app?.workspace;
    if (!workspace || !type) return false;
    const existing = workspace.getLeavesOfType?.(type) || [];
    const inSidebar = existing.find(leaf => {
      const root = leaf.getRoot?.();
      return root === workspace.leftSplit || root === workspace.rightSplit;
    });
    if (inSidebar) return true;
    const side = preferredSide === 'left' ? 'left' : 'right';
    const leaf = side === 'left' ? workspace.getLeftLeaf?.(false) : workspace.getRightLeaf?.(false);
    if (!leaf || typeof leaf.setViewState !== 'function') throw new Error(t('当前无法自动加入该侧栏面板，请尝试从命令面板打开。'));
    try {
      await leaf.setViewState({ type, active: false });
    } catch {
      try { leaf.detach?.(); } catch { /* Ignore detach failures. */ }
      throw new Error(t('该视图依赖特定文档上下文，无法直接加入侧栏。'));
    }
    return true;
  }

  function revealCurrentFile(plugin, view) {
    if (!view) return;
    const activeFile = plugin.app?.workspace?.getActiveFile?.();
    if (typeof view.revealActiveFile === 'function' && view.activeDom) {
      view.revealActiveFile();
    } else if (activeFile && typeof view.revealInFolder === 'function') {
      view.revealInFolder(activeFile);
    } else if (typeof view.revealActiveFile === 'function') {
      view.revealActiveFile();
    } else {
      plugin.command?.('file-explorer:reveal-active-file');
    }
  }

  function dispatchNativeAction(plugin, record, native, anchor, isSort = false) {
    if (!plugin.currentPanel(record) || !native) return;
    if (!record.view.containerEl.querySelector('.nav-header')?.contains(native)) return;
    if (native.disabled || native.getAttribute('aria-disabled') === 'true') return;
    const rect = anchor.getBoundingClientRect();
    const click = new native.ownerDocument.defaultView.MouseEvent('click', { bubbles: true, clientX: rect.left, clientY: rect.bottom });
    // Native sort binds menu lifetime to currentTarget; the hidden source would close it after 500ms.
    if (isSort) Object.defineProperty(click, 'currentTarget', { value: anchor });
    native.dispatchEvent(click);
    plugin.schedule();
  }

  function syncFlatPanelTools(plugin, record, setIcon) {
    if (!plugin.currentPanel(record)) return;
    const isFileExplorer = record.view.getViewType() === 'file-explorer';
    const actions = [...record.view.containerEl.querySelectorAll('.nav-header .nav-action-button')];
    const isSpecialNative = button => button === record.view.autoRevealButtonEl
      || button === record.view.followCursorButtonEl
      || button === record.view.search?.buttonEl
      || button === record.view.search?.searchButtonEl;
    const roles = isFileExplorer
      ? [['create', '.lucide-edit,.lucide-file-plus'], ['filter'], ['locate']]
      : [['filter'], ['collapse', '.lucide-chevrons-down-up,.lucide-chevrons-up-down']];
    const ordered = [];
    const claimed = new Set();
    for (const [role, selector] of roles) {
      if (role === 'filter') { if (record.filterButton) ordered.push(record.filterButton); continue; }
      if (role === 'locate') {
        if (!record.locateButton) {
          record.locateButton = plugin.button(record.tools, t('定位当前文件'), 'locate-fixed', event => {
            event.stopPropagation?.();
            if (!plugin.currentPanel(record) || !record.tools.contains(record.locateButton)) return;
            revealCurrentFile(plugin, record.view);
          });
        }
        ordered.push(record.locateButton);
        continue;
      }
      const previous = record.proxies.get(role);
      const native = actions.find(button => !isSpecialNative(button) && button.querySelector(selector));
      if (previous && previous.native !== native) { previous.button.remove(); record.proxies.delete(role); }
      if (!native) continue;
      claimed.add(native);
      let proxy = record.proxies.get(role);
      if (!proxy) {
        const button = plugin.button(record.tools, '', '', event => {
          // Do not let the initiating proxy click dismiss the native popup it opens.
          event.stopPropagation?.();
          if (record.proxies.get(role)?.button !== button || !record.tools.contains(button)) return;
          dispatchNativeAction(plugin, record, native, button, role === 'sort');
        });
        proxy = { native, button }; record.proxies.set(role, proxy); record[role + 'Button'] = button;
      }
      const label = native.getAttribute('aria-label') || native.title || '';
      const icon = native.querySelector('svg')?.getAttribute('class')?.match(/lucide-([\w-]+)/)?.[1];
      if (proxy.button.getAttribute('aria-label') !== label) proxy.button.setAttribute('aria-label', label);
      if (proxy.icon !== icon) { proxy.button.textContent = ''; if (icon) setIcon(proxy.button, icon); proxy.icon = icon; }
      const pressed = native.getAttribute('aria-pressed');
      if (pressed === null) proxy.button.removeAttribute('aria-pressed');
      else if (proxy.button.getAttribute('aria-pressed') !== pressed) proxy.button.setAttribute('aria-pressed', pressed);
      proxy.button.disabled = !!native.disabled || native.getAttribute('aria-disabled') === 'true';
      ordered.push(proxy.button);
    }

    // Option B: consolidate secondary File Explorer organization actions + plugin extras into one cohesive menu.
    if (isFileExplorer && typeof plugin.showActionMenu === 'function') {
      const menuRoles = [
        ['folder', '.lucide-folder-plus', false],
        ['sort', '.lucide-sort-asc,.lucide-sort-desc', true],
        ['collapse', '.lucide-chevrons-down-up,.lucide-chevrons-up-down', false]
      ];
      const menuActions = [];
      for (const [role, selector, isSort] of menuRoles) {
        const native = actions.find(button => !isSpecialNative(button) && !claimed.has(button) && button.querySelector(selector));
        if (!native) continue;
        claimed.add(native);
        menuActions.push({ role, native, isSort });
      }
      const claimedLabels = new Set([...claimed].map(b => b.getAttribute('aria-label') || '').filter(Boolean));
      const extras = actions.filter(button => {
        if (claimed.has(button) || isSpecialNative(button)) return false;
        const label = button.getAttribute('aria-label') || '';
        return Boolean(label && !claimedLabels.has(label) && button.querySelector('svg'));
      });
      record.menuActions = menuActions;
      record.extras = extras;
      const hasAutoReveal = Boolean(record.view.autoRevealButtonEl);
      const hasManage = typeof plugin.openSettings === 'function';
      if (menuActions.length || extras.length || hasAutoReveal || hasManage) {
        if (!record.moreButton) {
          record.moreButton = plugin.button(record.tools, t('整理与更多'), 'more-horizontal', event => {
            event.stopPropagation?.();
            if (!plugin.currentPanel(record)) return;
            plugin.showActionMenu(record.moreButton, (add, menu) => {
              let hasPrimary = false;
              const addNativeItem = (native, isSort) => {
                if (!record.view.containerEl.querySelector('.nav-header')?.contains(native)) return;
                if (native.disabled || native.getAttribute('aria-disabled') === 'true') return;
                const itemLabel = native.getAttribute('aria-label') || native.title || t('操作');
                const itemIcon = native.querySelector('svg')?.getAttribute('class')?.match(/lucide-([\w-]+)/)?.[1] || 'circle-dot';
                const checked = native.getAttribute('aria-pressed') === 'true' ? true : undefined;
                add(itemLabel, itemIcon, () => {
                  dispatchNativeAction(plugin, record, native, record.moreButton, isSort);
                }, checked);
                hasPrimary = true;
              };
              for (const item of record.menuActions || []) addNativeItem(item.native, item.isSort);
              for (const extra of record.extras || []) addNativeItem(extra, false);
              const autoBtn = record.view.autoRevealButtonEl;
              const autoConnected = Boolean(autoBtn && record.view.containerEl.querySelector('.nav-header')?.contains(autoBtn));
              const canManage = typeof plugin.openSettings === 'function';
              if (hasPrimary && (autoConnected || canManage)) menu?.addSeparator?.();
              if (autoConnected) {
                add(t('自动定位当前文件'), 'locate-fixed', () => {
                  if (!record.view.containerEl.querySelector('.nav-header')?.contains(autoBtn)) return;
                  autoBtn.click();
                  plugin.schedule();
                }, Boolean(record.view.autoRevealFile));
              }
              if (canManage) {
                add(t('管理侧栏页签…'), 'sliders-horizontal', () => {
                  plugin.openSettings('navigation');
                });
              }
            }, record.host, () => plugin.currentPanel(record));
          });
          record.moreButton.classList.add('tp-panel-more');
        }
        ordered.push(record.moreButton);
      } else if (record.moreButton) {
        record.moreButton.remove();
        record.moreButton = null;
      }
    } else if (record.moreButton) {
      record.moreButton.remove();
      record.moreButton = null;
    }
    // Native state refreshes must not detach the keyboard-focused button.
    ordered.forEach((button, index) => {
      if (record.tools.children[index] !== button) record.tools.insertBefore(button, record.tools.children[index] || null);
    });
  }

  function updateFileFilter(record) {
    if (!record.input) return;
    const active = !!record.input.value;
    record.view.containerEl.classList.toggle('tp-filter-open', record.open || active);
    record.filterButton?.setAttribute('aria-pressed', String(record.open || active));
  }

  function toggleFileFilter(plugin, record) {
    if (!plugin.currentPanel(record) || !record.input || record.view.search?.searchComponent?.inputEl !== record.input || !record.view.containerEl.contains(record.input)) return;
    record.open = !!record.input.value || !record.open;
    updateFileFilter(record);
    if (record.open) { record.view.search.show(); record.input.focus(); }
  }

  function syncPanelTools(plugin, setIcon) {
    for (const [host, record] of plugin.panelTools) if (!plugin.sidebarHosts.has(host) || record.view !== plugin.activePanel(host)) {
      if (plugin.menuHost === host) plugin.closeMenu();
      record.dispose(); plugin.panelTools.delete(host);
    }
    for (const host of plugin.sidebarHosts) {
      const view = plugin.activePanel(host); if (!view) continue;
      const type = view.getViewType(), compact = type === 'file-explorer' || type === 'outline';
      const recents = type === 'niflheim-recent-documents' && typeof view.toggleFilter === 'function';
      if (!compact && !recents) continue;
      let record = plugin.panelTools.get(host);
      if (!record) {
        if (recents) {
          record = { host, view, compact: false, recents: true, cleanups: [] };
          record.tools = host.ownerDocument.createElement('div'); record.tools.className = 'tp-panel-tools'; host.append(record.tools);
          const syncButtons = () => {
            if (!plugin.currentPanel(record)) return;
            record.filterButton?.setAttribute('aria-pressed', String(Boolean(view.filterOpen || view.filterQuery)));
            record.clearButton?.setAttribute('aria-pressed', String(Boolean(view.confirmOpen)));
          };
          record.filterButton = plugin.button(record.tools, t('筛选最近文档'), 'list-filter', () => { if (plugin.currentPanel(record)) view.toggleFilter(); });
          record.clearButton = plugin.button(record.tools, t('清空最近文档'), 'trash-2', () => { if (plugin.currentPanel(record)) view.toggleClearConfirm?.(); });
          view.onToolsChange = syncButtons;
          view.onFilterClose = () => { if (plugin.currentPanel(record)) record.filterButton?.focus(); };
          record.dispose = () => { record.disposed = true; if (view.onToolsChange === syncButtons) view.onToolsChange = null; view.onFilterClose = null; record.tools?.remove(); };
          plugin.panelTools.set(host, record);
          syncButtons();
          continue;
        }
        record = { host, view, compact: true, open: false, cleanups: [], proxies: new Map() };
        record.dispose = () => { record.disposed = true; for (const cleanup of record.cleanups) cleanup(); record.tools?.remove(); view.containerEl.classList.remove('tp-compact-navigation', 'tp-filter-open'); };
        view.containerEl.classList.add('tp-compact-navigation');
        const input = view.search?.searchComponent?.inputEl;
        if (input) {
          record.input = input; record.open = !!input.value;
          const original = { placeholder: input.getAttribute('placeholder'), label: input.getAttribute('aria-label') };
          const label = t(type === 'file-explorer' ? '筛选文件列表' : '筛选大纲');
          input.setAttribute('placeholder', label + '…'); input.setAttribute('aria-label', label);
          const currentInput = () => plugin.currentPanel(record) && view.search?.searchComponent?.inputEl === input && view.containerEl.contains(input);
          const change = () => { if (!currentInput()) return; if (input.value) record.open = true; plugin.schedule(); };
          const key = e => { if (!currentInput() || e.key !== 'Escape' || e.isComposing) return; e.preventDefault(); e.stopPropagation(); if (input.value) { input.value = ''; input.dispatchEvent(new input.ownerDocument.defaultView.Event('input', { bubbles: true })); } else { record.open = false; updateFileFilter(record); record.filterButton?.focus(); } };
          input.addEventListener('input', change); input.addEventListener('change', change); input.addEventListener('keydown', key, true);
          record.cleanups.push(() => { input.removeEventListener('input', change); input.removeEventListener('change', change); input.removeEventListener('keydown', key, true); for (const [attr, value] of [['placeholder', original.placeholder], ['aria-label', original.label]]) { if (value === null) input.removeAttribute(attr); else input.setAttribute(attr, value); } });
          const clear = view.search.searchComponent.clearButtonEl;
          if (clear) {
            const role = clear.getAttribute('role'), tab = clear.getAttribute('tabindex');
            const keyClear = e => { if (currentInput() && view.search.searchComponent.clearButtonEl === clear && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); clear.click(); input.focus(); } };
            clear.setAttribute('role', 'button'); clear.tabIndex = 0; clear.addEventListener('keydown', keyClear);
            record.cleanups.push(() => { clear.removeEventListener('keydown', keyClear); for (const [attr, value] of [['role', role], ['tabindex', tab]]) { if (value === null) clear.removeAttribute(attr); else clear.setAttribute(attr, value); } });
          }
        }

        const nativeHeader = view.containerEl.querySelector('.nav-header');
        if (nativeHeader) {
          const observer = new nativeHeader.ownerDocument.defaultView.MutationObserver(() => {
            if (!plugin.currentPanel(record)) return;
            syncFlatPanelTools(plugin, record, setIcon);
            if (!record.disposed && plugin.menuHost === host && plugin.menuIsCurrent && !plugin.menuIsCurrent()) plugin.closeMenu();
          });
          observer.observe(nativeHeader, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-pressed', 'aria-label', 'title', 'disabled', 'aria-disabled'] });
          record.cleanups.push(() => observer.disconnect());
        }
        plugin.panelTools.set(host, record);
        record.tools = host.ownerDocument.createElement('div'); record.tools.className = 'tp-panel-tools'; host.append(record.tools);
        if (record.input) record.filterButton = plugin.button(record.tools, t(type === 'outline' ? '筛选大纲' : '筛选文件列表'), 'list-filter', () => {
          if (plugin.currentPanel(record) && view.containerEl.contains(record.input)) toggleFileFilter(plugin, record);
        });
      }
      if (record.compact) {
        syncFlatPanelTools(plugin, record, setIcon);
        updateFileFilter(record);
      }
    }
    if (plugin.menu && plugin.menuIsCurrent && !plugin.menuIsCurrent()) plugin.closeMenu();
  }

  function syncImageEditors(plugin, editEmbeddedImage) {
    const current = new Set(plugin.app.workspace.getLeavesOfType('markdown').map(leaf => leaf.containerEl));
    for (const el of plugin.imageEditors || []) if (!current.has(el)) el.removeEventListener('click', editEmbeddedImage, true);
    for (const el of current) if (!plugin.imageEditors?.has(el)) el.addEventListener('click', editEmbeddedImage, true);
    plugin.imageEditors = current;
  }

  function syncFileReveals(plugin, centerAutoReveal) {
    const current = new Set(plugin.app.workspace.getLeavesOfType('file-explorer').map(leaf => leaf.view));
    for (const [view, dispose] of plugin.fileReveals) if (!current.has(view)) { dispose(); plugin.fileReveals.delete(view); }
    for (const view of current) {
      if (plugin.fileReveals.has(view) || typeof view.revealActiveFile !== 'function' || typeof view.tree?.infinityScroll?.scrollIntoView !== 'function') continue;
      plugin.fileReveals.set(view, centerAutoReveal(view, () => !plugin.stopped));
      if (view.autoRevealFile) view.revealActiveFile();
    }
  }

  function syncNavigationFades(plugin, fadeState) {
    const current = new Set(document.querySelectorAll('.workspace-split:is(.mod-left-split,.mod-right-split) .workspace-leaf-content[data-type="outline"] > .view-content, .workspace-split:is(.mod-left-split,.mod-right-split) .workspace-leaf-content[data-type="file-explorer"] > .nav-files-container'));
    for (const host of document.querySelectorAll('.workspace-split:is(.mod-left-split,.mod-right-split) .workspace-leaf-content[data-type="niflheim-recent-documents"]')) {
      const target = host.querySelector(':scope > .view-content > .niflheim-recent-scroll') || host.querySelector(':scope > .view-content');
      if (target) current.add(target);
    }
    for (const [el, record] of plugin.outlines) if (!current.has(el)) { record.dispose(); plugin.outlines.delete(el); }
    for (const el of current) {
      if (!plugin.outlines.has(el)) {
        let child = null, rafId = 0;
        const win = el.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
        const update = () => {
          rafId = 0;
          if (!el.isConnected) return;
          if (child !== el.firstElementChild) {
            if (child) observer.unobserve(child);
            child = el.firstElementChild;
            if (child) observer.observe(child);
          }
          const state = fadeState(el.scrollTop, el.scrollHeight, el.clientHeight);
          for (const [name, value] of [['--tp-fade-top', state.top ? '0' : '1'], ['--tp-fade-bottom', state.bottom ? '0' : '1']]) {
            if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
          }
        };
        const scheduleUpdate = () => {
          if (rafId) return;
          if (typeof win?.requestAnimationFrame === 'function') rafId = win.requestAnimationFrame(update);
          else update();
        };
        const observer = new ResizeObserver(scheduleUpdate);
        observer.observe(el);
        const mutation = new MutationObserver(scheduleUpdate);
        // Scope to direct child changes only; ResizeObserver tracks height changes without reflowing on every hover/virtual scroll style write.
        mutation.observe(el, { childList: true });
        el.addEventListener('scroll', update, { passive: true });
        plugin.outlines.set(el, {
          update, dispose() {
            if (rafId && typeof win?.cancelAnimationFrame === 'function') win.cancelAnimationFrame(rafId);
            rafId = 0;
            observer.disconnect(); mutation.disconnect(); el.removeEventListener('scroll', update);
            el.style.removeProperty('--tp-fade-top'); el.style.removeProperty('--tp-fade-bottom');
          }
        });
      }
      plugin.outlines.get(el).update();
    }
  }

  function disposeSidebar(plugin, editEmbeddedImage) {
    for (const el of plugin.imageEditors || []) el.removeEventListener('click', editEmbeddedImage, true);
    plugin.imageEditors = null;
    for (const dispose of plugin.fileReveals.values()) dispose();
    plugin.fileReveals.clear();
    for (const record of plugin.panelTools.values()) record.dispose();
    plugin.panelTools.clear();
    for (const record of plugin.outlines.values()) record.dispose();
    plugin.outlines.clear();
    for (const host of plugin.sidebarHosts) {
      clearHiddenTabs(host);
      host.classList.remove('tp-pane-header');
    }
    if (typeof document !== 'undefined') clearHiddenTabs(document);
    plugin.sidebarHosts.clear();
  }

  return {
    isGhostSidebarView, detachGhostSidebarViews,
    syncSidebarHeaders, collectSidebarPanels, openSidebarPanel, syncPanelTools, syncFlatPanelTools, updateFileFilter, toggleFileFilter,
    syncImageEditors, syncFileReveals, syncNavigationFades, disposeSidebar
  };
})();
module.exports = SidebarController;
