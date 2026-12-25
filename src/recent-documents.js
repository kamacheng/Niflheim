/* Recent Markdown documents: native sidebar view, no note writes. */
const RecentDocuments = (() => {
  const TYPE = 'niflheim-recent-documents';
  const STORAGE_KEY = 'niflheim-recent-documents';
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined'
    ? NiflheimI18n.t(key, values)
    : String(key).replace(/\{(\w+)\}/g, (m, k) => (values && values[k] !== undefined ? String(values[k]) : m)));
  const EXTRA_EXTENSIONS = new Set(['md', 'canvas', 'pdf', 'base']);
  const FILE_VIEW_TYPES = { md: 'markdown', canvas: 'canvas', pdf: 'pdf', base: 'bases' };
  function isAllowedFile(file, includeMedia = false) {
    const ext = file?.extension?.toLowerCase();
    if (!ext) return false;
    return includeMedia ? EXTRA_EXTENSIONS.has(ext) : ext === 'md';
  }
  function normalize(entries, resolve, limit = 20, includeMedia = false) {
    const max = Number.isFinite(limit) ? Math.min(50, Math.max(10, Math.round(limit))) : 20;
    const result = [];
    for (const path of Array.isArray(entries) ? entries : []) {
      if (typeof path !== 'string' || result.includes(path)) continue;
      if (!isAllowedFile(resolve(path), includeMedia)) continue;
      result.push(path);
      if (result.length === max) break;
    }
    return result;
  }
  function visit(entries, path, resolve, limit = 20, includeMedia = false) {
    return normalize([path, ...entries], resolve, limit, includeMedia);
  }
  function belongs(path, parent) { return path === parent || path.startsWith(parent + '/'); }
  function rename(entries, oldPath, newPath, resolve, limit = 20, includeMedia = false) {
    return normalize(entries.map(path => belongs(path, oldPath) ? newPath + path.slice(oldPath.length) : path), resolve, limit, includeMedia);
  }
  function remove(entries, path, resolve, limit = 20, includeMedia = false) {
    return normalize(entries.filter(entry => !belongs(entry, path)), resolve, limit, includeMedia);
  }
  function calendarDayKey(now = Date.now()) {
    const d = new Date(now);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }
  function formatTime(value, now = Date.now()) {
    if (typeof NiflheimI18n !== 'undefined') return NiflheimI18n.formatRecentTime(value, now);
    if (!Number.isFinite(value) || value <= 0 || value > 8640000000000000) return '时间未记录';
    const date = new Date(value), today = new Date(now), yesterday = new Date(now);
    yesterday.setDate(today.getDate() - 1);
    const sameDay = other => date.getFullYear() === other.getFullYear() && date.getMonth() === other.getMonth() && date.getDate() === other.getDate();
    const day = sameDay(today) ? '今天' : sameDay(yesterday) ? '昨天' : `${date.getFullYear() === today.getFullYear() ? '' : date.getFullYear() + '年'}${date.getMonth() + 1}月${date.getDate()}日`;
    return `${day} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
  function renameTimes(times, oldPath, newPath) {
    return Object.fromEntries(Object.entries(times).map(([path, time]) => [belongs(path, oldPath) ? newPath + path.slice(oldPath.length) : path, time]));
  }
  function normalizeTimes(paths, times) {
    return Object.fromEntries(paths.filter(path => Number.isFinite(times?.[path]) && times[path] > 0 && times[path] <= 8640000000000000).map(path => [path, times[path]]));
  }
  function validateHistory(data) {
    const paths = data?.recentDocuments, times = data?.recentDocumentTimes;
    if (!Array.isArray(paths) || !paths.every(p => typeof p === 'string') ||
        !times || typeof times !== 'object' || Array.isArray(times) ||
        !Object.values(times).every(t => Number.isFinite(t) && t > 0 && t <= 8640000000000000)) {
      throw new Error(t('最近文档格式无效'));
    }
    return {recentDocuments: paths, recentDocumentTimes: times};
  }
  // At most twenty entries. Persisted per vault via Obsidian's device-local storage,
  // keeping history out of vault sync without direct filesystem access.
  function openHistory(app, key = STORAGE_KEY) {
    if (typeof app?.loadLocalStorage !== 'function' || typeof app?.saveLocalStorage !== 'function') {
      throw new Error(t('当前版本不支持本机存储接口'));
    }
    const readRaw = () => {
      const stored = app.loadLocalStorage(key);
      if (stored == null) return null;
      return typeof stored === 'string' ? JSON.parse(stored.replace(/^\uFEFF/, '')) : stored;
    };
    const initialRaw = readRaw();
    const initial = initialRaw === null ? null : validateHistory(initialRaw);
    let previous = initial === null ? null : JSON.stringify(initial);
    function write(snapshot) {
      const clean = validateHistory(snapshot);
      const next = JSON.stringify(clean);
      const currentRaw = readRaw();
      const current = currentRaw === null ? null : JSON.stringify(validateHistory(currentRaw));
      if (current !== previous) throw new Error(t('最近文档已由其他实例修改'));
      app.saveLocalStorage(key, clean);
      previous = next;
    }
    return {initial, write};
  }
  async function loadHistory(plugin, data, Notice, open = openHistory) {
    const legacy = !!data && (Object.hasOwn(data, 'recentDocuments') || Object.hasOwn(data, 'recentDocumentTimes'));
    const {recentDocuments, recentDocumentTimes = {}, ...settings} = data || {};
    plugin.historyMigrationBlocked = false;
    let store, snapshot;
    try {
      store = open(plugin.app, STORAGE_KEY);
      snapshot = store.initial;
      if (!snapshot && legacy) {
        snapshot = validateHistory({recentDocuments, recentDocumentTimes});
        store.write(snapshot);
      }
    } catch {
      // A corrupt / inaccessible local record must never look like a first run.
      plugin.historyMigrationBlocked = legacy;
      new Notice(t(legacy ? '最近文档未迁移，已保留旧设置。请检查本机历史文件及权限后重新加载插件。'
        : '本机最近文档无法读取，暂时仅在内存中记录。请检查文件及权限后重新加载插件。'));
      return {recentDocuments, recentDocumentTimes};
    }
    if (legacy && !plugin.stopped) {
      // Keep unknown settings too. A retry will always prefer the local snapshot.
      try { await plugin.saveData(settings); }
      catch { new Notice(t('最近文档已在本机保存，旧设置中的记录将在下次加载时重试清理。')); }
    }
    return {...snapshot, write: store.write};
  }
  function create(plugin, {ItemView, Notice, Menu, setIcon, now = Date.now}, history) {
    const {recentDocuments: saved, recentDocumentTimes: savedTimes} = history;
    const {workspace, vault} = plugin.app;
    const resolve = path => vault.getAbstractFileByPath(path);
    const maxEntries = () => Number.isFinite(plugin.settings?.recentLimit) ? Math.min(50, Math.max(10, Math.round(plugin.settings.recentLimit))) : 20;
    const includeMedia = () => Boolean(plugin.settings?.recentIncludeMedia);
    let started = false, dirty = false, destroyed = false;
    const views = new Set();
    const controller = {
      paths: [], times: {}, activePath: null,
      refresh() { for (const view of views) view.updateCurrent(); },
      update(next, force = false, nextTimes = this.times) {
        if (plugin.stopped || destroyed) return;
        const times = normalizeTimes(next, nextTimes);
        const changed = JSON.stringify(next) !== JSON.stringify(this.paths) || JSON.stringify(times) !== JSON.stringify(this.times);
        this.paths = next;
        this.times = times;
        this.refresh();
        if (changed || force) dirty = true;
        this.persist();
      },
      persist() {
        if (this.pending || !dirty || !history.write) return;
        this.pending = Promise.resolve().then(() => {
          this.pending = null;
          if (!destroyed && !plugin.stopped) this.flush();
        });
      },
      flush() {
        if (!dirty || !history.write) return;
        try {
          history.write({recentDocuments: [...this.paths], recentDocumentTimes: {...this.times}});
          dirty = false;
        } catch {
          if (!plugin.stopped) new Notice(t('最近文档未能保存，下次访问时会重试。'));
        }
      },
      clear() {
        if (plugin.stopped || destroyed) return;
        this.update([], true, {});
        for (const view of views) view.refreshSnapshot();
      },
      removeEntry(path) {
        if (plugin.stopped || destroyed || typeof path !== 'string') return;
        const next = this.paths.filter(entry => entry !== path);
        const nextTimes = { ...this.times };
        delete nextTimes[path];
        this.update(next, true, nextTimes);
        for (const view of views) {
          view.paths = view.paths.filter(entry => entry !== path);
          delete view.times[path];
          view.render();
          view.onToolsChange?.();
        }
      },
      syncOptions() {
        if (!started || plugin.stopped || destroyed) return;
        this.update(normalize(this.paths, resolve, maxEntries(), includeMedia()), false, this.times);
        for (const view of views) view.refreshSnapshot();
      },
      record(file) {
        if (plugin.stopped) return;
        const media = includeMedia();
        if (!file || !isAllowedFile(resolve(file.path), media)) {
          const active = workspace.getActiveFile();
          this.activePath = active && isAllowedFile(resolve(active.path), media) ? active.path : null;
          this.refresh();
          return;
        }
        this.activePath = file.path;
        this.update(visit(this.paths, file.path, resolve, maxEntries(), media), false, {...this.times, [file.path]: now()});
      },
      async ensureView(reveal = false) {
        if (plugin.stopped) return null;
        let leaf = workspace.getLeavesOfType(TYPE)[0];
        if (!leaf) {
          if (!this.creating) this.creating = (async () => {
            const created = workspace.getLeftLeaf(false);
            if (!created) throw new Error(t('左侧栏暂不可用'));
            await created.setViewState({type: TYPE, active: false});
            if (plugin.stopped) {
              if (created.getViewState().type === TYPE) created.detach();
              return null;
            }
            return created;
          })().finally(() => { this.creating = null; });
          leaf = await this.creating;
        }
        if (leaf && reveal && !plugin.stopped) {
          await workspace.revealLeaf(leaf);
          if (!plugin.stopped) leaf.view?.refreshSnapshot?.();
        }
        return leaf;
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        this.flush();
        // Do not detach workspace leaves on unload; Obsidian preserves user pane placement across reloads.
        views.clear();
      },
      prune(path) {
        if (plugin.stopped) return;
        if (this.activePath && belongs(this.activePath, path)) this.activePath = null;
        const limit = maxEntries(), media = includeMedia();
        this.update(remove(this.paths, path, resolve, limit, media));
        for (const view of views) {
          view.paths = remove(view.paths, path, resolve, limit, media);
          view.times = normalizeTimes(view.paths, view.times);
          view.render();
        }
      },
      async open(path, mode = false) {
        if (plugin.stopped) return;
        const file = resolve(path);
        if (!isAllowedFile(file, includeMedia())) { this.prune(path); return; }
        const revealAndFocus = async leaf => {
          if (!leaf || plugin.stopped) return;
          if (typeof workspace.revealLeaf === 'function') await workspace.revealLeaf(leaf);
          if (!plugin.stopped && typeof workspace.setActiveLeaf === 'function') workspace.setActiveLeaf(leaf, { focus: true });
        };
        if (mode === 'split') {
          const splitLeaf = workspace.getLeaf('split', 'vertical');
          await splitLeaf.openFile(file, { active: true });
          await revealAndFocus(splitLeaf);
          return;
        }
        const newTab = Boolean(mode);
        const ext = file.extension?.toLowerCase() || '';
        const expectedType = plugin.app?.viewRegistry?.getTypeByExtension?.(file.extension) || FILE_VIEW_TYPES[ext];
        const isSidebarLeaf = leaf => {
          if (typeof workspace.isInSidebar === 'function') return Boolean(workspace.isInSidebar(leaf));
          const root = leaf?.getRoot?.();
          return Boolean(root && (root === workspace.leftSplit || root === workspace.rightSplit));
        };
        const isDocumentLeaf = leaf => {
          if (!leaf || isSidebarLeaf(leaf)) return false;
          const state = leaf.getViewState?.();
          if (!state || state.state?.file !== path) return false;
          if (expectedType && state.type === expectedType) return true;
          if (ext === 'md' && state.type === 'markdown') return true;
          return Boolean(leaf.view?.navigation && leaf.view?.file?.path === path);
        };
        let existing;
        workspace.iterateAllLeaves(leaf => {
          if (!existing && isDocumentLeaf(leaf)) existing = leaf;
        });
        if (existing && !newTab) {
          await revealAndFocus(existing);
        } else {
          let target = null;
          try { target = workspace.getLeaf('tab'); }
          catch { target = null; }
          if (!target) target = workspace.getLeaf(false);
          await target.openFile(file, { active: true });
          await revealAndFocus(target);
        }
      },
      revealInExplorer(path) {
        if (plugin.stopped) return;
        const file = resolve(path);
        if (!file) { this.prune(path); return; }
        const explorer = workspace.getLeavesOfType('file-explorer')[0];
        if (explorer?.view?.revealInFolder) {
          void workspace.revealLeaf?.(explorer);
          explorer.view.revealInFolder(file);
        } else {
          new Notice(t('请先打开文件列表面板。'));
        }
      },
      start() {
        if (plugin.stopped || destroyed || started) return;
        started = true;
        const fresh = !Array.isArray(saved);
        const initial = fresh ? workspace.getLastOpenFiles() : saved;
        const active = workspace.getActiveFile();
        const limit = maxEntries(), media = includeMedia();
        this.activePath = active?.path || null;
        if (!fresh) { this.paths = [...saved]; this.times = normalizeTimes(saved, savedTimes); }
        this.update(normalize(fresh || initial.length ? [active?.path, ...initial] : [], resolve, limit, media), fresh, savedTimes);
        for (const view of views) view.refreshSnapshot();
        plugin.registerEvent(workspace.on('file-open', file => this.record(file)));
        plugin.registerEvent(workspace.on('active-leaf-change', leaf => {
          const type = leaf?.view?.getViewType?.();
          if (type === 'markdown' || (includeMedia() && leaf?.view?.file)) this.record(leaf.view.file);
          else this.record(null);
        }));
        plugin.registerEvent(vault.on('rename', (file, oldPath) => {
          if (plugin.stopped) return;
          const lim = maxEntries(), med = includeMedia();
          if (this.activePath && belongs(this.activePath, oldPath)) this.activePath = file.path + this.activePath.slice(oldPath.length);
          this.update(rename(this.paths, oldPath, file.path, resolve, lim, med), false, renameTimes(this.times, oldPath, file.path));
          for (const view of views) {
            view.paths = rename(view.paths, oldPath, file.path, resolve, lim, med);
            view.times = normalizeTimes(view.paths, renameTimes(view.times, oldPath, file.path));
            view.render();
          }
        }));
        plugin.registerEvent(vault.on('delete', file => {
          this.prune(file.path);
        }));
      }
    };
    class RecentView extends ItemView {
      getViewType() { return TYPE; }
      getDisplayText() { return t('最近文档'); }
      getIcon() { return 'history'; }
      async onOpen() {
        const doc = this.contentEl.ownerDocument;
        this.contentEl.classList.add('niflheim-recents');
        this.contentEl.replaceChildren();
        this.rows = new Map();
        this.filterQuery = '';
        this.filterOpen = false;
        this.confirmOpen = false;
        this.filterWrap = doc.createElement('div');
        this.filterWrap.className = 'niflheim-recent-filter';
        this.filterWrap.hidden = true;
        this.filterInput = doc.createElement('input');
        this.filterInput.type = 'search';
        this.filterInput.placeholder = t('筛选最近文档…');
        this.filterInput.setAttribute('aria-label', t('筛选最近文档'));
        this.filterInput.addEventListener('input', () => {
          this.filterQuery = this.filterInput.value;
          if (this.filterQuery) this.filterOpen = true;
          this.render();
          this.onToolsChange?.();
        });
        this.filterInput.addEventListener('keydown', event => {
          if (event.key !== 'Escape' || event.isComposing) return;
          event.preventDefault(); event.stopPropagation();
          if (this.filterInput.value) {
            this.filterInput.value = '';
            this.filterQuery = '';
            this.render();
          } else {
            this.toggleFilter(false);
            this.onFilterClose?.();
          }
        });
        this.filterWrap.append(this.filterInput);

        this.confirmBox = doc.createElement('div');
        this.confirmBox.className = 'niflheim-recent-confirm';
        this.confirmBox.hidden = true;
        const msg = doc.createElement('span');
        msg.textContent = t('确定清空当前库的最近文档记录？（不删除任何笔记文件）');
        const actions = doc.createElement('div');
        actions.className = 'niflheim-recent-confirm-actions';
        const cancelBtn = doc.createElement('button');
        cancelBtn.type = 'button'; cancelBtn.textContent = t('取消');
        cancelBtn.addEventListener('click', () => this.toggleClearConfirm(false));
        const okBtn = doc.createElement('button');
        okBtn.type = 'button'; okBtn.className = 'mod-cta'; okBtn.textContent = t('确认清空');
        okBtn.addEventListener('click', () => {
          this.toggleClearConfirm(false);
          controller.clear();
          if (!plugin.stopped) new Notice(t('已清空当前库的最近文档记录。'));
        });
        actions.append(cancelBtn, okBtn);
        this.confirmBox.append(msg, actions);

        this.topArea = doc.createElement('div');
        this.topArea.className = 'niflheim-recent-top';
        this.topArea.append(this.filterWrap, this.confirmBox);

        this.scrollArea = doc.createElement('div');
        this.scrollArea.className = 'niflheim-recent-scroll';
        this.list = doc.createElement('ul');
        this.list.className = 'niflheim-recent-list';
        this.list.setAttribute('aria-label', t('最近打开的文档，最新在前'));
        this.empty = doc.createElement('div');
        this.empty.className = 'niflheim-recent-empty';
        this.empty.tabIndex = -1;
        this.empty.textContent = t('打开文档后会显示在这里');
        this.scrollArea.append(this.list, this.empty);
        this.contentEl.append(this.topArea, this.scrollArea);
        this.lastRenderDay = calendarDayKey(now());
        this.onPointerEnter = () => {
          if (plugin.stopped || !this.list) return;
          const today = calendarDayKey(now());
          if (today !== this.lastRenderDay) this.render();
        };
        this.contentEl.addEventListener('mouseenter', this.onPointerEnter);
        this.list.addEventListener('keydown', event => {
          if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
          const buttons = [...this.list.querySelectorAll('button')], index = buttons.indexOf(doc.activeElement);
          if (index < 0) return;
          if (event.key === 'Delete') {
            const path = buttons[index]?.dataset?.path;
            if (path) { event.preventDefault(); event.stopPropagation(); controller.removeEntry(path); }
            return;
          }
          const next = {ArrowDown: Math.min(index + 1, buttons.length - 1), ArrowUp: Math.max(0, index - 1), Home: 0, End: buttons.length - 1}[event.key];
          if (next === undefined) return;
          event.preventDefault(); event.stopPropagation(); buttons[next]?.focus();
        });
        this.tabHeader = this.leaf.tabHeaderEl;
        this.onTabActivate = event => {
          if (plugin.stopped || !views.has(this)) return;
          if (event.type === 'keydown' && (event.isComposing || event.repeat || !['Enter', ' '].includes(event.key))) return;
          if (event.type === 'click' && event.button !== 0) return;
          if (event.target?.closest?.('.workspace-tab-header-inner-close-button')) return;
          this.refreshSnapshot();
        };
        this.tabHeader?.addEventListener('click', this.onTabActivate, true);
        this.tabHeader?.addEventListener('keydown', this.onTabActivate, true);
        views.add(this); this.refreshSnapshot();
      }
      openItemMenu(event, path) {
        if (!Menu || plugin.stopped) return;
        event.preventDefault();
        const menu = new Menu();
        menu.addItem(item => item.setTitle(t('打开文档')).setIcon('file-text').onClick(() => { void controller.open(path, false); }));
        menu.addItem(item => item.setTitle(t('在新标签页中打开')).setIcon('file-plus').onClick(() => { void controller.open(path, true); }));
        menu.addItem(item => item.setTitle(t('在右侧分屏打开')).setIcon('columns-2').onClick(() => { void controller.open(path, 'split'); }));
        menu.addSeparator();
        menu.addItem(item => item.setTitle(t('在文件列表中定位')).setIcon('folder-search').onClick(() => controller.revealInExplorer(path)));
        menu.addItem(item => item.setTitle(t('复制文件路径')).setIcon('copy').onClick(() => {
          const clip = this.contentEl.ownerDocument.defaultView?.navigator?.clipboard;
          if (clip?.writeText) {
            void clip.writeText(path)
              .then(() => { if (!plugin.stopped) new Notice(t('已复制路径：{path}', { path })); })
              .catch(() => { if (!plugin.stopped) new Notice(t('无法复制到剪贴板。')); });
          }
        }));
        menu.addSeparator();
        menu.addItem(item => item.setTitle(t('从最近文档移除')).setIcon('x').onClick(() => controller.removeEntry(path)));
        menu.showAtMouseEvent(event);
      }
      toggleFilter(force) {
        if (!this.filterWrap || plugin.stopped) return false;
        const next = typeof force === 'boolean' ? force : !this.filterOpen;
        this.filterOpen = next || !!this.filterQuery;
        this.filterWrap.hidden = !this.filterOpen;
        if (this.filterOpen) this.filterInput?.focus();
        this.onToolsChange?.();
        return this.filterOpen;
      }
      toggleClearConfirm(force) {
        if (!this.confirmBox || plugin.stopped) return false;
        const next = typeof force === 'boolean' ? force : !this.confirmOpen;
        this.confirmOpen = next && (controller.paths.length > 0 || (this.paths?.length || 0) > 0);
        this.confirmBox.hidden = !this.confirmOpen;
        if (this.confirmOpen) this.confirmBox.querySelector('button')?.focus();
        this.onToolsChange?.();
        return this.confirmOpen;
      }
      refreshSnapshot() {
        this.paths = [...controller.paths];
        this.times = {...controller.times};
        if (!this.paths.length && this.confirmOpen) {
          this.confirmOpen = false;
          if (this.confirmBox) this.confirmBox.hidden = true;
        }
        this.render();
        this.onToolsChange?.();
      }
      updateCurrent() {
        if (this.list && calendarDayKey(now()) !== this.lastRenderDay) {
          this.render();
          return;
        }
        for (const [path, row] of this.rows || []) {
          const button = row.firstElementChild, current = path === controller.activePath;
          button.classList.toggle('is-active', current);
          if (current) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
        }
      }
      render() {
        if (!this.list || plugin.stopped) return;
        this.lastRenderDay = calendarDayKey(now());
        const doc = this.contentEl.ownerDocument;
        const focused = this.list.contains(doc.activeElement) ? doc.activeElement : null;
        const focusedIndex = [...this.list.querySelectorAll('button')].indexOf(focused);
        const media = includeMedia();
        const allFiles = this.paths.map(resolve).filter(file => isAllowedFile(file, media));
        const terms = (this.filterQuery || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
        const files = terms.length ? allFiles.filter(file => {
          const text = `${file.basename} ${file.path}`.toLowerCase();
          return terms.every(term => text.includes(term));
        }) : allFiles;
        const counts = new Map();
        for (const file of files) counts.set(file.basename, (counts.get(file.basename) || 0) + 1);
        for (const [path, row] of this.rows) if (!files.some(file => file.path === path)) { row.remove(); this.rows.delete(path); }
        files.forEach((file, index) => {
          let row = this.rows.get(file.path);
          if (!row) {
            row = doc.createElement('li');
            row.className = 'niflheim-recent-item';
            const button = doc.createElement('button'); button.type = 'button'; button.dataset.path = file.path;
            button.className = 'niflheim-recent-button';
            const name = doc.createElement('span'); name.className = 'niflheim-recent-name';
            const meta = doc.createElement('span'); meta.className = 'niflheim-recent-meta';
            const time = doc.createElement('time'); time.className = 'niflheim-recent-time';
            const detail = doc.createElement('span'); detail.className = 'niflheim-recent-detail';
            meta.append(time, detail); button.append(name, meta);
            const removeEl = doc.createElement('span');
            removeEl.className = 'niflheim-recent-remove clickable-icon';
            removeEl.setAttribute('role', 'button');
            removeEl.setAttribute('aria-label', t('从最近文档移除：{name}', { name: file.basename }));
            if (setIcon) setIcon(removeEl, 'x');
            else removeEl.textContent = '×';
            removeEl.addEventListener('click', event => {
              event.preventDefault();
              event.stopPropagation();
              controller.removeEntry(button.dataset.path);
            });
            row.append(button, removeEl);
            button.addEventListener('click', event => {
              controller.open(button.dataset.path, event.ctrlKey || event.metaKey).catch(() => {
                if (!plugin.stopped) new Notice(t('无法打开文档，请检查文件是否仍然存在。'));
              });
            });
            button.addEventListener('auxclick', event => {
              if (event.button !== 1) return;
              event.preventDefault();
              controller.open(button.dataset.path, true).catch(() => {
                if (!plugin.stopped) new Notice(t('无法打开文档，请检查文件是否仍然存在。'));
              });
            });
            button.addEventListener('contextmenu', event => this.openItemMenu(event, button.dataset.path));
            this.rows.set(file.path, row);
          }
          const button = row.firstElementChild;
          const time = button.querySelector('time'), label = formatTime(this.times[file.path], now());
          time.textContent = label;
          if (this.times[file.path]) time.dateTime = new Date(this.times[file.path]).toISOString(); else time.removeAttribute('datetime');
          const locale = typeof NiflheimI18n !== 'undefined' && NiflheimI18n.getLanguage() === 'en' ? 'en-US' : 'zh-CN';
          const openedAt = this.times[file.path] ? new Date(this.times[file.path]).toLocaleString(locale) : label;
          button.setAttribute('aria-label', t('{path}，上次打开：{time}', { path: file.path, time: openedAt }));
          const ext = file.extension && file.extension.toLowerCase() !== 'md' ? `.${file.extension.toLowerCase()}` : '';
          button.firstElementChild.textContent = file.basename + ext;
          const detail = button.querySelector('.niflheim-recent-detail');
          const rootLabel = t('根目录');
          const slash = file.path.lastIndexOf('/');
          detail.textContent = counts.get(file.basename) > 1 ? (slash >= 0 ? file.path.slice(0, slash) : rootLabel) : '';
          detail.hidden = !detail.textContent;
          if (this.list.children[index] !== row) this.list.insertBefore(row, this.list.children[index] || null);
        });
        this.empty.textContent = t(allFiles.length && terms.length ? '没有匹配的最近文档' : '打开文档后会显示在这里');
        this.empty.hidden = files.length !== 0;
        this.updateCurrent();
        if (focused && doc.activeElement === doc.body) {
          const buttons = [...this.list.querySelectorAll('button')];
          const target = focused.isConnected ? focused : buttons[Math.min(focusedIndex, buttons.length - 1)] || this.empty;
          target.focus({preventScroll: true});
        }
      }
      async onClose() {
        this.contentEl.removeEventListener('mouseenter', this.onPointerEnter);
        this.tabHeader?.removeEventListener('click', this.onTabActivate, true);
        this.tabHeader?.removeEventListener('keydown', this.onTabActivate, true);
        this.onToolsChange = null; this.onFilterClose = null;
        views.delete(this); this.rows?.clear(); this.contentEl.replaceChildren(); this.list = null;
        this.topArea = null; this.scrollArea = null;
        this.filterWrap = null; this.filterInput = null; this.confirmBox = null;
      }
    }
    plugin.registerView(TYPE, leaf => new RecentView(leaf));
    return controller;
  }
  return {TYPE, STORAGE_KEY, normalize, visit, rename, remove, formatTime, openHistory, loadHistory, create};
})();
module.exports = RecentDocuments;
