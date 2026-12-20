# Idea: Skyline, a simple workspace for priorities, ideas, projects and tasks

Name: **Skyline**
Licence: MIT
Status: Version one in build; wireframes for two views received and requirements gathered

## One-line summary

An Obsidian plugin with two views over plain Markdown notes: a **Priorities view** (what to do now: current tasks beside the ideas being worked on) and an **Ideas view** (Current, Next, and Done project lanes containing project cards and their notes). Projects, ideas and tasks are related notes.

## Problem

Existing Obsidian options split the need in two. Kanban boards give columns but one board per project, so there is no single overview. Dataview and Bases give overviews but no board interaction. There is no simple, mobile-friendly way to see what matters today next to the ideas feeding it, and to see all projects and stages together.

## Goals

- Three views: **Priorities view** (page 1, default), **Ideas view** (page 2), and **Calendar view** (page 3), switchable from the toolbar
- Four related entities: Project, Idea, Task, and TimeBox, each a plain Markdown note
- Priorities view answers "what should I do now?" in one glance
- Ideas view answers "where is everything?" in one glance
- Optional nested groups (folders) inside a project, shown as a collapsible tree in each cell
- Optional per-project and Unassigned-file subsets of the global workflow columns
- Easy column and project visibility controls for focusing the boards
- Data stays portable and works without the plugin
- Works on desktop and mobile
- Simple enough to learn in minutes, comprehensive enough to run real projects
- Open source (MIT) and usable by others from the first release

## Non-goals (version one)

- Recurring items or tasks
- Nested projects
- Custom backend, accounts or cloud sync
- Fully independent column sets per project (optional subsets of the global columns are supported)
- Dependencies between items
- Team collaboration features
- Backwards compatibility with notes that only have a `status` property (a clean data model is preferred)

## Data model

```text
Project  1 ---- 0..*  Idea  1 ---- 0..*  Task
```

| Entity | Fields | Notes |
|---|---|---|
| Project | `id`, `title`, `outcome`, `status`, `lane` | status is `active` or `archived`. `lane` is `current`, `next`, or `done` and places the Project card in a lane on the Projects page. Title is the folder and note name |
| Idea | `id`, `title`, `notes`, `status`, `project_id` | `project_id` is nullable (Unassigned). `notes` is the Markdown body. `status` is a note order row (`Current`, `Next`, or `Archive` by default). Optional: `start`, `due`, `tags`, `estimate`, `completed`. Legacy stages (`Inbox`, `Draft`, `Organised`, `Archive`) become visible coloured tags on the specific note. Notes with no project appear directly inside the Current, Next, and Done boxes alongside project cards, with Archive notes in Done. Tags are also shown as coloured pills in place of priority, each with its own colour |
| Task | `id`, `title`, `status`, `idea_id` | `idea_id` is nullable (standalone task). status is `todo`, `in-progress` or `done`. Optional: `priority`, `due`, `completed` |
| TimeBox | `id`, `title`, `mode`, `date`, `start_time`, `end_time`, `timezone` | Stored in `Skyline/Timeboxes/`. `mode` is `event`, `idea`, `projects`, or `play`. Optional: `repeat_days`, `skipped_dates`, `idea_id`, `task_id`, `included_projects`, `excluded_projects` |

Rule: **a task's project is derived** (`task.idea.project`) and is never stored on the task. Changing an idea's project therefore moves its tasks with it, and a standalone task has no project.

### Vault layout

```text
Skyline/                          # root folder (configurable)
  Tasks/                          # all task notes (configurable name, never a project)
    Book venue.md                 # type: task, idea_id: idea_x1
  Content/                        # project folder
    Content.md                    # project note: type: project, id, outcome, status
    YouTube/                      # optional group (nested folders allowed)
      Shorts/
        Short idea.md             # type: idea, project_id: proj_a1
    loose idea.md                 # ungrouped idea
  Quick thought.md                # idea with no project_id (Unassigned row)
```

### Frontmatter

```yaml
# Project note: Skyline/Content/Content.md
---
type: project
id: proj_a1b2c3d4
outcome: Weekly video series live
status: active
---

# Idea note: Skyline/Content/YouTube/Shorts/Short idea.md
---
type: idea
id: idea_e5f6a7b8
status: Current
project_id: proj_a1b2c3d4
due: 2026-12-20
tags: [writing]
---
Notes live in the Markdown body, including `- [ ]` checklists.

# Task note: Skyline/Tasks/Book venue.md
---
type: task
id: task_c9d0e1f2
status: todo
idea_id: idea_e5f6a7b8
priority: high
due: 2026-12-10
---
```

Identifiers are short prefixed random slugs (`proj_`, `idea_`, `task_`). A folder without a project note is shown as an implicit active project and gets a real project note the first time an idea is added to it.

## Views

### Priorities view (page 1, default)

A split page (wireframe 1):

- **Left, Tasks**: numbered cards with a circular status toggle. Tasks are grouped into collapsible **Current**, **Next**, and **Done** buckets chosen by the user, sorted by due date, then priority within each bucket. Drag a card between buckets to re-bucket it, or drop it on Done to complete it. Each card shows a due badge, priority, and the derived `Project / Idea` link. New tasks default to Next.
- **Right, Ideas**: a dotted canvas with the configured note order rows (default Current, Next, Archive). Standalone notes outside projects appear directly inside the Current, Next, and Done boxes alongside project cards, with Archive notes in Done. Empty cells show a dashed "Empty" slot that still accepts drops. Cards open the note on click and can be dragged between rows.

### Ideas view (page 2)

A matrix (wireframe 2):

- Project cards grouped into draggable Current, Next, and Done lanes; each card contains its notes, and stages such as Inbox, Draft, Organised, and Archive are shown as visible note tags
- Empty cells show a dotted "+ Add idea" box that opens inline add
- Cells with ideas show cards, grouped into a collapsible tree when groups exist
- Toolbar: "New project" and "New idea"
- On mobile a project list leads into a focus view with a switch to the full matrix

### Calendar view (page 3)

- Day and Week hourly time-grids, a six-week Month schedule, and a 12-month Year overview with event markers and direct day/month navigation, all rendered in the user's configured default timezone (blocks scheduled in another IANA timezone automatically convert to the default view timezone, including across midnight and daylight-saving shifts)
- Unified time-box blocks with optional weekly repeat (`Mon-Fri`, `Sat-Sun`, or custom weekdays):
  - **Idea Focus**: links one Idea and optionally one of its Tasks; while active, Priorities focuses on that Idea and either the selected Task or all linked Tasks, and Ideas view focuses on its Project
  - **Project Hours**: sets each Project (plus Unassigned) to Neither, Include, or Exclude; while active, Priorities and Ideas filter accordingly (with a toolbar override toggle), while Calendar always shows the full schedule
  - **Play**: open free-time slot with a Play Picker (Recommended, Neglected, Fits block, and Surprise me shuffle); assigning an Idea to a recurring Play block applies only to that single date

## Behaviour

- **Single-action Focus**: start from any active Task or Note Focus time-box. Show only the Task, linked working note, next unchecked checklist item, optional countdown, and essential session controls. Pause, resume, complete, choose another Task, or extend a timed session by 15 minutes without editing the calendar block.
- **Distraction capture**: save a thought as an Unassigned note or a standalone Next task and restore the previous workspace leaf. Opening a working note does not clear Focus; a command returns to the session.
- **Gentle WIP limits**: ask before switching Focus and return other in-progress Tasks to To do. Warn quietly when more than one Task is in progress or Next exceeds the configurable advisory limit.
- **Quick add idea** and **quick add task**: modals, plus inline add from any Ideas cell and a plus button in the Tasks pane
- **Task toggle**: clicking the circle marks a task done (stamping `completed`); clicking again returns it to todo
- **Move idea between stages**: updates `status` (and `completed` when entering the complete column)
- **Move idea between projects or groups**: moves the file and updates `project_id`; never overwrites; Undo toast
- **Add task from an idea**: card menu entry pre-links `idea_id`
- **Ordering**: ideas by tags, due date, title; tasks by due date, priority, in-progress first, title; done tasks last
- **Needs attention**: an idea whose status is not a configured column appears in a temporary column rather than disappearing

## Settings

- Root folder (default `Skyline`)
- Tasks folder name (default `Tasks`)
- Default view (Priorities or Ideas)
- Projects page lanes (Current, Next, Done) with draggable project cards; project menu includes lane moves on mobile
- Per-project work order subsets (all global stages by default)
- Hidden global columns and hidden projects (nothing hidden by default)
- Priorities rows (which stages appear in Priorities; default Current, Next, Archive)
- Due soon window in days (default 7)
- Advisory Next task limit (default 3; zero disables the reminder)
- Default task priority
- Show archived projects
- Show note content on cards

## Commands

Open Skyline, Open Priorities, Open Ideas, Open Calendar view, New idea, New task, New project, New time-box, Capture thought and return, Return to current Focus session, Toggle note content on cards.

## Constraints

- Mobile support means using only the Obsidian API (no Node or Electron features)
- Read through Obsidian's metadata cache rather than reading files directly
- Every feature must work on mobile or be hidden there

## Risks and trade-offs

| Risk | Mitigation |
|---|---|
| Folder and `project_id` can disagree after a manual file move | The `project_id` wins when it matches a known project; otherwise the folder decides. Documented |
| Items with an unknown status | Shown in a "Needs attention" column |
| Touch drag and drop is unreliable | Tap-to-move menu as the primary mobile interaction |
| Moving between groups can collide with an existing note | Never overwrite; show an error; Undo |
| Tasks linked to a deleted idea | Treated as standalone (no project) |
| A project named like the tasks folder | Rejected on creation; the tasks folder is never a project |

## Milestones

1. M1: data model, parser, workspace builder, tests
2. M2: Ideas matrix, quick add, drag and drop, groups
3. M3: Priorities view, task toggle, task modals
4. M4: settings, mobile focus view, polish, documentation, community plugin submission
5. Post-v1: table view, calendar view, auto-archive, manual ordering
6. Version two: recurring items

## Open questions

- Should archived projects be hidden from the task pane's derived labels? Current answer: no, labels still show
- Should completed tasks older than today be listed anywhere? Current answer: yes, under the collapsible Done bucket
- Should the Tasks pane allow manual ordering? Current answer: automatic for v1

## Principles

- Plain files first: the data must outlive the plugin
- Simple by default, configurable only where needed
- Every feature must work on mobile or be hidden there
