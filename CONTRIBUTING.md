# Contributing to Skyline

Thank you for helping improve Skyline! This guide covers local setup, code standards, testing, and Obsidian Community Plugin compliance.

## Prerequisites

- **Node.js** 20+ and **npm**
- **Obsidian** 1.5.0+ (for manual UI testing on desktop or mobile)

## Setup

```bash
git clone <your-fork-url>
cd obsidian-skyline
npm install
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start esbuild in watch mode with inline sourcemaps (`main.js`). |
| `npm run build` | Run strict TypeScript type-checking and produce a minified `main.js`. |
| `npm test` | Run the Vitest unit test suite once. |
| `npm run test:watch` | Run Vitest in interactive watch mode. |
| `npm run lint` | Run `tsc -noEmit` strict type checks. |

## Coding & Obsidian Review Guidelines

To keep Skyline ready for the official Obsidian Community Plugin directory at all times, please follow these rules:

1. **Cross-platform / Mobile compatibility**: Never import `fs`, `path`, `os`, `child_process`, or `electron`. Always use Obsidian's `Vault`, `FileManager`, `MetadataCache`, and `normalizePath` APIs.
2. **Preserve internal links**: Always move or rename notes and folders with `app.fileManager.renameFile(...)` rather than `app.vault.rename(...)`, and mutate YAML with `app.fileManager.processFrontMatter(...)`.
3. **Scoped, theme-aware styles**: Prefix every CSS class in `styles.css` with `.skyline-`, avoid `!important`, and use Obsidian CSS variables (`--background-primary`, `--text-normal`, `--interactive-accent`, etc.) so both light and dark themes work automatically.
4. **UI copy**: Use **sentence case** for all headings, labels, commands, and setting names (per the [Obsidian style guide](https://help.obsidian.md/Developers/Plugin+guidelines#UI+text)), and use `new Setting(el).setHeading()` rather than raw `<h1>`/`<h2>` elements in settings and modals.
5. **Unit tests**: Add tests in `tests/` for any new parsing, sorting, or tree-building behavior.

## Submitting Changes

1. Create a focused branch (`feat/...` or `fix/...`).
2. Ensure `npm test` and `npm run build` pass cleanly with zero warnings or errors.
3. Open a pull request describing the user-facing change and how you tested it.
