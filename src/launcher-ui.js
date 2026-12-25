/* Native Modal shell; actions and persistence belong to the plugin. */
function createFunctionLauncher({ Modal, Notice, setIcon }, model) {
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined'
    ? NiflheimI18n.t(key, values)
    : String(key).replace(/\{(\w+)\}/g, (m, k) => (values && values[k] !== undefined ? String(values[k]) : m)));
  return class FunctionLauncher extends Modal {
    constructor(plugin) {
      super(plugin.app);
      this.plugin = plugin;
      this.opened = false;
      this.generation = 0;
      this.listeners = [];
      this.rowListeners = [];
    }

    element(tag, className, text) {
      const el = this.contentEl.ownerDocument.createElement(tag);
      if (className) el.className = className;
      if (text !== undefined) el.textContent = text;
      return el;
    }

    listen(el, type, handler, rows = false) {
      el.addEventListener(type, handler);
      (rows ? this.rowListeners : this.listeners).push(() => el.removeEventListener(type, handler));
    }

    clearListeners(list) {
      for (const dispose of list.splice(0)) dispose();
    }

    available() {
      return this.opened && !this.plugin.stopped;
    }

    onOpen() {
      this.clearListeners(this.listeners);
      this.clearListeners(this.rowListeners);
      this.opened = true;
      this.generation++;
      this.running = false;
      this.pinning = false;
      if (!this.available()) { this.close(); return; }
      this.modalEl.classList.add('tp-launcher-modal');
      this.contentEl.replaceChildren();
      this.search = this.element('input', 'tp-launcher-search');
      this.search.type = 'search';
      this.search.placeholder = t('搜索功能、命令或快捷键…');
      this.search.setAttribute('aria-label', t('搜索功能'));
      this.search.setAttribute('role', 'combobox');
      this.search.setAttribute('aria-expanded', 'true');
      this.list = this.element('div', 'tp-launcher-list');
      this.list.id = `tp-launcher-list-${this.generation}`;
      this.list.setAttribute('role', 'listbox');
      this.search.setAttribute('aria-controls', this.list.id);
      this.list.classList.add('nf-launcher-scroll');
      this.contentEl.append(this.search, this.list);
      this.composing = false;
      this.listen(this.search, 'compositionstart', () => { this.composing = true; });
      this.listen(this.search, 'compositionend', () => { this.composing = false; });
      this.listen(this.search, 'input', () => this.render());
      this.listen(this.search, 'keydown', event => {
        if (event.isComposing || this.composing || event.keyCode === 229) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          this.select(this.selected + (event.key === 'ArrowDown' ? 1 : -1), true);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          void this.execute(this.filtered[this.selected]);
        } else if (event.altKey && (event.key === 'p' || event.key === 'P')) {
          const current = this.filtered[this.selected];
          if (current) {
            event.preventDefault();
            void this.togglePin(current);
          }
        }
      });
      this.render();
      this.search.focus();
    }

    render() {
      this.items = this.plugin.getLauncherItems();
      this.clearListeners(this.rowListeners);
      this.list.replaceChildren();
      const pinned = model.normalizePrefs(this.plugin.toolbarPrefs).pinned;
      const pinnedSet = new Set(pinned);
      this.filtered = model.filterActions(this.items, this.search.value, pinned);
      const pinnedItems = this.filtered.filter(item => pinnedSet.has(item.id));
      const otherItems = this.filtered.filter(item => !pinnedSet.has(item.id));
      const showSections = pinnedItems.length > 0 && otherItems.length > 0;
      this.rows = [];
      const appendGroup = (title, group) => {
        if (!group.length) return;
        if (showSections) {
          const section = this.element('div', 'tp-launcher-section');
          section.append(this.element('span', undefined, title), this.element('span', 'tp-launcher-count', String(group.length)));
          this.list.append(section);
        }
        for (const item of group) {
          const rowIndex = this.rows.length;
          const row = this.element('div', 'tp-launcher-row');
          row.id = `tp-launcher-opt-${this.generation}-${rowIndex}`;
          row.setAttribute('role', 'option');
          const action = this.element('button', 'tp-launcher-action');
          action.type = 'button';
          const glyph = this.element('span', 'tp-launcher-icon');
          glyph.setAttribute('aria-hidden', 'true');
          setIcon(glyph, item.icon || 'terminal');
          const labelEl = this.element('span', 'tp-launcher-label', item.label);
          action.append(glyph, labelEl);
          if (item.detail) action.append(this.element('span', 'tp-launcher-detail', item.detail));
          if (item.shortcut) action.append(this.element('span', 'tp-launcher-kbd', item.shortcut));
          const isPinned = pinnedSet.has(item.id);
          const pin = this.element('button', 'tp-launcher-pin');
          setIcon(pin, 'pin');
          pin.type = 'button';
          pin.setAttribute('aria-label', t('{action}：{label}', { action: t(isPinned ? '取消置顶' : '置顶'), label: item.label }));
          pin.setAttribute('aria-pressed', String(isPinned));
          // Pending operations are guarded in their handlers, not rendered into
          // disabled state: searches may rebuild these nodes before a rejection.
          action.disabled = typeof item.run !== 'function';
          this.listen(row, 'mouseenter', () => this.select(rowIndex, false), true);
          this.listen(action, 'click', () => { void this.execute(item); }, true);
          this.listen(pin, 'click', () => { void this.togglePin(item); }, true);
          row.append(action, pin);
          this.list.append(row);
          this.rows.push(row);
        }
      };
      appendGroup(t('已置顶'), pinnedItems);
      appendGroup(t('全部功能'), otherItems);
      if (!this.filtered.length) this.list.append(this.element('div', 'tp-launcher-empty', t('没有匹配的功能')));
      this.select(0);
    }

    select(index, scroll = false) {
      this.selected = this.rows.length ? (index + this.rows.length) % this.rows.length : -1;
      this.rows.forEach((row, i) => {
        const active = i === this.selected;
        row.classList.toggle('tp-launcher-active', active);
        row.setAttribute('aria-selected', String(active));
      });
      if (this.search) {
        if (this.selected >= 0 && this.rows[this.selected]?.id) {
          this.search.setAttribute('aria-activedescendant', this.rows[this.selected].id);
        } else {
          this.search.removeAttribute('aria-activedescendant');
        }
      }
      if (scroll && this.selected >= 0) this.rows[this.selected].scrollIntoView({block: 'nearest'});
    }

    async execute(item) {
      if (!this.available() || this.running || !item || typeof item.run !== 'function') return;
      const generation = this.generation;
      this.running = true;
      try {
        await item.run();
        if (this.available() && generation === this.generation) this.close();
      } catch (error) {
        new Notice(t('功能执行失败：{message}', { message: error?.message || String(error) }));
      } finally {
        if (generation === this.generation) this.running = false;
      }
    }

    async togglePin(item) {
      if (!this.available() || this.pinning) return;
      const generation = this.generation;
      this.pinning = true;
      try {
        await this.plugin.togglePinned(item.id);
        if (this.available() && generation === this.generation) {
          this.pinning = false;
          this.render();
          this.search.focus();
        }
      } catch (error) {
        new Notice(t('置顶保存失败：{message}', { message: error?.message || String(error) }));
      } finally {
        if (generation === this.generation) this.pinning = false;
      }
    }

    onClose() {
      this.opened = false;
      this.generation++;
      this.clearListeners(this.listeners);
      this.clearListeners(this.rowListeners);
      this.contentEl.replaceChildren();
      this.items = [];
      this.filtered = [];
      this.rows = [];
      this.search = null;
      this.list = null;
    }
  };
}
if (typeof module !== 'undefined') module.exports = createFunctionLauncher;
