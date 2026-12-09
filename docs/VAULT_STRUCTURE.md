# Vault structure and migration guide

This is the canonical reference for organising an Obsidian vault for Skyline. It is written for both people and migration agents.

This exact Markdown source is bundled into the installed plugin. Open **Settings → Skyline → Vault structure and migration guide**, or run `Skyline: Open vault structure and migration guide`, to read it offline and copy the migration-agent prompt.

Skyline reads ordinary folders, Markdown files, YAML frontmatter, and Markdown bodies. It does not require a database or a special board file.

## Default configuration

Check **Settings → Skyline** before migrating. The defaults are:

| Setting | Default | Migration meaning |
|---|---|---|
| Root folder | `Skyline` | Only Markdown notes below this folder are included. |
| Tasks folder | `Tasks` | A reserved folder directly below the root. It is never a Project row. |
| Timeboxes folder | `Timeboxes` | A reserved folder directly below the root for Calendar time-box notes. It is never a Project row. |
| Default timezone | System timezone | Timezone used to display the Calendar view. Events in other timezones convert to this view automatically. |
| Workflow columns | `Inbox`, `Draft`, `Organised`, `Archive` | Valid Idea statuses, in board order. |
| Complete column | `Archive` | Entering this column stamps an Idea's `completed` date. |
| Priorities columns | `Draft`, `Organised` | Idea columns shown in Priorities view. |
| Project workflow columns | No overrides | Every Project and the Unassigned row uses all global columns unless given a subset. |
| Hidden columns | None | Global Idea statuses filtered from both views. |
| Hidden projects | None | Project folders and their linked Tasks filtered from both views. |
| Due soon window | `7` days | Controls which dated Tasks appear under Due Soon. |

The root and Tasks folder names are configurable. Replace the names in the examples below if your settings differ. An empty root folder setting means the vault root, so every non-hidden top-level folder except the Tasks folder becomes a Project.

### Per-project workflow subsets

Under **Settings → Skyline → Project visibility & workflow columns**, each existing Project can use all global columns or a selected subset. For example:

- `Journal` can allow only `Organised`.
- `Archive` can allow only `Archive`.
- `Writing` can allow only `Draft` and `Organised`.
- `Unassigned files` can allow only `Inbox` and `Draft` using the first settings row.

Projects and the Unassigned row without an override continue to use every global column, including columns added later. Every restricted Project and the Unassigned row must keep at least one column. Project overrides are stored in plugin settings under `projectColumnOverrides`, keyed by exact Project folder name, not in note frontmatter. The Unassigned subset is stored separately as `unassignedColumns`. Renaming a Project folder requires reviewing its override.

The restriction applies to quick add, inline add, drag-and-drop, context-menu moves, and the move dialog. Unavailable matrix slots are marked as not used. An existing Idea whose status becomes disabled is not hidden or rewritten: it appears under **Needs attention** so it can be moved to an allowed column. A plain note without a status defaults to the Project's first allowed column, or the Unassigned row's first allowed column for an unassigned Idea.

### Visibility controls

Right-click any visible global column header or Project row and choose **Hide ... from views** to hide it immediately. This works for column headers and Project sections in both Priorities and Ideas views, including mobile project cards. The temporary Needs attention column cannot be hidden. A confirmation notice explains that the item can be restored in settings.

Use the eye buttons in settings to hide or restore items in both Priorities and Ideas views:

- Each global column under **Workflow columns** has an eye button. At least one global column remains visible.
- Each Project under **Project visibility & workflow columns** has its own eye button. For example, hiding `Assets` removes that Project row and its Ideas from both views. Tasks linked to its Ideas are also hidden; standalone Tasks and Tasks linked to unassigned Ideas remain visible.

Visibility changes only plugin settings. No files, folders, IDs, statuses, or frontmatter are changed. Hidden Projects remain available when adding Ideas or Tasks, and hidden statuses remain valid for capture and moves. Ideas in a hidden column are intentionally filtered rather than shown under Needs attention. Restore hidden items using the same settings lists, which remain visible even when their board entries are hidden.

These preferences are stored as `hiddenColumns` and `hiddenProjects` in plugin settings. Project visibility is keyed by exact Project folder name, so review it after renaming a folder.

## Fastest migration: folders only

Existing notes do not need frontmatter merely to appear in Skyline.

1. Move each folder that should be a Project directly under `Skyline/`.
2. Keep useful nested folders inside each Project. They become collapsible Idea groups.
3. Move standalone actionable notes into `Skyline/Tasks/`.
4. Move unassigned Ideas directly into `Skyline/`, not into a Project folder.
5. Leave notes outside `Skyline/` unchanged if they should remain outside the boards.

With no frontmatter:

- A regular note in a Project or group is an Idea in that Project's first allowed workflow column, normally `Inbox`.
- A regular note directly in the root is an unassigned Idea in the Unassigned row's first allowed workflow column.
- A regular note in `Tasks/` is a Task with `status: todo`.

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
      Work Hours.md                # Recurring Project Hours block
      Weekend Play.md              # Recurring Play block
    Content/                       # Project row
      Content.md                   # Optional Project note, recommended for full metadata
      YouTube/                     # Idea group
        Shorts/                    # Nested Idea group
          Launch short.md          # Idea
        Long-form idea.md          # Idea in the YouTube group
      Blog/                        # Another Idea group
        Plugin announcement.md     # Idea
      Loose idea.md                # Ungrouped Idea in Content
    Home renovation/               # Another Project row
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
| `<root>/<Project>/` | A Project row, even without a Project note. |
| `<root>/<Project>/<Group>/` | A collapsible group inside that Project's cells. |
| Deeper nested folders | Nested groups, with no fixed depth limit. |
| `<root>/<Tasks>/` | Task storage, excluded from Project discovery. |
| `<root>/<Timeboxes>/` | Calendar time-box storage (`type: timebox`), excluded from Project discovery. |
| A note directly in `<root>/` | An unassigned Idea with no Project. |
| A note directly in a Project folder | An ungrouped Idea in that Project. |
| A note inside a group folder | An Idea whose group comes from its path. |
| A folder whose name starts with `.` | Excluded from Project and group discovery. |
| Anything outside a non-empty root | Not read by Skyline. |

Important details:

- The Tasks folder name is matched case-insensitively, but use the exact configured name for clarity.
- Keep Task notes directly in `Tasks/`. Nested Task folders do not create board groups.
- Project and group membership comes from the path. Do not create folders named after workflow statuses such as `Inbox` or `Draft` unless you intentionally want them to be groups.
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
---
```

| Field | Required | Values and behaviour |
|---|---|---|
| `type` | Yes, for a Project note | Must be `project`. |
| `id` | Recommended | A unique stable string. Skyline generates IDs beginning with `proj_`. |
| `outcome` | No | Free text displayed with the Project. |
| `status` | No | `active` or `archived`; defaults to `active`. Archived Projects are hidden unless enabled in settings. |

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
id: idea_launch_short_01
project_id: proj_content_01
status: Organised
priority: high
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
| `type` | No | Use `idea` for explicitness. Do not use `project` or `task` on an Idea. |
| `id` | Recommended; needed for linked Tasks | A unique stable string. Skyline generates IDs beginning with `idea_`. |
| `project_id` | No | The parent Project's `id`. Omit or remove it for an unassigned Idea. |
| `status` | No | One configured workflow column allowed for this Project. Missing status defaults to the Project's first allowed column. Matching is case-sensitive. |
| `priority` | No | `high`, `medium`, or `low`. |
| `start` | No | Prefer `YYYY-MM-DD`. |
| `due` | No | Prefer `YYYY-MM-DD`. |
| `tags` | No | YAML list, comma-separated string, or space-separated string. Inline `#tags` are also read. |
| `estimate` | No | Free text such as `30m`, `3h`, or `2 days`. |
| `completed` | No | Normally managed by Skyline when entering or leaving the complete column. |
| `archived` | No | Boolean `true` excludes the note from Ideas. Prefer the `Archive` status for normal board completion. |

An unknown or project-disabled Idea status is not discarded. It appears in the temporary **Needs attention** column so it can be remapped.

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
| `priority` | No | `high`, `medium`, or `low`. |
| `due` | No | Prefer `YYYY-MM-DD`. |
| `completed` | No | Normally managed by Skyline when a Task is marked done or reopened. |

**Never add `project_id` or `project` to a Task.** Its Project is derived through `idea_id` and the linked Idea. This allows every linked Task to follow an Idea automatically when that Idea changes Project.

## Relationship and consistency rules

The data model is:

```text
Project  1 ---- 0..*  Idea  1 ---- 0..*  Task
```

For a fully linked migration:

1. Give every Project note a unique `id`.
2. Set each project-owned Idea's `project_id` to its Project note's `id`.
3. Give every linked Idea a unique `id`.
4. Set each linked Task's `idea_id` to that Idea's `id`.
5. Keep IDs unchanged when renaming or moving notes.

A valid stored `project_id` takes precedence over an Idea's folder. If the stored ID is missing or unknown, Skyline falls back to the folder. Therefore, when an agent moves an Idea to another Project, it must update `project_id` as well as the path. For an unassigned Idea, it must remove `project_id`.

Custom frontmatter properties are allowed. Preserve them during migration; Skyline displays non-reserved scalar and list properties on cards.

## Safe migration procedure

An agent or person migrating an existing vault should follow this order:

1. **Read the actual settings.** Confirm `rootFolder`, `tasksFolder`, `columns`, `completeColumn`, `projectColumnOverrides`, and `unassignedColumns`. If available, local settings are in `.obsidian/plugins/skyline/data.json`; do not otherwise edit `.obsidian/`.
2. **Back up the vault.** Use a full copy or a committed Git snapshot that includes the notes.
3. **Inventory before moving.** List Markdown notes, folders, existing `type` and `id` values, statuses, links, attachments, and filename collisions.
4. **Propose a mapping.** For each item, record its old path, new path, entity type, status, and parent IDs. Ask the user about ambiguous Project, Idea, and Task classifications instead of guessing.
5. **Map old statuses deliberately.** Use the configured Idea columns allowed for each Idea's Project and for Unassigned files, or the valid Task statuses. Do not put Idea statuses such as `Draft` on Tasks or Task statuses such as `done` on Ideas.
6. **Preserve content.** Keep Markdown bodies, unknown frontmatter, tags, aliases, and attachment locations. Add or change only the fields required by the approved mapping.
7. **Avoid data loss.** Never overwrite a destination file. Resolve same-name collisions explicitly. Keep existing IDs unless they collide; never reuse an ID for two entities.
8. **Preserve links.** Prefer moving or renaming through Obsidian so it can update links. If using filesystem tools, update affected wikilinks, Markdown links, embeds, and link aliases, then verify them in Obsidian.
9. **Create relationships after IDs exist.** Write Project and Idea IDs before writing `project_id` and `idea_id` references.
10. **Report and verify.** Provide the final mapping and any skipped or ambiguous notes. Reload Skyline and check both Priorities and Ideas views.

Do not automatically migrate every vault note. Reference material, templates, daily notes, and attachment folders can remain outside the Skyline root. Do not convert Markdown checklists into Task notes unless the user asks for that extra transformation.

## Copyable prompt for a migration agent

Replace the bracketed preferences if needed, then give this prompt to an agent that has access to the vault:

```text
Migrate my existing Obsidian vault into Skyline's folder and file structure.

First read the Skyline vault structure and migration guide at docs/VAULT_STRUCTURE.md if it is available. Treat that guide and my actual Skyline settings as the source of truth.

Preferences:
- Skyline root: Skyline (confirm this in Settings or .obsidian/plugins/skyline/data.json)
- Tasks folder: Tasks (confirm the configured name)
- Idea columns: Inbox, Draft, Organised, Archive (confirm the configured columns)
- Complete Idea column: Archive
- Project-specific column subsets: confirm projectColumnOverrides and unassignedColumns; respect every row's allowed columns
- Do not migrate reference notes, templates, daily notes, attachments, or .obsidian unless I explicitly include them.

Start in dry-run mode:
1. Back up the vault or verify that a complete restorable backup exists before any write operation.
2. Inventory the existing folders, Markdown notes, frontmatter, statuses, internal links, and attachments.
3. Propose a Project, Idea, Task, group, and unassigned mapping using Skyline's path rules.
4. Show me a table of old path -> new path, entity type, status, project_id, and idea_id changes. Include collisions and ambiguous notes. Do not move or edit anything until I approve this plan.

After approval:
1. Create the root, Tasks, Project, and approved group folders without overwriting anything.
2. Move Ideas into <root>/<Project>/<optional nested groups>/, unassigned Ideas directly into <root>/, and Tasks into <root>/<Tasks>/.
3. Preserve every note body, existing unrelated frontmatter property, tag, alias, link, embed, and attachment. Change only approved fields.
4. Use one optional Project note per Project with type: project, a unique stable proj_ ID, outcome, and status: active or archived.
5. Give linked Ideas unique stable idea_ IDs. Set Idea status to an exact configured column allowed for its Project and project_id to the parent Project's ID. Remove project_id from unassigned Ideas. Missing Idea statuses may default to the Project's first allowed column, or the Unassigned row's first allowed column for unassigned Ideas.
6. Give Tasks unique stable task_ IDs. Set Task status to todo, in-progress, or done. Link a Task with idea_id containing the exact parent Idea ID. Never put project_id or project on a Task.
7. Preserve existing unique IDs where possible. Never duplicate an ID. Do not link to a filename or path when an entity ID is required.
8. Update both an Idea's path and project_id when its Project changes. A valid project_id overrides the folder, so stale values must not remain.
9. Prefer Obsidian moves so internal links update automatically. If filesystem moves are necessary, update all affected wikilinks, Markdown links, embeds, and aliases without changing their visible labels unnecessarily.
10. Never overwrite a destination note or silently discard a note. Stop and ask about collisions or unclear classifications.
11. Do not turn ordinary Markdown checklist items into separate Task notes unless I explicitly request it.

Finish with:
- A concise migration report listing moved, edited, skipped, and ambiguous notes.
- A list of all created Project, Idea, and Task IDs and their relationships.
- Confirmation that every project_id and idea_id resolves, every Idea status matches a configured column allowed for its Project or Unassigned row, and every Task status is valid.
- Confirmation that no destination files were overwritten and that internal links and attachments were checked.
- Instructions to reload Obsidian and inspect both Skyline Priorities and Ideas views.
```

## Post-migration checklist

- [ ] The configured root exists and contains the intended Project folders.
- [ ] `Tasks/` is directly below the root and is not intended as a Project.
- [ ] Every Project-owned Idea is below the intended Project folder.
- [ ] Every moved Idea has a correct or removed `project_id`.
- [ ] Every linked Idea has an `id`, and each Task's `idea_id` matches it exactly.
- [ ] No Task contains `project_id` or `project`.
- [ ] Idea statuses match configured columns exactly and are allowed for their Projects or Unassigned row; any Needs attention items are intentional.
- [ ] Task statuses use `todo`, `in-progress`, or `done`.
- [ ] Project notes, if present, are direct children of their Project folders.
- [ ] Note bodies, custom properties, attachments, wikilinks, Markdown links, and embeds still work.
- [ ] Notes intended to stay outside Skyline remain outside the root.
- [ ] Both Skyline views have been reloaded and checked.
