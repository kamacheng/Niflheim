/* Recent Markdown documents: native sidebar view, no note writes. */
const RecentDocuments = (() => {
  const TYPE = 'niflheim-recent-documents';
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined'
    ? NiflheimI18n.t(key, values)
    : String(key).replace(/\{(\w+)\}/g, (m, k) => (values && values[k] !== undefined ? String(values[k]) : m)));
  function normalize(entries, resolve) {
    const result = [];
    for (const path of Array.isArray(entries) ? entries : []) {
      if (typeof path !== 'string' || result.includes(path)) continue;
      if (resolve(path)?.extension?.toLowerCase() !== 'md') continue;
      result.push(path);
      if (result.length === 20) break;
    }
    return result;
  }
  function visit(entries, path, resolve) {
    return normalize([path, ...entries], resolve);
  }
  function belongs(path, parent) { return path === parent || path.startsWith(parent + '/'); }
  function rename(entries, oldPath, newPath, resolve) {
    return normalize(entries.map(path => belongs(path, oldPath) ? newPath + path.slice(oldPath.length) : path), resolve);
  }
  function remove(entries, path, resolve) {
    return normalize(entries.filter(entry => !belongs(entry, path)), resolve);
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
  function historyPath(base, platform = process.platform, env = process.env, home = require('node:os').homedir()) {
    if (typeof base !== 'string' || !base) throw new Error(t('无法识别本机仓库目录'));
    const windows = platform === 'win32';
    const path = windows ? require('node:path').win32 : require('node:path').posix;
    const absolute = path.resolve(base);
    const key = require('node:crypto').createHash('sha256').update(windows ? absolute.toLowerCase() : absolute, 'utf8').digest('hex');
    const root = windows ? env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
      : platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
      : env.XDG_STATE_HOME || path.join(home, '.local', 'state');
    if (!path.isAbsolute(root)) throw new Error(t('本机存储目录必须为绝对路径'));
    return path.join(root, 'Niflheim', 'history', key + '.json');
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
  // At most twenty entries. Publish complete snapshots in one filesystem operation,
  // with no outstanding asynchronous writes when Obsidian reloads the plugin.
  function openHistory(file) {
    const fs = require('node:fs'), folder = require('node:path').dirname(file);
    let previous = null;
    try { previous = fs.readFileSync(file, 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const initial = previous === null ? null : validateHistory(JSON.parse(previous.replace(/^\uFEFF/, '')));
    function write(snapshot) {
      const next = JSON.stringify(validateHistory(snapshot), null, 2) + '\n';
      fs.mkdirSync(folder, {recursive: true, mode: 0o700});
      const temp = file + '.' + require('node:crypto').randomBytes(8).toString('hex') + '.tmp';
      const fd = fs.openSync(temp, 'wx', 0o600);
      try {
        try { fs.writeFileSync(fd, next, 'utf8'); }
        finally { fs.closeSync(fd); }
        // Another plugin instance or a deployment may have changed this vault.
        const changed = previous === null ? fs.existsSync(file) : fs.readFileSync(file, 'utf8') !== previous;
        if (changed) throw new Error(t('最近文档已由其他实例修改'));
        fs.renameSync(temp, file);
        previous = next;
      } catch (error) {
        try { fs.unlinkSync(temp); } catch { /* Preserve the original write error. */ }
        throw error;
      }
    }
    return {initial, write};
  }
  async function loadHistory(plugin, data, Notice, locate = historyPath) {
    const legacy = !!data && (Object.hasOwn(data, 'recentDocuments') || Object.hasOwn(data, 'recentDocumentTimes'));
    const {recentDocuments, recentDocumentTimes = {}, ...settings} = data || {};
    plugin.historyMigrationBlocked = false;
    let store, snapshot;
    try {
      store = openHistory(locate(plugin.app.vault?.adapter?.getBasePath?.()));
      snapshot = store.initial;
      if (!snapshot && legacy) {
        snapshot = validateHistory({recentDocuments, recentDocumentTimes});
        store.write(snapshot);
      }
    } catch {
      // A corrupt / inaccessible local file must never look like a first run.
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
  function create(plugin, {ItemView, Notice, now = Date.now}, history) {
    const {recentDocuments: saved, recentDocumentTimes: savedTimes} = history;
    const {workspace, vault} = plugin.app;
    const resolve = path => vault.getAbstractFileByPath(path);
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
      record(file) {
        if (plugin.stopped) return;
        if (!file || resolve(file.path)?.extension?.toLowerCase() !== 'md') {
          const active = workspace.getActiveFile();
          this.activePath = active && resolve(active.path)?.extension?.toLowerCase() === 'md' ? active.path : null;
          this.refresh();
          return;
        }
        this.activePath = file.path;
        this.update(visit(this.paths, file.path, resolve), false, {...this.times, [file.path]: now()});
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
        this.update(remove(this.paths, path, resolve));
        for (const view of views) {
          view.paths = remove(view.paths, path, resolve);
          view.times = normalizeTimes(view.paths, view.times);
          view.render();
        }
      },
      async open(path, newTab = false) {
        if (plugin.stopped) return;
        const file = resolve(path);
        if (file?.extension?.toLowerCase() !== 'md') { this.prune(path); return; }
        let existing;
        workspace.iterateAllLeaves(leaf => {
          const state = leaf.getViewState();
          if (!existing && state.type === 'markdown' && state.state?.file === path) existing = leaf;
        });
        if (existing && !newTab) {
          await workspace.revealLeaf(existing);
          if (!plugin.stopped) workspace.setActiveLeaf(existing, {focus: true});
        } else {
          await workspace.getLeaf('tab').openFile(file, {active: true});
        }
      },
      start() {
        if (plugin.stopped || destroyed || started) return;
        started = true;
        const fresh = !Array.isArray(saved);
        const initial = fresh ? workspace.getLastOpenFiles() : saved;
        const active = workspace.getActiveFile();
        this.activePath = active?.path || null;
        if (!fresh) { this.paths = [...saved]; this.times = normalizeTimes(saved, savedTimes); }
        this.update(normalize(fresh || initial.length ? [active?.path, ...initial] : [], resolve), fresh, savedTimes);
        for (const view of views) view.refreshSnapshot();
        plugin.registerEvent(workspace.on('file-open', file => this.record(file)));
        plugin.registerEvent(workspace.on('active-leaf-change', leaf => {
          if (leaf?.view?.getViewType() === 'markdown') this.record(leaf.view.file);
          else this.record(null);
        }));
        plugin.registerEvent(vault.on('rename', (file, oldPath) => {
          if (plugin.stopped) return;
          if (this.activePath && belongs(this.activePath, oldPath)) this.activePath = file.path + this.activePath.slice(oldPath.length);
          this.update(rename(this.paths, oldPath, file.path, resolve), false, renameTimes(this.times, oldPath, file.path));
          for (const view of views) {
            view.paths = rename(view.paths, oldPath, file.path, resolve);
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

        this.list = doc.createElement('ul');
        this.list.className = 'niflheim-recent-list';
        this.list.setAttribute('aria-label', t('最近打开的文档，最新在前'));
        this.empty = doc.createElement('div');
        this.empty.className = 'niflheim-recent-empty';
        this.empty.tabIndex = -1;
        this.empty.textContent = t('打开文档后会显示在这里');
        this.contentEl.append(this.filterWrap, this.confirmBox, this.list, this.empty);
        this.list.addEventListener('keydown', event => {
          if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
          const buttons = [...this.list.querySelectorAll('button')], index = buttons.indexOf(doc.activeElement);
          if (index < 0) return;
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
        for (const [path, row] of this.rows || []) {
          const button = row.firstElementChild, current = path === controller.activePath;
          button.classList.toggle('is-active', current);
          if (current) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
        }
      }
      render() {
        if (!this.list || plugin.stopped) return;
        const doc = this.contentEl.ownerDocument;
        const focused = this.list.contains(doc.activeElement) ? doc.activeElement : null;
        const focusedIndex = [...this.list.querySelectorAll('button')].indexOf(focused);
        const allFiles = this.paths.map(resolve).filter(file => file?.extension?.toLowerCase() === 'md');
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
            const button = doc.createElement('button'); button.type = 'button'; button.dataset.path = file.path;
            button.className = 'niflheim-recent-button';
            const name = doc.createElement('span'); name.className = 'niflheim-recent-name';
            const meta = doc.createElement('span'); meta.className = 'niflheim-recent-meta';
            const time = doc.createElement('time'); time.className = 'niflheim-recent-time';
            const detail = doc.createElement('span'); detail.className = 'niflheim-recent-detail';
            meta.append(time, detail); button.append(name, meta); row.append(button);
            button.addEventListener('click', event => {
              controller.open(button.dataset.path, event.ctrlKey || event.metaKey).catch(() => {
                if (!plugin.stopped) new Notice(t('无法打开文档，请检查文件是否仍然存在。'));
              });
            });
            this.rows.set(file.path, row);
          }
          const button = row.firstElementChild;
          const time = button.querySelector('time'), label = formatTime(this.times[file.path], now());
          time.textContent = label;
          if (this.times[file.path]) time.dateTime = new Date(this.times[file.path]).toISOString(); else time.removeAttribute('datetime');
          const locale = typeof NiflheimI18n !== 'undefined' && NiflheimI18n.getLanguage() === 'en' ? 'en-US' : 'zh-CN';
          const openedAt = this.times[file.path] ? new Date(this.times[file.path]).toLocaleString(locale) : label;
          button.setAttribute('aria-label', t('{path}，上次打开：{time}', { path: file.path, time: openedAt }));
          button.firstElementChild.textContent = file.basename;
          const detail = button.querySelector('.niflheim-recent-detail');
          const rootLabel = t('根目录');
          detail.textContent = counts.get(file.basename) > 1 ? file.path.slice(0, file.path.lastIndexOf('/')) || rootLabel : '';
          if (counts.get(file.basename) > 1 && !file.path.includes('/')) detail.textContent = rootLabel;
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
        this.tabHeader?.removeEventListener('click', this.onTabActivate, true);
        this.tabHeader?.removeEventListener('keydown', this.onTabActivate, true);
        this.onToolsChange = null; this.onFilterClose = null;
        views.delete(this); this.rows?.clear(); this.contentEl.replaceChildren(); this.list = null;
        this.filterWrap = null; this.filterInput = null; this.confirmBox = null;
      }
    }
    plugin.registerView(TYPE, leaf => new RecentView(leaf));
    return controller;
  }
  return {TYPE, normalize, visit, rename, remove, formatTime, historyPath, loadHistory, create};
})();
module.exports = RecentDocuments;
