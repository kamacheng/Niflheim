/* Conservative Markdown blocks: compound containers remain readable together. */
function focusLineNumbers(text, selections) {
  const lines=text.split('\n'), starts=[];let offset=0;
  for (const line of lines) {starts.push(offset);offset+=line.length+1;}
  const groups=[];
  const fence=line => line.match(/^\s*(?:>\s*)*(`{3,}|~{3,})/);
  const heading=line => /^\s{0,3}#{1,6}(?:\s|$)/.test(line);
  for (let i=0;i<lines.length;) {
    const start=i, open=fence(lines[i]);
    if (open) {
      i++;
      while (i<lines.length) {const close=fence(lines[i++]);if(close && close[1][0]===open[1][0] && close[1].length>=open[1].length) break;}
    } else if (i===0 && lines[i]==='---') {
      i++;while(i<lines.length && !/^(---|\.\.\.)\s*$/.test(lines[i])) i++;if(i<lines.length)i++;
    } else if (!lines[i].trim() || heading(lines[i])) i++;
    else if (i+1<lines.length && /^\s{0,3}(?:=+|-+)\s*$/.test(lines[i+1])) i+=2;
    else {i++;while(i<lines.length && lines[i].trim() && !heading(lines[i]) && !fence(lines[i])) i++;}
    groups.push({first:start,last:i-1,from:starts[start],to:starts[i-1]+lines[i-1].length});
  }
  const result=new Set();
  for (const range of selections) {
    const from=Math.min(range.from,range.to), to=Math.max(range.from,range.to);
    for (const group of groups) if (group.from<=to && group.to>=from) for(let i=group.first;i<=group.last;i++) result.add(i+1);
  }
  return [...result].sort((a,b)=>a-b);
}
/* Reversible, main-window-only view state. Never changes notes or settings. */
function createFocusMode(plugin, options = {}) {
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined'
    ? NiflheimI18n.t(key, values)
    : String(key).replace(/\{(\w+)\}/g, (m, k) => (values && values[k] !== undefined ? String(values[k]) : m)));
  const doc = options.document || document, win = doc.defaultView, ws = plugin.app.workspace;
  let active = false, paragraph = false, typewriter = false, outlineShown = false, leaf = null, hotzone = null, controls = null, toast = null, toastTimer = 0, noteFocus = null;
  let destroyed = false, rightSnapshot = null, internalNavigation = 0, outlinePending = false, outlineLeaf = null, epoch = 0;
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
      if (leaf?.containerEl.contains(doc.activeElement)) noteFocus=doc.activeElement;
      event.preventDefault();controls?.querySelector('button')?.focus();
    }
    if (event.key === 'Escape') {event.preventDefault();api.exit();}
  }
  const editors = new Set();
  const editorEnabled = view => active && paragraph && !destroyed && view.dom.ownerDocument===doc && !!leaf?.containerEl.contains(view.dom);
  const typewriterEnabled = view => active && typewriter && !destroyed && view.dom.ownerDocument===doc && !!leaf?.containerEl.contains(view.dom);
  function centerEditor(view) {
    if (!typewriterEnabled(view)) return;
    const head = view.state?.selection?.main?.head;
    if (head == null) return;
    const coords = view.coordsAtPos?.(head), scroller = view.scrollDOM;
    if (!coords || !scroller) return;
    const rect = scroller.getBoundingClientRect();
    if (!rect.height) return;
    const delta = coords.top - (rect.top + rect.height * 0.45);
    if (Math.abs(delta) > 4) scroller.scrollTop += delta;
  }
  function refreshEditors() {for (const view of editors) view.dispatch({});}
  function registerEditor() {
    try {
      const cm=options.loadCM ? options.loadCM() : {view:require('@codemirror/view')};
      const {ViewPlugin,Decoration,EditorView}=cm.view;
      const decorations = view => !editorEnabled(view) ? Decoration.none : Decoration.set(
        focusLineNumbers(view.state.doc.toString(),view.state.selection.ranges)
          .map(line => Decoration.line({class:'tp-focus-current'}).range(view.state.doc.line(line).from)));
      const extension=ViewPlugin.fromClass(class {
        constructor(view){this.view=view;editors.add(view);this.decorations=decorations(view);}
        update(update){
          this.decorations=decorations(update.view);
          if ((update.selectionSet || update.docChanged) && typewriterEnabled(update.view)) frame(() => centerEditor(update.view));
        }
        destroy(){editors.delete(this.view);}
      },{decorations:value => value.decorations});
      plugin.registerEditorExtension([extension,EditorView.editorAttributes.of(view => ({class:editorEnabled(view) ? 'tp-paragraph-host' : ''}))]);
    } catch {
      // Older/test loaders may not expose CM6. No host class means no dimming.
    }
  }
  let readingObserver = null, readingHost = null, readingCurrent = null;
  const readingBlocks = new Set(), readingListeners = [];
  function clearReading() {
    readingObserver?.disconnect();readingObserver=null;
    for (const remove of readingListeners) remove();readingListeners.length=0;
    for (const block of readingBlocks) {unmark(block,'tp-focus-block');unmark(block,'tp-focus-current');}
    readingBlocks.clear();unmark(readingHost,'tp-paragraph-host');readingHost=null;readingCurrent=null;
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
    if (selection?.rangeCount && host?.contains(selection.anchorNode)) {
      const range=selection.getRangeAt(0);
      for (const block of blocks) if (range.intersectsNode(block)) selected.push(block);
    }
    if (selected.length) readingCurrent=selected[0];
    else if (!clicked && (!readingCurrent || event?.type==='scroll' || (event?.type==='keyup' && /^(Arrow|Page|Home|End| )/.test(event.key)))) {
      const scroller=host?.closest('.markdown-preview-view'),top=scroller?.getBoundingClientRect().top || 0;
      readingCurrent=blocks.find(block => block.getBoundingClientRect().bottom>top) || readingCurrent;
    }
    if (!blocks.includes(readingCurrent)) readingCurrent=blocks[0] || null;
    if (readingCurrent) mark(host,'tp-paragraph-host');else unmark(host,'tp-paragraph-host');
    for (const block of blocks) {
      readingBlocks.add(block);mark(block,'tp-focus-block');
      if (selected.length ? selected.includes(block) : block===readingCurrent) mark(block,'tp-focus-current');else unmark(block,'tp-focus-current');
    }
  }
  function startReading() {
    const host=leaf.view.containerEl;
    for (const [target,type] of [[host,'click'],[host,'keyup'],[host,'scroll'],[doc,'selectionchange']]) {
      target.addEventListener(type,syncReading,type==='scroll');readingListeners.push(() => target.removeEventListener(type,syncReading,type==='scroll'));
    }
    readingObserver=new win.MutationObserver(() => syncReading());
    readingObserver.observe(host,{childList:true,subtree:true,characterData:true});syncReading();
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
    clearReading();
    clearLeafMarks();
    leaf = nextLeaf;
    noteFocus = leaf.containerEl.contains(doc.activeElement) ? doc.activeElement : null;
    applyLeafMarks(leaf);
    if (paragraph) startReading();
    refreshEditors();
    if (typewriter) for (const view of editors) centerEditor(view);
  }
  function frame(fn) { const id = win.requestAnimationFrame(() => {frames.delete(id);fn();});frames.add(id);return id; }
  function cancelFrames() { for (const id of frames) win.cancelAnimationFrame(id); frames.clear(); }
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
      leaf = ws.activeLeaf;
      if (!eligible(leaf)) {leaf=null;return false;}
      rightSnapshot=snapshotRight();epoch++;
      noteFocus=leaf.containerEl.contains(doc.activeElement) ? doc.activeElement : null;
      preserveScroll(() => {
        active=true;mark(doc.body,'tp-focus-mode');applyLeafMarks(leaf);makeControls();showEntryHint();
      });
      if (plugin.settings?.focusDefaultParagraph && !paragraph) api.toggleParagraph();
      if (plugin.settings?.focusDefaultTypewriter && !typewriter) api.toggleTypewriter();
      return true;
    },
    exit() {
      if (!active) return;
      const returnFocus=controls?.contains(doc.activeElement);
      if (rightSnapshot) rightSnapshot.returnLeaf=ws.activeLeaf===outlineLeaf ? leaf : ws.activeLeaf;
      epoch++;cancelFrames();clearToast();preserveScroll(() => {
        active=false;paragraph=false;typewriter=false;outlineShown=false;clearReading();refreshEditors();hotzone?.remove();hotzone=null;controls=null;clearOwned();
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
      } else {
        unmark(doc.body,'tp-focus-typewriter');
      }
      updateButtons();return typewriter;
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
    destroy(){destroyed=true;api.exit();cancelFrames();clearToast();doc.removeEventListener('keydown',keydown,true);for (const ref of refs) ws.offref(ref);refs.length=0;}
  };
  registerEditor();
  // CM consumes even an otherwise idle Escape; decide before its bubble handlers.
  // Native popups/search and composing input still retain the key in keydown().
  doc.addEventListener('keydown',keydown,true);
  for (const event of ['active-leaf-change','layout-change','css-change']) refs.push(ws.on(event,() => api.validate()));
  for (const event of ['window-open','window-close']) refs.push(ws.on(event,() => api.exit()));
  return api;
}
module.exports = {createFocusMode, focusLineNumbers};
