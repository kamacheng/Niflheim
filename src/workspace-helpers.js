/* Workspace behavior helpers: header layout, fades, image edit, auto-reveal, visible-file tracking and tab dragging. */
const WorkspaceHelpers = (() => {
  function fadeState(top, total, visible) {
    const max = Math.max(0, total - visible);
    return { top: max > 1 && top > 1, bottom: max > 1 && top < max - 1 };
  }

  function headerWidths(left, right, viewport, insets = {}) {
    const winLeft = Math.max(0, insets.left || 0);
    const winRight = Math.max(0, insets.right || 0);
    const pins = Math.max(0, insets.pins || 0);
    const leftCap = winLeft ? viewport * .34 : viewport * .28;
    const rightCap = (winRight || pins) ? viewport * .46 : viewport * .28;
    return {
      left: Math.max(160 + winLeft, Math.min(left + winLeft, leftCap)),
      right: Math.max(160 + winRight + pins, Math.min(right + winRight + pins, rightCap))
    };
  }

  function editEmbeddedImage(event) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const image = event.target;
    if (!image?.matches?.('.markdown-source-view.is-live-preview .cm-content .image-embed > .image-wrapper > img')) return;
    if (image.closest('a, .markdown-embed, .canvas-node, .hover-popover, .is-resizing')) return;
    const edit = image.closest('.image-embed').querySelector(':scope > .embed-actions > .edit-block-button');
    if (!edit) return;
    // Let Obsidian locate and select the exact link, even when the same file appears twice.
    event.preventDefault();
    event.stopPropagation();
    edit.click();
  }

  function centerAutoReveal(view, enabled) {
    const original = view.revealActiveFile, own = Object.hasOwn(view, 'revealActiveFile');
    function reveal(...args) {
      const result = original.apply(this, args);
      const item = this.activeDom, scroll = this.tree?.infinityScroll;
      if (enabled() && this.autoRevealFile && this.containerEl.isShown() && item && scroll?.scrollEl.clientHeight > 0) {
        // Native virtual-tree coordinates remain authoritative, including clamping.
        scroll.scrollIntoView(item, Math.max(0, (scroll.scrollEl.clientHeight - item.info.height) / 2));
      }
      return result;
    }
    view.revealActiveFile = reveal;
    return () => { if (view.revealActiveFile === reveal) { if (own) view.revealActiveFile = original; else delete view.revealActiveFile; } };
  }

  function followVisibleFile(workspace, FileView, enabled) {
    const original = workspace.getActiveFileView;
    const descriptor = Object.getOwnPropertyDescriptor(workspace, 'getActiveFileView');
    if (typeof original !== 'function' || typeof FileView !== 'function' ||
        typeof workspace.getMostRecentLeaf !== 'function' || typeof workspace.iterateLeaves !== 'function' || typeof workspace.requestActiveLeafEvents !== 'function' ||
        descriptor && !descriptor.configurable) return () => {};
    let live = true, previousView = original.call(workspace), previousFile = previousView?.file;
    function currentView(...args) {
      const view = original.apply(this, args);
      if (!live || !enabled() || this !== workspace) return view;
      const active = workspace.activeLeaf, root = active?.getRoot?.();
      // Native fallback ranks all navigation leaves by focus time, including
      // hidden tabs. A sidebar may reveal another tab without focusing its body.
      if (active?.view?.navigation || root !== workspace.leftSplit && root !== workspace.rightSplit ||
          !(view instanceof FileView) || view.leaf?.isVisible?.() !== false) return view;
      let visibleCount = 0;
      workspace.iterateLeaves(workspace.rootSplit, leaf => { if (leaf.isVisible?.()) visibleCount++; });
      if (visibleCount !== 1) return view; // Split/stacked layouts retain native semantics.
      const displayed = workspace.getMostRecentLeaf(workspace.rootSplit);
      if (!displayed?.isVisible?.() || displayed.containerEl?.ownerDocument !== active.containerEl?.ownerDocument) return view;
      if (typeof workspace.isAttached === 'function' && (!workspace.isAttached(view.leaf) || !workspace.isAttached(displayed))) return view;
      return displayed.view instanceof FileView ? displayed.view : null;
    }
    Object.defineProperty(workspace, 'getActiveFileView', {value: currentView, configurable: true, writable: true, enumerable: descriptor?.enumerable ?? true});
    const sync = () => {
      if (!live || !enabled()) return;
      const view = workspace.getActiveFileView(), file = view?.file;
      if (view === previousView && file === previousFile) return;
      previousView = view; previousFile = file;
      const active = workspace.activeLeaf, root = active?.getRoot?.();
      if (!active?.view?.navigation && (root === workspace.leftSplit || root === workspace.rightSplit)) workspace.requestActiveLeafEvents();
    };
    const refs = ['layout-change', 'resize'].map(event => workspace.on(event, sync));
    sync();
    return () => {
      if (!live) return;
      live = false;
      for (const ref of refs) workspace.offref(ref);
      if (workspace.getActiveFileView === currentView) {
        if (descriptor) Object.defineProperty(workspace, 'getActiveFileView', descriptor);
        else delete workspace.getActiveFileView;
      }
      workspace.requestActiveLeafEvents();
    };
  }

  function attachTabDragging(plugin) {
    if (plugin.tabDragCleanup) return;
    const workspace = plugin.app.workspace;
    if (typeof workspace.getDropLocation !== 'function' || typeof workspace.getDropDirection !== 'function') return;
    const originalLocation = workspace.getDropLocation, originalDirection = workspace.getDropDirection;
    const descriptors = Object.fromEntries(['getDropLocation', 'getDropDirection'].map(key => [key, Object.getOwnPropertyDescriptor(workspace, key)]));
    let live = true, drag = null, painted = null;
    const doc = plugin.tabHeader?.ownerDocument || document;
    const win = doc.defaultView;
    const paint = target => {
      if (painted !== target) {
        painted?.classList.remove('tp-tab-drop-target');
        target?.classList.add('tp-tab-drop-target');
        painted = target;
      }
      doc.body.classList.toggle('tp-tab-drop-active', !!target);
    };
    const finishDrag = () => {
      paint(null);
      if (!drag) return;
      const {group, wrapper, descriptor} = drag;
      if (group.getTabInsertLocation === wrapper) {
        if (descriptor) Object.defineProperty(group, 'getTabInsertLocation', descriptor);
        else delete group.getTabInsertLocation;
      }
      drag = null;
    };
    const headerTarget = event => {
      const header = plugin.tabHeader;
      if (!live || plugin.stopped || plugin.focusMode?.active || !header?.isConnected || !header.classList.contains('tp-unified-tabs')) return null;
      if (!doc.body.classList.contains('tp-toolbar-enabled') || (event?.win && event.win !== win)) return null;
      if (!Number.isFinite(event?.clientX) || !Number.isFinite(event?.clientY) || doc.querySelectorAll('.workspace-split.mod-root .workspace-tabs').length !== 1) return null;
      const rect = header.getBoundingClientRect();
      if (!rect.width || !rect.height || event.clientX < rect.left || event.clientX >= rect.right || event.clientY < rect.top || event.clientY >= rect.bottom) return null;
      let group = null;
      workspace.iterateAllLeaves(leaf => {
        if (leaf.parent?.tabHeaderContainerEl === header && leaf.parent.containerEl === header.parentElement) group = leaf.parent;
      });
      return group;
    };
    const onStart = event => {
      finishDrag();
      const group = headerTarget(event), el = event.target?.closest?.('.workspace-tab-header');
      const source = group?.children?.find(leaf => leaf.tabHeaderEl === el);
      if (!source || typeof group.getTabInsertLocation !== 'function') return;
      const original = group.getTabInsertLocation;
      const session = {group, source, over: true, event, descriptor: Object.getOwnPropertyDescriptor(group, 'getTabInsertLocation')};
      session.wrapper = function(x, ...args) {
        const result = original.call(this, x, ...args);
        if (drag !== session || this !== group || !session.over || headerTarget(session.event) !== group || source.parent !== group) return result;
        const from = group.children.indexOf(source);
        const to = group.children.findIndex(leaf => {
          const rect = leaf.tabHeaderEl.getBoundingClientRect();
          return x >= rect.left && x < rect.right;
        });
        if (from < 0 || to < 0 || from === to) { paint(null); return result; }
        paint(group.children[to].tabHeaderEl);
        return {...result, index: from < to ? to + 1 : to};
      };
      drag = session;
      group.getTabInsertLocation = session.wrapper;
    };
    const onEnd = () => {
      const session = drag;
      if (!session) return;
      // Browser microtasks may run between capture and native bubble listeners.
      // Keep the index adapter until the entire drop dispatch has completed.
      win.setTimeout(() => { if (drag === session) finishDrag(); }, 0);
    };
    const onLeave = event => { if (drag && !headerTarget(event)) { drag.over = false; paint(null); } };
    for (const [name, fn] of [['dragstart', onStart], ['drop', onEnd], ['dragend', onEnd], ['dragleave', onLeave]]) win.addEventListener(name, fn, true);
    // Keep native leaf movement; only the visible header's hit and insertion rules change.
    const location = function(event, ...args) {
      const target = this === workspace && headerTarget(event);
      if (drag) {
        drag.over = target === drag.group;
        drag.event = event;
        if (!drag.over) paint(null);
      }
      return target || originalLocation.call(this, event, ...args);
    };
    const direction = function(event, rect, excluded, target, ...args) {
      if (this === workspace && target && headerTarget(event) === target) return 'center';
      return originalDirection.call(this, event, rect, excluded, target, ...args);
    };
    workspace.getDropLocation = location;
    workspace.getDropDirection = direction;
    plugin.tabDragCleanup = () => {
      live = false;
      finishDrag();
      for (const [name, fn] of [['dragstart', onStart], ['drop', onEnd], ['dragend', onEnd], ['dragleave', onLeave]]) win.removeEventListener(name, fn, true);
      for (const [key, wrapper] of [['getDropLocation', location], ['getDropDirection', direction]]) {
        if (workspace[key] !== wrapper) continue;
        if (descriptors[key]) Object.defineProperty(workspace, key, descriptors[key]); else delete workspace[key];
      }
      plugin.tabDragCleanup = null;
    };
  }

  return { fadeState, headerWidths, editEmbeddedImage, centerAutoReveal, followVisibleFile, attachTabDragging };
})();
module.exports = WorkspaceHelpers;
