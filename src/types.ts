export type Priority = "high" | "medium" | "low" | "";

export const NEEDS_ATTENTION_COLUMN = "Needs attention";
export const UNASSIGNED_ROW_KEY = "unassigned";
export const UNASSIGNED_LABEL = "Unassigned";

export interface SkylineSettings {
	/** Root folder containing project folders (e.g. "Skyline"). Empty string means vault root. */
	rootFolder: string;
	/** Whether the user has confirmed initial root folder setup. */
	hasCompletedSetup: boolean;
	/** Ordered list of global workflow status columns. */
	columns: string[];
	/** Name of the column that marks an item complete (sets `completed` date). Empty string disables completion stamping. */
	completeColumn: string;
	/** Default priority assigned when creating new items. */
	defaultPriority: Priority;
	/** Whether notes with a `status` outside `rootFolder` should appear in the Unassigned row. */
	includeOutsideRootInUnassigned: boolean;
	/** Whether cards display rendered Markdown note content in addition to title and properties. */
	showNoteContent: boolean;
	/** Persisted collapsed row keys. */
	collapsedRows: string[];
	/** Persisted collapsed group keys (`rowKey::column::groupPath`). */
	collapsedGroups: string[];
}

export const DEFAULT_SETTINGS: SkylineSettings = {
	rootFolder: "Skyline",
	hasCompletedSetup: false,
	columns: ["Inbox", "Draft", "Organised", "Archive"],
	completeColumn: "Archive",
	defaultPriority: "medium",
	includeOutsideRootInUnassigned: false,
	showNoteContent: false,
	collapsedRows: [],
	collapsedGroups: [],
};

/**
 * Raw metadata extracted for a single Markdown file from Obsidian's MetadataCache,
 * kept decoupled from Obsidian classes so pure functions can be unit-tested directly.
 */
export interface CustomProperty {
	key: string;
	value: string;
}

export interface RawNoteEntry {
	path: string;
	basename: string;
	frontmatter?: Record<string, unknown>;
	/** Inline `#tags` extracted from the Markdown body via Obsidian's MetadataCache */
	inlineTags?: string[];
	subtasksTotal: number;
	subtasksDone: number;
}

export interface SkylineItem {
	/** Full vault-relative path (forward slashes), e.g. "Skyline/Content/YouTube/idea.md" */
	path: string;
	/** Display title (note basename without .md) */
	title: string;
	/** Top-level project folder name under rootFolder, or null if Unassigned */
	project: string | null;
	/** Relative folder path inside the project (e.g. "YouTube/Shorts"), or "" if ungrouped */
	groupPath: string;
	/** Path segments of groupPath (e.g. ["YouTube", "Shorts"]) */
	groupSegments: string[];
	/** Trimmed status string from frontmatter */
	status: string;
	/** True when `status` is not in the configured global column list */
	isNeedsAttention: boolean;
	/** Normalized priority */
	priority: Priority;
	/** Optional start date string (YYYY-MM-DD) */
	start: string | null;
	/** Optional due date string (YYYY-MM-DD) */
	due: string | null;
	/** Normalized tags list (without leading #) */
	tags: string[];
	/** Free-text effort estimate (e.g. "3h", "45m") */
	estimate: string | null;
	/** Completion date string (YYYY-MM-DD) if present */
	completed: string | null;
	/** Total Markdown checklist items in the note body */
	subtasksTotal: number;
	/** Checked Markdown checklist items in the note body */
	subtasksDone: number;
	/** Additional user-defined frontmatter properties (key/value pairs) */
	customProperties: CustomProperty[];
}

export interface GroupTreeNode {
	/** Folder name of this level (e.g. "Shorts") */
	name: string;
	/** Full relative group path inside the project (e.g. "YouTube/Shorts") */
	fullPath: string;
	/** Nesting depth (0 = direct subfolder of project) */
	depth: number;
	/** Sorted items directly inside this group folder for the cell's status */
	directItems: SkylineItem[];
	/** Sorted child group folders that contain at least one item in this status */
	children: GroupTreeNode[];
	/** Total number of items in `directItems` plus all `children` subtrees */
	subtreeCount: number;
}

export interface BoardCell {
	rowKey: string;
	project: string | null;
	column: string;
	isNeedsAttentionColumn: boolean;
	/** Nested group tree for groups containing >= 1 card in this cell */
	groups: GroupTreeNode[];
	/** Cards directly inside the project root (or Unassigned) for this status */
	ungroupedItems: SkylineItem[];
	/** Total cards in this cell (grouped + ungrouped) */
	totalCount: number;
}

export interface BoardRow {
	/** Unique row key: `project:<name>` or `unassigned` */
	key: string;
	/** Display title of the row */
	name: string;
	/** Project folder name, or null for Unassigned */
	project: string | null;
	isUnassigned: boolean;
	totalItems: number;
	/** All relative subfolder paths inside this project (including empty ones, for Quick Add / Move menus) */
	knownGroups: string[];
	/** Cell lookup keyed by column name */
	cells: Map<string, BoardCell>;
}

export interface BoardModel {
	/** Whether the configured rootFolder currently exists in the vault */
	rootExists: boolean;
	/** Effective columns to render (configured columns + optional "Needs attention") */
	columns: string[];
	hasNeedsAttention: boolean;
	rows: BoardRow[];
	totalItems: number;
}
