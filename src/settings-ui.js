/* Native settings UI. Bundler removes the final CommonJS export. */
function createPersonalSettings({ PluginSettingTab, Setting, Notice }, model) {
  const pages = [
    ['colors', '外观与配色', ['colors']],
    ['typography', '正文与标题', ['typography', 'headings']],
    ['navigation', '导航与工作台', ['tabs', 'sidebar', 'files', 'outline']],
    ['focus', '专注模式', ['focus']],
    ['presets', '方案与同步', []]
  ];
  let nextId = 0;
  const hex = value => {
    const text = String(value || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(text)) return text.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(text)) return '#' + [...text.slice(1)].map(c => c + c).join('').toUpperCase();
    return null;
  };
  return class PersonalSettings extends PluginSettingTab {
    constructor(app, plugin) {
      super(app, plugin);
      this.plugin = plugin;
      this.activePage = 'colors';
      this.colorMode = document.body.classList.contains('theme-dark') ? 'dark' : 'light';
      this.previewMode = this.colorMode;
      this.pageScroll = new Map();
      this.openSections = new Map();
      this.refreshers = new Map();
      this.nativeTrackingCleanups = new Set();
    }

    element(parent, tag, text, className) {
      const el = parent.ownerDocument.createElement(tag);
      if (text !== undefined) el.textContent = text;
      if (className) el.className = className;
      parent.appendChild(el);
      return el;
    }

    async attempt(action, after) {
      const viewToken = this.paletteViewToken;
      try {
        const previousQueue = this.plugin.saveQueue;
        const pending = action();
        const actionQueue = this.plugin.saveQueue;
        await pending;
        if (viewToken === this.paletteViewToken && actionQueue && actionQueue !== previousQueue && actionQueue === this.plugin.saveQueue) this.clearPaletteSaveState?.();
        if (after) after();
      } catch (error) {
        if (!this.plugin.stopped && viewToken === this.paletteViewToken) new Notice(`Niflheim 设置：${error && error.message ? error.message : String(error)}`);
      }
    }

    button(parent, label, action, className) {
      const button = this.element(parent, 'button', label, className);
      button.type = 'button';
      const viewToken = this.paletteViewToken;
      button.addEventListener('click', () => {
        if (button.disabled || this.plugin.stopped || !button.isConnected || viewToken !== this.paletteViewToken) return;
        const focused = button.ownerDocument.activeElement;
        button.disabled = true;
        void this.attempt(() => action(focused)).finally(() => { button.disabled = false; });
      });
      return button;
    }

    details(parent, label, key) {
      const detail = this.element(parent, 'details', undefined, 'tp-settings-details');
      detail.open = this.openSections.get(key) || false;
      this.element(detail, 'summary', label);
      detail.addEventListener('toggle', () => this.openSections.set(key, detail.open));
      return detail;
    }

    display() {
      this.hide();
      const host = this.containerEl;
      if (this.root) this.pageScroll.set(this.activePage, host.scrollTop);
      host.replaceChildren();
      this.refreshers.clear();
      this.modeRows = [];
      this.modeSelectors = [];
      this.panels = new Map();
      this.navButtons = new Map();
      this.root = this.element(host, 'div', undefined, 'tp-settings-center');
      const header = this.element(this.root, 'div', undefined, 'tp-settings-header');
      this.element(header, 'h2', 'Niflheim 设置');
      const version = this.plugin.manifest?.version;
      if (typeof version === 'string' && version.trim()) {
        this.element(header, 'span', `v${version.trim()}`, 'tp-settings-version');
      }
      this.element(this.root, 'p', '内置外观已启用。修改即时预览并自动保存，停用插件后恢复原有外观。', 'tp-settings-intro');
      const nav = this.element(this.root, 'nav', undefined, 'tp-settings-nav');
      nav.setAttribute('aria-label', '外观与布局设置分类');
      const root = this.root, viewToken = this.paletteViewToken;
      const keepFocusVisible = event => {
        const target = event.target;
        if (this.plugin.stopped || viewToken !== this.paletteViewToken || !root.isConnected || nav.contains(target)) return;
        if (!target.matches('input, select, textarea, button, summary, [tabindex]') || target.closest('[hidden]')) return;
        const overlap = nav.getBoundingClientRect().bottom - target.getBoundingClientRect().top;
        if (overlap > 0) host.scrollTop = Math.max(0, host.scrollTop - overlap);
      };
      root.addEventListener('focusin', keepFocusVisible);
      this.focusVisibilityCleanup = () => root.removeEventListener('focusin', keepFocusVisible);
      for (const [id, label, groups] of pages) {
        const panel = this.element(this.root, 'section', undefined, 'tp-settings-panel');
        panel.id = `tp-settings-panel-${++nextId}`;
        panel.setAttribute('aria-label', label);
        this.panels.set(id, panel);
        const button = this.button(nav, label, () => this.showPage(id));
        button.setAttribute('aria-controls', panel.id);
        this.navButtons.set(id, button);
        if (id === 'colors') this.renderColorPalettes(panel);
        if (id === 'presets') this.renderPresets(panel);
        else for (const group of groups) {
          if (group === 'sidebar') this.renderSidebarPanels(panel);
          this.renderGroup(panel, group);
        }
      }
      const footer = new Setting(this.root)
        .setName('恢复全部外观设置')
        .setDesc('恢复石墨白和默认布局，保留已保存的个人方案及原生外观设置。');
      const confirmation = this.element(this.root, 'div', undefined, 'tp-settings-confirm');
      confirmation.hidden = true;
      this.element(confirmation, 'span', '确定恢复全部插件设置？');
      const resetAll = this.button(footer.controlEl, '全部恢复…', () => {
        confirmation.hidden = !confirmation.hidden;
        if (!confirmation.hidden) confirmation.querySelector('button').focus();
      });
      this.button(confirmation, '确认恢复全部', async focused => {
        const page = this.activePage;
        const pending = this.plugin.resetAll();
        this.refreshAll();
        await pending;
        if (this.plugin.stopped || viewToken !== this.paletteViewToken || !confirmation.isConnected) return;
        const active = confirmation.ownerDocument.activeElement;
        const returnFocus = this.activePage === page && !confirmation.hidden && (confirmation.contains(active) || (active === confirmation.ownerDocument.body && confirmation.contains(focused)));
        confirmation.hidden = true;
        if (returnFocus && resetAll.isConnected && !resetAll.disabled) resetAll.focus();
        if (this.activePage === page) new Notice('已恢复插件默认设置，个人方案已保留。');
      });
      this.button(confirmation, '取消', () => {
        confirmation.hidden = true;
        if (resetAll.isConnected && !resetAll.disabled) resetAll.focus();
      });
      this.showPage(this.activePage, false);
      this.updateMode();
    }

    renderColorPreview(parent) {
      const wrap = this.element(parent, 'div', undefined, 'nf-settings-preview');
      const head = this.element(wrap, 'div', undefined, 'nf-preview-bar');
      const label = this.element(head, 'span', '', 'nf-preview-title');
      const toggle = this.element(head, 'button', '', 'nf-preview-mode');
      toggle.type = 'button';
      const card = this.element(wrap, 'div', undefined, 'nf-preview-card');
      const h1 = this.element(card, 'div', '文档主标题', 'nf-preview-h1');
      const h2 = this.element(card, 'div', '章节标题与竖线标记', 'nf-preview-h2');
      const body = this.element(card, 'p', undefined, 'nf-preview-text');
      const strong = this.element(body, 'strong', '粗体强调');
      this.element(body, 'span', '与正文排版预览，含行内代码 ');
      this.element(body, 'code', 'niflheim', 'nf-preview-code');
      this.element(body, 'span', ' 与');
      this.element(body, 'span', '强调链接', 'nf-preview-accent');
      this.element(body, 'span', '。');
      const quote = this.element(card, 'div', '引用块与代码块共用柔和纸面衬底，保持克制可读。', 'nf-preview-quote');
      const fallback = {
        light: { Background:'#f6f6f4', Surface:'#e9ebe9', Border:'#daddda', Text:'#303233', Muted:'#676c6d', Accent:'#4f5c65', Heading1:'#39454b', Heading2:'#4f5c65' },
        dark: { Background:'#1c1e20', Surface:'#24282b', Border:'#33393e', Text:'#d8dcdf', Muted:'#92999e', Accent:'#8da6b8', Heading1:'#cad6df', Heading2:'#9cb4c5' }
      };
      const refresh = () => {
        const mode = this.previewMode === 'dark' ? 'dark' : 'light';
        const s = this.plugin.settings || {};
        const fb = fallback[mode];
        const pick = role => s[mode + role] || fb[role];
        card.setAttribute('style', [
          `--pv-bg:${pick('Background')}`, `--pv-surface:${pick('Surface')}`, `--pv-border:${pick('Border')}`,
          `--pv-text:${pick('Text')}`, `--pv-muted:${pick('Muted')}`, `--pv-accent:${pick('Accent')}`,
          `--pv-h1:${pick('Heading1')}`, `--pv-h2:${pick('Heading2')}`
        ].join(';'));
        card.classList.toggle('is-dark', mode === 'dark');
        h1.classList.toggle('no-rail', s.headingRail === false);
        h2.classList.toggle('no-rail', s.headingRail === false);
        h1.classList.toggle('no-label', s.headingLabel === false);
        h2.classList.toggle('no-label', s.headingLabel === false);
        const paletteId = mode === 'dark' ? model.darkPaletteId(s) : model.colorPaletteId(s);
        const deck = mode === 'dark' ? model.BUILTIN_DARK_PALETTES : model.BUILTIN_PALETTES;
        const name = deck.find(p => p.id === paletteId)?.name || (paletteId === 'default' ? '基础配色' : '自定义');
        label.textContent = `实时效果预览（${mode === 'dark' ? '深色' : '浅色'} · ${name}）`;
        toggle.textContent = mode === 'dark' ? '预览浅色' : '预览深色';
        strong.setAttribute('style', `color:${mode === 'dark' ? '#eef1f3' : '#1b1d1e'}`);
        quote.setAttribute('style', `border-inline-start-color:${pick('Accent')}`);
      };
      toggle.addEventListener('click', () => {
        this.previewMode = this.previewMode === 'dark' ? 'light' : 'dark';
        refresh();
      });
      this.refreshers.set('preview', refresh);
      refresh();
    }

    renderColorPalettes(parent) {
      this.renderColorPreview(parent);
      const clearers = [], refreshers = [];
      const renderDeck = ({ariaLabel, heading, list, mode, resetLabel, resetAttr, note, getId, defaultId, apply, reset}) => {
        const section = this.element(parent, 'section', undefined, 'tp-palette-section');
        section.setAttribute('aria-label', ariaLabel);
        this.element(section, 'h3', heading);
        const grid = this.element(section, 'div', undefined, 'tp-palette-grid');
        const cards = new Map();
        const viewToken = this.paletteViewToken;
        let revision = 0, saveState = '';
        const live = () => !this.plugin.stopped && section.isConnected && viewToken === this.paletteViewToken;
        const run = async action => {
          if (!live()) return;
          this.previewMode = mode;
          const current = ++revision;
          saveState = ' · 正在保存…';
          const pending = action();
          this.refreshAll();
          try {
            await pending;
            if (current === revision) saveState = '';
          } catch (error) {
            if (current === revision) saveState = ' · 保存失败，请再次点击配色或恢复按钮重试';
            if (live()) new Notice(`Niflheim 配色保存失败：${error && error.message ? error.message : String(error)}`);
          }
          if (live()) refresh();
        };
        const prefix = mode === 'dark' ? 'dark' : 'light';
        // Do not disable in-flight cards: A → B → A must persist the final A.
        for (const palette of list) {
          const button = this.element(grid, 'button', undefined, 'tp-palette-card');
          button.type = 'button';
          button.dataset.paletteId = palette.id;
          button.dataset.paletteMode = mode;
          button.setAttribute('aria-label', `应用${heading}：${palette.name}`);
          button.setAttribute('title', palette.description);
          this.element(button, 'span', palette.name, 'tp-palette-name');
          const check = this.element(button, 'span', '', 'tp-palette-check');
          check.setAttribute('aria-hidden', 'true');
          const swatches = this.element(button, 'span', undefined, 'tp-palette-swatches');
          for (const [suffix, label] of [['Background','背景'],['Text','正文'],['Accent','强调']]) {
            const key = prefix + suffix;
            const swatch = this.element(swatches, 'span', undefined, 'tp-palette-swatch');
            swatch.setAttribute('style', 'background-color: ' + palette.settings[key]);
            swatch.setAttribute('title', label + ' ' + palette.settings[key]);
            swatch.setAttribute('aria-hidden', 'true');
          }
          button.addEventListener('click', () => { void run(() => apply(palette.id)); });
          cards.set(palette.id, {button, check});
        }
        const status = this.element(section, 'p', '', 'tp-palette-status');
        status.setAttribute('aria-live', 'polite');
        const resetBtn = this.element(section, 'button', resetLabel, 'tp-palette-reset');
        resetBtn.type = 'button';
        resetBtn.setAttribute(resetAttr, '');
        resetBtn.addEventListener('click', () => { void run(() => reset()); });
        this.element(section, 'p', note, 'tp-palette-note');
        const refresh = () => {
          const id = getId(this.plugin.settings);
          for (const [key, {button, check}] of cards) {
            button.setAttribute('aria-pressed', String(key === id));
            check.textContent = key === id ? '✓' : '';
          }
          resetBtn.setAttribute('aria-pressed', String(id === defaultId));
          const name = list.find(p => p.id === id)?.name;
          status.textContent = (id === 'default' ? '当前：基础配色' : name ? `当前：${name}` : '当前：自定义') + saveState;
        };
        clearers.push(() => {
          if (!live()) return;
          ++revision;
          saveState = '';
          refresh();
        });
        refreshers.push(refresh);
        refresh();
      };
      renderDeck({
        ariaLabel: '内置亮色配色', heading: '亮色配色', list: model.BUILTIN_PALETTES, mode: 'light',
        resetLabel: '恢复石墨白', resetAttr: 'data-palette-reset',
        note: '仅修改亮色配色，不切换当前明暗模式；深色、排版和布局保持不变。',
        getId: s => model.colorPaletteId(s), defaultId: model.defaultPalette,
        apply: id => this.plugin.applyColorPalette(id), reset: () => this.plugin.resetColorPalette()
      });
      if (Array.isArray(model.BUILTIN_DARK_PALETTES) && model.BUILTIN_DARK_PALETTES.length) {
        renderDeck({
          ariaLabel: '内置深色配色', heading: '深色配色', list: model.BUILTIN_DARK_PALETTES, mode: 'dark',
          resetLabel: '恢复夜石', resetAttr: 'data-dark-palette-reset',
          note: '仅修改深色配色，不切换当前明暗模式；亮色、排版和布局保持不变。',
          getId: s => model.darkPaletteId(s), defaultId: model.defaultDarkPalette,
          apply: id => this.plugin.applyDarkPalette(id), reset: () => this.plugin.resetDarkPalette()
        });
      }
      this.clearPaletteSaveState = () => { for (const clear of clearers) clear(); };
      this.refreshers.set('palettes', () => { for (const refresh of refreshers) refresh(); this.refreshers.get('preview')?.(); });
    }

    showPage(id, remember = true) {
      for (const kind of ['files', 'outline']) this.refreshers.get(`native:${kind}`)?.();
      this.refreshers.get('sidebar-panels')?.();
      if (remember) this.pageScroll.set(this.activePage, this.containerEl.scrollTop);
      this.activePage = id;
      for (const [key, panel] of this.panels) panel.hidden = key !== id;
      for (const [key, button] of this.navButtons) {
        button.setAttribute('aria-pressed', String(key === id));
        button.classList.toggle('mod-cta', key === id);
      }
      this.containerEl.scrollTop = this.pageScroll.get(id) || 0;
    }

    modeSelector(parent) {
      const row = new Setting(parent).setName('编辑的配色模式')
        .setDesc('只选择要修改的浅色／深色配色，不切换当前应用主题。');
      const select = this.element(row.controlEl, 'select');
      select.setAttribute('aria-label', '编辑的配色模式');
      for (const [value, label] of [['light', '浅色配色'], ['dark', '深色配色']]) {
        const option = this.element(select, 'option', label);
        option.value = value;
      }
      select.value = this.colorMode;
      select.addEventListener('change', () => {
        this.colorMode = select.value;
        this.previewMode = select.value;
        this.updateMode();
        this.refreshers.get('preview')?.();
      });
      this.modeSelectors.push(select);
    }

    updateMode() {
      for (const select of this.modeSelectors) select.value = this.colorMode;
      for (const [row, mode] of this.modeRows) row.hidden = mode !== this.colorMode;
    }

    renderGroup(parent, id) {
      const group = model.GROUPS.find(item => item.id === id);
      const fields = model.fields.filter(field => field.group === id);
      const section = this.element(parent, 'section', undefined, 'tp-settings-group');
      section.dataset.settingsGroup = id;
      const heading = new Setting(section).setName(group ? group.label : id).setHeading();
      if (id === 'colors') heading.setDesc('本组恢复石墨白和夜石深色，保留标题颜色。');
      if (id === 'headings') heading.setDesc('恢复 H1–H6 排版与浅／深色颜色，以及标题装饰。');
      if (id === 'focus') heading.setDesc('鼠标滑至顶缘或按 F6 呼出专注控制条，按 Escape 退出；同组切文档保持专注。');
      this.button(heading.controlEl, id === 'colors' ? '恢复本组配色' : '恢复本组', async () => {
        const pending = this.plugin.resetGroup(id);
        for (const field of fields) this.refreshers.get(field.key)?.();
        this.refreshers.get('palettes')?.();
        await pending;
      });
      if (id === 'typography') {
        const appearance = new Setting(section).setName('字体与正文字号').setDesc('优先使用原生设置。未指定时，正文优先使用霞鹜文楷和 18 px 字号。');
        this.button(appearance.controlEl, '打开原生外观设置', () => this.plugin.openAppearance());
      }
      if (id === 'files' || id === 'outline') this.renderNativeTracking(section, id);
      if (id === 'colors') {
        const custom = this.details(section, '自定义单色微调（浅色／深色）', 'colors-custom');
        this.modeSelector(custom);
        this.renderFieldSet(custom, fields, id);
        return;
      }
      if (fields.some(field => field.mode)) this.modeSelector(section);
      if (id === 'headings') {
        this.renderFieldSet(section, fields.filter(field => !field.level), id);
        for (let level = 1; level <= 6; level++) {
          const subset = fields.filter(field => field.level === level);
          if (!subset.length) continue;
          const details = this.details(section, `H${level} 标题`, `heading-${level}`);
          this.renderFieldSet(details, subset, `heading-${level}`);
        }
      } else this.renderFieldSet(section, fields, id);
    }

    renderNativeTracking(parent, kind) {
      const label = kind === 'files' ? '自动定位当前文件' : '跟随当前章节';
      const row = new Setting(parent).setName(label);
      let toggle, target, observer, refreshing = false, disposed = false;
      const refs = [];
      const dispose = () => {
        if (disposed) return;
        disposed = true;
        observer?.disconnect();
        for (const ref of refs) this.app.workspace.offref(ref);
        this.nativeTrackingCleanups.delete(dispose);
        this.plugin.nativeTrackingDisposers?.delete(dispose);
        toggle.setDisabled(true);
      };
      const refresh = () => {
        if (disposed) return;
        if (!this.containerEl.isConnected || !row.settingEl.isConnected || this.plugin.stopped) { dispose(); return; }
        const next = this.plugin.getNativeTrackingTarget(kind);
        if (next?.button !== target?.button) {
          observer?.disconnect();
          observer = null;
          if (next) {
            observer = new this.containerEl.ownerDocument.defaultView.MutationObserver(refresh);
            observer.observe(next.button, {attributes: true, attributeFilter: ['class', 'aria-pressed', 'aria-label', 'disabled', 'aria-disabled']});
          }
        }
        target = next;
        refreshing = true;
        try {
          toggle.setValue(target ? target.view[target.field] : false);
          toggle.setDisabled(!target);
        } finally { refreshing = false; }
        const behavior = kind === 'files' ? '切换文档时，在文件列表中定位当前文件。' : '正文光标移动时，大纲跟随对应章节。';
        row.setDesc(target ? behavior + '由 Obsidian 保存，不受个人方案或恢复设置影响。' + (target.count > 1 ? `仅控制第 ${target.index}/${target.count} 个可用视图，优先当前活动视图。` : '')
          : `暂不可用。请启用${kind === 'files' ? '文件列表' : '大纲'}核心插件并打开对应面板，加载后会自动恢复。`);
      };
      row.addToggle(component => {
        toggle = component;
        component.toggleEl.setAttribute('aria-label', label);
        component.onChange(next => {
          if (refreshing || disposed) return;
          if (!this.containerEl.isConnected || !row.settingEl.isConnected || this.plugin.stopped) { dispose(); return; }
          void this.attempt(() => {
            this.plugin.setNativeTracking(target, next);
            refresh();
          });
        });
      });
      this.refreshers.set(`native:${kind}`, refresh);
      refs.push(this.app.workspace.on('layout-change', refresh));
      refs.push(this.app.workspace.on('active-leaf-change', refresh));
      this.nativeTrackingCleanups.add(dispose);
      (this.plugin.nativeTrackingDisposers ||= new Set()).add(dispose);
      refresh();
    }

    renderSidebarPanels(parent) {
      if (typeof this.plugin.getSidebarPanels !== 'function') return;
      const section = this.element(parent, 'section', undefined, 'tp-settings-group tp-sidebar-panels-group');
      section.dataset.settingsGroup = 'sidebar-panels';
      const heading = new Setting(section)
        .setName('侧栏页签显示')
        .setDesc('控制左右侧栏顶部显示哪些面板图标（涵盖内置与第三方插件）。隐藏后不卸载面板，随时可勾选恢复，停用插件自动还原。')
        .setHeading();
      let disposed = false;
      const refs = [];
      const dispose = () => {
        if (disposed) return;
        disposed = true;
        for (const ref of refs) this.app?.workspace?.offref?.(ref);
        this.nativeTrackingCleanups.delete(dispose);
        this.plugin.nativeTrackingDisposers?.delete(dispose);
      };
      const resetBtn = this.element(heading.controlEl, 'button', '全部显示');
      resetBtn.type = 'button';
      const viewToken = this.paletteViewToken;
      resetBtn.addEventListener('click', () => {
        if (resetBtn.disabled || this.plugin.stopped || !resetBtn.isConnected || viewToken !== this.paletteViewToken) return;
        resetBtn.disabled = true;
        void this.attempt(() => this.plugin.resetHiddenSidebarViews()).finally(() => {
          if (!disposed && !this.plugin.stopped && section.isConnected) refresh();
        });
      });
      const listHost = this.element(section, 'div', undefined, 'tp-sidebar-panels-list');
      const refresh = () => {
        if (disposed) return;
        if (!this.containerEl.isConnected || !section.isConnected || this.plugin.stopped) { dispose(); return; }
        const inventory = this.plugin.getSidebarPanels() || { left: [], right: [], orphan: [] };
        const hiddenCount = Array.isArray(this.plugin.toolbarPrefs?.hiddenSidebarViews) ? this.plugin.toolbarPrefs.hiddenSidebarViews.length : 0;
        resetBtn.disabled = hiddenCount === 0;
        resetBtn.textContent = hiddenCount > 0 ? `全部显示（已隐藏 ${hiddenCount}）` : '全部显示';
        listHost.replaceChildren();
        const buckets = [
          ['left', '左侧栏', inventory.left || []],
          ['right', '右侧栏', inventory.right || []]
        ];
        if (inventory.orphan?.length) buckets.push(['orphan', '其他已保存的隐藏项（当前未打开）', inventory.orphan]);
        const nonEmpty = buckets.filter(([, , items]) => items.length > 0);
        if (!nonEmpty.length) {
          this.element(listHost, 'p', '当前未检测到已打开的侧栏面板。展开左右侧栏后会自动同步列表。', 'tp-sidebar-panels-empty');
          return;
        }
        for (const [side, label, items] of nonEmpty) {
          const bucket = this.element(listHost, 'div', undefined, 'tp-sidebar-panels-bucket');
          bucket.dataset.sidebarSide = side;
          this.element(bucket, 'div', label, 'tp-sidebar-panels-subhead');
          for (const item of items) {
            const row = new Setting(bucket)
              .setName(item.title)
              .setDesc(`${item.source} · ${item.type}`);
            row.settingEl.dataset.sidebarViewType = item.type;
            let initializing = true;
            row.addToggle(component => {
              component.toggleEl.setAttribute('aria-label', `显示侧栏页签：${item.title}`);
              component.setValue(!item.hidden);
              component.onChange(next => {
                if (initializing || disposed || this.plugin.stopped || !row.settingEl.isConnected) return;
                void this.attempt(() => this.plugin.setSidebarViewHidden(item.type, !next)).finally(() => {
                  if (!disposed && !this.plugin.stopped && section.isConnected) refresh();
                });
              });
            });
            initializing = false;
          }
        }
      };
      this.refreshers.set('sidebar-panels', refresh);
      if (typeof this.app?.workspace?.on === 'function') refs.push(this.app.workspace.on('layout-change', refresh));
      this.nativeTrackingCleanups.add(dispose);
      (this.plugin.nativeTrackingDisposers ||= new Set()).add(dispose);
      refresh();
    }

    hide() {
      this.paletteViewToken = (this.paletteViewToken || 0) + 1;
      this.focusVisibilityCleanup?.();
      this.focusVisibilityCleanup = null;
      for (const dispose of this.nativeTrackingCleanups) dispose();
    }

    renderFieldSet(parent, fields, key) {
      for (const field of fields.filter(item => !item.advanced)) this.renderField(parent, field);
      const advanced = fields.filter(item => item.advanced);
      if (advanced.length) {
        const details = this.details(parent, '高级设置', `${key}-advanced`);
        for (const field of advanced) this.renderField(details, field);
      }
    }

    renderField(parent, field) {
      const row = new Setting(parent).setName(field.label).setDesc(field.description || '');
      row.settingEl.dataset.settingKey = field.key;
      row.settingEl.classList.add('tp-settings-field');
      if (field.mode) this.modeRows.push([row.settingEl, field.mode]);
      const controls = this.element(row.controlEl, 'div', undefined, 'tp-settings-controls');
      const status = this.element(row.descEl, 'span', undefined, 'tp-settings-value');
      const error = this.element(row.descEl, 'span', undefined, 'tp-settings-error');
      error.id = `tp-settings-error-${++nextId}`;
      error.setAttribute('aria-live', 'polite');
      const nullable = field.defaultValue === null;
      const value = () => this.plugin.settings[field.key];
      const effective = () => this.plugin.effectiveValue(field);
      const setError = (input, message) => {
        input.setAttribute('aria-invalid', String(Boolean(message)));
        input.setCustomValidity(message);
        error.textContent = message;
      };
      const accessible = (input, suffix) => {
        input.setAttribute('aria-label', `${field.label}${suffix || ''}`);
        input.setAttribute('aria-describedby', error.id);
      };
      let refresh;
      const viewToken = this.paletteViewToken;
      const commit = async next => {
        if (this.plugin.stopped || !row.settingEl.isConnected || viewToken !== this.paletteViewToken) return;
        this.plugin.settings[field.key] = next;
        // saveSettings applies immediately, then serializes persistence.
        const pending = this.plugin.saveSettings();
        refresh();
        this.refreshers.get('palettes')?.();
        await pending;
      };
      if (field.type === 'number') {
        const slider = this.element(controls, 'input', undefined, 'tp-settings-slider');
        slider.type = 'range';
        const input = this.element(controls, 'input', undefined, 'tp-settings-number');
        input.type = 'number';
        for (const control of [slider, input]) {
          if (Number.isFinite(field.min)) control.min = String(field.min);
          if (Number.isFinite(field.max)) control.max = String(field.max);
          control.step = String(field.step || 'any');
          accessible(control, control === slider ? '滑块' : '精确数值');
        }
        input.step = 'any';
        this.element(controls, 'span', field.unit || '', 'tp-settings-unit');
        const submit = () => {
          setError(input, '');
          const text = input.value.trim();
          if (input.validity.badInput) {
            setError(input, '请输入有效数字。');
            return;
          }
          if (!text && nullable) { void this.attempt(() => commit(null)); return; }
          const next = Number(text);
          if (!text || !Number.isFinite(next) || !input.checkValidity()) {
            setError(input, `请输入范围 ${field.min ?? '不限'}–${field.max ?? '不限'} 内的有效数字。`);
            return;
          }
          if (next !== value()) void this.attempt(() => commit(next));
        };
        input.addEventListener('change', submit);
        input.addEventListener('keydown', event => {
          if (event.key === 'Enter') { event.preventDefault(); submit(); }
        });
        slider.addEventListener('input', () => {
          const next = Number(slider.value);
          if (Number.isFinite(next) && slider.checkValidity()) void this.attempt(() => commit(next));
        });
        refresh = () => {
          const actual = effective();
          input.value = value() == null ? '' : String(value());
          input.placeholder = actual == null ? '默认' : String(actual);
          slider.value = String(Number.isFinite(Number(actual)) ? Number(actual) : (field.suggested ?? field.min ?? 0));
          setError(input, '');
          status.textContent = `${value() == null ? '自动' : '自定义'}${actual == null ? '' : ` · ${actual}${field.unit || ''}`}`;
        };
      } else if (field.type === 'color') {
        const picker = this.element(controls, 'input', undefined, 'tp-settings-color');
        picker.type = 'color';
        const input = this.element(controls, 'input', undefined, 'tp-settings-hex');
        input.type = 'text';
        input.spellcheck = false;
        input.autocomplete = 'off';
        accessible(picker, '颜色选择器');
        accessible(input, 'HEX 色值');
        const validate = () => {
          const text = input.value.trim();
          const valid = (!text && nullable) || Boolean(hex(text));
          setError(input, valid ? '' : '请输入 #RRGGBB 或 #RGB 格式的颜色。');
          return valid;
        };
        const submit = () => {
          if (!validate()) return;
          const next = input.value.trim() ? hex(input.value) : null;
          if (next !== value()) void this.attempt(() => commit(next));
        };
        input.addEventListener('input', validate);
        input.addEventListener('change', submit);
        input.addEventListener('keydown', event => {
          if (event.key === 'Enter') { event.preventDefault(); submit(); }
        });
        picker.addEventListener('input', () => {
          const next = hex(picker.value);
          if (next) void this.attempt(() => commit(next));
        });
        refresh = () => {
          const actual = hex(effective());
          input.value = value() == null ? '' : String(value());
          input.placeholder = actual || '#RRGGBB';
          picker.value = actual || hex(field.suggested) || '#000000';
          setError(input, '');
          status.textContent = `${value() == null ? '自动' : '自定义'}${actual ? ` · ${actual}` : ''}`;
        };
      } else if (field.type === 'boolean') {
        let toggle;
        let refreshing = false;
        row.addToggle(component => {
          toggle = component;
          component.toggleEl.setAttribute('aria-label', field.label);
          component.onChange(next => { if (!refreshing) void this.attempt(() => commit(next)); });
        });
        refresh = () => {
          refreshing = true;
          try { toggle.setValue(Boolean(value() ?? field.defaultValue)); }
          finally { refreshing = false; }
          status.textContent = '';
        };
      } else return;
      this.button(controls, nullable ? '自动' : '恢复', async () => {
        const pending = this.plugin.resetSetting(field.key);
        refresh();
        this.refreshers.get('palettes')?.();
        await pending;
      }).setAttribute('aria-label', `恢复${field.label}默认值`);
      this.refreshers.set(field.key, refresh);
      refresh();
    }

    refreshAll() {
      for (const refresh of this.refreshers.values()) refresh();
      if (this.refreshPresets) this.refreshPresets();
    }

    renderSharedProfile(parent) {
      const plugin = this.plugin;
      if (!plugin.sharedProfile) return;
      const viewToken = this.paletteViewToken;
      this.element(parent,'h3','跨设备外观');
      this.element(parent,'p','在插件目录生成 profile.json，通过已有的 Git 或同步工具传递。文件含外观、个人方案、置顶命令和侧栏页签显隐，不含最近文档及访问时间。','tp-settings-note');
      const row = new Setting(parent).setName('外观同步文件')
        .setDesc('本地没有改动时，启动插件会读取更新。遇到冲突时保留本地设置。');
      const confirm = this.element(parent,'div',undefined,'nf-profile-confirm');
      confirm.hidden = true;
      const message = this.element(confirm,'span','');
      message.setAttribute('role','status');
      let selection;
      const show = (write,origin) => {
        selection = {write,origin};
        message.textContent = write
          ? '将当前设置写入同步文件？已有的同步文件会被替换。'
          : '应用同步文件？本地外观、个人方案和工具栏偏好会被替换。';
        confirm.hidden = false;
        accept.focus();
      };
      const dismiss = () => {
        confirm.hidden = true;
        selection?.origin?.focus();
        selection = undefined;
      };
      const save = this.button(row.controlEl,'写入同步文件',()=>show(true,save));
      const use = this.button(row.controlEl,'应用同步文件',()=>show(false,use));
      const accept = this.button(confirm,'确认',async()=>{
        if (!selection) return;
        const {write} = selection;
        save.disabled = use.disabled = cancel.disabled = true;
        try {
          await plugin.enqueueSave(()=>write ? plugin.sharedProfile.writeSnapshot() : plugin.sharedProfile.restore());
          if (plugin.stopped) return;
          if (!write) {
            plugin.applySettings();
            plugin.pendingHiddenTabSwitch = Boolean(plugin.toolbarPrefs?.hiddenSidebarViews?.length);
            plugin.schedule();
            if (viewToken===this.paletteViewToken && parent.isConnected) this.refreshAll();
          }
          new Notice(write?'已写入 profile.json，等待你的同步工具传递。':'已应用同步外观。');
        } finally {
          save.disabled = use.disabled = cancel.disabled = false;
          if (viewToken===this.paletteViewToken && parent.isConnected) dismiss();
        }
      },'mod-cta');
      const cancel = this.button(confirm,'取消',dismiss);
    }

    renderPresets(parent) {
      const viewToken = this.paletteViewToken;
      this.element(parent, 'h3', '个人方案');
      this.element(parent, 'p', '方案仅保存本插件设置，包含浅／深色配色；不包含原生字体、正文字号或其他插件设置。应用方案将替换本插件当前设置。', 'tp-settings-note');
      const save = new Setting(parent).setName('保存当前设置').setDesc('输入唯一名称；不会覆盖已有同名方案。');
      const name = this.element(save.controlEl, 'input', undefined, 'tp-settings-preset-name');
      name.type = 'text';
      name.placeholder = '方案名称';
      name.setAttribute('aria-label', '新方案名称');
      this.button(save.controlEl, '保存方案', async () => {
        const submittedName = name.value;
        const savedId = await this.plugin.savePreset(submittedName.trim());
        if (this.plugin.stopped || viewToken !== this.paletteViewToken || !parent.isConnected) return;
        this.refreshPresets(savedId);
        if (name.value === submittedName) name.value = '';
        new Notice('个人方案已保存。');
      });
      const choose = new Setting(parent).setName('选择个人方案').setDesc('选择不会立即应用，请点击“应用方案”。');
      const select = this.element(choose.controlEl, 'select', undefined, 'tp-settings-preset-select');
      select.setAttribute('aria-label', '已保存的个人方案');
      const apply = this.button(choose.controlEl, '应用方案', async () => {
        if (!select.value) return;
        const pending = this.plugin.applyPreset(select.value);
        this.refreshAll();
        await pending;
        new Notice('个人方案已应用。');
      });
      const confirmation = this.element(parent, 'div', undefined, 'tp-settings-confirm');
      confirmation.hidden = true;
      const question = this.element(confirmation, 'span');
      let deletingId = null;
      const remove = this.button(choose.controlEl, '删除方案…', () => {
        const preset = this.plugin.presets.find(item => item.id === select.value);
        if (!preset) return;
        deletingId = preset.id;
        question.textContent = `确定永久删除“${preset.name}”？当前已应用的设置不受影响。`;
        confirmation.hidden = false;
        confirmation.querySelector('button').focus();
      });
      this.button(confirmation, '确认删除', async focused => {
        if (!deletingId) return;
        const page = this.activePage;
        await this.plugin.deletePreset(deletingId);
        if (this.plugin.stopped || viewToken !== this.paletteViewToken || !parent.isConnected) return;
        const active = confirmation.ownerDocument.activeElement;
        const returnFocus = this.activePage === page && !confirmation.hidden && (confirmation.contains(active) || (active === confirmation.ownerDocument.body && confirmation.contains(focused)));
        deletingId = null;
        confirmation.hidden = true;
        this.refreshPresets();
        if (returnFocus) (select.disabled ? name : select).focus();
        if (this.activePage === page) new Notice('个人方案已删除。');
      });
      this.button(confirmation, '取消', () => {
        deletingId = null;
        confirmation.hidden = true;
        remove.focus();
      });
      select.addEventListener('change', () => {
        confirmation.hidden = true;
        deletingId = null;
      });
      this.refreshPresets = preferred => {
        const previous = preferred || select.value;
        select.replaceChildren();
        const presets = this.plugin.presets || [];
        if (!presets.length) {
          const empty = this.element(select, 'option', '暂无个人方案');
          empty.value = '';
        } else for (const preset of presets) {
          const option = this.element(select, 'option', preset.name);
          option.value = preset.id;
        }
        if (presets.some(preset => preset.id === previous)) select.value = previous;
        select.disabled = !presets.length;
        apply.disabled = !presets.length;
        remove.disabled = !presets.length;
        confirmation.hidden = true;
        deletingId = null;
      };
      this.refreshPresets();
      this.renderSharedProfile(parent);
    }
  };
}
module.exports = createPersonalSettings;
