/* Native settings UI. Bundler removes the final CommonJS export. */
function createPersonalSettings({ PluginSettingTab, Setting, Notice, setIcon }, model) {
  const t = (key, values) => (typeof NiflheimI18n !== 'undefined'
    ? NiflheimI18n.t(key, values)
    : String(key).replace(/\{(\w+)\}/g, (m, k) => (values && values[k] !== undefined ? String(values[k]) : m)));
  const setCss = (el, props) => {
    if (typeof el.setCssProps === 'function') {
      el.setCssProps(props);
      return;
    }
    if (el.style && typeof el.style.setProperty === 'function') {
      for (const [name, value] of Object.entries(props)) el.style.setProperty(name, value);
    }
  };
  const pageKeys = [
    ['colors', '外观'],
    ['typography', '排版'],
    ['navigation', '工作区'],
    ['presets', '方案与同步']
  ];
  const TUNING_KEYS = [
    'topbarPins', 'tabWidth', 'sidebarFont', 'sidebarPadding', 'navigationPadding',
    'fileFont', 'fileHeight', 'fileFade', 'recentLimit', 'recentIncludeMedia',
    'outlineFont', 'outlineHeight', 'fadeSize'
  ];
  const READING_RHYTHMS = [
    { id: 'default', label: '默认舒宽', width: null, lineHeight: null, meta: '900 px · 1.60 ×' },
    { id: 'compact', label: '紧凑工作', width: 860, lineHeight: 1.55, meta: '860 px · 1.55 ×' },
    { id: 'editorial', label: '书卷均衡', width: 760, lineHeight: 1.7, meta: '760 px · 1.70 ×' },
    { id: 'airy', label: '舒展手稿', width: 720, lineHeight: 1.8, meta: '720 px · 1.80 ×' }
  ];
  let nextId = 0;
  const hex = value => {
    const text = String(value || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(text)) return text.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(text)) return '#' + [...text.slice(1)].map(c => c + c).join('').toUpperCase();
    return null;
  };
  const fieldByKey = key => model.fields.find(f => f.key === key);

  return class PersonalSettings extends PluginSettingTab {
    constructor(app, plugin) {
      super(app, plugin);
      this.plugin = plugin;
      this.activePage = 'colors';
      this.activeHeadingLevel = 1;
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
        if (!this.plugin.stopped && viewToken === this.paletteViewToken) new Notice(t('Niflheim 设置：{message}', { message: error && error.message ? error.message : String(error) }));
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

    // Obsidian 1.13+ declarative settings discovery while preserving the interactive 4-tab layout.
    getSettingDefinitions() {
      return [
        {
          name: t('Niflheim 外观与工作区'),
          desc: t('内置双色纸感配色、紧凑顶栏与标签、侧栏页签管理、正文专注与个人方案。'),
          aliases: [t('外观'), t('排版'), t('工作区'), t('方案与同步'), t('侧栏页签显示'), t('导航与专注'), t('跨设备同步')],
          render: setting => {
            setting.settingEl.classList.add('tp-settings-mount');
            setting.settingEl.replaceChildren();
            this.renderCenter(setting.settingEl);
            return () => this.hide();
          }
        }
      ];
    }

    display() {
      this.renderCenter(this.containerEl);
    }

    renderCenter(mount) {
      this.hide();
      const liveMode = document.body?.classList?.contains('theme-dark') ? 'dark' : 'light';
      this.colorMode = liveMode;
      this.previewMode = liveMode;
      const scroller = mount.closest?.('.vertical-tab-content') || this.containerEl || mount;
      this.scrollHost = scroller;
      if (scroller?.classList?.contains('vertical-tab-content')) {
        scroller.classList.add('tp-settings-host');
        this.hostEl = scroller;
      }
      if (this.root) this.pageScroll.set(this.activePage, scroller.scrollTop);
      mount.replaceChildren();
      this.refreshers.clear();
      this.previewRefreshers = [];
      this.schemeSwitchButtons = new Map();
      this.modeRows = [];
      this.panels = new Map();
      this.navButtons = new Map();
      this.root = this.element(mount, 'div', undefined, 'tp-settings-center');
      const nav = this.element(this.root, 'nav', undefined, 'tp-settings-nav');
      nav.setAttribute('aria-label', t('外观与布局设置分类'));
      const navTabs = this.element(nav, 'div', undefined, 'tp-settings-nav-tabs');
      const root = this.root, viewToken = this.paletteViewToken;
      const keepFocusVisible = event => {
        const target = event.target;
        if (this.plugin.stopped || viewToken !== this.paletteViewToken || !root.isConnected || nav.contains(target)) return;
        if (!target.matches('input, select, textarea, button, summary, [tabindex]') || target.closest('[hidden]')) return;
        const overlap = nav.getBoundingClientRect().bottom - target.getBoundingClientRect().top;
        if (overlap > 0) scroller.scrollTop = Math.max(0, scroller.scrollTop - overlap);
      };
      root.addEventListener('focusin', keepFocusVisible);
      this.focusVisibilityCleanup = () => root.removeEventListener('focusin', keepFocusVisible);

      for (const [id, labelKey] of pageKeys) {
        const label = t(labelKey);
        const panel = this.element(this.root, 'section', undefined, 'tp-settings-panel');
        panel.id = `tp-settings-panel-${++nextId}`;
        panel.setAttribute('aria-label', label);
        this.panels.set(id, panel);
        const button = this.button(navTabs, label, () => this.showPage(id), 'tp-settings-nav-tab');
        button.setAttribute('aria-controls', panel.id);
        this.navButtons.set(id, button);
        if (id === 'colors') this.renderColorsPage(panel);
        else if (id === 'typography') this.renderTypographyPage(panel);
        else if (id === 'navigation') this.renderWorkspacePage(panel);
        else if (id === 'presets') this.renderPresetsPage(panel);
      }

      const navRight = this.element(nav, 'div', undefined, 'tp-settings-nav-right');
      const schemeBar = this.element(navRight, 'div', undefined, 'tp-scheme-switch');
      schemeBar.setAttribute('role', 'group');
      schemeBar.setAttribute('aria-label', t('切换浅色或深色模式'));
      for (const [mode, iconName, labelKey] of [['light', 'sun', '浅色'], ['dark', 'moon', '深色']]) {
        const btn = this.element(schemeBar, 'button', undefined, 'tp-scheme-switch-btn');
        btn.type = 'button';
        btn.dataset.schemeMode = mode;
        if (setIcon) {
          const iconEl = this.element(btn, 'span', undefined, 'tp-scheme-switch-icon');
          iconEl.setAttribute('aria-hidden', 'true');
          setIcon(iconEl, iconName);
        }
        this.element(btn, 'span', t(labelKey));
        btn.addEventListener('click', () => {
          if (this.plugin.stopped || viewToken !== this.paletteViewToken) return;
          this.switchActiveMode(mode, true);
        });
        this.schemeSwitchButtons.set(mode, btn);
      }
      const version = this.plugin.manifest?.version;
      if (typeof version === 'string' && version.trim()) {
        this.element(navRight, 'span', `v${version.trim()}`, 'tp-settings-version');
      }
      if (!this.panels.has(this.activePage)) this.activePage = 'colors';
      this.lastBodyDark = liveMode === 'dark';
      this.showPage(this.activePage, false);
      this.updateMode();
    }

    syncColorSchemeFromBody() {
      if (this.plugin.stopped || !this.root?.isConnected) return;
      const bodyDark = Boolean(document.body?.classList?.contains('theme-dark'));
      if (bodyDark === this.lastBodyDark) return;
      this.lastBodyDark = bodyDark;
      const mode = bodyDark ? 'dark' : 'light';
      this.colorMode = mode;
      this.previewMode = mode;
      this.updateMode();
      this.refreshPreviews();
    }

    switchActiveMode(mode, applyToApp = true) {
      const next = mode === 'dark' ? 'dark' : 'light';
      this.colorMode = next;
      this.previewMode = next;
      if (applyToApp) this.plugin.switchColorScheme?.(next);
      this.updateMode();
      this.refreshPreviews();
    }

    renderColorsPage(panel) {
      this.renderColorPalettes(panel);
      const fields = model.fields.filter(field => field.group === 'colors');
      const section = this.element(panel, 'section', undefined, 'tp-settings-group');
      section.dataset.settingsGroup = 'colors';
      const custom = this.details(section, t('单色微调（浅色／深色）'), 'colors-custom');
      const scope = new Setting(custom)
        .setName(t('恢复单色微调'))
        .setDesc(t('本组恢复石墨白和夜石深色，保留标题颜色。'));
      this.button(scope.controlEl, t('恢复本组配色'), async () => {
        const pending = this.plugin.resetGroup('colors');
        for (const field of fields) this.refreshers.get(field.key)?.();
        this.refreshers.get('palettes')?.();
        await pending;
      });
      for (const field of fields) this.renderField(custom, field);
    }

    renderTypographyPage(panel) {
      this.renderColorPreview(panel, { compact: true });
      const typoFields = model.fields.filter(field => field.group === 'typography');
      const typoSection = this.element(panel, 'section', undefined, 'tp-settings-group');
      typoSection.dataset.settingsGroup = 'typography';
      const typoHead = new Setting(typoSection).setName(t('正文')).setHeading();
      this.button(typoHead.controlEl, t('恢复本组'), async () => {
        const pending = this.plugin.resetGroup('typography');
        for (const field of typoFields) this.refreshers.get(field.key)?.();
        this.refreshers.get('rhythms')?.();
        this.refreshPreviews();
        await pending;
      });
      // Quick Reading Rhythm Presets (one-click opt-in; never alters user values until clicked).
      const rhythmWrap = this.element(typoSection, 'div', undefined, 'tp-rhythm-bar');
      const rhythmGrid = this.element(rhythmWrap, 'div', undefined, 'tp-rhythm-grid');
      const rhythmCards = new Map();
      for (const preset of READING_RHYTHMS) {
        const card = this.element(rhythmGrid, 'button', undefined, 'tp-rhythm-card');
        card.type = 'button';
        card.dataset.rhythmId = preset.id;
        this.element(card, 'span', t(preset.label), 'tp-rhythm-name');
        this.element(card, 'span', preset.meta, 'tp-rhythm-meta');
        card.addEventListener('click', () => {
          if (this.plugin.stopped) return;
          this.plugin.settings.contentWidth = preset.width;
          this.plugin.settings.lineHeight = preset.lineHeight;
          const pending = this.plugin.saveSettings();
          this.refreshers.get('contentWidth')?.();
          this.refreshers.get('lineHeight')?.();
          this.refreshers.get('rhythms')?.();
          this.refreshPreviews();
          void this.attempt(() => pending);
        });
        rhythmCards.set(preset.id, card);
      }
      const refreshRhythms = () => {
        const w = this.plugin.settings?.contentWidth;
        const lh = this.plugin.settings?.lineHeight;
        for (const preset of READING_RHYTHMS) {
          const active = preset.id === 'default'
            ? (w == null || w === 900) && (lh == null || lh === 1.6)
            : w === preset.width && lh === preset.lineHeight;
          rhythmCards.get(preset.id)?.setAttribute('aria-pressed', String(active));
        }
      };
      this.refreshers.set('rhythms', refreshRhythms);
      refreshRhythms();

      const appearance = new Setting(typoSection)
        .setName(t('字体与正文字号'))
        .setDesc(t('未指定时默认霞鹜文楷 · 18 px'));
      this.button(appearance.controlEl, t('原生外观设置'), () => this.plugin.openAppearance());
      this.renderFieldSet(typoSection, typoFields, 'typography', t('更多排版微调'));

      const proseFields = model.fields.filter(field => field.group === 'prose');
      const proseSection = this.element(panel, 'section', undefined, 'tp-settings-group');
      proseSection.dataset.settingsGroup = 'prose';
      const proseHead = new Setting(proseSection)
        .setName(t('正文元素样式'))
        .setDesc(t('可按需独立开关 7 类正文纸感元素，关闭后还原 Obsidian 原生样式。'))
        .setHeading();
      this.button(proseHead.controlEl, t('恢复本组'), async () => {
        const pending = this.plugin.resetGroup('prose');
        for (const field of proseFields) this.refreshers.get(field.key)?.();
        this.refreshPreviews();
        await pending;
      });
      const proseGrid = this.element(proseSection, 'div', undefined, 'tp-settings-toggle-grid');
      for (const field of proseFields) this.renderField(proseGrid, field);

      const headFields = model.fields.filter(field => field.group === 'headings');
      const headSection = this.element(panel, 'section', undefined, 'tp-settings-group');
      headSection.dataset.settingsGroup = 'headings';
      const headHeading = new Setting(headSection)
        .setName(t('标题'))
        .setDesc(t('恢复 H1–H6 排版与浅／深色颜色，以及标题装饰。'))
        .setHeading();
      this.button(headHeading.controlEl, t('恢复本组'), async () => {
        const pending = this.plugin.resetGroup('headings');
        for (const field of headFields) this.refreshers.get(field.key)?.();
        this.refreshers.get('palettes')?.();
        await pending;
      });
      const headToggles = this.element(headSection, 'div', undefined, 'tp-settings-toggle-grid');
      for (const field of headFields.filter(item => !item.level)) this.renderField(headToggles, field);

      // Single-row H1-H6 level switcher replacing 6 nested <details> accordions.
      const levelWrap = this.element(headSection, 'div', undefined, 'tp-heading-strip-wrap');
      const strip = this.element(levelWrap, 'div', undefined, 'tp-heading-strip');
      strip.setAttribute('role', 'tablist');
      strip.setAttribute('aria-label', t('选择标题级别'));
      const levelPanels = new Map();
      const levelButtons = new Map();
      const headingDots = new Map();
      const showLevel = target => {
        this.activeHeadingLevel = target;
        for (const [lvl, el] of levelPanels) el.hidden = lvl !== target;
        for (const [lvl, btn] of levelButtons) {
          btn.setAttribute('aria-selected', String(lvl === target));
          btn.classList.toggle('is-active', lvl === target);
        }
      };
      for (let level = 1; level <= 6; level++) {
        const btn = this.element(strip, 'button', undefined, 'tp-heading-level-btn');
        btn.type = 'button';
        btn.setAttribute('role', 'tab');
        btn.dataset.headingLevel = String(level);
        const dot = this.element(btn, 'span', undefined, 'tp-heading-level-dot');
        dot.setAttribute('aria-hidden', 'true');
        this.element(btn, 'span', `H${level}`);
        btn.addEventListener('click', () => showLevel(level));
        levelButtons.set(level, btn);
        headingDots.set(level, dot);
      }
      const headingFallback = {
        light: ['#26323a', '#3f515e', '#445d55', '#535a61', '#605b69', '#675d52'],
        dark: ['#e6edf3', '#a6bfd1', '#94bda9', '#9fb3c7', '#b5aad0', '#c2ae97']
      };
      const refreshHeadingDots = () => {
        const mode = this.colorMode === 'dark' ? 'dark' : 'light';
        const s = this.plugin.settings || {};
        for (let level = 1; level <= 6; level++) {
          const dot = headingDots.get(level);
          if (dot) setCss(dot, { '--tp-heading-dot': s[mode + 'Heading' + level] || headingFallback[mode][level - 1] });
        }
      };
      this.refreshers.set('heading-dots', refreshHeadingDots);
      for (let level = 1; level <= 6; level++) {
        const subset = headFields.filter(field => field.level === level);
        if (!subset.length) continue;
        const levelPane = this.element(levelWrap, 'div', undefined, 'tp-heading-level-panel');
        levelPane.dataset.headingPanel = String(level);
        this.renderFieldSet(levelPane, subset, `heading-${level}`, t('字重与段距'));
        levelPanels.set(level, levelPane);
      }
      refreshHeadingDots();
      showLevel(this.activeHeadingLevel || 1);
    }

    renderWorkspacePage(panel) {
      // 1. Sidebar tab visibility manager right at the top in a clean hairline grid.
      this.renderSidebarPanels(panel);

      // 2. Navigation & focus behavior in a compact 2-column toggle grid + full-width slider.
      const focusFields = model.fields.filter(field => field.group === 'focus');
      const quick = this.element(panel, 'section', undefined, 'tp-settings-group tp-settings-toggle-section');
      quick.dataset.settingsGroup = 'workspace-quick';
      const quickHead = new Setting(quick)
        .setName(t('导航与专注'))
        .setDesc(t('专注模式：顶缘悬停或 F6 呼出控制条，Esc 退出'))
        .setHeading();
      this.button(quickHead.controlEl, t('恢复专注默认'), async () => {
        const pending = this.plugin.resetGroup('focus');
        for (const field of focusFields) this.refreshers.get(field.key)?.();
        await pending;
      });
      this.renderNativeTracking(quick, 'files');
      this.renderNativeTracking(quick, 'outline');
      for (const field of focusFields) this.renderField(quick, field);

      // 3. Folded sizing, fade & topbar tuning.
      const tuningSection = this.element(panel, 'section', undefined, 'tp-settings-group tp-workspace-tuning');
      tuningSection.dataset.settingsGroup = 'workspace-tuning';
      const tuning = this.details(tuningSection, t('高级微调（尺寸、渐隐与顶栏）'), 'workspace-tuning');
      const tuningReset = new Setting(tuning).setName(t('恢复下方微调默认值'));
      this.button(tuningReset.controlEl, t('恢复默认'), async () => {
        for (const key of TUNING_KEYS) {
          const field = fieldByKey(key);
          if (field) this.plugin.settings[key] = field.defaultValue;
        }
        const pending = this.plugin.saveSettings();
        for (const key of TUNING_KEYS) this.refreshers.get(key)?.();
        await pending;
      });
      const groups = [
        ['顶栏与标签', ['topbarPins', 'tabWidth']],
        ['侧栏与导航', ['sidebarFont', 'sidebarPadding', 'navigationPadding']],
        ['文件列表与最近文档', ['fileFont', 'fileHeight', 'fileFade', 'recentLimit', 'recentIncludeMedia']],
        ['大纲目录', ['outlineFont', 'outlineHeight', 'fadeSize']]
      ];
      for (const [titleKey, keys] of groups) {
        this.element(tuning, 'div', t(titleKey), 'tp-settings-subhead');
        for (const key of keys) {
          const field = fieldByKey(key);
          if (field) {
            const row = this.renderField(tuning, field);
            if (key === 'topbarPins' && row && typeof this.plugin.openLauncher === 'function') {
              this.button(row.controlEl, t('管理置顶功能…'), () => this.plugin.openLauncher(), 'tp-settings-launcher-btn');
            }
          }
        }
      }
    }

    renderPresetsPage(panel) {
      this.renderPresets(panel);
      this.renderSharedProfile(panel);
      this.renderResetAll(panel);
    }

    renderResetAll(parent) {
      const viewToken = this.paletteViewToken;
      const section = this.element(parent, 'section', undefined, 'tp-settings-group tp-settings-reset-zone');
      section.dataset.settingsGroup = 'reset-all';
      const footer = new Setting(section)
        .setName(t('恢复全部外观设置'))
        .setDesc(t('恢复石墨白和默认布局，保留已保存的个人方案及原生外观设置。'));
      const confirmation = this.element(section, 'div', undefined, 'tp-settings-confirm');
      confirmation.hidden = true;
      this.element(confirmation, 'span', t('确定恢复全部插件设置？'));
      const resetAll = this.button(footer.controlEl, t('全部恢复…'), () => {
        confirmation.hidden = !confirmation.hidden;
        if (!confirmation.hidden) confirmation.querySelector('button').focus();
      });
      this.button(confirmation, t('确认恢复全部'), async focused => {
        const page = this.activePage;
        const pending = this.plugin.resetAll();
        this.refreshAll();
        await pending;
        if (this.plugin.stopped || viewToken !== this.paletteViewToken || !confirmation.isConnected) return;
        const active = confirmation.ownerDocument.activeElement;
        const returnFocus = this.activePage === page && !confirmation.hidden && (confirmation.contains(active) || (active === confirmation.ownerDocument.body && confirmation.contains(focused)));
        confirmation.hidden = true;
        if (returnFocus && resetAll.isConnected && !resetAll.disabled) resetAll.focus();
        if (this.activePage === page) new Notice(t('已恢复插件默认设置，个人方案已保留。'));
      });
      this.button(confirmation, t('取消'), () => {
        confirmation.hidden = true;
        if (resetAll.isConnected && !resetAll.disabled) resetAll.focus();
      });
    }

    refreshPreviews() {
      for (const fn of this.previewRefreshers || []) fn();
    }

    renderColorPreview(parent, options = {}) {
      const wrap = this.element(parent, 'div', undefined, options.compact ? 'nf-settings-preview nf-settings-preview-compact' : 'nf-settings-preview');
      const head = this.element(wrap, 'div', undefined, 'nf-preview-bar');
      const headLeft = this.element(head, 'div', undefined, 'nf-preview-meta');
      const label = this.element(headLeft, 'span', '', 'nf-preview-title');
      const descEl = this.element(headLeft, 'span', '', 'nf-preview-desc');
      const pairEl = this.element(head, 'span', '', 'nf-preview-pair');
      const card = this.element(wrap, 'div', undefined, 'nf-preview-card');
      const h1 = this.element(card, 'div', t('文档主标题'), 'nf-preview-h1');
      const h2 = this.element(card, 'div', t('次级章节标题'), 'nf-preview-h2');
      const body = this.element(card, 'p', undefined, 'nf-preview-text');
      this.element(body, 'strong', t('粗体强调'));
      this.element(body, 'span', t('与正文，含 '));
      this.element(body, 'code', t('行内代码'), 'nf-preview-code');
      this.element(body, 'span', t('、'));
      this.element(body, 'span', t('内部链接'), 'nf-preview-accent');
      this.element(body, 'span', t('、'));
      this.element(body, 'mark', t('重点高亮'), 'nf-preview-mark');
      this.element(body, 'span', ' ');
      this.element(body, 'span', t('#纸感标签'), 'nf-preview-tag');
      this.element(body, 'span', ' ');
      this.element(body, 'kbd', 'Ctrl+P', 'nf-preview-kbd');
      this.element(body, 'span', t('。'));
      const taskRow = this.element(card, 'div', undefined, 'nf-preview-task');
      const checkBox = this.element(taskRow, 'span', '✓', 'nf-preview-checkbox');
      checkBox.setAttribute('aria-hidden', 'true');
      this.element(taskRow, 'span', t('已完成任务复选框样式'), 'nf-preview-task-text');
      const hr = this.element(card, 'div', undefined, 'nf-preview-hr');
      hr.setAttribute('aria-hidden', 'true');
      const blocks = this.element(card, 'div', undefined, 'nf-preview-blocks');
      const quote = this.element(blocks, 'div', undefined, 'nf-preview-quote');
      this.element(quote, 'div', t('提示 · Callout'), 'nf-preview-quote-title');
      this.element(quote, 'div', t('Callout 保留轻衬底，普通引用保持无底细竖线。'), 'nf-preview-quote-body');
      const codeBlock = this.element(blocks, 'pre', undefined, 'nf-preview-pre');
      this.element(codeBlock, 'code', 'const paper = "quiet";');
      const fallback = {
        light: { Background:'#f7f7f5', Surface:'#eeeeec', Border:'#dfdfdc', Text:'#2b2d2f', Muted:'#5e6266', Accent:'#455664', Heading1:'#26323a', Heading2:'#3f515e' },
        dark: { Background:'#1a1c1e', Surface:'#222529', Border:'#31363c', Text:'#dadde0', Muted:'#9299a0', Accent:'#93aec2', Heading1:'#e6edf3', Heading2:'#a6bfd1' }
      };
      const refresh = () => {
        const mode = this.previewMode === 'dark' ? 'dark' : 'light';
        const s = this.plugin.settings || {};
        const fb = fallback[mode];
        const pick = role => s[mode + role] || fb[role];
        setCss(card, {
          '--pv-bg': pick('Background'),
          '--pv-surface': pick('Surface'),
          '--pv-border': pick('Border'),
          '--pv-text': pick('Text'),
          '--pv-muted': pick('Muted'),
          '--pv-accent': pick('Accent'),
          '--pv-h1': pick('Heading1'),
          '--pv-h2': pick('Heading2'),
          '--pv-line': String(s.lineHeight ?? 1.6)
        });
        card.classList.toggle('is-dark', mode === 'dark');
        card.classList.toggle('pv-no-inline-code', s.proseInlineCode === false);
        card.classList.toggle('pv-no-links', s.proseLinks === false);
        card.classList.toggle('pv-no-meta', s.proseMeta === false);
        card.classList.toggle('pv-no-callout', s.proseCallout === false);
        card.classList.toggle('pv-no-codeblock', s.proseCodeBlock === false);
        card.classList.toggle('pv-no-checkbox', s.proseCheckbox === false);
        card.classList.toggle('pv-no-hr', s.proseHr === false);
        h1.classList.toggle('is-left', s.headingH1Center === false);
        h1.classList.toggle('no-rail', s.headingRail === false);
        h1.classList.toggle('no-label', s.headingLabel === false);
        h2.classList.toggle('no-rail', s.headingRail === false);
        h2.classList.toggle('no-label', s.headingLabel === false);
        const paletteId = mode === 'dark' ? model.darkPaletteId(s) : model.colorPaletteId(s);
        const deck = mode === 'dark' ? model.BUILTIN_DARK_PALETTES : model.BUILTIN_PALETTES;
        const found = deck.find(p => p.id === paletteId);
        const name = found ? t(found.name) : t(paletteId === 'default' ? '基础配色' : '自定义');
        const otherMode = mode === 'dark' ? 'light' : 'dark';
        const otherId = otherMode === 'dark' ? model.darkPaletteId(s) : model.colorPaletteId(s);
        const otherDeck = otherMode === 'dark' ? model.BUILTIN_DARK_PALETTES : model.BUILTIN_PALETTES;
        const otherFound = otherDeck.find(p => p.id === otherId);
        const otherName = otherFound ? t(otherFound.name) : t(otherId === 'default' ? '基础配色' : '自定义');
        label.textContent = t('预览 · {mode} · {name}', { mode: t(mode === 'dark' ? '深色' : '浅色'), name });
        descEl.textContent = found?.description ? t(found.description) : '';
        descEl.hidden = !descEl.textContent;
        pairEl.textContent = t(mode === 'dark' ? '浅色搭配：{name}' : '深色搭配：{name}', { name: otherName });
      };
      this.previewRefreshers.push(refresh);
      this.refreshers.set('preview', () => this.refreshPreviews());
      refresh();
    }

    renderColorPalettes(parent) {
      const section = this.element(parent, 'section', undefined, 'tp-palette-section');
      section.setAttribute('aria-label', t('纸感主题'));
      const head = this.element(section, 'div', undefined, 'tp-palette-head');
      const headInfo = this.element(head, 'div', undefined, 'tp-palette-head-info');
      this.element(headInfo, 'div', t('纸感主题'), 'tp-palette-title');
      const status = this.element(headInfo, 'span', '', 'tp-palette-status');
      status.setAttribute('aria-live', 'polite');
      const resetBtn = this.element(head, 'button', t('恢复默认'), 'tp-palette-reset');
      resetBtn.type = 'button';
      resetBtn.setAttribute('data-palette-reset', '');
      const grid = this.element(section, 'div', undefined, 'tp-palette-grid tp-signature-grid');
      const entries = [
        ...model.BUILTIN_PALETTES.map(palette => ({
          palette, mode: 'light', modeLabel: t('浅色'),
          getId: s => model.colorPaletteId(s), defaultId: model.defaultPalette,
          apply: () => this.plugin.applyColorPalette(palette.id),
          reset: () => this.plugin.resetColorPalette()
        })),
        ...(model.BUILTIN_DARK_PALETTES || []).map(palette => ({
          palette, mode: 'dark', modeLabel: t('深色'),
          getId: s => model.darkPaletteId(s), defaultId: model.defaultDarkPalette,
          apply: () => this.plugin.applyDarkPalette(palette.id),
          reset: () => this.plugin.resetDarkPalette()
        }))
      ];
      const cards = [];
      const viewToken = this.paletteViewToken;
      let revision = 0, saveState = '';
      const live = () => !this.plugin.stopped && section.isConnected && viewToken === this.paletteViewToken;
      const run = async (mode, action, switchTheme = true) => {
        if (!live()) return;
        this.previewMode = mode;
        this.colorMode = mode;
        this.updateMode();
        const current = ++revision;
        saveState = t(' · 正在保存…');
        const pending = action();
        if (switchTheme) this.plugin.switchColorScheme?.(mode);
        this.refreshAll();
        try {
          await pending;
          if (current === revision) saveState = '';
        } catch (error) {
          if (current === revision) saveState = t(' · 保存失败，请重试');
          if (live()) new Notice(t('Niflheim 配色保存失败：{message}', { message: error && error.message ? error.message : String(error) }));
        }
        if (live()) refresh();
      };
      for (const entry of entries) {
        const { palette, mode, modeLabel, apply } = entry;
        const prefix = mode === 'dark' ? 'dark' : 'light';
        const button = this.element(grid, 'button', undefined, 'tp-palette-card tp-signature-card');
        button.type = 'button';
        button.dataset.paletteId = palette.id;
        button.dataset.paletteMode = mode;
        const paletteName = t(palette.name);
        const descText = palette.description ? t('（{text}）', { text: t(palette.description) }) : '';
        button.setAttribute('aria-label', t('应用{heading}：{name}{desc}', { heading: t('纸感主题'), name: paletteName, desc: descText }));
        const topRow = this.element(button, 'div', undefined, 'tp-signature-top');
        const titleWrap = this.element(topRow, 'span', undefined, 'tp-signature-title-wrap');
        this.element(titleWrap, 'span', paletteName, 'tp-palette-name');
        this.element(titleWrap, 'span', modeLabel, 'tp-signature-badge');
        const check = this.element(topRow, 'span', '', 'tp-palette-check');
        check.setAttribute('aria-hidden', 'true');
        if (palette.description) this.element(button, 'div', t(palette.description), 'tp-signature-desc');
        const swatches = this.element(button, 'span', undefined, 'tp-palette-swatches');
        for (const suffix of ['Background', 'Surface', 'Text', 'Accent']) {
          const swatch = this.element(swatches, 'span', undefined, 'tp-palette-swatch');
          setCss(swatch, { '--tp-swatch-color': palette.settings[prefix + suffix] });
          swatch.setAttribute('aria-hidden', 'true');
        }
        button.addEventListener('click', () => { void run(mode, apply, true); });
        cards.push({ ...entry, button, check });
      }
      resetBtn.addEventListener('click', () => {
        const activeMode = this.colorMode === 'dark' ? 'dark' : 'light';
        const action = activeMode === 'dark' ? () => this.plugin.resetDarkPalette() : () => this.plugin.resetColorPalette();
        void run(activeMode, action, false);
      });
      const refresh = () => {
        const activeMode = this.colorMode === 'dark' ? 'dark' : 'light';
        for (const item of cards) {
          const id = item.getId(this.plugin.settings);
          const pressed = item.mode === activeMode && id === item.palette.id;
          item.button.setAttribute('aria-pressed', String(pressed));
          item.button.classList.toggle('is-mode-active', item.mode === activeMode);
          item.check.textContent = pressed ? '✓' : '';
        }
        const activeEntry = cards.find(c => c.mode === activeMode) || cards[0];
        const activeId = activeEntry ? activeEntry.getId(this.plugin.settings) : 'default';
        const isDefault = activeEntry ? activeId === activeEntry.defaultId : false;
        resetBtn.setAttribute('aria-pressed', String(isDefault));
        resetBtn.disabled = isDefault;
        resetBtn.textContent = activeMode === 'dark' ? t('恢复夜石') : t('恢复石墨白');
        const found = activeEntry && activeId === activeEntry.palette.id ? activeEntry.palette : null;
        status.textContent = (activeId === 'default' ? t('基础配色') : found ? t(found.name) : t('自定义')) + saveState;
      };
      this.clearPaletteSaveState = () => {
        if (!live()) return;
        ++revision;
        saveState = '';
        refresh();
      };
      this.refreshers.set('palettes', () => {
        refresh();
        this.refreshers.get('preview')?.();
        this.refreshers.get('heading-dots')?.();
      });
      refresh();
      this.renderColorPreview(parent);
    }

    showPage(id, remember = true) {
      if (!this.panels.has(id)) return;
      const scroller = this.scrollHost || this.containerEl;
      for (const kind of ['files', 'outline']) this.refreshers.get(`native:${kind}`)?.();
      this.refreshers.get('sidebar-panels')?.();
      if (remember && scroller) this.pageScroll.set(this.activePage, scroller.scrollTop);
      this.activePage = id;
      for (const [key, panel] of this.panels) panel.hidden = key !== id;
      for (const [key, button] of this.navButtons) {
        button.setAttribute('aria-pressed', String(key === id));
        button.classList.toggle('mod-cta', key === id);
      }
      if (scroller) scroller.scrollTop = this.pageScroll.get(id) || 0;
    }

    updateMode() {
      for (const [row, mode] of this.modeRows) row.hidden = mode !== this.colorMode;
      for (const [mode, btn] of this.schemeSwitchButtons || []) {
        const active = mode === this.colorMode;
        btn.setAttribute('aria-pressed', String(active));
        btn.classList.toggle('is-active', active);
      }
      this.refreshers.get('palettes')?.();
    }

    renderNativeTracking(parent, kind) {
      const label = t(kind === 'files' ? '自动定位当前文件' : '跟随当前章节');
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
        if (!row.settingEl.isConnected || this.plugin.stopped) { dispose(); return; }
        const next = this.plugin.getNativeTrackingTarget(kind);
        if (next?.button !== target?.button) {
          observer?.disconnect();
          observer = null;
          if (next) {
            observer = new row.settingEl.ownerDocument.defaultView.MutationObserver(refresh);
            observer.observe(next.button, {attributes: true, attributeFilter: ['class', 'aria-pressed', 'aria-label', 'disabled', 'aria-disabled']});
          }
        }
        target = next;
        refreshing = true;
        try {
          toggle.setValue(target ? target.view[target.field] : false);
          toggle.setDisabled(!target);
        } finally { refreshing = false; }
        const behavior = t(kind === 'files' ? '切换文档时在文件列表自动定位' : '移动光标时大纲跟随当前章节');
        row.setDesc(target
          ? behavior + (target.count > 1 ? t('（仅控制第 {index}/{count} 个视图）', { index: target.index, count: target.count }) : '')
          : t(kind === 'files' ? '需先启用并打开文件列表面板' : '需先启用并打开大纲面板'));
      };
      row.addToggle(component => {
        toggle = component;
        component.toggleEl.setAttribute('aria-label', label);
        component.onChange(next => {
          if (refreshing || disposed) return;
          if (!row.settingEl.isConnected || this.plugin.stopped) { dispose(); return; }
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
        .setName(t('侧栏页签显示'))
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
      const resetBtn = this.element(heading.controlEl, 'button', t('全部显示'));
      resetBtn.type = 'button';
      const cleanBtn = this.element(heading.controlEl, 'button', t('一键清理残留'), 'tp-sidebar-clean-btn');
      cleanBtn.type = 'button';
      cleanBtn.hidden = true;
      const viewToken = this.paletteViewToken;
      resetBtn.addEventListener('click', () => {
        if (resetBtn.disabled || this.plugin.stopped || !resetBtn.isConnected || viewToken !== this.paletteViewToken) return;
        resetBtn.disabled = true;
        void this.attempt(() => this.plugin.resetHiddenSidebarViews()).finally(() => {
          if (!disposed && !this.plugin.stopped && section.isConnected) refresh();
        });
      });
      cleanBtn.addEventListener('click', () => {
        if (cleanBtn.disabled || this.plugin.stopped || !cleanBtn.isConnected || viewToken !== this.paletteViewToken) return;
        cleanBtn.disabled = true;
        void this.attempt(async () => {
          const count = await (this.plugin.cleanStaleSidebarViews?.() ?? 0);
          if (count > 0 && !this.plugin.stopped) new Notice(t('已清理 {count} 项失效侧栏残留。', { count }));
        }).finally(() => {
          if (!disposed && !this.plugin.stopped && section.isConnected) refresh();
        });
      });
      const listHost = this.element(section, 'div', undefined, 'tp-sidebar-panels-list');
      const refresh = () => {
        if (disposed) return;
        if (!section.isConnected || this.plugin.stopped) { dispose(); return; }
        const inventory = this.plugin.getSidebarPanels() || { left: [], right: [], available: [], orphan: [] };
        const hiddenCount = Array.isArray(this.plugin.toolbarPrefs?.hiddenSidebarViews) ? this.plugin.toolbarPrefs.hiddenSidebarViews.length : 0;
        const staleCount = Array.isArray(inventory.orphan) ? inventory.orphan.length : 0;
        resetBtn.disabled = hiddenCount === 0;
        resetBtn.textContent = hiddenCount > 0 ? t('全部显示（已隐藏 {count}）', { count: hiddenCount }) : t('全部显示');
        cleanBtn.hidden = staleCount === 0;
        cleanBtn.disabled = staleCount === 0;
        cleanBtn.textContent = staleCount > 0 ? t('一键清理残留（{count}）', { count: staleCount }) : t('一键清理残留');
        listHost.replaceChildren();
        const buckets = [
          ['left', t('左侧栏'), inventory.left || []],
          ['right', t('右侧栏'), inventory.right || []]
        ];
        if (inventory.available?.length) buckets.push(['available', t('未在侧栏打开（开启即加入）'), inventory.available]);
        if (inventory.orphan?.length) buckets.push(['orphan', t('已卸载／未启用残留'), inventory.orphan]);
        const nonEmpty = buckets.filter(([, , items]) => items.length > 0);
        if (!nonEmpty.length) {
          this.element(listHost, 'p', t('未检测到侧栏面板，展开左右侧栏后自动同步。'), 'tp-sidebar-panels-empty');
          return;
        }
        for (const [side, label, items] of nonEmpty) {
          const bucket = this.element(listHost, 'div', undefined, 'tp-sidebar-panels-bucket');
          bucket.dataset.sidebarSide = side;
          this.element(bucket, 'div', label, 'tp-sidebar-panels-subhead');
          const grid = this.element(bucket, 'div', undefined, 'tp-sidebar-panels-grid');
          for (const item of items) {
            const isStale = side === 'orphan';
            const sourceTag = item.source === '第三方插件' ? t('插件') : t(item.source);
            const desc = isStale
              ? (item.hasLeaf
                ? (item.hidden
                  ? t(item.side === 'left' ? '未启用或已卸载 · 残留于左侧栏与隐藏列表' : '未启用或已卸载 · 残留于右侧栏与隐藏列表')
                  : t(item.side === 'left' ? '未启用或已卸载 · 残留于左侧栏' : '未启用或已卸载 · 残留于右侧栏'))
                : t('未启用或已卸载 · 仅残留隐藏记录'))
              : (item.unopened
                ? t(item.side === 'left' ? '{source} · 加入左侧栏' : '{source} · 加入右侧栏', { source: sourceTag })
                : sourceTag);
            const row = new Setting(grid)
              .setName(item.title)
              .setDesc(desc);
            row.settingEl.dataset.sidebarViewType = item.type;
            if (isStale) row.settingEl.classList.add('tp-sidebar-panel-stale');
            if (setIcon && item.icon && row.settingEl.firstElementChild) {
              const glyph = row.settingEl.ownerDocument.createElement('span');
              glyph.className = 'tp-sidebar-panel-icon';
              glyph.setAttribute('aria-hidden', 'true');
              setIcon(glyph, item.icon);
              row.settingEl.insertBefore(glyph, row.settingEl.firstElementChild);
            }
            if (isStale) {
              const removeBtn = this.button(row.controlEl, t('移除'), () => {
                if (removeBtn.disabled || disposed || this.plugin.stopped || !row.settingEl.isConnected) return;
                removeBtn.disabled = true;
                const action = typeof this.plugin.removeStaleSidebarView === 'function'
                  ? () => this.plugin.removeStaleSidebarView(item.type)
                  : () => this.plugin.setSidebarViewHidden(item.type, false);
                void this.attempt(action).finally(() => {
                  if (!disposed && !this.plugin.stopped && section.isConnected) refresh();
                });
              }, 'tp-sidebar-remove-btn');
              removeBtn.setAttribute('aria-label', t('移除失效侧栏残留：{title}（{type}）', { title: item.title, type: item.type }));
              continue;
            }
            let initializing = true;
            row.addToggle(component => {
              component.toggleEl.setAttribute('aria-label', t('显示侧栏页签：{title}（{type}）', { title: item.title, type: item.type }));
              component.setValue(item.unopened ? false : !item.hidden);
              component.onChange(next => {
                if (initializing || disposed || this.plugin.stopped || !row.settingEl.isConnected) return;
                const action = item.unopened
                  ? () => (next ? this.plugin.openSidebarView?.(item.type, item.side) : Promise.resolve())
                  : () => this.plugin.setSidebarViewHidden(item.type, !next);
                void this.attempt(action).finally(() => {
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
      this.hostEl?.classList.remove('tp-settings-host');
      this.hostEl = null;
      this.focusVisibilityCleanup?.();
      this.focusVisibilityCleanup = null;
      for (const dispose of this.nativeTrackingCleanups) dispose();
    }

    renderFieldSet(parent, fields, key, advancedLabel = t('高级设置')) {
      for (const field of fields.filter(item => !item.advanced)) this.renderField(parent, field);
      const advanced = fields.filter(item => item.advanced);
      if (advanced.length) {
        const details = this.details(parent, advancedLabel, `${key}-advanced`);
        for (const field of advanced) this.renderField(details, field);
      }
    }

    renderField(parent, field) {
      const fieldLabel = t(field.label);
      const fieldDesc = field.description ? t(field.description) : '';
      const row = new Setting(parent).setName(fieldLabel).setDesc(fieldDesc);
      row.settingEl.dataset.settingKey = field.key;
      row.settingEl.classList.add('tp-settings-field');
      if (field.mode) this.modeRows.push([row.settingEl, field.mode]);
      const nullable = field.defaultValue === null;
      const value = () => this.plugin.settings[field.key];
      const effective = () => this.plugin.effectiveValue(field);
      const viewToken = this.paletteViewToken;
      let refresh;
      const commit = async next => {
        if (this.plugin.stopped || !row.settingEl.isConnected || viewToken !== this.paletteViewToken) return;
        this.plugin.settings[field.key] = next;
        // saveSettings applies immediately, then serializes persistence.
        const pending = this.plugin.saveSettings();
        refresh();
        this.refreshers.get('palettes')?.();
        this.refreshers.get('rhythms')?.();
        await pending;
      };
      if (field.type === 'boolean') {
        let toggle;
        let refreshing = false;
        row.addToggle(component => {
          toggle = component;
          component.toggleEl.setAttribute('aria-label', fieldLabel);
          component.onChange(next => { if (!refreshing) void this.attempt(() => commit(next)); });
        });
        refresh = () => {
          refreshing = true;
          try { toggle.setValue(Boolean(value() ?? field.defaultValue)); }
          finally { refreshing = false; }
        };
        this.refreshers.set(field.key, refresh);
        refresh();
        return row;
      }
      const controls = this.element(row.controlEl, 'div', undefined, 'tp-settings-controls');
      const error = this.element(row.descEl, 'span', undefined, 'tp-settings-error');
      error.id = `tp-settings-error-${++nextId}`;
      error.setAttribute('aria-live', 'polite');
      const setError = (input, message) => {
        input.setAttribute('aria-invalid', String(Boolean(message)));
        input.setCustomValidity(message);
        error.textContent = message;
      };
      const accessible = (input, suffix) => {
        input.setAttribute('aria-label', `${fieldLabel}${suffix || ''}`);
        input.setAttribute('aria-describedby', error.id);
      };
      let resetBtn;
      const syncResetState = () => {
        if (!resetBtn) return;
        const isDefault = nullable ? value() == null : value() === field.defaultValue;
        resetBtn.classList.toggle('is-default', isDefault);
      };
      if (field.type === 'number') {
        controls.classList.add('tp-settings-controls-number');
        const slider = this.element(controls, 'input', undefined, 'tp-settings-slider');
        slider.type = 'range';
        const input = this.element(controls, 'input', undefined, 'tp-settings-number');
        input.type = 'number';
        for (const control of [slider, input]) {
          if (Number.isFinite(field.min)) control.min = String(field.min);
          if (Number.isFinite(field.max)) control.max = String(field.max);
          control.step = String(field.step || 'any');
          accessible(control, t(control === slider ? '滑块' : '精确数值'));
        }
        input.step = 'any';
        this.element(controls, 'span', field.unit ? t(field.unit) : '', 'tp-settings-unit');
        const submit = () => {
          setError(input, '');
          const text = input.value.trim();
          if (input.validity.badInput) {
            setError(input, t('请输入有效数字。'));
            return;
          }
          if (!text && nullable) { void this.attempt(() => commit(null)); return; }
          const next = Number(text);
          if (!text || !Number.isFinite(next) || !input.checkValidity()) {
            setError(input, t('请输入范围 {min}–{max} 内的有效数字。', { min: field.min ?? t('不限'), max: field.max ?? t('不限') }));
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
          input.placeholder = actual == null ? t('默认') : String(actual);
          slider.value = String(Number.isFinite(Number(actual)) ? Number(actual) : (field.suggested ?? field.min ?? 0));
          setError(input, '');
          syncResetState();
        };
      } else if (field.type === 'color') {
        const picker = this.element(controls, 'input', undefined, 'tp-settings-color');
        picker.type = 'color';
        const input = this.element(controls, 'input', undefined, 'tp-settings-hex');
        input.type = 'text';
        input.spellcheck = false;
        input.autocomplete = 'off';
        accessible(picker, t('颜色选择器'));
        accessible(input, t('HEX 色值'));
        const validate = () => {
          const text = input.value.trim();
          const valid = (!text && nullable) || Boolean(hex(text));
          setError(input, valid ? '' : t('请输入 #RRGGBB 或 #RGB 格式的颜色。'));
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
          syncResetState();
        };
      } else return;
      resetBtn = this.button(controls, '↺', async () => {
        const pending = this.plugin.resetSetting(field.key);
        refresh();
        this.refreshers.get('palettes')?.();
        this.refreshers.get('rhythms')?.();
        await pending;
      }, 'tp-reset-btn');
      resetBtn.setAttribute('aria-label', t('恢复{label}默认值', { label: fieldLabel }));
      this.refreshers.set(field.key, refresh);
      refresh();
      return row;
    }

    refreshAll() {
      for (const refresh of this.refreshers.values()) refresh();
      if (this.refreshPresets) this.refreshPresets();
    }

    renderSharedProfile(parent) {
      const plugin = this.plugin;
      if (!plugin.sharedProfile) return;
      const viewToken = this.paletteViewToken;
      const section = this.element(parent, 'section', undefined, 'tp-settings-group');
      section.dataset.settingsGroup = 'shared-profile';
      new Setting(section)
        .setName(t('跨设备同步'))
        .setHeading();
      const row = new Setting(section).setName(t('同步文件（profile.json）'))
        .setDesc(t('通过自有 Git 或同步盘同步配色、方案与侧栏显隐'));
      const confirm = this.element(section,'div',undefined,'nf-profile-confirm');
      confirm.hidden = true;
      const message = this.element(confirm,'span','');
      message.setAttribute('role','status');
      let selection;
      const show = (write,origin) => {
        selection = {write,origin};
        message.textContent = t(write
          ? '将当前设置写入同步文件？已有的同步文件会被替换。'
          : '应用同步文件？本地外观、个人方案和工具栏偏好会被替换。');
        confirm.hidden = false;
        accept.focus();
      };
      const dismiss = () => {
        confirm.hidden = true;
        selection?.origin?.focus();
        selection = undefined;
      };
      const save = this.button(row.controlEl,t('写入同步文件'),()=>show(true,save));
      const use = this.button(row.controlEl,t('应用同步文件'),()=>show(false,use));
      const accept = this.button(confirm,t('确认'),async()=>{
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
            if (viewToken===this.paletteViewToken && section.isConnected) this.refreshAll();
          }
          new Notice(t(write?'已写入 profile.json，等待你的同步工具传递。':'已应用同步外观。'));
        } finally {
          save.disabled = use.disabled = cancel.disabled = false;
          if (viewToken===this.paletteViewToken && section.isConnected) dismiss();
        }
      },'mod-cta');
      const cancel = this.button(confirm,t('取消'),dismiss);
    }

    renderPresets(parent) {
      const viewToken = this.paletteViewToken;
      const section = this.element(parent, 'section', undefined, 'tp-settings-group');
      section.dataset.settingsGroup = 'presets';
      new Setting(section)
        .setName(t('个人方案'))
        .setHeading();
      const save = new Setting(section).setName(t('保存当前设置'));
      const name = this.element(save.controlEl, 'input', undefined, 'tp-settings-preset-name');
      name.type = 'text';
      name.placeholder = t('输入方案名称');
      name.setAttribute('aria-label', t('新方案名称'));
      const saveBtn = this.button(save.controlEl, t('保存方案'), async () => {
        const submittedName = name.value;
        const savedId = await this.plugin.savePreset(submittedName.trim());
        if (this.plugin.stopped || viewToken !== this.paletteViewToken || !section.isConnected) return;
        this.refreshPresets(savedId);
        if (name.value === submittedName) name.value = '';
        new Notice(t('个人方案已保存。'));
      });
      name.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
          event.preventDefault();
          saveBtn.click();
        }
      });
      const choose = new Setting(section).setName(t('已有方案'));
      const select = this.element(choose.controlEl, 'select', undefined, 'tp-settings-preset-select');
      select.setAttribute('aria-label', t('已保存的个人方案'));
      const cardGrid = this.element(section, 'div', undefined, 'tp-preset-cards');
      const actionBar = this.element(section, 'div', undefined, 'tp-preset-actions');
      const apply = this.button(actionBar, t('应用方案'), async () => {
        if (!select.value) return;
        const pending = this.plugin.applyPreset(select.value);
        this.refreshAll();
        await pending;
        new Notice(t('个人方案已应用。'));
      });
      const updateBtn = typeof this.plugin.updatePreset === 'function'
        ? this.button(actionBar, t('覆盖更新'), async () => {
          if (!select.value) return;
          await this.plugin.updatePreset(select.value);
          if (this.plugin.stopped || viewToken !== this.paletteViewToken || !section.isConnected) return;
          this.refreshPresets(select.value);
          new Notice(t('已用当前设置更新所选方案。'));
        })
        : null;
      const renameBar = this.element(section, 'div', undefined, 'tp-settings-confirm tp-preset-rename');
      renameBar.hidden = true;
      const renameInput = this.element(renameBar, 'input', undefined, 'tp-settings-preset-name');
      renameInput.type = 'text';
      renameInput.placeholder = t('输入新的方案名称');
      renameInput.setAttribute('aria-label', t('重命名方案'));
      const renameTrigger = typeof this.plugin.renamePreset === 'function'
        ? this.button(actionBar, t('重命名…'), () => {
          const preset = this.plugin.presets.find(item => item.id === select.value);
          if (!preset) return;
          confirmation.hidden = true;
          deletingId = null;
          renameInput.value = preset.name;
          renameBar.hidden = !renameBar.hidden;
          if (!renameBar.hidden) { renameInput.focus(); renameInput.select?.(); }
        })
        : null;
      const confirmRenameBtn = this.button(renameBar, t('确认重命名'), async () => {
        const targetId = select.value;
        if (!targetId) return;
        await this.plugin.renamePreset(targetId, renameInput.value);
        if (this.plugin.stopped || viewToken !== this.paletteViewToken || !section.isConnected) return;
        renameBar.hidden = true;
        this.refreshPresets(targetId);
        new Notice(t('个人方案已重命名。'));
      }, 'mod-cta');
      const cancelRenameBtn = this.button(renameBar, t('取消'), () => {
        renameBar.hidden = true;
        renameTrigger?.focus();
      });
      renameInput.addEventListener('keydown', event => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === 'Enter') { event.preventDefault(); confirmRenameBtn.click(); }
        else if (event.key === 'Escape') { event.preventDefault(); cancelRenameBtn.click(); }
      });

      const confirmation = this.element(section, 'div', undefined, 'tp-settings-confirm');
      confirmation.hidden = true;
      const question = this.element(confirmation, 'span');
      let deletingId = null;
      const remove = this.button(actionBar, t('删除方案…'), () => {
        const preset = this.plugin.presets.find(item => item.id === select.value);
        if (!preset) return;
        renameBar.hidden = true;
        deletingId = preset.id;
        question.textContent = t('确定永久删除“{name}”？当前已应用的设置不受影响。', { name: preset.name });
        confirmation.hidden = false;
        confirmation.querySelector('button').focus();
      });
      this.button(confirmation, t('确认删除'), async focused => {
        if (!deletingId) return;
        const page = this.activePage;
        await this.plugin.deletePreset(deletingId);
        if (this.plugin.stopped || viewToken !== this.paletteViewToken || !section.isConnected) return;
        const active = confirmation.ownerDocument.activeElement;
        const returnFocus = this.activePage === page && !confirmation.hidden && (confirmation.contains(active) || (active === confirmation.ownerDocument.body && confirmation.contains(focused)));
        deletingId = null;
        confirmation.hidden = true;
        this.refreshPresets();
        if (returnFocus) (select.disabled ? name : select).focus();
        if (this.activePage === page) new Notice(t('个人方案已删除。'));
      });
      this.button(confirmation, t('取消'), () => {
        deletingId = null;
        confirmation.hidden = true;
        remove.focus();
      });

      const syncSelectedPreset = id => {
        select.value = id;
        confirmation.hidden = true;
        renameBar.hidden = true;
        deletingId = null;
        for (const card of cardGrid.querySelectorAll('.tp-preset-card')) {
          card.classList.toggle('is-selected', card.dataset.presetId === select.value);
        }
      };
      select.addEventListener('change', () => syncSelectedPreset(select.value));

      if (typeof this.plugin.exportPresets === 'function' && typeof this.plugin.importPresets === 'function') {
        const io = this.details(section, t('导入／导出方案（JSON）'), 'presets-io');
        const ioBox = this.element(io, 'div', undefined, 'tp-preset-io');
        const ioText = this.element(ioBox, 'textarea', undefined, 'tp-preset-io-text');
        ioText.rows = 4;
        ioText.placeholder = t('粘贴导出的方案 JSON，或点击下方按钮生成当前全部方案。');
        ioText.setAttribute('aria-label', t('方案 JSON 内容'));
        const ioActions = this.element(ioBox, 'div', undefined, 'tp-preset-io-actions');
        this.button(ioActions, t('导出全部方案'), async () => {
          const json = this.plugin.exportPresets();
          ioText.value = json;
          const clip = ioText.ownerDocument.defaultView?.navigator?.clipboard;
          if (clip?.writeText) {
            try { await clip.writeText(json); new Notice(t('已导出并复制方案 JSON。')); return; }
            catch { /* Clipboard may be unavailable; textarea still holds JSON. */ }
          }
          new Notice(t('已生成方案 JSON，请全选复制。'));
        });
        this.button(ioActions, t('导入方案'), async () => {
          const added = await this.plugin.importPresets(ioText.value);
          if (this.plugin.stopped || viewToken !== this.paletteViewToken || !section.isConnected) return;
          ioText.value = '';
          this.refreshPresets();
          new Notice(t('已导入 {count} 套个人方案。', { count: added }));
        }, 'mod-cta');
      }

      const swatchFallback = {
        lightBackground: '#f7f7f5', lightSurface: '#eeeeec', lightText: '#2b2d2f', lightAccent: '#455664',
        darkBackground: '#1a1c1e', darkSurface: '#222529', darkText: '#dadde0', darkAccent: '#93aec2'
      };
      this.refreshPresets = preferred => {
        const previous = preferred || select.value;
        select.replaceChildren();
        cardGrid.replaceChildren();
        const presets = this.plugin.presets || [];
        if (!presets.length) {
          const empty = this.element(select, 'option', t('暂无个人方案'));
          empty.value = '';
        } else {
          for (const preset of presets) {
            const option = this.element(select, 'option', preset.name);
            option.value = preset.id;
          }
        }
        if (presets.some(preset => preset.id === previous)) select.value = previous;
        select.disabled = !presets.length;
        apply.disabled = !presets.length;
        if (updateBtn) updateBtn.disabled = !presets.length;
        if (renameTrigger) renameTrigger.disabled = !presets.length;
        remove.disabled = !presets.length;
        confirmation.hidden = true;
        renameBar.hidden = true;
        deletingId = null;
        cardGrid.hidden = !presets.length;
        for (const preset of presets) {
          const card = this.element(cardGrid, 'button', undefined, 'tp-preset-card');
          card.type = 'button';
          card.dataset.presetId = preset.id;
          card.classList.toggle('is-selected', preset.id === select.value);
          this.element(card, 'span', preset.name, 'tp-preset-card-name');
          const swatches = this.element(card, 'span', undefined, 'tp-preset-card-swatches');
          for (const key of ['lightBackground', 'lightAccent', 'darkBackground', 'darkAccent']) {
            const sw = this.element(swatches, 'span', undefined, 'tp-palette-swatch');
            setCss(sw, { '--tp-swatch-color': preset.settings?.[key] || swatchFallback[key] });
            sw.setAttribute('aria-hidden', 'true');
          }
          card.addEventListener('click', () => syncSelectedPreset(preset.id));
        }
      };
      this.refreshPresets();
    }
  };
}
module.exports = createPersonalSettings;
