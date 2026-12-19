# Changelog

All notable changes to **Skyline** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Projects page layout controls**: Choose whether the Projects page shows 3, 4, or 5 Project columns (default 4), toggle the complete stage (`Archive`) as a row, and reset the saved Project column order under **Settings → Skyline → Projects page layout**.

### Changed

- **Transposed Projects page**: Projects now appear as columns and workflow stages as rows. Drag Project column handles to reorder columns with the order saved automatically, keep the top Project columns in view, and reach Projects beyond the limit from the Focus picker, the overflow project picker, or the project context menu. New Projects open as the first column, and per-stage filter, sort, content preview, drag-and-drop, focus, and mobile views continue to work.
- **Archive hidden by default on the Projects page**: The complete stage is omitted as a stage row to keep the board focused. Project counts exclude hidden-stage notes with a tooltip explaining the difference, and a friendly notice with a **Show Archive** button appears in the matrix, Focus view, and mobile project list.

## [0.2.0] - 2026-12-18

### Added

- **Direction and Journey**: A Goals & Habits matrix with General and Specific rows for Goals and Habits, with the Specific Habit cell highlighted. Edit list and checklist items inline, press **Log** to snapshot the full matrix for the day and move checked Specific Habits into that day's log, then review dated snapshots read-only in Journey.
- **Single-action Focus**: Start from any active Task card or Note Focus calendar block. A quiet, mobile-ready view shows only the current Task, working note, next unchecked checklist step, optional countdown, and essential controls. Pause, resume, complete, switch tasks, extend a timed session by 15 minutes, or show the board without losing the session.
- **Task-specific Note Focus time-boxes**: Optional `task_id` frontmatter links a Note Focus block to one Task belonging to its `idea_id`. Starting Focus during the block uses its scheduled end time; starting early or late creates an untimed session, while ordinary whole-note Focus remains supported.
- **Distraction capture**: `Skyline: Capture thought and return` saves an Unassigned note or standalone Later task and restores the previous workspace leaf. The same capture action is available inside Focus.
- **Gentle work-in-progress guidance**: Starting Focus asks before switching and returns other in-progress Tasks to To do. A quiet reminder appears when multiple Tasks are in progress or Next exceeds the configurable limit, which defaults to three and can be disabled with zero.
- **Focus return command**: `Skyline: Return to current Focus session` restores the active session after opening a working note elsewhere in Obsidian.
- **Embedded note editing and task start dates**: Edit the working note directly inside Focus, set `start` dates on Tasks, and stage start-dated Tasks across Priorities buckets until their start date arrives.
- **Priorities timeframes and project schedules**: Switch Priorities between Today, Next 7 days, and Next 30 days across a shared Tasks and Calendar section, schedule project visibility in Active Projects, and open linked Projects from clickable chips.
- **Projects matrix controls**: Filter notes by project, collapse all rows, and filter, sort, and toggle content previews independently for each workflow column. Note cards also show linked Project badges.
- **Rolling Calendar views and refined time-box modal**: Choose period or rolling anchors in Day, Week, Month, and Year views, with rolling Month as the default. Create Focus, Project, and Event time-boxes with a timing card, duration summary, and quick duration presets.
- **Note sorting and per-column limits**: Sort notes with configurable criteria and limit how many notes appear in each matrix column.
- **Checklist promotion and unified quick-add**: Promote checklist items into Tasks and use consistent quick-add flows across views.
- **Material 3 navigation and active counts**: The centred view switcher shows active item counts, with a responsive dropdown on narrow viewports and mobile.

### Changed

- Renamed the Notes view to Projects throughout navigation, commands, and interface copy.
- Simplified time-box modes to Focus, Project, and Event, with legacy Play blocks treated as Focus sessions.
- Reworked the Priorities layout into a shared timeframe bar over side-by-side Tasks and Calendar columns, with compact icon controls and inline schedule hints.
- Refined the Calendar layout with sticky day headers, an all-day task row, and aligned column borders, plus a default rolling month view.
- Updated curated light and dark palettes for WCAG readability, added accent HSL and checkbox variables, and restyled checkboxes across note cards, Focus previews, and Direction.
- Themed modals and improved light theme contrast for headings, icons, dropdowns, and date/time inputs.

### Fixed

- Staged start-dated Tasks across Priorities buckets instead of surfacing them before their start date.
- Fixed light theme contrast issues and curated palette readability on primary and container surfaces.
- Corrected Calendar header alignment and column borders inside the scroll container.
- Fixed mobile Projects focus navigation and in-place project filtering in the Projects matrix.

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
