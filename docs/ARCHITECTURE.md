# Skyline Architecture & Developer Guide

Skyline is built around three engineering principles:

1. **Plain files first**: Vault folders and YAML frontmatter are the single source of truth. Skyline keeps zero shadow databases.
2. **Pure, testable core**: Path resolution, frontmatter normalisation, relational derivation, sorting, and nested group tree construction are pure TypeScript functions with zero DOM or Obsidian runtime dependencies.
3. **Mobile-safe Obsidian APIs only**: Skyline avoids Node.js (`fs`, `path`) and Electron APIs so every feature runs identically on Windows, macOS, Linux, iOS, and Android.

---

## Module Overview

```text
src/
├── id.ts             # Mobile-safe short prefixed ID generator (proj_, idea_, task_, tb_)
├── types.ts          # Domain interfaces (Project, Idea, Task, TimeBox), theme & settings schema
├── colours.ts        # Preset + custom hex colour normalisation, stable tag colours, and CustomColourModal
├── tagBadges.ts      # Coloured tag pill renderer shared by note cards and the Play Picker
├── themes.ts         # Material 3 theme presets (2 light, 2 dark) and custom theme colour variable resolver
├── timezone.ts       # Pure IANA timezone conversion and midnight-splitting utilities (Intl.DateTimeFormat)
├── timeboxEngine.ts  # Recurrence expansion, overlap layout, live Project Hours / Idea Focus filter, Play Picker ranking
├── focusSession.ts   # Pure Focus timer state, stable task resolution, checklist extraction, and WIP summaries
├── focusRenderer.ts  # Quiet single-action Focus surface and in-place countdown updates
├── focusModals.ts    # Distraction capture, Focus task picker, and switch confirmation
├── parser.ts         # Path hierarchy resolver and frontmatter parsers for Project, Idea, Task, and TimeBox notes
├── boardBuilder.ts   # Relational task.idea.project derivation, tag sorting, live time-box filtering, group trees, and view models
├── calendarRanges.ts  # Month/year range construction and clamped calendar navigation
├── monthLayout.ts    # Pure month-week continuous multiday span grouping and lane packing
├── calendarRenderer.ts # Day/Week hourly grids plus Month/Year schedule overviews
├── timeboxModal.ts   # Create/edit modal for Event, Idea Focus, Project Hours, and Play time-boxes
├── playPickerModal.ts # Play Picker ("Help me decide") modal with duration/neglected filters and shuffle
├── direction.ts      # Pure Direction matrix parsing/serialisation, daily log move semantics, and date/path guards
├── directionRenderer.ts # Editable Goals & Habits matrix plus read-only Journey snapshot timeline
├── checklist.ts      # Preserves note content while updating one cached Markdown checklist line
├── guideModal.ts     # Offline renderer for the bundled vault guide and migration-prompt copy action
├── migrationGuide.ts # Extracts the agent prompt from the canonical Markdown guide
├── projectColumns.ts # Workflow overrides, Projects page column limit, ordering, and stage-row helpers
├── vaultService.ts   # MetadataCache snapshot reader + collision-safe file/frontmatter mutations + Direction logging + Undo
├── skylineView.ts    # Obsidian ItemView hosting Focus, Priorities, Projects, Calendar, and Direction/Journey
├── taskDetailModal.ts # Two-pane task editing view showing editable task details and the attached note
├── modals.ts         # ProjectModal, QuickAddIdeaModal, QuickAddTaskModal, EditTagsModal, MoveIdeaModal, BulkMoveNotesModal
├── settingsTab.ts    # Obsidian PluginSettingTab for folders, workflow columns, Projects layout, and Priorities options
└── main.ts           # Plugin lifecycle, view registration, commands, and persistence
```

---

## Relational Data Model & Vault Layout

For user-facing path rules, complete frontmatter examples, and safe migration instructions, see the [Vault structure and migration guide](VAULT_STRUCTURE.md).

```text
Project  1 ---- 0..*  Idea  1 ---- 0..*  Task
```

```text
Skyline/                          # Configured rootFolder
  Tasks/                          # Configured tasksFolder (excluded from project discovery)
    Book venue.md                 # type: task, id: task_..., status: todo, idea_id: idea_...
  Direction/                      # Reserved Direction area (excluded from project and idea discovery)
    Direction.md                  # type: direction, four matrix sections
    Log/2026-12-17.md             # type: direction-log, snapshot for the local day
  Content/                        # Project folder
    Content.md                    # type: project, id: proj_..., outcome: "...", status: active
    YouTube/                      # Group folder
      Shorts/                     # Nested group folder
        Short idea.md             # type: idea, id: idea_..., status: Current, project_id: proj_...
    Loose idea.md                 # Ungrouped idea inside Content
  Quick thought.md                # Unassigned idea (project_id omitted/null)
```

### Strict Relational Invariant (`task.idea.project`)

- A **Project** owns zero or more **Ideas** (`idea.project_id -> project.id`).
- An **Idea** owns zero or more **Tasks** (`task.idea_id -> idea.id`).
- A **Task** NEVER stores `project_id` or `project` in frontmatter. Its project is derived purely at runtime via `deriveTaskProject(task, ideaById, projectById)`. Moving an Idea to another Project automatically updates the derived project of every Task linked to that Idea without modifying any Task files.

---

## Bundled Documentation & Maintenance

`docs/VAULT_STRUCTURE.md` is the single canonical source for the user-facing folder contract, frontmatter formats, migration procedure, and migration-agent prompt.

- esbuild loads the Markdown with its `text` loader, so the guide is bundled into `main.js` and installed automatically with the plugin. No extra release asset or runtime filesystem access is required.
- `VaultStructureGuideModal` renders that bundled text offline through Obsidian's `MarkdownRenderer`. It is available from Skyline settings and the `Skyline: Open vault structure and migration guide` command.
- `extractMigrationAgentPrompt()` reads the `text` code fence beneath `## Copyable prompt for a migration agent`. Keep that heading and fence intact. Do not maintain a second copy of the prompt in TypeScript.
- Any change to folder rules, frontmatter, relationships, statuses, or migration behaviour must update `docs/VAULT_STRUCTURE.md` in the same change. Update the README summary if the user-facing workflow changes.
- Run `npm test` and `npm run build` after documentation changes. The prompt extraction tests guard the expected source structure; the production build proves that the Markdown is bundled successfully. Also open the in-app guide before release to check rendering and clipboard behaviour.

---

## Data Flow

```text
Obsidian Vault + MetadataCache
        │
        ▼ (zero file content reads during snapshot)
VaultService.collectSnapshot()
        │  returns RawNoteEntry[] + FolderSnapshot (Tasks, Timeboxes, and Direction excluded from projects)
        ▼
buildWorkspaceModel()
        ├── parseProjectNote() / parseIdeaNote() / parseTaskNote()
        ├── Reconciles idea.projectId (explicit ID first, folder fallback second)
        ├── Computes linkedTaskCount / linkedTaskDoneCount per Idea
        ├── Resolves tasks via deriveTaskProject()
        └── Produces IdeasBoardModel (Page 2) + PrioritiesModel (Page 1) + unfiltered allTasks/allIdeas
        │
        ▼
SkylineView.render()
        ├── Focus View: single-action task surface with countdown and distraction capture
        ├── Priorities View: Split Tasks pane (Current, Next, Done buckets) + active Ideas rows
        ├── Calendar View: Day/Week/Month/Year time-box grids
        ├── Direction View: Goals & Habits matrix + read-only Journey snapshots
        └── Projects View: three project rows (Current, Next, Done) with draggable project cards and standalone notes inside the same boxes
```

### Projects page lanes

- The Projects page renders stacked `Current`, `Next`, and `Done` project rows and places each visible Project card in the row from its Project note `lane` field (`current`, `next`, or `done`; default `current`). Notes are rendered inside their Project card, sorted and grouped with `buildCellGroupTree()`.
- Standalone notes (`idea.projectId === null`) render directly inside the existing `Current`, `Next`, and `Done` project boxes alongside project cards. Their note status maps to the matching box (`Current` to Current, `Next` to Next, and the complete note stage `Archive` to Done), and unknown statuses fall back to Done. Old archived notes therefore exist in the Done box as standalone notes without belonging to a project. Dropping a project note on a box moves it outside projects into that box's note status; each box has its own **Add note** trigger creating an unassigned note in that status.
- Old note `Archive` values are preserved as `Archive` (and `Done` from the interim stage name is migrated to `Archive`). Older `Inbox`, `Draft`, and `Organised` values map to `Next` and `Current` and stay visible as coloured tags on the note.
- Project cards are draggable by their header on desktop; dropping a card on another row calls `VaultService.setProjectLane()`, which writes the project note's `lane` frontmatter and creates a project note for implicit folders when needed.
- Project cards show up to `maxNotesPerCell` notes (default 5) via `limitCellForDisplay()`; a **Show more** button expands the card to all notes and **Show less** collapses it again.
- Each project row header is sticky while scrolling so its controls follow the user: it shows explicit project and note counts, with a **Sort** button beside the counts that opens the global `NOTE_SORT_OPTIONS` menu and updates `settings.noteSortBy`; the right side keeps row navigation buttons calling `scrollIntoView({ behavior: "smooth", block: "start" })` to scroll to the target row: Current goes to Next, Next goes to Current or Done, and Done goes back to Next. Mobile also uses the project menu's **Move to Current / Next / Done** actions. Note cards can still be dragged across project cards or into group branches.
- The old Project column limit, column ordering, and complete-stage row controls are no longer shown on the Projects page. `selectProjectBoardColumns()` and related helpers remain pure for row ordering and project visibility; `projectColumnOrder` still orders projects inside rows.
- **Settings -> Skyline -> Projects page layout** describes the stacked project rows and their drag and slide behaviour.

### Single-action Focus and work-in-progress guidance

- Task cards and Note Focus calendar occurrences start a persisted `SkylineFocusSession`. Starting asks before switching and returns other in-progress Tasks to `todo`; the selected Task becomes `in-progress`. WIP summaries always use unfiltered `allTasks`, so search and visibility controls cannot hide competing commitments.
- A Note Focus TimeBox may store `task_id` only when `mode: idea`. The Task must be active and linked to the same `idea_id`. Invalid links never fall back to showing every linked Task. Overlapping whole-note and task-specific occurrences use union semantics: whole-note occurrences allow all linked Tasks, while valid task-specific occurrences add their selected Tasks.
- Synthetic `path:` Task IDs are upgraded to stable `task_...` frontmatter IDs before persisting a Focus session or TimeBox relationship. The existing `task.idea.project` invariant remains unchanged.
- Focus runtime state in `data.json` contains only the selected Task, optional occurrence identity, and timer state. Vault Markdown remains authoritative for Tasks, Notes, relationships, and statuses. Extending a session changes its runtime timer only, never the scheduled calendar block.
- `focusRenderer.ts` loads the working note body on demand and displays only its first unchecked checklist item, falling back to the Task note. The one-second countdown changes its text in place instead of rebuilding the view. Opening a note does not clear the session; `Skyline: Return to current Focus session` restores it.
- Distraction capture creates either an Unassigned note in its first allowed work-order row or a standalone Next Task, then restores the previous workspace leaf. The Next task limit is advisory and defaults to three; zero disables its reminder.

### Direction and Journey

- `direction.ts` is pure and DOM-free: it parses and serialises the four sections (`General Goal`, `General Habit`, `Specific Goal`, `Specific Habit`), validates `YYYY-MM-DD` dates, and implements `moveCheckedSpecificHabits()`.
- `VaultService` reads and writes `<root>/Direction/Direction.md` and `<root>/Direction/Log/YYYY-MM-DD.md`. The Direction folder and its notes are skipped by `collectSnapshot()` and rejected as a Project name, so they never appear in Projects, Priorities, or Calendar.
- Logging dates use the configured default timezone (`todayIsoInTimezone(resolveEffectiveTimezone(settings.defaultTimezone))`). The log is written before the live note so checked habits are never lost if saving the live note fails.
- Pressing **Log** writes the full matrix into today's snapshot, moves checked checklist items under **Specific Habit** out of the live Specific Habit list, and retains earlier checked Specific Habit items when updating an existing same-day log. Other cells reflect the current live matrix.
- Direction state is loaded on entering the view and edited locally, with ordered writes queued to `VaultService`; vault refresh events and the periodic minute tick do not rebuild the Direction UI mid-edit. Journey renders snapshots in descending date order, read-only, with no streaks, percentages, or shaming metrics.
- Settings expose Direction as a default-view option and the command palette exposes `Skyline: Open Direction`.

### Why `MetadataCache` Matters

Obsidian parses YAML frontmatter and Markdown task list items (`cache.listItems`) in background workers. `VaultService.collectSnapshot()` reads exclusively from `app.metadataCache.getFileCache(file)`, allowing Skyline to render hundreds of project, idea, and task notes instantaneously without disk I/O. Card Markdown body previews are loaded on demand via `app.vault.cachedRead(file)` only when `showNoteContent` or per-card preview is active. Rendered checklist inputs are mapped back to cached task positions in source order; toggling one uses `app.vault.process()` to atomically update only that Markdown line, after which MetadataCache refreshes the card and its progress badge.

---

## Folder & Group Tree Invariants

1. **Tasks folder isolation**: Top-level folder matching `settings.tasksFolder` (case-insensitive, default `Tasks`) holds Task notes and is never listed as a Project.
2. **Reserved Timeboxes and Direction folders**: Top-level folder matching `settings.timeboxesFolder` (default `Timeboxes`) holds Calendar time-box notes. The fixed top-level folder `Direction` beneath `rootFolder` holds `Direction.md` and `Log/YYYY-MM-DD.md`. Both are excluded from Project and Idea discovery, and their names are rejected for new Projects.
3. **Project derivation**: Each other non-hidden top-level folder beneath `rootFolder` represents a Project. Folders without an explicit `type: project` note are surfaced as implicit active projects and upgraded with a project note when edited or linked.
4. **Regular Markdown file compatibility**: Any plain Markdown note created outside Skyline under `rootFolder` works automatically without requiring frontmatter:
   - Regular notes inside `tasksFolder` (without a conflicting `type`) are parsed as Tasks with a default status of `todo`.
   - Regular notes in a project folder, group folder, or directly in `rootFolder` (excluding `type: project`, `type: task`, `type: timebox`, `type: direction`, `type: direction-log`, and `archived: true`) are parsed as Ideas defaulting to the first configured note order stage (`settings.columns[0]`, normally `Current`). Legacy `Inbox`, `Draft`, and `Organised` statuses map into Next/Current, while `Archive` stays in Archive; all are preserved as visible coloured note tags. Standalone notes outside projects render directly inside the Current, Next, and Done boxes alongside project cards (`Current` notes in Current, `Next` notes in Next, complete `Archive` notes in Done).
   - Synthetic `path:` IDs are upgraded lazily to stable `idea_...` or `task_...` frontmatter IDs when relationships require them. Task IDs are also upgraded before starting Focus or linking a task-specific TimeBox.
5. **Group derivation**: All folder segments between `<Project>` and `<Idea>.md` form `groupPath` (for example, `YouTube/Shorts`). Notes directly inside `<Project>` have `groupPath = ""` (ungrouped).
6. **Cell tree visibility**:
   - A cell with zero grouped items renders a flat card stack (or a dotted `+ Add note` trigger in Projects view / dashed `Empty` dropzone in Priorities view).
   - A group node appears in a `(project, status)` cell if and only if `subtreeCount > 0` for that status.
   - Parent container folders remain visible when only deeper child folders hold cards in that status.
   - Sibling groups sort alphabetically; ungrouped items in a mixed cell render last.
   - Collapse state is persisted per cell (`rowKey::column::groupPath`).
7. **Per-project order subsets**: `settings.projectColumnOverrides` maps exact Project folder names to non-empty allowed-column arrays. Missing, invalid, empty, or all-column overrides resolve to the global work order. Each `BoardRow` exposes its resolved `columns` and only builds cells for those columns. Disallowed global statuses are treated like unknown statuses for that row and collected under Needs attention on the Projects matrix. `settings.unassignedColumns` stores an optional separate subset for Ideas directly under the root; missing, invalid, empty, or all-column values resolve to the global work order. Unassigned add, move, and default-status behaviour uses that subset.
8. **Visibility filtering**: `settings.hiddenColumns` filters Ideas with those statuses from both views without disabling capture or moves, while `settings.hiddenProjects` filters exact Project folder names and Tasks whose derived Project is hidden. Standalone Tasks and Tasks linked to unassigned Ideas remain visible. Visibility filtering happens before board construction and does not mark intentionally hidden Ideas as Needs attention. Settings retain every column and Project so eye buttons can restore them. Stage-row and Project-column header context menus call the same persisted settings updates for immediate hiding; the temporary Needs attention row is excluded. Projects page layout settings (`projectsColumnLimit`, `projectColumnOrder`, and `projectsShowCompleteStage`) change only the Projects page presentation; their notes remain in the workspace model, search, Priorities, and Calendar.

---

## Mutation & Move Semantics

All mutations flow through `VaultService`:

| User Action | File Move (`fileManager.renameFile`) | Frontmatter (`fileManager.processFrontMatter`) |
|---|---|---|
| Create project | Creates `<root>/<Title>/<Title>.md` | Writes `type: project`, `id`, `outcome`, `status`, `lane: current`; plugin settings add the folder first in `projectColumnOrder` |
| Drag project between lanes | None | Updates `lane` (`current`, `next`, or `done`) on the Project note |
| Drag/move idea between columns (same project) | None (preserves current `groupPath`) | Updates `status` (+ sets/clears `completed`) |
| Drag/move idea onto a group branch | Moves file to `<root>/<Project>/<groupPath>/<file>.md` | Updates `status` and `project_id` |
| Drag/move idea across projects | Moves file to target project (preserving `groupPath` if that subfolder exists there) | Updates `project_id` (or removes if Unassigned) and `status` |
| Create / update task | Stored in `<root>/<tasksFolder>/<Title>.md` | Writes `type: task`, `id`, `status`, `idea_id`, `priority`, `due`, `completed` (never `project_id`) |
| Edit note tags | None | Writes or clears `tags` (removes `tag` alias); Notes do not store or display `priority` |
| Toggle task status circle | None | Toggles `status` (`done` / `todo`) and stamps/clears `completed` |
| Toggle an Idea card checklist box | None | Atomically replaces only that checklist item's `[ ]` or `[x]` marker through `vault.process()` |
| Edit Direction items | None | Rewrites the four canonical sections in `<root>/Direction/Direction.md` (`type: direction`) |
| Press Log in Direction | None | Writes/updates `<root>/Direction/Log/YYYY-MM-DD.md` (`type: direction-log`, `date`, `logged_at`) and removes checked Specific Habit items from the live note while preserving earlier same-day checked habits in the log |

Quick add and move menus resolve their status choices again whenever the selected Project changes. Drop targets exist only for allowed cells. `VaultService` also rejects creation or cross-project/status moves into a disabled column, including restricted Unassigned files. Rearranging groups within the same Project may preserve an already-disabled status so the note remains editable; the user can then choose an allowed status. Global column renames and deletions update every override, and deleting the last allowed column removes that override so the Project falls back to the remaining global workflow.

### Collision Protection & Undo

Before creating or moving any file, `VaultService` checks `app.vault.getAbstractFileByPath(destination)`. If a file already exists at the target path, Skyline aborts the operation and shows a clear `Notice`. Existing notes are never overwritten, and moves/completions surface a one-click Undo toast. Direction logging is the deliberate exception for its own managed files: updating an existing same-day snapshot rewrites `Log/YYYY-MM-DD.md` while merging earlier checked Specific Habits, and item edits rewrite `Direction.md` through `vault.process()`.
