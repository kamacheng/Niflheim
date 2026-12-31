/* Conservative Markdown blocks: compound containers remain readable together. */
function buildFocusGroups(lineCount, getLine) {
  const groups = [];
  const fence = line => line.match(/^\s*(?:>\s*)*(`{3,}|~{3,})/);
  const heading = line => /^\s{0,3}#{1,6}(?:\s|$)/.test(line);
  const starts = new Array(lineCount);
  let offset = 0;
  for (let i = 0; i < lineCount; i++) {
    starts[i] = offset;
    offset += getLine(i).length + 1;
  }
  for (let i = 0; i < lineCount;) {
    const start = i, open = fence(getLine(i));
    if (open) {
      i++;
      while (i < lineCount) {
        const close = fence(getLine(i++));
        if (close && close[1][0] === open[1][0] && close[1].length >= open[1].length) break;
      }
    } else if (i === 0 && getLine(i) === '---') {
      i++;
      while (i < lineCount && !/^(---|\.\.\.)\s*$/.test(getLine(i))) i++;
      if (i < lineCount) i++;
    } else if (!getLine(i).trim() || heading(getLine(i))) {
      i++;
    } else if (i + 1 < lineCount && /^\s{0,3}(?:=+|-+)\s*$/.test(getLine(i + 1))) {
      i += 2;
    } else {
      i++;
      while (i < lineCount && getLine(i).trim() && !heading(getLine(i)) && !fence(getLine(i))) i++;
    }
    const lastLine = getLine(i - 1);
    groups.push({ first: start, last: i - 1, from: starts[start], to: starts[i - 1] + lastLine.length });
  }
  return groups;
}
function matchFocusGroups(groups, selections) {
  const result = new Set();
  for (const range of selections) {
    const from = Math.min(range.from, range.to), to = Math.max(range.from, range.to);
    // Binary search for the first group whose end >= from.
    let lo = 0, hi = groups.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (groups[mid].to < from) lo = mid + 1;
      else hi = mid;
    }
    for (let g = lo; g < groups.length && groups[g].from <= to; g++) {
      for (let i = groups[g].first; i <= groups[g].last; i++) result.add(i + 1);
    }
  }
  return [...result].sort((a, b) => a - b);
}
function focusLineNumbers(text, selections) {
  const lines = text.split('\n');
  return matchFocusGroups(buildFocusGroups(lines.length, i => lines[i]), selections);
}
function countFocusWords(text) {
  if (!text) return { count: 0, cjk: 0, latin: 0, minutes: 0 };
  const clean = String(text)
    .replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/%%[\s\S]*?%%/g, ' ')
    .replace(/^\s*(?:>\s*)*(?:`{3,}|~{3,})[^\r\n]*$/gm, ' ')
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/gm, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/!\[\[[^\]]*\]\]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, '$1')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>/g, ' ');
  const cjk = (clean.match(/[\u3400-\u9fff\uf900-\ufaff]/g) || []).length;
  const latin = (clean.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9]+(?:[.'’-][A-Za-z0-9]+|,[0-9]+)*/g) || []).length;
  const count = cjk + latin;
  const minutes = count ? Math.max(1, Math.round(cjk / 350 + latin / 220)) : 0;
  return { count, cjk, latin, minutes };
}
/* Reversible, main-window-only view state. Never changes notes or settings. */
function createFocusMode(plugin, options = {}) {
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined'
    ? NiflheimI18n.t(key, values)
    : String(key).replace(/\{(\w+)\}/g, (m, k) => (values && values[k] !== undefined ? String(values[k]) : m)));
  const doc = options.document || document, win = doc.defaultView, ws = plugin.app.workspace;
  let active = false, paragraph = false, typewriter = false, outlineShown = false, leaf = null, hotzone = null, controls = null, toast = null, wordBadge = null, toastTimer = 0, noteFocus = null;
  let destroyed = false, rightSnapshot = null, internalNavigation = 0, outlinePending = false, outlineLeaf = null, epoch = 0;
  let enteredFullscreen = false, fullscreenEntered = false;
  function isNativeFullscreen() {
    return Boolean(doc.fullscreenElement || doc.body?.classList?.contains('is-fullscreen'));
  }
  function requestFocusFullscreen(run) {
    if (isNativeFullscreen() || typeof doc.documentElement?.requestFullscreen !== 'function') return;
    enteredFullscreen = true;
    fullscreenEntered = false;
    Promise.resolve(doc.documentElement.requestFullscreen()).then(() => {
      if (!active || destroyed || epoch !== run) {
        enteredFullscreen = false;
        fullscreenEntered = false;
        if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
          Promise.resolve(doc.exitFullscreen()).catch(() => {});
        }
        return;
      }
      if (doc.fullscreenElement) fullscreenEntered = true;
    }).catch(() => {
      if (epoch === run) {
        enteredFullscreen = false;
        fullscreenEntered = false;
      }
    });
  }
  function exitFocusFullscreen() {
    const ownedFullscreen = enteredFullscreen;
    enteredFullscreen = false;
    fullscreenEntered = false;
    if (ownedFullscreen && doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
      Promise.resolve(doc.exitFullscreen()).catch(() => {});
    }
  }
  function onFullscreenChange() {
    if (!active || !enteredFullscreen) return;
    if (doc.fullscreenElement) {
      fullscreenEntered = true;
    } else if (fullscreenEntered) {
      enteredFullscreen = false;
      fullscreenEntered = false;
      api.exit();
    }
  }
  function rightOutlines() {
    return ws.getLeavesOfType('outline').filter(item => item.containerEl?.ownerDocument === doc &&
      (item.getRoot?.() === ws.rightSplit || ws.rightSplit?.containerEl?.contains(item.containerEl)));
  }
  function snapshotRight() {
    const tabs = new Set(rightOutlines().map(item => item.parent).filter(Boolean));
    return {split:ws.rightSplit,collapsed:ws.rightSplit?.collapsed,createdOutline:null,
      selected:[...tabs].map(tab => tab.children?.find(item => item.tabHeaderEl?.classList.contains('is-active'))).filter(Boolean)};
  }
  function restoreRight(snapshot, current = ws.activeLeaf) {
    if (!snapshot?.touched) return;
    internalNavigation++;
    try {
      if (snapshot.createdOutline) {
        try { snapshot.createdOutline.detach?.(); } catch { /* Ignore detach failures. */ }
        snapshot.createdOutline = null;
      }
      for (const item of snapshot.selected) if (item.containerEl?.isConnected) ws.setActiveLeaf(item,{focus:false});
      if (current?.containerEl?.isConnected) ws.setActiveLeaf(current,{focus:false});
      if (snapshot.split && snapshot.split.collapsed !== snapshot.collapsed) snapshot.split[snapshot.collapsed ? 'collapse' : 'expand']();
    } finally {internalNavigation--;}
  }
  function updateButtons() {
    controls?.querySelector('[data-focus-action="paragraph"]')?.setAttribute('aria-pressed',String(paragraph));
    controls?.querySelector('[data-focus-action="typewriter"]')?.setAttribute('aria-pressed',String(typewriter));
    controls?.querySelector('[data-focus-action="outline"]')?.setAttribute('aria-pressed',String(outlineShown));
  }
  const owned = new Map(), savedStyles = new Map(), frames = new Set(), refs = [];
  function eligible(target) {
    return !destroyed && !plugin.stopped &&
      target?.view?.getViewType?.() === 'markdown' && target.containerEl?.ownerDocument === doc &&
      target.containerEl.isConnected && !!target.containerEl.closest('.workspace-split.mod-root');
  }
  function leafGroup(target) {
    return target?.containerEl?.closest?.('.workspace-tabs') || null;
  }
  function keydown(event) {
    if (!active || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey) return;
    const popup = [...doc.querySelectorAll('.menu,.modal-container,.lightbox,.suggestion-container,.document-search-container,.cm-search')]
      .some(el => !el.hidden && win.getComputedStyle(el).display !== 'none' && win.getComputedStyle(el).visibility !== 'hidden');
    if (popup || event.target?.closest?.('input,textarea,[role="dialog"],[role="menu"]')) return;
    if (event.key === 'F6') {
      event.preventDefault();
      if (controls?.contains(doc.activeElement)) {
        if (noteFocus?.isConnected) noteFocus.focus({ preventScroll: true });
        else leaf?.view?.editor?.focus?.();
      } else {
        if (leaf?.containerEl.contains(doc.activeElement)) noteFocus = doc.activeElement;
        controls?.querySelector('button')?.focus();
      }
    }
    if (event.key === 'Escape') {event.preventDefault();api.exit();}
  }
  const editors = new Set();
  const docGroupCache = new WeakMap();
  const editorEnabled = view => active && paragraph && !destroyed && view.dom.ownerDocument===doc && !!leaf?.containerEl.contains(view.dom);
  const typewriterEnabled = view => active && typewriter && !destroyed && view.dom.ownerDocument===doc && !!leaf?.containerEl.contains(view.dom);
  const POINTER_CENTER_DELAY = typeof options.pointerCenterDelay === 'number' ? options.pointerCenterDelay : 220;
  let pointerDown = false, pendingPointerView = null, pointerCenterTimer = 0;
  let readingCenterTimer = 0, readingScrollLock = false, readingScrollTimer = 0;
  function clearPointerCenterTimer() {
    if (pointerCenterTimer) { win.clearTimeout(pointerCenterTimer); pointerCenterTimer = 0; }
  }
  function clearReadingCenterTimer() {
    if (readingCenterTimer) { win.clearTimeout(readingCenterTimer); readingCenterTimer = 0; }
  }
  function clearReadingScrollLock() {
    readingScrollLock = false;
    if (readingScrollTimer) { win.clearTimeout(readingScrollTimer); readingScrollTimer = 0; }
  }
  function lockReadingScroll(durationMs) {
    clearReadingScrollLock();
    readingScrollLock = true;
    readingScrollTimer = win.setTimeout(() => { readingScrollTimer = 0; readingScrollLock = false; }, durationMs);
  }
  function scrollContainer(scroller, targetTop, smooth) {
    const top = Math.max(0, targetTop);
    const reduced = Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    if (smooth && !reduced && typeof scroller.scrollTo === 'function') {
      scroller.scrollTo({ top, behavior: 'smooth' });
      return true;
    }
    scroller.scrollTop = top;
    return false;
  }
  function schedulePointerCenter(view) {
    clearPointerCenterTimer();
    if (!view || !typewriterEnabled(view)) return;
    pointerCenterTimer = win.setTimeout(() => {
      pointerCenterTimer = 0;
      if (!pointerDown && typewriterEnabled(view)) centerEditor(view, { smooth: true });
    }, POINTER_CENTER_DELAY);
  }
  function onPointerDown() {
    pointerDown = true;
    clearPointerCenterTimer();
    clearReadingCenterTimer();
    clearReadingScrollLock();
  }
  function onPointerUp() {
    if (!pointerDown) return;
    pointerDown = false;
    const view = pendingPointerView;
    pendingPointerView = null;
    if (view) schedulePointerCenter(view);
  }
  function onManualScrollInput() {
    clearPointerCenterTimer();
    clearReadingCenterTimer();
    clearReadingScrollLock();
  }
  function groupsForDoc(cmDoc) {
    let cached = docGroupCache.get(cmDoc);
    if (!cached) {
      cached = buildFocusGroups(cmDoc.lines, i => cmDoc.line(i + 1).text);
      docGroupCache.set(cmDoc, cached);
    }
    return cached;
  }
  function centerEditor(view, { smooth = false } = {}) {
    if (!typewriterEnabled(view) || pointerDown) return;
    const sel = view.state?.selection?.main;
    if (!sel || sel.empty === false || (sel.from != null && sel.to != null && sel.from !== sel.to)) return;
    const head = sel.head;
    if (head == null) return;
    const coords = view.coordsAtPos?.(head), scroller = view.scrollDOM;
    if (!coords || !scroller) return;
    const rect = scroller.getBoundingClientRect();
    if (!rect.height) return;
    const delta = coords.top - (rect.top + rect.height * 0.45);
    if (Math.abs(delta) > 4) scrollContainer(scroller, scroller.scrollTop + delta, smooth);
  }
  function centerReading(block, { smooth = false } = {}) {
    if (!active || !typewriter || !block?.isConnected) return;
    const scroller = block.closest?.('.markdown-preview-view');
    if (!scroller) return;
    const sRect = scroller.getBoundingClientRect(), bRect = block.getBoundingClientRect();
    if (!sRect.height) return;
    const anchorOffset = Math.min(bRect.height * 0.35, sRect.height * 0.25);
    const delta = (bRect.top + anchorOffset) - (sRect.top + sRect.height * 0.45);
    if (Math.abs(delta) > 8) {
      const usedSmooth = scrollContainer(scroller, scroller.scrollTop + delta, smooth);
      lockReadingScroll(usedSmooth ? 500 : 120);
    }
  }
  function scheduleReadingCenter(block) {
    clearReadingCenterTimer();
    if (!active || !typewriter || !block?.isConnected) return;
    readingCenterTimer = win.setTimeout(() => {
      readingCenterTimer = 0;
      if (!active || !typewriter || pointerDown || readingCurrent !== block || !block?.isConnected) return;
      const sel = doc.getSelection();
      if (sel && !sel.isCollapsed && readingHost?.contains(sel.anchorNode)) return;
      centerReading(block, { smooth: true });
    }, POINTER_CENTER_DELAY);
  }
  function updateWordBadge(overrideText) {
    if (!active || !wordBadge) return;
    let text = typeof overrideText === 'string' ? overrideText : '';
    if (!text) {
      for (const view of editors) {
        if (leaf?.containerEl.contains(view.dom)) { text = view.state.doc.toString(); break; }
      }
      if (!text) text = typeof leaf?.view?.getViewData === 'function' ? leaf.view.getViewData() : (leaf?.view?.containerEl?.querySelector('.markdown-preview-section')?.textContent || '');
    }
    const { count, minutes } = countFocusWords(text);
    const formatted = count.toLocaleString?.() || String(count);
    wordBadge.textContent = count > 0
      ? t('{count} 字 · 约 {min} 分钟', { count: formatted, min: minutes })
      : t('0 字');
  }
  function syncWordBadge() {
    const show = active && Boolean(plugin.settings?.focusWordCount);
    if (!show) { clearWordBadgeTimer(); wordBadge?.remove(); wordBadge = null; return; }
    if (!wordBadge || !wordBadge.isConnected) {
      wordBadge = doc.createElement('div');
      wordBadge.className = 'tp-focus-wordcount';
      wordBadge.setAttribute('aria-live', 'off');
      doc.body.append(wordBadge);
    }
    updateWordBadge();
  }
  let wordBadgeTimer = 0;
  function clearWordBadgeTimer() {
    if (wordBadgeTimer) { win.clearTimeout(wordBadgeTimer); wordBadgeTimer = 0; }
  }
  function scheduleWordBadge(view) {
    if (!active || !wordBadge) return;
    clearWordBadgeTimer();
    wordBadgeTimer = win.setTimeout(() => {
      wordBadgeTimer = 0;
      if (!active || !wordBadge) return;
      const text = view && editors.has(view) && leaf?.containerEl.contains(view.dom) ? view.state.doc.toString() : undefined;
      updateWordBadge(text);
    }, 250);
  }
  function refreshEditors() {for (const view of editors) view.dispatch({});}
  function registerEditor() {
    try {
      const cm=options.loadCM ? options.loadCM() : {view:require('@codemirror/view')};
      const {ViewPlugin,Decoration,EditorView}=cm.view;
      const decorations = view => !editorEnabled(view) ? Decoration.none : Decoration.set(
        matchFocusGroups(groupsForDoc(view.state.doc), view.state.selection.ranges)
          .map(line => Decoration.line({class:'tp-focus-current'}).range(view.state.doc.line(line).from)));
      const extension=ViewPlugin.fromClass(class {
        constructor(view){this.view=view;editors.add(view);this.wasEnabled=editorEnabled(view);this.decorations=decorations(view);}
        update(update){
          const nowEnabled=editorEnabled(update.view);
          if (nowEnabled !== this.wasEnabled || (nowEnabled && (update.docChanged || update.selectionSet))) {
            this.wasEnabled = nowEnabled;
            this.decorations = decorations(update.view);
          }
          if ((update.selectionSet || update.docChanged) && typewriterEnabled(update.view)) {
            const isPointer = pointerDown || update.transactions.some(tr => tr.isUserEvent?.('select.pointer'));
            if (pointerDown) {
              clearPointerCenterTimer();
              pendingPointerView = update.view;
            } else if (isPointer) {
              schedulePointerCenter(update.view);
            } else {
              clearPointerCenterTimer();
              pendingPointerView = null;
              frame(() => centerEditor(update.view));
            }
          }
          if (update.docChanged && active && wordBadge && leaf?.containerEl.contains(update.view.dom)) {
            scheduleWordBadge(update.view);
          }
        }
        destroy(){editors.delete(this.view);}
      },{decorations:value => value.decorations});
      plugin.registerEditorExtension([extension,EditorView.editorAttributes.of(view => ({class:editorEnabled(view) ? 'tp-paragraph-host' : ''}))]);
    } catch {
      // Older/test loaders may not expose CM6. No host class means no dimming.
    }
  }
  let readingObserver = null, readingHost = null, readingCurrent = null, readingFrame = 0;
  const readingBlocks = new Set(), readingListeners = [];
  function clearReading() {
    if (readingFrame) { win.cancelAnimationFrame(readingFrame); frames.delete(readingFrame); readingFrame = 0; }
    clearReadingCenterTimer();
    clearReadingScrollLock();
    readingObserver?.disconnect();readingObserver=null;
    for (const remove of readingListeners) remove();readingListeners.length=0;
    for (const block of readingBlocks) {unmark(block,'tp-focus-block');unmark(block,'tp-focus-current');}
    readingBlocks.clear();unmark(readingHost,'tp-paragraph-host');readingHost=null;readingCurrent=null;
  }
  function scheduleReadingSync(event) {
    if (readingFrame) return;
    readingFrame = frame(() => { readingFrame = 0; syncReading(event); });
  }
  function syncReading(event) {
    if (!active || !paragraph) return;
    const host=leaf.view.containerEl.querySelector('.markdown-reading-view .markdown-preview-section');
    if (host!==readingHost) {
      unmark(readingHost,'tp-paragraph-host');readingHost=host;readingCurrent=null;
    }
    const blocks=[...(host?.children || [])].filter(el => !el.matches('.markdown-preview-pusher,.frontmatter,.mod-frontmatter,.inline-title,.mod-header,.mod-footer,.metadata-container,.embedded-backlinks'));
    for (const previous of readingBlocks) if (!blocks.includes(previous)) {unmark(previous,'tp-focus-block');unmark(previous,'tp-focus-current');readingBlocks.delete(previous);}
    const clicked=blocks.find(block => block.contains(event?.target));
    if (clicked) readingCurrent=clicked;
    const selection=doc.getSelection(), selected=[];
    const hasSelection = Boolean(selection?.rangeCount && !selection.isCollapsed && host?.contains(selection.anchorNode));
    if (hasSelection) {
      const range=selection.getRangeAt(0);
      for (const block of blocks) if (range.intersectsNode(block)) selected.push(block);
    }
    if (selected.length) readingCurrent=selected[0];
    else if (!clicked && (!readingCurrent || event?.type==='scroll' || (event?.type==='keyup' && /^(Arrow|Page|Home|End| )/.test(event.key)))) {
      const scroller=host?.closest('.markdown-preview-view');
      const sRect=scroller?.getBoundingClientRect();
      const top=sRect?.top || 0;
      if (typewriter && sRect?.height) {
        const focusY = top + sRect.height * 0.45;
        const visible = blocks.filter(block => {
          const r = block.getBoundingClientRect();
          return r.bottom > top && r.top < sRect.bottom;
        });
        readingCurrent = visible.find(block => {
          const r = block.getBoundingClientRect();
          return r.top <= focusY && r.bottom >= focusY;
        }) || visible[0] || blocks.find(block => block.getBoundingClientRect().bottom > top) || readingCurrent;
      } else {
        readingCurrent=blocks.find(block => block.getBoundingClientRect().bottom>top) || readingCurrent;
      }
    }
    if (!blocks.includes(readingCurrent)) readingCurrent=blocks[0] || null;
    if (readingCurrent) mark(host,'tp-paragraph-host');else unmark(host,'tp-paragraph-host');
    for (const block of blocks) {
      readingBlocks.add(block);mark(block,'tp-focus-block');
      if (selected.length ? selected.includes(block) : block===readingCurrent) mark(block,'tp-focus-current');else unmark(block,'tp-focus-current');
    }
    if (clicked && typewriter && !hasSelection) scheduleReadingCenter(clicked);
  }
  function startReading() {
    const host=leaf.view.containerEl;
    const onScroll = event => {
      if (readingScrollLock) return;
      scheduleReadingSync(event);
    };
    const onKeyup = event => {
      if (/^(Arrow|Page|Home|End| )/.test(event.key)) clearReadingScrollLock();
      syncReading(event);
    };
    for (const [target,type,fn,capture] of [
      [host,'click',syncReading,false],
      [host,'keyup',onKeyup,false],
      [host,'scroll',onScroll,true],
      [doc,'selectionchange',syncReading,false]
    ]) {
      target.addEventListener(type,fn,capture);
      readingListeners.push(() => target.removeEventListener(type,fn,capture));
    }
    readingObserver=new win.MutationObserver(() => scheduleReadingSync());
    readingObserver.observe(host,{childList:true,subtree:true});syncReading();
  }
  function mark(el, name) {
    if (!el || el.classList.contains(name)) return;
    el.classList.add(name);
    if (!owned.has(el)) owned.set(el, new Set());
    owned.get(el).add(name);
  }
  function unmark(el, name) {
    const names=owned.get(el);
    if (names?.delete(name)) el.classList.remove(name);
    if (names?.size===0) owned.delete(el);
  }
  function overrideStyle(el, props) {
    if (!el?.style) return;
    if (!savedStyles.has(el)) savedStyles.set(el, new Map());
    const bucket = savedStyles.get(el);
    for (const [prop, value] of Object.entries(props)) {
      if (!bucket.has(prop)) {
        bucket.set(prop, [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]);
      }
      el.style.setProperty(prop, value);
    }
  }
  function restoreStyles(el) {
    const bucket = savedStyles.get(el);
    if (!bucket) return;
    for (const [prop, [value, priority]] of bucket) {
      if (value) el.style.setProperty(prop, value, priority);
      else el.style.removeProperty(prop);
    }
    savedStyles.delete(el);
  }
  function clearOwned() {
    for (const el of [...savedStyles.keys()]) restoreStyles(el);
    for (const [el,names] of owned) for (const name of names) el.classList.remove(name);
    owned.clear();
  }
  function applyLeafMarks(target) {
    mark(target.containerEl,'tp-focus-leaf');
    for (let el=target.containerEl;el && el!==doc.body;el=el.parentElement) {
      mark(el,'tp-focus-path');
      overrideStyle(el, { flex: '1 1 0', width: '100%' });
      if (el.matches('.workspace-split.mod-root')) break;
    }
  }
  function clearLeafMarks() {
    for (const [el,names] of [...owned]) {
      if (names.has('tp-focus-leaf')) unmark(el,'tp-focus-leaf');
      if (names.has('tp-focus-path')) { restoreStyles(el); unmark(el,'tp-focus-path'); }
    }
  }
  function markOutline(target) {
    if (!target?.containerEl) return;
    mark(target.containerEl, 'tp-focus-outline-leaf');
    const tabs = target.containerEl.closest?.('.workspace-tabs');
    if (tabs) mark(tabs, 'tp-focus-outline-tabs');
  }
  function clearOutlineMarks() {
    for (const [el,names] of [...owned]) {
      if (names.has('tp-focus-outline-leaf')) unmark(el, 'tp-focus-outline-leaf');
      if (names.has('tp-focus-outline-tabs')) unmark(el, 'tp-focus-outline-tabs');
    }
  }
  function retarget(nextLeaf) {
    clearPointerCenterTimer();
    pendingPointerView = null;
    clearReading();
    clearLeafMarks();
    leaf = nextLeaf;
    noteFocus = leaf.containerEl.contains(doc.activeElement) ? doc.activeElement : null;
    applyLeafMarks(leaf);
    if (paragraph) startReading();
    refreshEditors();
    if (typewriter) for (const view of editors) centerEditor(view);
    updateWordBadge();
  }
  function frame(fn) { const id = win.requestAnimationFrame(() => {frames.delete(id);fn();});frames.add(id);return id; }
  function cancelFrames() { for (const id of frames) win.cancelAnimationFrame(id); frames.clear(); readingFrame = 0; }
  function clearToast() {
    if (toastTimer) { win.clearTimeout(toastTimer); toastTimer = 0; }
    hotzone?.classList.remove('tp-focus-peek');
    toast?.remove(); toast = null;
  }
  function showEntryHint() {
    clearToast();
    toast = doc.createElement('div');
    toast.className = 'tp-focus-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.textContent = t('正文专注已开启 · 移至顶缘或按 F6 操作，Esc 退出');
    doc.body.append(toast);
    hotzone?.classList.add('tp-focus-peek');
    toastTimer = win.setTimeout(() => { toastTimer = 0; clearToast(); }, 1800);
  }
  function preserveScroll(change) {
    const view = leaf?.view;
    const positions = [...(view?.containerEl.querySelectorAll('.cm-scroller,.markdown-preview-view') || [])].map(el => {
      const top=el.getBoundingClientRect().top;
      const anchor=[...el.querySelectorAll('.markdown-preview-section > div:not(.markdown-preview-pusher),.cm-line')].find(block => block.getBoundingClientRect().bottom>top);
      return {el,top:el.scrollTop,left:el.scrollLeft,anchor,offset:anchor ? anchor.getBoundingClientRect().top-top : 0};
    });
    const restore = () => {for (const p of positions) if (p.el.isConnected) {
      p.el.scrollTop=p.top;p.el.scrollLeft=p.left;
      if (p.anchor?.isConnected) p.el.scrollTop+=p.anchor.getBoundingClientRect().top-p.el.getBoundingClientRect().top-p.offset;
    }};
    change();restore();frame(restore);
  }
  function makeControls() {
    hotzone = doc.createElement('div'); hotzone.className = 'tp-focus-hotzone';
    const trigger = doc.createElement('div'); trigger.className = 'tp-focus-trigger'; trigger.setAttribute('aria-hidden', 'true');
    controls = doc.createElement('div'); controls.className = 'tp-focus-controls';
    controls.setAttribute('role','toolbar'); controls.setAttribute('aria-label', t('专注工具（F6）'));
    for (const [action,label,icon,run] of [
      ['paragraph', t('段落聚焦'), 'align-left', () => api.toggleParagraph()],
      ['typewriter', t('打字机居中滚动'), 'align-vertical-justify-center', () => api.toggleTypewriter()],
      ['outline', t('显示／隐藏右侧大纲'), 'list-tree', () => api.toggleOutline()],
      ['exit', t('退出专注（Escape）'), 'minimize', () => api.exit()]
    ]) {
      const button = doc.createElement('button'); button.type='button'; button.dataset.focusAction=action;
      button.className='clickable-icon'; button.setAttribute('aria-label',label);
      if (action !== 'exit') button.setAttribute('aria-pressed','false');
      options.setIcon?.(button,icon); button.addEventListener('click',run); controls.append(button);
    }
    hotzone.append(trigger, controls);
    doc.body.append(hotzone);
  }
  const api = {
    get active(){return active;},get paragraph(){return paragraph;},get typewriter(){return typewriter;},get outlineShown(){return outlineShown;},
    enter() {
      if (active) return true;
      if (outlinePending) return false;
      let target = ws.activeLeaf;
      if (!eligible(target)) {
        // Fall back to the visible Markdown leaf in mod-root when focus is in a sidebar.
        const recent = typeof ws.getMostRecentLeaf === 'function' ? ws.getMostRecentLeaf(ws.rootSplit) : null;
        const candidates = [recent, ...(typeof ws.getLeavesOfType === 'function' ? ws.getLeavesOfType('markdown') : [])];
        const fallback = candidates.find(item => item && eligible(item) && item.isVisible?.() !== false);
        if (fallback) {
          target = fallback;
          internalNavigation++;
          try { ws.setActiveLeaf?.(target, { focus: false }); } finally { internalNavigation--; }
        }
      }
      if (!eligible(target)) {
        leaf = null;
        if (!destroyed && !plugin.stopped && options.Notice) {
          new options.Notice(t('请先打开一篇 Markdown 文档再进入正文专注。'));
        }
        return false;
      }
      leaf = target;
      rightSnapshot=snapshotRight();epoch++;
      const run = epoch;
      noteFocus=leaf.containerEl.contains(doc.activeElement) ? doc.activeElement : null;
      preserveScroll(() => {
        active=true;mark(doc.body,'tp-focus-mode');
        if (plugin.settings?.focusShowTitle) mark(doc.body,'tp-focus-show-title');
        applyLeafMarks(leaf);makeControls();showEntryHint();syncWordBadge();
      });
      requestFocusFullscreen(run);
      if (plugin.settings?.focusDefaultParagraph && !paragraph) api.toggleParagraph();
      if (plugin.settings?.focusDefaultTypewriter && !typewriter) api.toggleTypewriter();
      return true;
    },
    exit() {
      if (!active) return;
      const returnFocus=controls?.contains(doc.activeElement);
      if (rightSnapshot) rightSnapshot.returnLeaf=ws.activeLeaf===outlineLeaf ? leaf : ws.activeLeaf;
      epoch++;pointerDown=false;pendingPointerView=null;clearPointerCenterTimer();clearReadingCenterTimer();clearReadingScrollLock();cancelFrames();clearToast();clearWordBadgeTimer();exitFocusFullscreen();preserveScroll(() => {
        active=false;paragraph=false;typewriter=false;outlineShown=false;clearReading();refreshEditors();hotzone?.remove();hotzone=null;controls=null;wordBadge?.remove();wordBadge=null;clearOwned();
        restoreRight(rightSnapshot,rightSnapshot?.returnLeaf);rightSnapshot=null;outlineLeaf=null;
      });
      if (returnFocus && ws.activeLeaf===leaf) {
        if (noteFocus?.isConnected) noteFocus.focus({preventScroll:true});else leaf?.view.editor?.focus();
      }
      leaf=null;noteFocus=null;
    },
    toggleParagraph() {
      if (!active) return false;
      paragraph=!paragraph;
      if (paragraph) {mark(doc.body,'tp-paragraph-focus');startReading();}
      else {unmark(doc.body,'tp-paragraph-focus');clearReading();}
      refreshEditors();updateButtons();return paragraph;
    },
    toggleTypewriter() {
      if (!active) return false;
      typewriter=!typewriter;
      if (typewriter) {
        mark(doc.body,'tp-focus-typewriter');
        for (const view of editors) frame(() => centerEditor(view));
        if (readingCurrent) frame(() => centerReading(readingCurrent));
      } else {
        clearPointerCenterTimer();
        pendingPointerView = null;
        clearReadingCenterTimer();
        clearReadingScrollLock();
        unmark(doc.body,'tp-focus-typewriter');
      }
      updateButtons();return typewriter;
    },
    syncOptions() {
      if (!active) return;
      if (plugin.settings?.focusShowTitle) mark(doc.body, 'tp-focus-show-title');
      else unmark(doc.body, 'tp-focus-show-title');
      syncWordBadge();
    },
    async toggleOutline() {
      if (!active || outlinePending) return false;
      if (outlineShown) {preserveScroll(() => {outlineShown=false;clearOutlineMarks();unmark(doc.body,'tp-focus-outline');updateButtons();});return true;}
      const run=epoch, editorLeaf=leaf, focus=doc.activeElement, snapshot=rightSnapshot;
      let target=rightOutlines()[0];
      outlinePending=true;
      try {
        if (!target && typeof ws.getRightLeaf === 'function') {
          const created = ws.getRightLeaf(false);
          if (created && typeof created.setViewState === 'function') {
            snapshot.touched = true;
            snapshot.createdOutline = created;
            await created.setViewState({type:'outline',active:false});
            if (!active || epoch!==run || !eligible(editorLeaf)) {restoreRight(snapshot,snapshot.returnLeaf || editorLeaf);return false;}
            target = created;
          }
        }
        if (!target) {if (options.Notice) new options.Notice(t('请先在原生右侧栏打开大纲，再使用专注大纲。'));return false;}
        outlineLeaf=target;snapshot.touched=true;
        await ws.revealLeaf(target);
        if (!active || epoch!==run || !eligible(editorLeaf)) {restoreRight(snapshot,snapshot.returnLeaf || editorLeaf);return false;}
        ws.setActiveLeaf(editorLeaf,{focus:false});
        preserveScroll(() => {outlineShown=true;clearOutlineMarks();markOutline(target);mark(doc.body,'tp-focus-outline');updateButtons();});
        if (focus?.isConnected) focus.focus({preventScroll:true});
        return true;
      } catch (error) {
        restoreRight(snapshot,snapshot.returnLeaf || editorLeaf);
        if (options.Notice) new options.Notice(t('无法显示原生大纲：{message}', { message: error.message || error }));
        return false;
      } finally {outlinePending=false;api.validate();}
    },
    toggle(){return active ? api.exit() : api.enter();},
    validate(){
      if (!active) return;
      const allowedOutline=(outlineShown || outlinePending) && ws.activeLeaf===outlineLeaf;
      if (!internalNavigation && ws.activeLeaf && ws.activeLeaf !== leaf && !allowedOutline) {
        const currentGroup = leafGroup(leaf), nextGroup = leafGroup(ws.activeLeaf);
        if (currentGroup && currentGroup === nextGroup && eligible(ws.activeLeaf)) {
          retarget(ws.activeLeaf);
          return;
        }
      }
      if (!eligible(leaf) || (!internalNavigation && ws.activeLeaf !== leaf && !allowedOutline)) api.exit();
    },
    destroy(){destroyed=true;api.exit();cancelFrames();clearToast();clearWordBadgeTimer();clearPointerCenterTimer();clearReadingCenterTimer();clearReadingScrollLock();doc.removeEventListener('keydown',keydown,true);doc.removeEventListener('fullscreenchange',onFullscreenChange);doc.removeEventListener('pointerdown',onPointerDown,true);doc.removeEventListener('mousedown',onPointerDown,true);doc.removeEventListener('wheel',onManualScrollInput,true);doc.removeEventListener('touchstart',onManualScrollInput,true);win.removeEventListener('pointerup',onPointerUp,true);win.removeEventListener('mouseup',onPointerUp,true);win.removeEventListener('pointercancel',onPointerUp,true);win.removeEventListener('blur',onPointerUp);for (const ref of refs) ws.offref(ref);refs.length=0;}
  };
  registerEditor();
  // CM consumes even an otherwise idle Escape; decide before its bubble handlers.
  // Native popups/search and composing input still retain the key in keydown().
  doc.addEventListener('keydown',keydown,true);
  doc.addEventListener('fullscreenchange',onFullscreenChange);
  doc.addEventListener('pointerdown',onPointerDown,true);
  doc.addEventListener('mousedown',onPointerDown,true);
  doc.addEventListener('wheel',onManualScrollInput,{capture:true,passive:true});
  doc.addEventListener('touchstart',onManualScrollInput,{capture:true,passive:true});
  win.addEventListener('pointerup',onPointerUp,true);
  win.addEventListener('mouseup',onPointerUp,true);
  win.addEventListener('pointercancel',onPointerUp,true);
  win.addEventListener('blur',onPointerUp);
  for (const event of ['active-leaf-change','layout-change','css-change']) refs.push(ws.on(event,() => api.validate()));
  for (const event of ['window-open','window-close']) refs.push(ws.on(event,() => api.exit()));
  return api;
}
module.exports = {createFocusMode, focusLineNumbers, countFocusWords};
