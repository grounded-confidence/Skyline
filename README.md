<p align="center">
  <img src="assets/skyline-logo.png" alt="Skyline logo" width="240">
</p>

# Skyline

A minimal, portable swimlane board for **ideas, projects, and todo lists** in [Obsidian](https://obsidian.md).

Skyline brings every project and list onto a single page: **columns** are global workflow stages, **rows** are project or list folders, **nested subfolders** become collapsible group trees inside each cell, and **every card is a plain Markdown note**.

---

## Why Skyline?

Existing tools in Obsidian split project tracking in two:

- **Kanban plugins** give drag-and-drop columns, but isolate each project on a separate board with no single overview.
- **Query views** (Dataview / Bases) give cross-project overviews, but lack tactile board interaction and quick capture.

Skyline combines both while keeping your vault 100% plain Markdown—no proprietary board syntax, databases, or lock-in.

---

## Core Concepts

| Concept | How it is stored |
|---|---|
| **Project (row)** | A top-level folder directly under your configured **Root folder** (default `Skyline/`). An optional Project note stores its outcome and active or archived state. |
| **Idea (card)** | A Markdown note in a Project, group, or directly in the root. Its `status` selects a workflow column. Plain notes without frontmatter are supported. |
| **Task** | A Markdown note in the reserved **Tasks folder** (default `Skyline/Tasks/`). A Task can link to an Idea with `idea_id`. |
| **TimeBox** | A Markdown note in the reserved **Timeboxes folder** (default `Skyline/Timeboxes/`). Supports Idea Focus, Project Hours (Include/Exclude), and open Play blocks with per-block IANA timezones. |
| **Group** | Any nested subfolder inside a Project folder (for example, `Content/YouTube/Shorts`). Shared across stages and rendered as a collapsible tree inside each cell. |
| **Idea status (column)** | Frontmatter `status` property (`Inbox`, `Draft`, `Organised`, `Archive` by default). Individual Projects can be restricted to a subset in settings. Task statuses are separate: `todo`, `in-progress`, and `done`. |
| **Unassigned** | Idea notes located directly inside the root folder, outside any Project folder. |
| **Complete column** | One Idea column marked complete (`Archive` by default). Moving an Idea there automatically stamps `completed: YYYY-MM-DD`. |

### Example Vault Structure

```text
Skyline/                        # Root folder (configurable)
  Tasks/                        # Reserved Task folder
    book-venue.md               # Task linked to an Idea
  Content/                      # Project row
    Content.md                  # Optional Project note
    YouTube/                    # Idea group
      Shorts/                   # Nested Idea group
        short-idea.md           # Idea (e.g. status: Organised)
      long-form.md              # Idea (e.g. status: Draft)
    Blog/                       # Idea group
      post-idea.md              # Idea (e.g. status: Inbox)
    loose-idea.md               # Ungrouped Idea in Content
  quick-thought.md              # Unassigned Idea
```

### Frontmatter Format

Project and group membership normally come from the note's path. A valid `project_id` explicitly records the parent Project and takes precedence over the folder, while `idea_id` links a Task to an Idea:

```yaml
---
type: idea
id: idea_short_01
project_id: proj_content_01
status: Organised
priority: medium        # high | medium | low (optional)
start: 2026-12-10       # optional YYYY-MM-DD
due: 2026-12-20         # optional YYYY-MM-DD
tags: [writing, v1]     # optional
estimate: 3h            # optional free-text estimate
completed:              # set automatically when moved to the complete column
---

Standard Markdown note body and checklists:
- [x] Outline key points
- [ ] Write first draft
```

### Migrating an Existing Vault

You do not need to rewrite every note. Move Project folders below `Skyline/`, actionable notes into `Skyline/Tasks/`, and unassigned Ideas directly into `Skyline/`. Existing plain Markdown notes then appear automatically.

The complete guide is bundled into the installed plugin and works offline. Open **Settings → Skyline → Vault structure and migration guide**, or run `Skyline: Open vault structure and migration guide`. Use **Copy migration-agent prompt** in the guide to copy maintained instructions for an agent with access to your vault.

The same source is available in the repository as the [Vault structure and migration guide](docs/VAULT_STRUCTURE.md). It covers path rules, Project, Idea, Task, and TimeBox frontmatter, Priorities pinning, recurring events, timezones, relationships, link safety, and post-migration checks.

---

## Features

- **Single-page swimlane board**: View all projects, lists, and workflow stages together.
- **Comprehensive card properties**: Displays explicit priority pills (`High`, `Medium`, `Low`), `start` and `due` dates (with overdue/today highlights), effort `estimate`, checklist progress (`done/total`), `completed` date, frontmatter + inline `#tags`, and any custom Obsidian properties you add to a note.
- **Colour coding**: Add an optional `colour` (`red`, `orange`, `yellow`, `green`, `blue`, `purple`) to Projects, Ideas, Tasks, Events, and TimeBoxes. Set it from their forms or right-click Idea, Task, and Project menus. The `color` spelling is accepted as an alias when reading notes.
- **Note content toggle (`Content: Off / On`)**: Switch the entire board between compact **title + properties** cards and rich **rendered Markdown note bodies** directly from the toolbar (or peek at an individual card's content anytime). Checklist boxes are visible and can be toggled directly on cards, updating the original note and progress count.
- **Collapsible nested group trees**: Subfolders appear automatically inside cells when they hold cards in that stage, complete with subtree counts and remembered collapse states.
- **Per-project workflow subsets**: Restrict a Project such as Journal to `Organised`, or another Project to `Draft` and `Organised`. Disabled cells cannot receive cards, and existing cards in disabled stages remain recoverable under **Needs attention**.
- **Easy visibility controls**: Right-click a column header or Project row to hide it immediately, or use eye buttons in settings to hide and restore items. Visibility applies to both views; hiding a Project also hides its linked Tasks, and no notes or frontmatter are changed.
- **Desktop drag-and-drop & mobile tap-to-move**:
  - Drag cards across stages (updates frontmatter `status` while preserving folder group), onto a group header (moves file into that group), or across project rows.
  - On touch screens—or via the `⋯` menu / right-click on desktop—move cards between stages, projects, or nested groups in two taps.
- **Collision safety & one-click Undo**: Skyline never overwrites existing notes when moving files across folders and shows an **Undo** toast after moves.
- **Quick add & inline capture**:
  - **Quick add modal** (`Skyline: Quick add item`) to capture into any project, nested group, stage, priority, and due date.
  - **Inline `+ Add item`** directly inside any board cell or group branch.
- **Focus view & mobile project list**:
  - Zoom into any single project row for a distraction-free board.
  - On mobile, Skyline opens to a clean **Projects** overview that leads straight into Focus view, with a one-tap toggle for the full swimlane board.
- **"Needs attention" safety net**: If you rename or remove a workflow column, existing notes with the old status are never hidden—they appear clearly in a temporary **Needs attention** column so you can reassign them.
- **Built-in offline migration guide**: Open the complete vault structure reference from settings or the Command Palette, then copy its agent-ready migration prompt.
- **Calendar / TimeBox view (Day, Week, Month & Year)**: Schedule single-day or multiday general Events, Idea Focus sessions, recurring Project Hours (`Include` / `Exclude` / `Neither` per project), and open Play blocks stored as plain Markdown notes in `Skyline/Timeboxes/`. Use hourly Day and Week grids, a six-week Month schedule, or a 12-month Year overview with event markers and direct day/month navigation. Time-boxes in another timezone convert automatically to your default view timezone, live Project Hours and active Idea Focus filter Priorities and Ideas (with toolbar overrides), and the Play Picker helps you choose an eligible Idea for free time.
- **Material-inspired Themes & Custom Colours**: Choose between Obsidian Auto, 2 curated Light themes (**Cloud Light**, **Warm Sand**), and 2 curated Dark themes (**Slate Dark**, **Forest Dark**), override any theme colour with custom hex pickers, and assign preset or custom hex colours to Projects, Ideas, Tasks, and Calendar events.
- **Fast & mobile-ready**: Powered strictly by Obsidian's `MetadataCache` (zero disk reads when rendering the board) with no Node/Electron dependencies (`isDesktopOnly: false`).

---

## Usage & Commands

Open the board from the **left ribbon Skyline icon** (`Open Skyline board`) or via the Command Palette (`Ctrl/Cmd + P`):

- `Skyline: Open board` — Open or focus the Skyline board tab.
- `Skyline: Quick add item` — Capture a new note into any project, group, and stage (with optional dates, tags, estimate, and Markdown body).
- `Skyline: New project or list` — Create a new top-level folder under your Skyline root folder.
- `Skyline: Open vault structure and migration guide` — Read the bundled offline guide and copy the migration-agent prompt.
- `Skyline: Toggle note content on cards` — Switch between showing rendered Markdown note content or just title and properties.

### Card Ordering

Cards inside each cell or group are automatically ordered by:
1. **Priority** (`high` → `medium` → `low` → none)
2. **Due date** (earliest first; dated items appear before undated items)
3. **Title** (alphabetical, numeric-aware)

---

## Settings

Under **Settings → Skyline**:

- **Root folder**: Folder containing your Project folders and Tasks folder (default `Skyline`; leave empty to use the vault root). Notes outside a non-empty root are not included.
- **Tasks folder**: Reserved subfolder inside the root that stores Task notes and is never shown as a Project row (default `Tasks`).
- **Default priority**: Default priority pre-selected in Quick add and inline capture.
- **Workflow columns**: Add, rename, reorder, or remove global Idea stages, mark which stage stamps `completed` dates, and use the eye button to hide or restore a column in both views. At least one column stays visible.
- **Project visibility & workflow columns**: Use each Project's eye button to hide or restore it in both views, including its linked Tasks. Toggle the global columns it uses separately. **Unassigned files** has its own settings row and can be restricted to a subset such as `Inbox` and `Draft`. Every Project and the Unassigned row keeps at least one column; enabling all columns removes its override. Renaming or deleting a global column also updates these overrides.

---

## Installation & Local Testing

### Manual Installation (for testing or development)

1. Clone this repository and install dependencies:
   ```bash
   npm install
   npm run build
   ```
2. Copy `main.js`, `manifest.json`, and `styles.css` into your vault's plugin directory:
   ```text
   <YourVault>/.obsidian/plugins/skyline/
   ```
3. Reload Obsidian, open **Settings → Community plugins**, and enable **Skyline**.

### Development Watch Mode

Clone or symlink this repo directly into `<YourVault>/.obsidian/plugins/skyline/` and run:

```bash
npm run dev
```

Run the automated test suite anytime with:

```bash
npm test
```

---

## Documentation

- [Vault Structure & Migration Guide](docs/VAULT_STRUCTURE.md)
- [Architecture & Developer Guide](docs/ARCHITECTURE.md)
- [Contributing Guide](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)
- [Original Product Spec](idea.md)

---

## Roadmap

- [x] **v0.1 (V1 Foundation)**: Swimlane board, nested collapsible group trees, Quick add & inline add, drag-and-drop + mobile tap-to-move, Focus view, collision-safe moves with Undo, customizable columns.
- [ ] **Post-v1**: Sortable/filterable Table view, Calendar (`start` → `due`) range view, optional auto-archive after *N* days, manual card ordering.
- [ ] **v2**: Recurring items.

---

## Brand assets

- Logo: [`assets/skyline-logo.png`](assets/skyline-logo.png)
- In-app icon: [`assets/skyline-icon.svg`](assets/skyline-icon.svg)
- Favicon set: [`assets/favicon/`](assets/favicon/)

## License

Released under the [MIT License](LICENSE).
