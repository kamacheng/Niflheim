# Niflheim

[简体中文](README.zh-CN.md)

A quiet, self-contained appearance and workspace plugin for desktop Obsidian.

- **Curated light & dark themes** — tuned Graphite white (light) and Night slate (dark) paper palettes (WCAG AAA accent/text contrast) with direct light/dark switching, live preview, and per-color overrides, no external theme required.
- **Compact chrome** — unified header and tab bar, frameless window insets, single-row sidebar headers with overflow actions, and smooth edge fades.
- **Sidebar tab visibility** — hide or restore built-in and third-party sidebar tabs non-destructively.
- **Focus mode** — top-edge controls (`F6` toggle / `Esc` exit), paragraph dimming, typewriter centering, optional title and word count, and reversible outline toggle.
- **Daily tools** — per-vault recent notes (with filter, context menu, and single-item removal), a command launcher with pinned items, and click-to-edit embedded images.

Follows Obsidian's interface language (English / Simplified Chinese) automatically and restores the original layout when disabled.

## Installation

Requires desktop **Obsidian 1.8.7+**. Works best with Obsidian's **Default** theme (Light or Dark).

Open **Settings → Community plugins → Browse**, search for **Niflheim**, install, and enable it. To install manually, place `main.js`, `manifest.json`, and `styles.css` from a release into `<Vault>/.obsidian/plugins/niflheim/`.

## Usage

- Configure palettes, typography, sidebar tabs, and personal presets under **Settings → Niflheim**.
- Use the command palette to toggle light/dark mode, toggle focus mode, open the launcher, or jump to recent documents — or right-click the header Settings button for quick actions.
- Save up to 30 presets locally (with overwrite, rename, and JSON import/export), or write `profile.json` under **Presets & sync** to share settings through your own sync tool.

## Storage

Offline only — zero network requests, no remote fonts, no direct filesystem access, and never modifies notes.

- **Settings**: `data.json` in the plugin folder; optional `profile.json` written via Obsidian's vault API only on request.
- **Recent documents**: stored per vault via Obsidian's device-local storage (`app.saveLocalStorage`) so device-local history stays out of vault sync.

## License

[MIT](LICENSE)
