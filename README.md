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
| **Card (item)** | Any Markdown note with a `status` frontmatter property. Can be an idea, task, content draft, merch concept, or todo entry. |
| **Project / list (row)** | A top-level folder directly under your configured **Root folder** (default `Skyline/`). |
| **Group** | Any nested subfolder inside a project folder (for example, `Content/YouTube/Shorts`). Shared across stages and rendered as a collapsible tree inside each cell. |
| **Status (column)** | Frontmatter `status` property (`Inbox`, `Draft`, `Organised`, `Archive` by default). |
| **Unassigned** | Notes with a `status` located directly inside the root folder (outside any project folder). |
| **Complete column** | One column marked complete (`Archive` by default). Moving a card there automatically stamps `completed: YYYY-MM-DD`. |

### Example Vault Structure

```text
Skyline/                        # Root folder (configurable)
  Content/                      # Project row
    YouTube/                    # Group
      Shorts/                   # Nested group
        short-idea.md           # Card (e.g. status: Organised)
      long-form.md              # Card (e.g. status: Draft)
    Blog/                       # Group
      post-idea.md              # Card (e.g. status: Inbox)
    loose-idea.md               # Ungrouped card in Content
  Personal Todos/               # Another row
    dentist-appointment.md      # Card
  quick-thought.md              # Unassigned row
```

### Frontmatter Format

Neither project nor group is duplicated in frontmatter—both derive naturally from the note's folder path:

```yaml
---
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

---

## Features

- **Single-page swimlane board**: View all projects, lists, and workflow stages together.
- **Comprehensive card properties**: Displays explicit priority pills (`High`, `Medium`, `Low`), `start` and `due` dates (with overdue/today highlights), effort `estimate`, checklist progress (`done/total`), `completed` date, frontmatter + inline `#tags`, and any custom Obsidian properties you add to a note.
- **Note content toggle (`Content: Off / On`)**: Switch the entire board between compact **title + properties** cards and rich **rendered Markdown note bodies** directly from the toolbar (or peek at an individual card's content anytime).
- **Collapsible nested group trees**: Subfolders appear automatically inside cells when they hold cards in that stage, complete with subtree counts and remembered collapse states.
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
- **Fast & mobile-ready**: Powered strictly by Obsidian's `MetadataCache` (zero disk reads when rendering the board) with no Node/Electron dependencies (`isDesktopOnly: false`).

---

## Usage & Commands

Open the board from the **left ribbon Skyline icon** (`Open Skyline board`) or via the Command Palette (`Ctrl/Cmd + P`):

- `Skyline: Open board` — Open or focus the Skyline board tab.
- `Skyline: Quick add item` — Capture a new note into any project, group, and stage (with optional dates, tags, estimate, and Markdown body).
- `Skyline: New project or list` — Create a new top-level folder under your Skyline root folder.
- `Skyline: Toggle note content on cards` — Switch between showing rendered Markdown note content or just title and properties.

### Card Ordering

Cards inside each cell or group are automatically ordered by:
1. **Priority** (`high` → `medium` → `low` → none)
2. **Due date** (earliest first; dated items appear before undated items)
3. **Title** (alphabetical, numeric-aware)

---

## Settings

Under **Settings → Skyline**:

- **Root folder**: Folder containing your project folders (default `Skyline`; leave empty to use the vault root).
- **Include notes outside root folder**: Optionally include notes with a `status` property anywhere outside the root folder in the `Unassigned` row.
- **Default priority**: Default priority pre-selected in Quick add and inline capture.
- **Workflow columns**: Add, rename, reorder, or remove global stages, and mark which stage stamps `completed` dates.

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
