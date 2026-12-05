# Skyline Architecture & Developer Guide

Skyline is designed around three engineering principles:

1. **Plain files first**: Vault folders and YAML frontmatter are the single source of truth. Skyline keeps zero shadow databases.
2. **Pure, testable core**: Path resolution, frontmatter normalization, sorting, and nested group tree construction are pure TypeScript functions with zero DOM or Obsidian runtime dependencies.
3. **Mobile-safe Obsidian APIs only**: Skyline avoids Node.js (`fs`, `path`) and Electron APIs so every feature runs identically on Windows, macOS, Linux, iOS, and Android.

---

## Module Overview

```text
src/
├── types.ts          # Domain interfaces, settings schema, and defaults
├── parser.ts         # Path-to-(project, group) resolver and frontmatter normalizer
├── boardBuilder.ts   # Automatic card comparator, nested group tree builder, and BoardModel assembler
├── vaultService.ts   # MetadataCache snapshot reader + collision-safe file/frontmatter mutations + Undo
├── skylineView.ts    # Primary Obsidian ItemView (swimlane board, focus mode, mobile project list)
├── modals.ts         # QuickAddModal, NewProjectModal, MoveItemModal, TextPromptModal
├── settingsTab.ts    # Obsidian PluginSettingTab for root folder, priority, and workflow columns
└── main.ts           # Plugin lifecycle, view registration, commands, and persistence
```

---

## Data Flow

```text
Obsidian Vault + MetadataCache
        │
        ▼ (zero file content reads)
VaultService.collectSnapshot()
        │  returns RawNoteEntry[] + FolderSnapshot
        ▼
buildBoardModel()  ──►  parseNoteEntry()  ──►  buildCellGroupTree()
        │
        ▼
SkylineView.render()
        │
        ├── Desktop: Swimlane Grid  ◄──►  Focused Project Board
        └── Mobile:  Project List   ───►  Focused Project Board (or Swimlane toggle)
```

### Why `MetadataCache` Matters

Obsidian already parses YAML frontmatter and Markdown task list items (`cache.listItems`) in background workers. `VaultService.collectSnapshot()` reads exclusively from `app.metadataCache.getFileCache(file)`, allowing Skyline to render hundreds of project notes instantaneously without touching disk I/O.

---

## Folder & Group Tree Invariants

1. **Project derivation**: Given `rootFolder` (e.g. `Skyline`), the first folder segment beneath `rootFolder` is the **project** (`Skyline/<Project>/...`). Projects never nest.
2. **Group derivation**: All folder segments between `<Project>` and `<note>.md` form `groupPath` (e.g. `YouTube/Shorts`). Notes directly inside `<Project>` have `groupPath = ""` (ungrouped).
3. **Unassigned derivation**: Notes directly inside `rootFolder` (`Skyline/note.md`) have `project = null` and appear in the **Unassigned** row.
4. **Cell tree visibility**:
   - A cell with zero grouped items renders a flat card stack (no group headers).
   - A group node is included in a `(project, status)` cell if and only if `subtreeCount > 0` for that status.
   - Parent container folders remain visible when only deeper child folders hold cards in that status.
   - Sibling groups sort alphabetically; ungrouped items in a mixed cell render last.
   - Collapse state is persisted per cell (`rowKey::column::groupPath`).

---

## Mutation & Move Semantics

All mutations flow through `VaultService`:

| User Action | File Move (`fileManager.renameFile`) | Frontmatter (`fileManager.processFrontMatter`) |
|---|---|---|
| Drag/move card between columns (same project, dropped on cell) | None — preserves current `groupPath` | Updates `status` (+ sets/clears `completed`) |
| Drag/move card onto a group branch | Moves file to `<root>/<project>/<groupPath>/<file>.md` | Updates `status` if column also changed |
| Drag/move card onto another project row/cell | Moves file to `<root>/<targetProject>/<groupPath>` if that group folder exists in `targetProject`, else `<root>/<targetProject>/<file>.md` | Updates `status` if column also changed |
| Rename group | Renames folder via `fileManager.renameFile` so Obsidian updates all `[[wikilinks]]` | None |

### Collision Protection

Before moving or creating any file, `VaultService` checks `app.vault.getAbstractFileByPath(destination)`. If a file already exists at the target path, Skyline aborts the operation and displays a clear `Notice`—existing notes are never overwritten.

---

## Extending Skyline (Post-v1 Views)

Because `buildBoardModel()` and `parseNoteEntry()` already normalize `start`, `due`, `estimate`, `tags`, `priority`, `completed`, and subtask counts:

- **Table View**: Can consume the parsed `SkylineItem[]` list directly to render sortable/filterable columns without changing the storage or parser layers.
- **Calendar View**: Can filter `SkylineItem[]` where `start || due` is present and render date ranges.
- **Auto-Archive**: Can run once inside `onload()` (after `workspace.onLayoutReady`) checking `completed` dates older than `N` days and setting `archived: true` via `processFrontMatter` (`parseNoteEntry` already skips `archived: true`).
