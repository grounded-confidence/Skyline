# Changelog

All notable changes to **Skyline** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Single-action Focus**: Start from any active Task card or Note Focus calendar block. A quiet, mobile-ready view shows only the current Task, working note, next unchecked checklist step, optional countdown, and essential controls. Pause, resume, complete, switch tasks, extend a timed session by 15 minutes, or show the board without losing the session.
- **Task-specific Note Focus time-boxes**: Optional `task_id` frontmatter links a Note Focus block to one Task belonging to its `idea_id`. Starting Focus during the block uses its scheduled end time; starting early or late creates an untimed session, while ordinary whole-note Focus remains supported.
- **Distraction capture**: `Skyline: Capture thought and return` saves an Unassigned note or standalone Later task and restores the previous workspace leaf. The same capture action is available inside Focus.
- **Gentle work-in-progress guidance**: Starting Focus asks before switching and returns other in-progress Tasks to To do. A quiet reminder appears when multiple Tasks are in progress or Next exceeds the configurable limit, which defaults to three and can be disabled with zero.
- **Focus return command**: `Skyline: Return to current Focus session` restores the active session after opening a working note elsewhere in Obsidian.

## [0.1.0] - 2026-12-13

### Added

- **Priorities View**: Dedicated workspace for active Tasks grouped by manual colour-coded task buckets alongside pinned Priority notes, with a two-pane task detail editor for editing tasks and attached notes together.
- **Notes Swimlane Board**: Single-page overview with global workflow columns (`Inbox`, `Draft`, `Organised`, `Archive` by default), project folder rows, collapsible nested subfolder group trees, and an `Unassigned` row.
- **Calendar and TimeBox View**: Day, Week, Month, and Year views backed by plain Markdown notes in `Skyline/Timeboxes/`, supporting single-day and multiday Events, Note Focus sessions, recurring Project Hours (`Include` / `Exclude` / `Neither`), open Play blocks with Play Picker, and per-block IANA timezone conversion.
- **Quick Capture and Bulk Actions**:
  - Unified `New` menu and Command Palette commands for creating notes, tasks, projects, and time-boxes.
  - Inline `+ Add item` capture directly inside board cells and group branches.
  - Multi-select bulk actions, spring-loaded drag expand on collapsed groups, and note/project deletion via Obsidian's trash preference.
- **Desktop and Mobile Card Movement**:
  - HTML5 drag-and-drop across columns, project rows, and nested group branches.
  - Tap-to-move context menu and `MoveItemModal` for reliable mobile interaction.
  - Collision protection (never overwrites existing notes) and one-click **Undo** toast notifications.
- **Focus View, Visibility, and Per-Project Workflows**:
  - Single-project Focus view on desktop and mobile, plus a dedicated mobile **Projects** overview.
  - Per-project workflow column subsets, column/project visibility toggles, and an automatic `Needs attention` column for unrecognised statuses.
  - Automatic `completed` date stamping when moving cards into the designated complete column.
- **Themes, Colours, and Migration Guide**:
  - Obsidian Auto plus four built-in themes (**Cloud Light**, **Warm Sand**, **Slate Dark**, **Forest Dark**) with custom hex overrides and per-entity colour coding.
  - Built-in offline Vault Structure and Migration Guide modal with one-click copy of the migration-agent prompt.
