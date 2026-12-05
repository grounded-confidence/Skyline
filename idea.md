# Idea: Skyline — a simple board for ideas, projects and todo lists

Name: **Skyline**
Licence: MIT
Status: Idea, requirements gathered

## One-line summary

A simple Obsidian plugin that organises ideas, projects and todo lists on one page: columns are workflow stages, rows are projects or lists, cards can be grouped into nested folders inside each project, and every item is a plain Markdown note.

## Problem

Existing Obsidian options split the need in two. Kanban boards give columns but one board per project, so there is no single overview. Dataview and Bases give overviews but no board interaction. There is no simple, mobile-friendly way to see all projects, lists and stages together.

## Goals

- One page showing every item as a card: columns = status, rows = project or list
- Cards are items: ideas, tasks, content drafts, merch concepts, todo entries. A card can sit in any column and move through the workflow like a Kanban card; the first column is not reserved for ideas
- A row can represent any kind of list: content ideas, merch ideas, todo lists, or a traditional project
- Cards can be grouped into optional nested subfolders inside a project, shown as a collapsible tree within each cell
- Data is plain notes with frontmatter, so it stays portable and works without the plugin
- Works on desktop and mobile
- Simple enough to learn in minutes, comprehensive enough to run real projects
- Open source (MIT) and usable by others from the first release

## Non-goals (version one)

- Recurring items
- Nested projects
- Custom backend, accounts or cloud sync (Obsidian's own sync options cover this)
- Per-project columns
- Dependencies between items
- Team collaboration features

## Core concepts

| Concept | Definition |
|---|---|
| Item / card | One Markdown note. Represents an idea, task, content draft, merch concept, todo entry, etc. |
| Project / list | A folder directly under the configured root folder. Projects do not nest; groups inside them can. A row on the board; can represent a content pipeline, merch list, todo list, etc. |
| Group | An optional nested subfolder inside a project folder. The relative folder path is the group; groups are shared across statuses |
| Status | A column in the global workflow, stored in frontmatter |
| Unassigned | Items outside any project folder, shown in their own row |
| Archive | The final column. Moving an item there marks it complete. A separate hidden `archived` flag is deferred for v1 |

## Grouping within a cell

Groups are real folders, nested as deep as needed, and shared across statuses:

```text
Root/
  Content/                    # project row
    YouTube/                  # group
      Shorts/                 # nested group
        short-idea.md         # card: status Organised
      long-form.md            # card: status Draft
    Blog/                     # group
      post-idea.md            # card: status Inbox
    loose-idea.md             # ungrouped card
```

Folder rules:

- Project = top-level folder under Root
- Group = any nested folder inside the project; the relative folder path is the group path
- A note directly in the project folder is ungrouped
- Status = frontmatter, independent of the folder
- A group can contain cards in different statuses
- Only notes with a `status` property appear on the board
- A subfolder is always a group, never a project row
- Empty folders are allowed; the board shows a group once it contains a card in that status

Visual rules:

- The Skyline board shows each cell as a collapsible tree of groups
- Cells with no groups stay a flat card list; group headers appear only when needed
- A group appears in a cell when it has cards in that status, directly or in a nested group
- Parent groups stay visible as containers when only their children have cards
- Groups belong to the project, not the column: the same tree appears under Draft, Organised and Archive, filtered by status
- Siblings sort alphabetically; Ungrouped sits last
- Group header counts are subtree totals, so collapsed groups still show their size
- Groups are expanded by default; collapse state is remembered per cell
- Indent one compact step per level; truncate long labels with a tooltip
- Moving a card between groups moves the file; moving between statuses only updates frontmatter

## Data model

Each item is a note. The project is derived from its top-level folder, and the group from the relative folder path between the project and the note. Neither is stored in frontmatter.

```yaml
---
status: Organised
priority: medium        # low | medium | high
start: 2026-12-10
due: 2026-12-20
tags: [writing, v1]
estimate: 3h
completed:              # set automatically when moved to the complete column
archived: false         # reserved; hidden archive flag deferred for v1
---
```

- Subtasks are standard Markdown checklists in the note body (`- [ ] item`)
- Default columns: Inbox, Draft, Organised, Archive (one global set, editable in settings)
- One column is marked "complete" (Archive by default) and sets the `completed` date

## Views

1. **Skyline board** (primary, a swimlane board): columns by status, rows by project or list, plus an Unassigned row. Cards are grouped into a collapsible tree by their group folder path. Drag and drop on desktop, tap-to-move fallback on mobile
2. **Table**: sortable and filterable list of all items with every field
3. **Calendar**: items shown as ranges from `start` to `due`

## Behaviour

- **Quick add**: command palette command and a modal. Creates a note in the chosen project and group folder
- **Inline add**: add an item directly from a board cell (column, project and group pre-filled)
- **Moving between columns**: updates `status` (and `completed` if entering the complete column); the group does not change
- **Moving between rows**: moves the note to the target project folder
- **Moving between groups**: moves the note to the target group folder path; the status does not change
- **Auto-archive** (post-v1): on plugin load, items completed more than N days ago get `archived: true`. N is set in settings
- **Archived items** (post-v1): hidden from all views by default, with an option to show them

## Settings

- Root folder for projects
- Global column list, default Inbox / Draft / Organised / Archive (add, rename, reorder, remove; mark one column as "complete", default Archive)
- Default priority
- Auto-archive after N days (0 = off) — post-v1
- Show archived items toggle — post-v1

## Constraints

- Mobile support means using only the Obsidian API (no Node or Electron features)
- No background processes on mobile, so auto-archive (post-v1) would run on load only
- Board performance depends on reading many files; use Obsidian's metadata cache rather than reading files directly

## Risks and trade-offs

| Risk | Mitigation |
|---|---|
| Folder defines project, so moving a file silently changes its project | Document clearly; show project in the item's board card |
| Items with a status not in the column list (after editing columns) | Show them in a "Needs attention" column rather than hiding them |
| Touch drag and drop is unreliable | Tap-to-move menu as the primary mobile interaction |
| Scope creep (three views, mobile, open source at once) | Ship board first, then table, then calendar |
| Auto-archive modifies files without the user acting | Off-by-default option or clear first-run notice; only sets one property |
| Renaming a project folder renames the project | Expected behaviour; document it |
| Moving a card between groups moves a file and can collide with an existing note | Never overwrite; show an error or add a unique suffix; support undo |
| Deep nesting can make narrow board columns cramped | Compact indentation, collapsible branches, truncate long labels with a tooltip |

## Suggested milestones

1. **M1**: Parse items, render the Skyline board, change status by tap-to-move
2. **M2**: Quick add and inline add, drag and drop on desktop, editable columns, nested group tree and collapsible sections
3. **M3**: New project, mobile focus view, collapsible rows, settings
4. **M4**: Polish, empty states, documentation, community plugin submission (v1 release)
5. **Post-v1**: table view and filters, calendar view, auto-archive, manual ordering
6. **Version two**: recurring items (decide completion-based vs schedule-based first)

## V1 scope (proposed)

Must:

- Skyline board with one global set of columns, default Inbox / Draft / Organised / Archive
- Projects and lists as folders, plus the Unassigned row
- Nested group folders and a collapsible group tree within each cell
- Quick add and inline add
- Move cards between columns, rows and groups (desktop drag; mobile tap-to-move)
- New project command
- Settings for root folder, columns and default priority
- Mobile focus view and collapsible rows
- README, licence and community plugin packaging

Later:

- Table view and filters
- Calendar view
- Auto-archive or a hidden archive flag
- Manual card/row ordering
- Recurring items
- Per-project columns

## Open questions

- Archive: is Archive a normal final column, or should moving there also hide the card? Should "complete" be tied to the final position or explicitly marked on one column? Recommendation: normal column, explicitly marked complete (default Archive); defer the separate `archived` flag and auto-archive
- What counts as an item: only notes with a `status` property, or every note inside a project folder? Recommendation: only notes with `status`; quick add sets it
- Group tree visibility: show only groups with cards in that status, or show the full tree with empty groups in every cell? Recommendation: only groups with cards; empty folders live in the file explorer
- Moving a card to another project: preserve the same nested group path if it exists, or move it to the project root? Recommendation: preserve the path if it exists, otherwise project root
- Empty group folders: show them on the board, or only in the file explorer? Recommendation: only in the file explorer until they contain a card
- Group counts: direct cards only, or all cards in the subtree? Recommendation: subtree total, so a collapsed group still shows its size
- Group ordering: alphabetical siblings with Ungrouped last? Recommendation: yes for v1
- Renaming or moving groups: from the board, or only in Obsidian's file explorer? Recommendation: rename from the group context menu; move and re-nest in the file explorer for v1
- How should the board handle many projects and narrow screens? Recommendation: collapsible rows plus a Focus project view; on mobile, a project list leads into Focus
- Is v1 board-only, or does it include table and calendar? Recommendation: board + capture + mobile first
- Should the plugin create project folders? Recommendation: yes, add a "New project" command
- Card ordering within a column: automatic (priority, due date, title) or manual? Recommendation: automatic for v1
- Renaming or removing a column with existing items: migrate them, or show them in "Needs attention"? Recommendation: "Needs attention" for v1
- Default root folder: "Skyline" or "Projects"? Recommendation: first-run picker, default "Skyline"
- Format for `estimate`: free text, or minutes as a number? Recommendation: free text for v1
- Row moves: confirmation, or a toast with undo?

## Principles

- Plain files first: the data must outlive the plugin
- Simple by default, configurable only where needed
- Every feature must work on mobile or be hidden there
