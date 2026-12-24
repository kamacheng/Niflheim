# Niflheim

[简体中文](README.zh-CN.md)

A quiet, self-contained appearance and workspace plugin for desktop Obsidian.

- **Paper-toned palettes** — 8 light and 4 dark built-in themes with live preview and per-color overrides, no external theme required.
- **Compact chrome** — unified header and tab bar, frameless window insets, and single-row sidebar headers with edge fades.
- **Sidebar tab visibility** — hide or restore built-in and third-party sidebar tabs non-destructively.
- **Focus mode** — top-edge controls (`F6` / `Esc`), paragraph dimming, typewriter centering, and reversible outline toggle.
- **Daily tools** — per-vault recent notes, a command launcher with pinned items, and click-to-edit embedded images.

Follows Obsidian's interface language (English / Simplified Chinese) automatically and restores the original layout when disabled.

## Installation

Requires desktop **Obsidian 1.8.7+**. Works best with Obsidian's **Default** theme (Light or Dark).

Open **Settings → Community plugins → Browse**, search for **Niflheim**, install, and enable it. To install manually, place `main.js`, `manifest.json`, and `styles.css` from a release into `<Vault>/.obsidian/plugins/niflheim/`.

## Usage

- Configure palettes, typography, sidebar tabs, and personal presets under **Settings → Niflheim**.
- Use the command palette for focus mode, the function launcher, and recent documents.
- Save up to 30 presets locally, or write `profile.json` under **Presets & sync** to share settings through your own sync tool.

## Storage

Offline only — zero network requests, no remote fonts, and never modifies notes.

- **Settings**: `data.json` in the plugin folder; optional `profile.json` written only on request.
- **Recent documents (outside vault)**: stored per vault by hashed path in `%LOCALAPPDATA%\Niflheim\history\` (Windows), `~/Library/Application Support/Niflheim/history/` (macOS), or `$XDG_STATE_HOME/Niflheim/history/` (Linux) so device-local history stays out of vault sync.

## License

[MIT](LICENSE)
