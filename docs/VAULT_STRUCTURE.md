# Vault structure and migration guide

This is the canonical reference for organising an Obsidian vault for Skyline. It is written for both people and migration agents.

This exact Markdown source is bundled into the installed plugin. Open **Settings → Skyline → Vault structure and migration guide**, or run `Skyline: Open vault structure and migration guide`, to read it offline and copy the migration-agent prompt.

Skyline reads ordinary folders, Markdown files, YAML frontmatter, and Markdown bodies. It does not require a database or a special board file.

## Default configuration

Check **Settings → Skyline** before migrating. The defaults are:

| Setting | Default | Migration meaning |
|---|---|---|
| Root folder | `Skyline` | Only Markdown notes below this folder are included. |
| Tasks folder | `Tasks` | A reserved folder directly below the root. It is never a Project. |
| Timeboxes folder | `Timeboxes` | A reserved folder directly below the root for Calendar time-box notes. It is never a Project. |
| Direction folder | `Direction` (fixed) | A reserved folder directly below the root for the live Direction matrix and Journey logs. It is never a Project. |
| Default timezone | System timezone | Timezone used to display the Calendar view and to date Direction logs. Events in other timezones convert to this view automatically. |
| Project lanes | `Current`, `Next`, `Done` | Projects page groups Projects into three draggable rows. Stored as `lane` (`current`, `next`, or `done`) on the Project note; missing values default to `current`. |
| Note order stages | `Current`, `Next`, `Archive` | Stages for notes. Notes outside projects render directly inside the Current, Next, and Done boxes alongside project cards, with Archive notes in Done. |
| Legacy note stages | `Inbox`, `Draft`, `Organised`, `Archive` | Older note stages become coloured tags visible on the specific note. Notes live inside their Project card. |
| Priorities membership | Not pinned | Ideas appear in Priorities only when `in_priorities: true`. Any Idea can be pinned. |
| Next task limit | `3` | Advisory reminder only. `0` disables it. Focus switching also helps keep one Task in progress. |
| Project order overrides | No overrides | Every Project and Unassigned notes use all note stages unless given a subset. |
| Hidden columns | None | Global note statuses filtered from all views. |
| Hidden projects | None | Project folders and their linked Tasks filtered from all views. |

The root, Tasks, and Timeboxes folder names are configurable. Replace the names in the examples below if your settings differ. An empty root folder setting means the vault root, so every non-hidden top-level folder except the Tasks, Timeboxes, and Direction folders becomes a Project.

On the Projects page, Projects appear as cards in three stacked rows: `Current` (first), `Next`, and `Done`. Drag a project card header into another row to change its `lane` frontmatter. Each row header stays sticky as you scroll and shows the number of projects and notes in that row, with the Sort button beside those counts and the navigation buttons on the right: Current goes to Next, Next goes to Current or Done, and Done goes back to Next. Each project card shows up to 5 notes with a Show more button for the rest. Each project card contains that Project's notes and nested group folders. Notes outside projects appear directly inside those same three boxes alongside project cards: Current notes in Current, Next notes in Next, and Archive notes in Done, without needing a project. Legacy stage names (`Inbox`, `Draft`, `Organised`, `Archive`) stay visible as tags on each note.

### Per-project workflow subsets

Under **Settings → Skyline → Project visibility & note order stages**, each existing Project can use all global rows or a selected subset. For example:

- `Journal` can allow only `Current`.
- `Done` can allow only `Done`.
- `Writing` can allow only `Current` and `Next`.
- `Unassigned files` can allow only `Next` and `Archive` using the first settings row.

Projects and Unassigned notes without an override continue to use every global column, including columns added later. Every restricted Project and Unassigned notes must keep at least one column. Project overrides are stored in plugin settings under `projectColumnOverrides`, keyed by exact Project folder name, not in note frontmatter. The Unassigned subset is stored separately as `unassignedColumns`. Renaming a Project folder requires reviewing its override.

The restriction applies to quick add, inline add, drag-and-drop, context-menu moves, and the move dialog. Unavailable board cells are marked as not used. An existing Idea whose status becomes disabled is not hidden or rewritten: it appears under **Needs attention** so it can be moved to an allowed column. A plain note without a status defaults to the Project's first allowed column, or the first allowed column for Unassigned notes.

### Visibility controls

Right-click any visible workflow stage row header or Project column header on the Projects page and choose **Hide ... from views** to hide it immediately. This works for stage rows and Project columns in the Projects view, for project sections in Priorities, and for mobile project cards. The temporary Needs attention row or column cannot be hidden. A confirmation notice explains that the item can be restored in settings.

Use the eye buttons in settings to hide or restore items in both Priorities and Projects views:

- Each global row under **Note order stages** has an eye button. At least one global row remains visible.
- Each Project under **Project visibility & note order stages** has its own eye button. For example, hiding `Assets` removes that Project column and its Ideas from both views. Tasks linked to its Ideas are also hidden; standalone Tasks and Tasks linked to unassigned Ideas remain visible.

Visibility changes only plugin settings. No files, folders, IDs, statuses, or frontmatter are changed. Hidden Projects remain available when adding Ideas or Tasks, and hidden statuses remain valid for capture and moves. Ideas in a hidden column are intentionally filtered rather than shown under Needs attention. Restore hidden items using the same settings lists, which remain visible even when their board entries are hidden.

These preferences are stored as `hiddenColumns` and `hiddenProjects` in plugin settings. Project visibility is keyed by exact Project folder name, so review it after renaming a folder. Projects page layout preferences (`projectsColumnLimit`, `projectColumnOrder`, and `projectsShowCompleteStage`) also change only the Projects page view; they never hide notes from Priorities, search, or Calendar.

## Fastest migration: folders only

Existing notes do not need frontmatter merely to appear in Skyline.

1. Move each folder that should be a Project directly under `Skyline/`.
2. Keep useful nested folders inside each Project. They become collapsible Idea groups.
3. Move standalone actionable notes into `Skyline/Tasks/`.
4. Move calendar time-box notes into `Skyline/Timeboxes/` and add the schedule fields below.
5. Move unassigned Ideas directly into `Skyline/`, not into a Project folder.
6. Keep the reserved `Skyline/Direction/` folder separate from Project folders. Direction notes are created and updated from the Direction view.
7. Leave notes outside `Skyline/` unchanged if they should remain outside the boards.

With no frontmatter:

- A regular note in a Project or group is an Idea in that Project's first allowed work-order stage, normally `Current`.
- A regular note directly in the root is an unassigned Idea in the first allowed work-order stage for Unassigned notes.
- A regular note in `Tasks/` is a Task with `status: todo`.
- A regular note in `Timeboxes/` is a TimeBox only when it has valid `start_time`, `end_time`, and either `date` or `repeat_days`. Explicit `type: timebox` is recommended for imports.

Add the explicit frontmatter below when you want stable relationships, project outcomes, non-default statuses, priorities, or dates.

## Recommended complete layout

```text
<YourVault>/
  .obsidian/                       # Obsidian configuration; do not migrate or rewrite
  Skyline/                         # rootFolder
    Tasks/                         # tasksFolder; reserved, never a Project
      Book venue.md                # Task linked to an Idea
      Buy stamps.md                # Standalone Task
    Timeboxes/                     # timeboxesFolder; reserved, never a Project
      Dentist.md                   # General Event
      Work Hours.md                # Recurring Project Hours block
      Weekend Play.md              # Recurring Play block
    Direction/                     # reserved Direction area; never a Project
      Direction.md                 # Live Goals & Habits matrix (type: direction)
      Log/
        2026-12-17.md              # Journey snapshot (type: direction-log)
    Content/                       # Project column on the Projects page
      Content.md                   # Optional Project note, recommended for full metadata
      YouTube/                     # Idea group
        Shorts/                    # Nested Idea group
          Launch short.md          # Idea
        Long-form idea.md          # Idea in the YouTube group
      Blog/                        # Another Idea group
        Plugin announcement.md     # Idea
      Loose idea.md                # Ungrouped Idea in Content
    Home renovation/               # Another Project column
      Home renovation.md           # Project note
      Paint hallway.md             # Ungrouped Idea
    Quick thought.md               # Unassigned Idea, directly under the root
  Reference/                       # Outside the root; ignored by Skyline
  Attachments/                     # Outside the root; ignored by Skyline
```

Only `.md` files become Skyline entities. Images, PDFs, and other attachments remain ordinary vault files and can stay in their existing locations.

## Folder rules

| Location or folder | Skyline interpretation |
|---|---|
| `<root>/<Project>/` | A Project (a column on the Projects page), even without a Project note. |
| `<root>/<Project>/<Group>/` | A collapsible group inside that Project's cells. |
| Deeper nested folders | Nested groups, with no fixed depth limit. |
| `<root>/<Tasks>/` | Task storage, excluded from Project discovery. |
| `<root>/<Timeboxes>/` | Calendar time-box storage (`type: timebox`), excluded from Project discovery. |
| `<root>/<Direction>/` | Direction matrix and Journey log storage (`type: direction` and `type: direction-log`), excluded from Project and Idea discovery. |
| A note directly in `<root>/` | An unassigned Idea with no Project. |
| A note directly in a Project folder | An ungrouped Idea in that Project. |
| A note inside a group folder | An Idea whose group comes from its path. |
| A folder whose name starts with `.` | Excluded from Project and group discovery. |
| Anything outside a non-empty root | Not read by Skyline. |

Important details:

- The Tasks, Timeboxes, and Direction folder names are matched case-insensitively, but use the exact configured names for clarity.
- Keep Task and TimeBox notes directly in their reserved folders. Nested folders do not create board groups.
- The Direction folder is fixed as `Direction/` directly below the configured root. Do not use it as a Project folder.
- Project and group membership comes from the path. Do not create folders named after work-order or legacy stages such as `Current`, `Next`, `Done`, `Inbox`, or `Draft` unless you intentionally want them to be groups.
- Filenames supply note titles. A separate `title` frontmatter property is not used.
- Use one Project note at most per Project folder. Skyline creates `<Project>.md`, or `_project.md` if that filename is already occupied.

## Note types and frontmatter

YAML frontmatter starts and ends with `---` at the top of a Markdown file. Preserve the existing body and any unrelated properties when adding Skyline fields.

### Project note

A Project note is optional. Without one, the folder is an implicit active Project. Add one to store an outcome, archive the Project, or use stable explicit IDs.

Location: directly inside its Project folder, not inside a group.

```yaml
---
type: project
id: proj_content_01
outcome: Publish a consistent weekly video series
status: active
lane: current
colour: blue
---
```

| Field | Required | Values and behaviour |
|---|---|---|
| `type` | Yes, for a Project note | Must be `project`. |
| `id` | Recommended | A unique stable string. Skyline generates IDs beginning with `proj_`. |
| `outcome` | No | Free text displayed with the Project. |
| `status` | No | `active` or `archived`; defaults to `active`. Archived Projects are hidden unless enabled in settings. |
| `lane` | No | `current`, `next`, or `done`; defaults to `current` (or `done` for archived Projects without a lane). Projects with the same lane are grouped in that box on the Projects page. |
| `colour` | No | Accent colour: `red`, `orange`, `yellow`, `green`, `blue`, or `purple`. Omit for none. `color` is accepted as an alias. |

The note's filename becomes its display title. Naming it after its folder, as in `Content/Content.md`, is the clearest convention.

### Idea note

An Idea can live in a Project, any nested Project group, or directly in the root. `type: idea` is recommended for an explicit migration but is not required for ordinary notes.

Minimal Idea, with no frontmatter:

```markdown
# Launch short

The existing note body, links, attachments, and checklists remain unchanged.
```

Fully described Idea:

```yaml
---
type: idea
id: idea_launch_01
project_id: proj_content_01
status: Current
colour: purple
in_priorities: true
start: 2026-12-10
due: 2026-12-20
tags: [video, launch]
estimate: 3h
---
# Launch short

- [x] Outline the hook
- [ ] Record the first draft
```

| Field | Required | Values and behaviour |
|---|---|---|
| `type` | No | Omit for plain Obsidian notes (`idea` is accepted for backwards compatibility). Do not use `project`, `task`, or `timebox` on a Note. |
| `id` | Optional; added automatically when linked | A unique stable string stamped automatically if a Task or TimeBox links to this note. |
| `project_id` | No | Optional parent Project `id`; omitted by default since folder location determines the Project. |
| `status` | No | One configured note order stage allowed for this Project (`Current`, `Next`, or `Archive` by default). Missing status defaults to the Project's first allowed stage. Matching is case-sensitive. Legacy `Inbox`, `Draft`, and `Organised` values map into these rows; old `Archive` stays in Archive and all legacy stage names are shown as tags on the note. |
| `colour` | No | `red`, `orange`, `yellow`, `green`, `blue`, or `purple`. Omit for none. `color` is accepted as an alias. |
| `in_priorities` | No | Boolean `true` pins the Idea to Priorities. Omit it or set `false` to leave it unpinned. |
| `start` | No | Prefer `YYYY-MM-DD`. |
| `due` | No | Prefer `YYYY-MM-DD`. |
| `tags` | No | YAML list, comma-separated string, or space-separated string. Inline `#tags` are also read. Each tag appears as a coloured pill in place of priority and keeps its own colour across notes. |
| `estimate` | No | Free text such as `30m`, `3h`, or `2 days`. |
| `completed` | No | Normally managed by Skyline when entering or leaving the complete column. |
| `archived` | No | Boolean `true` excludes the note from Projects. Prefer the `Done` status for normal board completion. |

Notes use tags instead of priority. A legacy `priority` value on a Note is ignored (and is not shown as a custom property); Tasks still use `priority`.

When loading older notes, `Inbox` maps to `Next`, `Draft` and `Organised` map to `Current`, and `Archive` stays in `Archive` (an interim `Done` value also maps to `Archive`). The original stage name is kept visible as a coloured tag on that specific note. Notes outside projects appear directly inside the Current, Next, and Done boxes alongside project cards (Archive notes in Done), so old archived notes can simply exist without belonging to a Project. The underlying frontmatter is not rewritten until you move or edit the note.

An unknown or project-disabled Idea status is not discarded. It appears in the temporary **Needs attention** row (or column in single-project views) so it can be remapped.

Markdown `- [ ]` and `- [x]` checklist items supply checklist progress on an Idea card. When note content is visible, the boxes render on the card and can be toggled directly; Skyline updates the original Markdown line and refreshes the progress count. They are not automatically separate Skyline Task notes.

### Task note

Put Tasks in `<root>/Tasks/`. A regular note there is automatically a Task, but explicit metadata is recommended for linked or dated Tasks.

Standalone Task:

```yaml
---
type: task
id: task_buy_stamps_01
status: todo
---
```

Task linked to the example Idea above:

```yaml
---
type: task
id: task_book_venue_01
idea_id: idea_launch_short_01
status: in-progress
priority: high
colour: orange
due: 2026-12-12
---
Book the venue and confirm the recording time.
```

| Field | Required | Values and behaviour |
|---|---|---|
| `type` | No inside `Tasks/`; recommended | Use `task`. An explicit `type: task` is also recognised elsewhere under the root, but the Tasks folder is the canonical location. |
| `id` | Recommended | A unique stable string. Skyline generates IDs beginning with `task_`. |
| `idea_id` | No | The linked Idea's exact `id`, not its filename or path. Omit it for a standalone Task. |
| `status` | No | `todo`, `in-progress`, or `done`; defaults to `todo`. `in progress` is also accepted. |
| `bucket` | No | Priorities task bucket: `current` or `next`; defaults to `next`. Legacy `due-soon` maps to `current`, and `later` maps to `next`. |
| `priority` | No | `high`, `medium`, or `low`. |
| `colour` | No | `red`, `orange`, `yellow`, `green`, `blue`, or `purple`. Omit for none. `color` is accepted as an alias. |
| `due` | No | Prefer `YYYY-MM-DD`. |
| `completed` | No | Normally managed by Skyline when a Task is marked done or reopened. |

**Never add `project_id` or `project` to a Task.** Its Project is derived through `idea_id` and the linked Idea. This allows every linked Task to follow an Idea automatically when that Idea changes Project.

### TimeBox / calendar event note

Calendar events and schedules are Markdown notes in `<root>/Timeboxes/` with `type: timebox`. Use `mode: event` for a general event; there is no separate `type: event`. One note can create one event or a recurring series. The filename supplies the display title and the Markdown body is optional session notes. Use TimeBoxes for timed calendar events; an Idea's `start` and `due` fields remain card metadata and do not create calendar time-boxes.

**General event:**

```yaml
---
type: timebox
id: tb_dentist_01
mode: event
colour: orange
date: 2026-12-10
start_time: 14:00
end_time: 15:00
timezone: Europe/London
---
```

**Idea focus, one-off:**

```yaml
---
type: timebox
id: tb_launch_focus_01
mode: idea
idea_id: idea_launch_short_01
task_id: task_book_venue_01
date: 2026-12-12
start_time: 09:00
end_time: 10:30
timezone: Europe/London
---
Prepare the launch recording.
```

**Project Hours, weekdays:**

```yaml
---
type: timebox
id: tb_content_hours_01
mode: projects
date: 2026-12-01
start_time: 09:00
end_time: 17:00
timezone: Europe/London
repeat_days: [mon, tue, wed, thu, fri]
included_projects: [proj_content_01]
---
```

**Play, recurring with one skipped occurrence:**

```yaml
---
type: timebox
id: tb_weekend_play_01
mode: play
date: 2026-12-05
start_time: 14:00
end_time: 16:00
repeat_days: [sat, sun]
skipped_dates: [2026-12-12]
---
Open time for a suitable idea.
```

| Field | Required | Values and behaviour |
|---|---|---|
| `type` | Recommended | Use `timebox` for imports. |
| `id` | Recommended | Unique stable ID beginning with `tb_`. |
| `mode` | Yes for imports | `event`, `idea`, `projects`, or `play`. |
| `colour` | No | `red`, `orange`, `yellow`, `green`, `blue`, or `purple`. Omit for none. `color` is accepted as an alias. |
| `date` | One-off: yes; recurring: recommended | Source-local `YYYY-MM-DD`. Recurrences do not occur before this anchor date. Omit only for recurrence without a start boundary. |
| `start_time` | Yes | Local wall time `HH:mm`, 24-hour format. |
| `end_time` | Yes | Local wall time `HH:mm`. If not later than `start_time`, the event ends the next day. |
| `timezone` | No | IANA name such as `Europe/London`, `America/New_York`, or `UTC`. Omit to use the configured default timezone. |
| `repeat_days` | One-off: omit; recurring: yes | Any of `mon`, `tue`, `wed`, `thu`, `fri`, `sat`, `sun`. YAML list or comma-separated string. |
| `skipped_dates` | No | Source-local occurrence dates to skip, useful for calendar exceptions. |
| `idea_id` | Required for `idea` mode; optional for other modes | Exact ID of the linked Idea. Only `mode: idea` enables Idea focus filtering; other modes treat it as a quick-access attachment. |
| `task_id` | No; `idea` mode only | Optional exact ID of one active Task belonging to `idea_id`. It gives the block a single-action Focus target. Omit it for whole-note Focus and choose a linked Task when starting. |
| `note` | No | Optional attached vault note (wikilink such as `[[Trips/Herat 2026]]` or vault path). |
| `included_projects` | `projects` mode only | Project IDs to include; use literal `unassigned` for root-level Ideas. |
| `excluded_projects` | `projects` mode only | Project IDs to exclude; `unassigned` is also accepted. |

Import rules:

- Times are local to the TimeBox's `timezone`, not UTC timestamps. For UTC source events, use `timezone: UTC` or convert them deliberately.
- Project Hours must have at least one included or excluded Project to be useful. Includes restrict focus to those Projects; excludes allow everything else. Do not put the same ID in both lists.
- `idea_id` is required for `idea` mode and optional as an attachment on `event`, `play`, and `projects` modes. `note` is an optional vault note link on any mode. Project rule lists belong only to `projects` mode.
- `task_id` belongs only to `idea` mode and must reference a Task whose own `idea_id` exactly matches the TimeBox's `idea_id`. Do not link standalone Tasks or completed Tasks. A missing, completed, or mismatched Task is invalid and does not fall back to whole-note task filtering. If whole-note and task-specific Focus blocks overlap, their valid task visibility is combined.
- `skipped_dates` uses the occurrence's date in the TimeBox timezone. This matters for overnight events.
- Weekly recurrence is supported directly. For monthly/yearly rules, recurrence counts/end dates, or complex calendar exceptions, ask before approximating or splitting the series. Do not silently discard them.

### Direction and Journey notes

Direction is stored as ordinary Markdown in `<root>/Direction/`. The live matrix lives in `Direction.md`; each Journey snapshot lives in `Log/YYYY-MM-DD.md`. Neither folder nor note appears as a Project or Idea.

The live note uses `type: direction` and four sections in matrix order. Rows hold either plain list items (`-`) or checklist items (`- [ ]` / `- [x]`):

```markdown
---
type: direction
---

## General Goal
- Live a deliberate life

## General Habit
- Plan the week on Sunday

## Specific Goal
- Ship the portfolio

## Specific Habit
- [ ] Walk twenty minutes
- [x] Read ten pages
```

Journey snapshots repeat the same four sections and add `type: direction-log`, the local `date` in `YYYY-MM-DD`, and `logged_at` (UTC ISO timestamp):

```yaml
---
type: direction-log
date: 2026-12-17
logged_at: 2026-12-17T09:30:00.000Z
---
```

Pressing **Log** in Direction records the full matrix into today's snapshot using the configured default timezone. Checked checklist items under **Specific Habit** move out of the live Specific Habit list and appear ticked in that day's log. Logging again on the same day updates the snapshot with the current matrix while keeping earlier checked Specific Habit items logged for that day. Journey is read-only: past snapshots can be reviewed but logging never automatically restores them. There are no streaks, percentages, or shaming metrics.

## Relationship and consistency rules

The data model is:

```text
Project  1 ---- 0..*  Idea  1 ---- 0..*  Task
                       Idea  1 ---- 0..*  TimeBox (mode: idea)
Project Hours TimeBoxes reference Project IDs or "unassigned"
```

A Note Focus TimeBox may additionally reference one Task through `task_id`. That Task must belong to the same Idea as the TimeBox. This optional relationship never moves a Task or changes its derived Project.

For a fully linked migration:

1. Give every Project note a unique `id`.
2. Set each project-owned Idea's `project_id` to its Project note's `id`.
3. Give every linked Idea a unique `id`.
4. Set each linked Task's and Idea-focus TimeBox's `idea_id` to that Idea's `id`.
5. For task-specific Note Focus, set its optional `task_id` to an active Task whose `idea_id` matches the TimeBox.
6. Set Project Hours `included_projects` and `excluded_projects` to Project IDs, or the literal `unassigned`.
7. Give every TimeBox a unique `tb_` ID and keep all IDs unchanged when renaming or moving notes.

A valid stored `project_id` takes precedence over an Idea's folder. If the stored ID is missing or unknown, Skyline falls back to the folder. Therefore, when an agent moves an Idea to another Project, it must update `project_id` as well as the path. For an unassigned Idea, it must remove `project_id`.

Custom frontmatter properties are allowed. Preserve them during migration; Skyline displays non-reserved scalar and list properties on cards.

## Safe migration procedure

An agent or person migrating an existing vault should follow this order:

1. **Read the actual settings.** Confirm `rootFolder`, `tasksFolder`, `timeboxesFolder`, `defaultTimezone`, `columns`, `completeColumn`, `projectColumnOverrides`, and `unassignedColumns`. If available, local settings are in `.obsidian/plugins/skyline/data.json`; do not otherwise edit `.obsidian/`.
2. **Back up the vault.** Use a full copy or a committed Git snapshot that includes the notes.
3. **Inventory before moving.** List Markdown notes, folders, existing `type` and `id` values, statuses, links, attachments, filename collisions, and supplied calendar files or event details.
4. **Propose a mapping.** For each item, record its old path, new path, entity type, status, and parent IDs. For TimeBoxes, also record mode, local date/times, timezone, recurrence, exceptions, and linked Idea or Project rules. Ask about ambiguous classifications or schedules instead of guessing.
5. **Map old statuses deliberately.** Use the configured note order stages allowed for each Idea's Project and for Unassigned files (`Current`, `Next`, `Archive` by default), or the valid Task statuses. Legacy Idea stages `Inbox`, `Draft`, `Organised`, and `Archive` are mapped to note order rows and kept as note tags. Notes outside projects can remain at the root and appear directly inside the Current, Next, and Done boxes alongside project cards, with Archive notes in Done. Do not put Idea stages such as `Draft` on Tasks or Task statuses such as `done` on Ideas.
6. **Preserve content.** Keep Markdown bodies, unknown frontmatter, tags, aliases, and attachment locations. Add or change only the fields required by the approved mapping.
7. **Avoid data loss.** Never overwrite a destination file. Resolve same-name collisions explicitly. Keep existing IDs unless they collide; never reuse an ID for two entities.
8. **Preserve links.** Prefer moving or renaming through Obsidian so it can update links. If using filesystem tools, update affected wikilinks, Markdown links, embeds, and link aliases, then verify them in Obsidian.
9. **Create relationships after IDs exist.** Write Project, Idea, and Task IDs before writing `project_id`, Task or Idea-focus `idea_id`, optional Note Focus `task_id`, and Project Hours rule lists.
10. **Report and verify.** Provide the final mapping and any skipped or ambiguous notes or events. Reload Skyline and check Priorities, Projects, and Calendar, including recurring events and timezone conversion.

Do not automatically migrate every vault note. Reference material, templates, daily notes, and attachment folders can remain outside the Skyline root. Do not convert Markdown checklists into Task notes unless the user asks for that extra transformation.

## Copyable prompt for a migration agent

Give this prompt and your notes, task lists, calendar files, or event details to an agent with vault access:

```text
Migrate my Obsidian notes, tasks, ideas, calendar events, and time-boxes into Skyline.

Read docs/VAULT_STRUCTURE.md if available and follow it. Confirm my actual settings in .obsidian/plugins/skyline/data.json, especially rootFolder, tasksFolder, timeboxesFolder, defaultTimezone, columns, projectColumnOverrides, and unassignedColumns. Defaults are Skyline/, Tasks/, Timeboxes/, Current/Next/Archive, and the system timezone.

Start in dry-run mode:
1. Verify that a complete restorable backup exists before writing anything.
2. Inventory my notes and supplied ICS, CSV, or other event data. Preserve bodies, custom frontmatter, links, embeds, attachments, and existing unique IDs.
3. Show the proposed old -> new path and entity mapping. Include each Idea's status and project_id, each Task's idea_id, and each TimeBox's mode, local date/times, timezone, recurrence, exceptions, and linked IDs. Include collisions and unsupported recurrence. Do not write until I approve; never invent missing details.

After approval:
1. Create the root, Tasks, Timeboxes, Project, and approved group folders without overwriting files. Put Ideas in their Project/group or directly in the root, Tasks in Tasks/, and TimeBoxes in Timeboxes/. Never treat Direction/ as a Project.
2. Use one optional Project note per Project with type: project, a unique proj_ ID, outcome, and status: active or archived.
3. Give linked Ideas unique idea_ IDs and allowed statuses. Set project_id to the parent Project ID or remove it for unassigned Ideas. Set in_priorities: true only when I requested pinning. Update both path and project_id when moving an Idea.
4. Give Tasks unique task_ IDs and status todo, in-progress, or done. Use idea_id for an optional parent Idea; never add project_id or project to a Task.
5. Give every TimeBox type: timebox and a unique tb_ ID. Write valid start_time and end_time in HH:mm. One-off events require date in YYYY-MM-DD. Use local wall times and an IANA timezone, or omit timezone to use my default. If end_time is not later than start_time, Skyline treats it as overnight.
6. Use mode: event for general events, mode: idea with the linked Idea's exact idea_id, mode: projects with included_projects and/or excluded_projects containing Project IDs or the literal unassigned, and mode: play for open slots. For task-specific Note Focus, add optional task_id only when it names an active Task with the same idea_id. Keep fields from other modes out of each note.
7. For recurrence, use repeat_days containing only mon, tue, wed, thu, fri, sat, or sun. A recurring date is the source-local first eligible occurrence. Put skipped source-local occurrence dates in skipped_dates. Map calendar exceptions such as EXDATE carefully, including overnight events.
8. For UTC events use timezone: UTC or convert deliberately. Do not silently drop monthly/yearly recurrence, counts, end dates, or other unsupported rules; ask me before splitting or approximating them.
9. Prefer Obsidian moves so links update. Otherwise update affected wikilinks, Markdown links, embeds, and aliases. Never overwrite a destination, duplicate an ID, or silently discard an item. Do not convert checklists into Tasks unless I request it.
10. Leave existing Direction/ notes (type: direction and type: direction-log) untouched unless I explicitly ask you to migrate them. Keep the reserved Direction/ folder directly below the root.

Finish with:
- A concise report of imported, moved, skipped, and ambiguous items.
- All created proj_, idea_, task_, and tb_ IDs and their relationships.
- Confirmation that references resolve, statuses are allowed, every TimeBox has the required schedule fields, and recurrence/timezone conversion was checked.
- Confirmation that nothing was overwritten and links and attachments were checked.
- Instructions to reload Obsidian and verify Priorities, Projects, Calendar, and Direction.
```

## Post-migration checklist

- [ ] The configured root exists and contains the intended Project folders.
- [ ] `Tasks/`, `Timeboxes/`, and `Direction/` are directly below the root and are not intended as Projects.
- [ ] Every Project-owned Idea is below the intended Project folder.
- [ ] Every moved Idea has a correct or removed `project_id`.
- [ ] Every linked Idea has an `id`, and each Task's or Idea-focus TimeBox's `idea_id` matches it exactly.
- [ ] Every optional Note Focus `task_id` names an active Task with the same `idea_id`; other TimeBox modes do not contain `task_id`.
- [ ] No Task contains `project_id` or `project`.
- [ ] Every TimeBox has a unique `tb_` ID, valid mode and local start/end times, and a date for one-off events.
- [ ] Recurrences use valid weekdays, exceptions use source-local skipped dates, and timezones have been checked.
- [ ] Idea-focus links and Project Hours ID lists resolve; Event and Play blocks have no unintended link fields.
- [ ] Idea statuses match configured columns exactly and are allowed for their Projects or Unassigned notes; any Needs attention items are intentional.
- [ ] Task statuses use `todo`, `in-progress`, or `done`.
- [ ] Project notes, if present, are direct children of their Project folders.
- [ ] Note bodies, custom properties, attachments, wikilinks, Markdown links, and embeds still work.
- [ ] Notes intended to stay outside Skyline remain outside the root.
- [ ] Priorities, Projects, Calendar, and Direction have been reloaded and checked, including Month and Year schedules.
