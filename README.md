<p align="center">
  <img src="assets/skyline-logo.png" alt="Skyline logo" width="240">
</p>

# Skyline

A minimal, portable workspace for **notes, projects, tasks, and calendar time-boxes** in [Obsidian](https://obsidian.md).

Skyline brings every project, task list, and schedule onto a single workspace backed by plain Markdown files: **columns** on the Projects page are your Projects (top 3 to 5, ordered and draggable) with **workflow stages as rows**, **nested subfolders** become collapsible group trees inside each cell, and **every card is a standard Markdown note**.

---

## Why Skyline?

Existing tools in Obsidian split project tracking in two:

- **Kanban plugins** give drag-and-drop columns, but isolate each project on a separate board with no single overview.
- **Query views** (Dataview / Bases) give cross-project overviews, but lack tactile board interaction and quick capture.

Skyline combines both while keeping your vault 100% plain Markdown, with no proprietary board syntax, databases, or lock-in.

---

## Core Concepts

| Concept | How it is stored |
|---|---|
| **Project (column)** | A top-level folder directly under your configured **Root folder** (default `Skyline/`), shown as a column on the Projects page. An optional Project note stores its outcome, colour, and active or archived state. |
| **Note (card)** | Any plain Markdown note in a Project, nested subfolder, or directly in the root. Its `status` selects a workflow column. Plain notes without frontmatter are supported. |
| **Task** | A Markdown note in the reserved **Tasks folder** (default `Skyline/Tasks/`). Tasks support manual buckets, priorities, due dates, checklists, and links to a parent Note or Project. |
| **TimeBox** | A Markdown note in the reserved **Timeboxes folder** (default `Skyline/Timeboxes/`). Supports Events, Note Focus with an optional Task, Project Hours (Include/Exclude), and open Play blocks with per-block IANA timezones. |
| **Direction** | A Goals & Habits matrix stored in the reserved **Direction folder** (`Skyline/Direction/Direction.md`). Pressing **Log** records today's snapshot into `Skyline/Direction/Log/YYYY-MM-DD.md` and moves checked Specific Habits into it. Journey shows past snapshots read-only. |
| **Group** | Any nested subfolder inside a Project folder (for example, `Content/YouTube/Shorts`). Shared across stages and rendered as a collapsible tree inside each cell. |
| **Workflow status (stage row)** | Frontmatter `status` property (`Inbox`, `Draft`, `Organised`, `Archive` by default). Workflow stages appear as rows on the Projects page; the complete stage (`Archive`) is hidden there by default to keep the board focused. Individual Projects can be restricted to a subset in settings. Task statuses are separate: `todo`, `in-progress`, and `done`. |
| **Unassigned** | Notes located directly inside the root folder, outside any Project folder. Shown as a trailing column after the top Project columns. |
| **Complete stage** | One workflow stage marked complete (`Archive` by default). Moving a note there automatically stamps `completed: YYYY-MM-DD`. |

### Example Vault Structure

```text
Skyline/                        # Root folder (configurable)
  Tasks/                        # Reserved Task folder
    book-venue.md               # Task linked to a Note or Project
  Timeboxes/                    # Reserved TimeBox folder
    deep-work.md                # Calendar event or time-box
  Direction/                    # Reserved Direction folder
    Direction.md                # Live Goals & Habits matrix
    Log/
      2026-12-17.md             # Journey snapshot for the day
  Content/                      # Project row
    Content.md                  # Optional Project note
    YouTube/                    # Nested group
      Shorts/                   # Nested subgroup
        short-script.md         # Note (e.g. status: Organised)
      long-form.md              # Note (e.g. status: Draft)
    Blog/                       # Nested group
      post-outline.md           # Note (e.g. status: Inbox)
    loose-note.md               # Ungrouped note in Content
  quick-thought.md              # Unassigned note
```

### Frontmatter Format

Project and group membership normally come from the note's path. A valid `project_id` explicitly records the parent Project and takes precedence over the folder, while `idea_id` links a Task to a Note:

```yaml
---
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

You do not need to rewrite every note. Move Project folders below `Skyline/`, actionable task notes into `Skyline/Tasks/`, and unassigned notes directly into `Skyline/`. Existing plain Markdown notes then appear automatically.

The complete guide is bundled into the installed plugin and works offline. Open **Settings -> Skyline -> Vault structure and migration guide**, or run `Skyline: Open vault structure and migration guide`. Use **Copy migration-agent prompt** in the guide to copy maintained instructions for an agent with access to your vault.

The same source is available in the repository as the [Vault structure and migration guide](docs/VAULT_STRUCTURE.md). It covers path rules, Project, Note, Task, TimeBox, and Direction frontmatter, Priorities pinning, recurring events, timezones, relationships, link safety, and post-migration checks.

---

## Features

- **Priorities view**: Focus on active Tasks grouped by manual task buckets alongside pinned Priority notes, with Day, Week, and Month timeframes over a shared Tasks and Calendar section. Schedule project visibility, open linked Projects from clickable chips, and edit task details and attached notes side by side. Gentle reminders help you keep one Task in progress and limit Next to three Tasks by default.
- **Single-action Focus and distraction capture**: Start Focus from a Task or Note Focus calendar block to see only the current Task, its working note, next checklist step, and optional timer. Complete, pause, switch, or extend the session, and capture stray thoughts without losing your place.
- **Projects page matrix**: Projects appear as columns and workflow stages as rows, showing the top 3 to 5 Projects at a time. Drag project column handles to reorder them (the order is saved automatically), and use the overflow picker or Focus list to bring other Projects onto the board. Archive is hidden as a stage row by default, keeping the board focused while notes stay safe. Each stage row has its own filter, sort, and content-preview controls and can be collapsed, with a friendly summary of counts per Project. Nested subfolder group trees, drag-and-drop, multi-select, spring-loaded collapse, and project focus all work as before.
- **Direction and Journey**: A Goals & Habits matrix with General and Specific rows for Goals and Habits, with the Specific Habit cell highlighted. Edit list and checklist items inline, press **Log** to snapshot the full matrix for today and move checked Specific Habits into that day's log, and review past snapshots read-only in Journey. No streaks, percentages, or shaming metrics.
- **Calendar / TimeBox view (Day, Week, Month, and Year)**: Schedule single-day or multiday Events, Note Focus sessions with an optional Task, recurring Project Hours (`Include` / `Exclude` / `Neither` per project), and open Focus blocks stored as plain Markdown notes in `Skyline/Timeboxes/`. Choose between period and rolling anchors, with rolling Month as the default. Time-boxes in another timezone convert automatically to your default view timezone, live Project Hours and active Note Focus filter Priorities and Projects (with toolbar overrides), and the Play Picker helps choose an eligible note for open time. Tasks with due dates also appear on their due day and can be completed from the Calendar.
- **Comprehensive card properties**: Displays explicit priority pills (`High`, `Medium`, `Low`), `start` and `due` dates (with overdue/today highlights), effort `estimate`, checklist progress (`done/total`), `completed` date, frontmatter and inline `#tags`, and custom Obsidian properties.
- **Note content previews**: Switch cards between compact **title + properties** and rendered Markdown note bodies per stage row in Projects or from the Priorities Notes header (or peek at an individual card's content anytime). Checklist boxes can be toggled directly on cards, updating the original note and progress count.
- **Desktop drag-and-drop, multi-select, and mobile tap-to-move**:
  - Drag single or multi-selected cards across stages or project columns, onto group headers (with spring-loaded expand), or between Projects.
  - Perform bulk actions on selected cards, or use the context menu on desktop and touch screens to move cards in two taps.
- **Collision safety and one-click Undo**: Skyline never overwrites existing notes when moving files across folders and shows an **Undo** toast after moves and task status changes.
- **Per-project workflow subsets and visibility controls**: Restrict any Project (or Unassigned notes) to a subset of stages, hide stages or Projects cleanly without altering any notes, and recover notes with unrecognised statuses in the automatic **Needs attention** row.
- **Material-inspired Themes and Custom Colours**: Choose between Obsidian Auto, two Light themes (**Cloud Light**, **Warm Sand**), and two Dark themes (**Slate Dark**, **Forest Dark**), override any theme colour with custom hex pickers, and assign preset or custom hex colours (`colour` or `color`) to Projects, Notes, Tasks, and Calendar events.
- **Fast and mobile-ready**: Powered by Obsidian's `MetadataCache` with zero Node/Electron dependencies (`isDesktopOnly: false`) and a dedicated mobile Projects overview leading into Focus view.

---

## Usage and Commands

Open Skyline from the **left ribbon icon** (`Open Skyline`) or via the Command Palette (`Ctrl/Cmd + P`):

- `Skyline: Open board`: Open or focus the Skyline workspace tab.
- `Skyline: Open Focus`: Open directly to the Focus view.
- `Skyline: Open Priorities`: Open directly to the Priorities view.
- `Skyline: Open Projects`: Open directly to the Projects matrix.
- `Skyline: Open Calendar view`: Open directly to the Calendar / TimeBox view.
- `Skyline: Open Direction`: Open directly to the Direction Goals & Habits matrix.
- `Skyline: New note`: Capture a new note into any project, group, and stage.
- `Skyline: New task`: Create a new task linked to a note or project.
- `Skyline: New project`: Create a new project folder and project note under your Skyline root folder.
- `Skyline: New time-box`: Schedule a new Focus session, Project time-box, or Event.
- `Skyline: Capture thought and return`: Save an Unassigned note or Later task and return to the previous workspace leaf.
- `Skyline: Return to current Focus session`: Resume the single-action Focus view after opening a working note.
- `Skyline: Open vault structure and migration guide`: Read the bundled offline guide and copy the migration-agent prompt.
- `Skyline: Toggle note content on cards`: Switch between showing rendered Markdown note content or just title and properties.
- `Skyline: Toggle active note in Priorities`: Pin or unpin the currently active note in Priorities.

### Single-action Focus

Click the play button on any active Task card, or on a Note Focus calendar block. Focus shows one Task, its working note, the next unchecked checklist step, and an optional countdown. Use **Complete task**, **Pause**, **+15 min**, or **Choose next task** as needed. **Show board** leaves the Focus view without clearing the session or the Task's in-progress status. Use the small **Return to Focus** bar, command palette, or Task play button to resume with the same timer.

A Note Focus time-box can optionally select one Task. If it has no Task, Skyline asks you to choose from the note's active linked Tasks when starting Focus. Starting a block before or after its scheduled time creates an untimed session. Extending a session changes only that session's timer, not the calendar block.

**Capture thought** saves a distraction as an Unassigned note or a Later task and returns you to your previous work. Starting a different Task asks before switching and returns other in-progress Tasks to To do. The Next limit is advisory and never prevents you from adding or moving Tasks.

### Direction and Journey

The Direction view is a 2×2 Goals & Habits matrix: **General Goal**, **General Habit**, **Specific Goal**, and the highlighted **Specific Habit** cell. Every cell supports inline editing of list items and checklist items. Press **Log** to snapshot the full matrix into today's log using your configured default timezone. Checked items under **Specific Habit** move out of the live matrix and into that day's log; logging again on the same day updates the snapshot while retaining earlier checked Specific Habits for that day. Switch to **Journey** to look back at dated snapshots read-only.

### Card Ordering

Cards inside each cell or group are automatically ordered by:
1. **Priority** (`high` -> `medium` -> `low` -> none)
2. **Due date** (earliest first; dated items appear before undated items)
3. **Title** (alphabetical, numeric-aware)

---

## Settings

Under **Settings -> Skyline**:

- **Appearance and theme**: Select a built-in Light/Dark palette or match Obsidian, and optionally override individual theme colours.
- **Workspace folders and defaults**: Configure the Root folder (default `Skyline`), Tasks folder (`Tasks`), Timeboxes folder (`Timeboxes`), default view, default priority, default timezone, and advisory Next task limit (default `3`; `0` disables the reminder).
- **Workflow columns**: Add, rename, reorder, hide, or remove global stages and choose which stage stamps `completed` dates.
- **Projects page layout**: Choose whether the Projects page shows 3, 4, or 5 Project columns (default 4), toggle whether the complete stage (`Archive`) appears as a row there, and reset the saved Project column order.
- **Projects**: Show or hide Projects (including their linked Tasks) and restrict individual Projects or Unassigned notes to a subset of global workflow stages.

---

## Installation

### From Obsidian Community Plugins (once approved)

1. Open **Settings -> Community plugins -> Browse**.
2. Search for **Skyline**.
3. Click **Install**, then **Enable**.

### Manual Installation from GitHub Releases

1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/grounded-confidence/Skyline/releases).
2. Copy those three files into your vault's plugin directory:
   ```text
   <YourVault>/.obsidian/plugins/skyline/
   ```
3. Reload Obsidian, open **Settings -> Community plugins**, and enable **Skyline**.

### Building from Source

```bash
git clone https://github.com/grounded-confidence/Skyline.git
cd Skyline
npm install
npm run build
```

Run checks and tests with:

```bash
npm run lint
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

## Brand Assets

- Logo: [`assets/skyline-logo.png`](assets/skyline-logo.png)
- In-app icon: [`assets/skyline-icon.svg`](assets/skyline-icon.svg)
- Favicon set: [`assets/favicon/`](assets/favicon/)

## License

Released under the [MIT License](LICENSE).
