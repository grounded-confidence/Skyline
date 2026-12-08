export type Priority = "high" | "medium" | "low" | "";
export type ProjectStatus = "active" | "archived";
export type TaskStatus = "todo" | "in-progress" | "done";
export type ActiveViewMode = "priorities" | "ideas";
export type EntityType = "project" | "idea" | "task";

export const NEEDS_ATTENTION_COLUMN = "Needs attention";
export const UNASSIGNED_ROW_KEY = "unassigned";
export const UNASSIGNED_LABEL = "Unassigned";

export interface SkylineSettings {
	/** Root folder containing project folders (e.g. "Skyline"). Empty string means vault root. */
	rootFolder: string;
	/** Folder name (inside the root) that holds task notes. Never treated as a project. */
	tasksFolder: string;
	/** Whether the user has confirmed initial root folder setup. */
	hasCompletedSetup: boolean;
	/** View shown when Skyline opens. */
	defaultView: ActiveViewMode;
	/** Ordered list of global workflow status columns for ideas. */
	columns: string[];
	/** Column that marks an idea complete (sets `completed` date). Empty string disables stamping. */
	completeColumn: string;
	/** Columns shown in the Priorities view ideas pane. */
	prioritiesColumns: string[];
	/** Optional allowed-column subsets keyed by exact project folder name. */
	projectColumnOverrides: Record<string, string[]>;
	/** Optional allowed-column subset for Ideas directly under the root. Empty means all columns. */
	unassignedColumns: string[];
	/** Global Idea columns filtered from both board views without disabling their statuses. */
	hiddenColumns: string[];
	/** Project folder names filtered from both board views, including their linked Tasks. */
	hiddenProjects: string[];
	/** Tasks due within this many days appear under Due Soon. */
	dueSoonDays: number;
	/** Default priority assigned when creating new items. */
	defaultPriority: Priority;
	/** Whether archived projects appear on the boards. */
	showArchivedProjects: boolean;
	/** Whether cards display rendered Markdown note content. */
	showNoteContent: boolean;
	/** Persisted collapsed row keys. */
	collapsedRows: string[];
	/** Persisted collapsed group keys (`rowKey::column::groupPath`). */
	collapsedGroups: string[];
}

export const DEFAULT_SETTINGS: SkylineSettings = {
	rootFolder: "Skyline",
	tasksFolder: "Tasks",
	hasCompletedSetup: false,
	defaultView: "priorities",
	columns: ["Inbox", "Draft", "Organised", "Archive"],
	completeColumn: "Archive",
	prioritiesColumns: ["Draft", "Organised"],
	projectColumnOverrides: {},
	unassignedColumns: [],
	hiddenColumns: [],
	hiddenProjects: [],
	dueSoonDays: 7,
	defaultPriority: "medium",
	showArchivedProjects: false,
	showNoteContent: false,
	collapsedRows: [],
	collapsedGroups: [],
};

export interface CustomProperty {
	key: string;
	value: string;
}

/**
 * Raw metadata for a single Markdown file from Obsidian's MetadataCache,
 * decoupled from Obsidian classes so pure functions can be unit tested.
 */
export interface RawNoteEntry {
	path: string;
	basename: string;
	frontmatter?: Record<string, unknown>;
	/** Inline `#tags` extracted from the Markdown body */
	inlineTags?: string[];
	subtasksTotal: number;
	subtasksDone: number;
}

export interface SkylineProject {
	id: string;
	title: string;
	/** Folder name directly under the root */
	folderName: string;
	/** Vault path of the project folder */
	folderPath: string;
	/** Vault path of the project note (empty when implicit) */
	path: string;
	outcome: string;
	status: ProjectStatus;
	/** True when the folder has no project note yet */
	isImplicit: boolean;
}

export interface SkylineIdea {
	id: string;
	path: string;
	title: string;
	/** Resolved project id (null when Unassigned). Set by the workspace builder. */
	projectId: string | null;
	/** Top-level folder name under the root, or null when directly in the root */
	folderProjectName: string | null;
	groupPath: string;
	groupSegments: string[];
	status: string;
	isNeedsAttention: boolean;
	priority: Priority;
	start: string | null;
	due: string | null;
	tags: string[];
	estimate: string | null;
	completed: string | null;
	subtasksTotal: number;
	subtasksDone: number;
	customProperties: CustomProperty[];
	linkedTaskCount: number;
	linkedTaskDoneCount: number;
}

/** A task never stores its project: it is derived through its idea. */
export interface SkylineTask {
	id: string;
	path: string;
	title: string;
	status: TaskStatus;
	ideaId: string | null;
	priority: Priority;
	due: string | null;
	completed: string | null;
	customProperties: CustomProperty[];
}

export interface ResolvedTask {
	task: SkylineTask;
	idea: SkylineIdea | null;
	/** Derived from idea.projectId, never stored on the task */
	project: SkylineProject | null;
}

export interface GroupTreeNode {
	name: string;
	fullPath: string;
	depth: number;
	directItems: SkylineIdea[];
	children: GroupTreeNode[];
	subtreeCount: number;
}

export interface BoardCell {
	rowKey: string;
	projectId: string | null;
	projectFolderName: string | null;
	column: string;
	isNeedsAttentionColumn: boolean;
	groups: GroupTreeNode[];
	ungroupedItems: SkylineIdea[];
	totalCount: number;
}

export interface BoardRow {
	/** `project:<id>` or `unassigned` */
	key: string;
	name: string;
	project: SkylineProject | null;
	projectId: string | null;
	projectFolderName: string | null;
	isUnassigned: boolean;
	totalItems: number;
	/** Columns available to this row, including Needs attention only when required. */
	columns: string[];
	/** Relative subfolder paths inside the project (including empty ones) */
	knownGroups: string[];
	cells: Map<string, BoardCell>;
}

export interface IdeasBoardModel {
	rootExists: boolean;
	columns: string[];
	hasNeedsAttention: boolean;
	rows: BoardRow[];
	totalItems: number;
}

export interface PrioritiesModel {
	columns: string[];
	rows: BoardRow[];
	dueSoonTasks: ResolvedTask[];
	otherTasks: ResolvedTask[];
	doneTodayCount: number;
	totalDoneCount: number;
	totalActiveTasks: number;
}

export interface SkylineWorkspaceModel {
	rootExists: boolean;
	projects: SkylineProject[];
	activeProjects: SkylineProject[];
	ideas: SkylineIdea[];
	tasks: ResolvedTask[];
	ideasBoard: IdeasBoardModel;
	priorities: PrioritiesModel;
	/** Project folder name to its relative group paths */
	projectGroups: Map<string, string[]>;
}
