# Changelog

All notable changes to **Skyline** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-05

### Added

- **Skyline Swimlane Board**: Single-page overview with global workflow columns (`Inbox`, `Draft`, `Organised`, `Archive` by default) and project/list folder rows plus an `Unassigned` row.
- **Nested Group Trees**: Automatic collapsible subfolder trees inside board cells with subtree item counts, compact indentation, and per-cell remembered collapse states.
- **Quick Capture**:
  - `Skyline: Quick add item` modal with project, nested group autocomplete, status, priority, due date, and effort estimate.
  - Inline `+ Add item` input directly inside board cells and group branches.
  - `Skyline: New project or list` command and modal.
- **Desktop & Mobile Card Movement**:
  - HTML5 drag-and-drop across columns, project rows, and nested group branches.
  - Tap-to-move context menu and `MoveItemModal` for reliable mobile interaction.
  - Collision protection (never overwrites existing notes) and one-click **Undo** toast notifications.
- **Focus & Mobile Views**:
  - Single-project Focus view on desktop and mobile.
  - Dedicated mobile **Projects** overview list leading directly into Focus view, with a toggle for the full swimlane board.
- **Safety & Onboarding**:
  - First-run root folder setup screen inside the board.
  - Automatic `Needs attention` column for notes whose `status` does not match any configured workflow stage.
  - Automatic `completed` date stamping when moving cards into the designated complete column.
- **Settings Tab**: Configure root folder, unassigned scope, default priority, and add/rename/reorder/remove workflow columns.
