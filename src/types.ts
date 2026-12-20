export type Priority = "high" | "medium" | "low" | "";
export type ProjectLane = "current" | "next" | "done";
export const PROJECT_LANES: readonly ProjectLane[] = ["current", "next", "done"];
export const PROJECT_LANE_LABELS: Record<ProjectLane, string> = {
	current: "Current",
	next: "Next",
	done: "Done",
};
export type ProjectStatus = "active" | "archived";
export type NamedSkylineColour = "red" | "orange" | "yellow" | "green" | "blue" | "purple";
/** Empty string, one of the named presets, or a custom `#rrggbb` hex colour. */
export type SkylineColour = "" | NamedSkylineColour | `#${string}`;
export type SkylineThemePreset =
	| "auto"
	| "light-cloud"
	| "light-sand"
	| "dark-slate"
	| "dark-forest";

export interface SkylineCustomThemeColours {
	surface: string;
	surfaceContainer: string;
	accent: string;
	text: string;
	border: string;
}

export const DEFAULT_CUSTOM_THEME_COLOURS: SkylineCustomThemeColours = {
	surface: "",
	surfaceContainer: "",
	accent: "",
	text: "",
	border: "",
};
export type TaskStatus = "todo" | "in-progress" | "done";
export type TaskBucket = "current" | "next";
export type ActiveViewMode = "focus" | "priorities" | "ideas" | "calendar" | "direction";
export type FocusTargetType = "task" | "note" | "project";
export type CalendarSubView = "day" | "week" | "month" | "year";
export type CalendarAnchorMode = "period" | "rolling";
export type PrioritiesTimeframe = "day" | "week" | "month";
export type NoteSortBy =
	| "tags"
	| "date-added-desc"
	| "date-added-asc"
	| "date-modified-desc"
	| "due-asc"
	| "name-asc"
	| "name-desc";
export type EntityType = "project" | "idea" | "task" | "timebox";
export type TimeboxMode = "idea" | "event" | "projects" | "play";
export type WeekdayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type ProjectHourRuleState = "neither" | "include" | "exclude";
export type TimeboxFilterOverride = "auto" | "allowed" | "all";
export type ProjectScheduleAction = "show" | "hide";
export type ProjectScheduleMode = "auto" | "show" | "hide";

export interface ProjectScheduleWindow {
	id: string;
	action: ProjectScheduleAction;
	/** Days of the week (`mon`..`sun`). Empty means every day. */
	days: WeekdayKey[];
	/** Start time (`HH:mm`, 24-hour). */
	startTime: string;
	/** End time (`HH:mm`, 24-hour). */
	endTime: string;
}

export interface ProjectPrioritySchedule {
	/** `"auto"` evaluates `windows`, `"show"` always shows, `"hide"` always hides. */
	mode: ProjectScheduleMode;
	windows: ProjectScheduleWindow[];
}

export const WEEKDAY_KEYS: readonly WeekdayKey[] = [
	"mon",
	"tue",
	"wed",
	"thu",
	"fri",
	"sat",
	"sun",
];

export const NEEDS_ATTENTION_COLUMN = "Needs attention";
export const UNASSIGNED_ROW_KEY = "unassigned";
export const UNASSIGNED_LABEL = "Unassigned";
export const PROJECTS_COLUMN_LIMIT_MIN = 3;
export const PROJECTS_COLUMN_LIMIT_MAX = 5;
export const DEFAULT_PROJECTS_COLUMN_LIMIT = 4;

export interface SkylineFocusSession {
	/** What kind of item is being focused. Older saved sessions default to "task". */
	focusType?: FocusTargetType;
	/** Stable ID of the focused task, note, or project. */
	targetId?: string;
	/** Task currently receiving single-action Focus (kept for compatibility). */
	taskId: string;
	/** Optional Note Focus time-box that supplied the session timer. */
	timeboxId: string | null;
	/** Source-local occurrence date for recurring time-boxes. */
	occurrenceDateIso: string | null;
	startedAtMs: number;
	/** UTC end timestamp, or null for an untimed session. */
	endAtMs: number | null;
	paused: boolean;
	/** Remaining time captured when pausing a timed session. */
	pausedRemainingMs: number | null;
	/** Accumulated active focus time in ms prior to the current running segment. */
	elapsedMs?: number;
	/** UTC timestamp when the current running segment started. */
	resumedAtMs?: number;
}

export interface SkylineSettings {
	/** Root folder containing project folders (e.g. "Skyline"). Empty string means vault root. */
	rootFolder: string;
	/** Folder name (inside the root) that holds task notes. Never treated as a project. */
	tasksFolder: string;
	/** Folder name (inside the root) that holds time-box notes. Never treated as a project. */
	timeboxesFolder: string;
	/** Default IANA timezone used to render the Calendar view. Empty string uses system local timezone. */
	defaultTimezone: string;
	/** Default Calendar layout (Day, Week, Month, or Year). */
	calendarSubView: CalendarSubView;
	/** Whether the user has confirmed initial root folder setup. */
	hasCompletedSetup: boolean;
	/** View shown when Skyline opens. */
	defaultView: ActiveViewMode;
	/** Ordered list of global workflow status columns for ideas. */
	columns: string[];
	/** Column that marks an idea complete (sets `completed` date). Empty string disables stamping. */
	completeColumn: string;
	/** Optional allowed-column subsets keyed by exact project folder name. */
	projectColumnOverrides: Record<string, string[]>;
	/** Optional allowed-column subset for Ideas directly under the root. Empty means all columns. */
	unassignedColumns: string[];
	/** Global Idea columns filtered from both board views without disabling their statuses. */
	hiddenColumns: string[];
	/** Project folder names filtered from both board views, including their linked Tasks. */
	hiddenProjects: string[];
	/** Optional manual focus list of project folder names (or `"unassigned"`) shown in Priorities Notes. Empty means all projects (subject to schedules). */
	prioritiesFocusProjects: string[];
	/** Optional per-project visibility schedules (keyed by project folder name or `"unassigned"`) for Priorities Notes. */
	prioritiesProjectSchedules: Record<string, ProjectPrioritySchedule>;
	/** Active Day / Week / Month horizon filter on the Priorities page (controls Current tasks and Timeboxes). */
	prioritiesTimeframe: PrioritiesTimeframe;
	/** Advisory maximum number of active tasks in Next. Zero disables the warning. */
	nextTaskLimit: number;
	/** Maximum number of Projects shown as columns on the Projects page (3 to 5). */
	projectsColumnLimit: number;
	/** Persisted Project folder order for Projects page columns. */
	projectColumnOrder: string[];
	/** Legacy toggle for showing the complete note stage (Archive by default) as a row. */
	projectsShowCompleteStage: boolean;
	/** Current single-action Focus session, if any. Task notes remain the source of truth for status. */
	focusSession: SkylineFocusSession | null;
	/** Default priority assigned when creating new tasks. */
	defaultPriority: Priority;
	/** Whether archived projects appear on the boards. */
	showArchivedProjects: boolean;
	/** Whether cards display rendered Markdown note content. */
	showNoteContent: boolean;
	/** Maximum number of notes shown per project card on the Projects page. Zero shows all. */
	maxNotesPerCell: number;
	/** Ordering used to rank notes on the board and decide which top notes appear first. */
	noteSortBy: NoteSortBy;
	/** Material-inspired Skyline theme preset (Obsidian auto, 2 light, 2 dark). */
	themePreset: SkylineThemePreset;
	/** Optional custom hex colour overrides applied on top of the active theme preset. */
	customThemeColours: SkylineCustomThemeColours;
	/** Persisted collapsed row keys. */
	collapsedRows: string[];
	/** Persisted collapsed Project lane keys on the Projects page (Done is closed by default). */
	collapsedProjectLanes: ProjectLane[];
	/** Persisted collapsed group keys (`rowKey::column::groupPath`). */
	collapsedGroups: string[];
}

export const DEFAULT_SETTINGS: SkylineSettings = {
	rootFolder: "Skyline",
	tasksFolder: "Tasks",
	timeboxesFolder: "Timeboxes",
	defaultTimezone: "",
	calendarSubView: "month",
	hasCompletedSetup: false,
	defaultView: "focus",
	columns: ["Current", "Next", "Archive"],
	completeColumn: "Archive",
	projectColumnOverrides: {},
	unassignedColumns: [],
	hiddenColumns: [],
	hiddenProjects: [],
	prioritiesFocusProjects: [],
	prioritiesProjectSchedules: {},
	prioritiesTimeframe: "week",
	nextTaskLimit: 3,
	projectsColumnLimit: DEFAULT_PROJECTS_COLUMN_LIMIT,
	projectColumnOrder: [],
	projectsShowCompleteStage: true,
	focusSession: null,
	defaultPriority: "medium",
	showArchivedProjects: false,
	showNoteContent: false,
	maxNotesPerCell: 5,
	noteSortBy: "tags",
	themePreset: "auto",
	customThemeColours: { ...DEFAULT_CUSTOM_THEME_COLOURS },
	collapsedRows: [],
	collapsedProjectLanes: ["done"],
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
	/** Creation timestamp in epoch milliseconds (from vault file stat). */
	ctime?: number;
	/** Last modified timestamp in epoch milliseconds (from vault file stat). */
	mtime?: number;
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
	/** Work-order lane used to group projects on the Projects page. */
	lane: ProjectLane;
	colour: SkylineColour;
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
	colour: SkylineColour;
	/** Whether this idea is explicitly sent to the Priorities view. */
	inPriorities: boolean;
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
	/** Creation timestamp in epoch milliseconds. */
	ctime: number;
	/** Last modified timestamp in epoch milliseconds. */
	mtime: number;
}

/** A task never stores its project: it is derived through its idea. */
export interface SkylineTask {
	id: string;
	path: string;
	title: string;
	status: TaskStatus;
	bucket: TaskBucket;
	ideaId: string | null;
	priority: Priority;
	colour: SkylineColour;
	start: string | null;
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
	ideas: SkylineIdea[];
	currentTasks: ResolvedTask[];
	nextTasks: ResolvedTask[];
	doneTasks: ResolvedTask[];
	doneTodayCount: number;
	totalDoneCount: number;
	totalActiveTasks: number;
}

export interface SkylineTimebox {
	id: string;
	path: string;
	title: string;
	mode: TimeboxMode;
	colour: SkylineColour;
	/** Start date (YYYY-MM-DD) in the block's own timezone. Required for one-off blocks; optional for recurring. */
	date: string | null;
	/** Optional inclusive end date (YYYY-MM-DD) in the block's own timezone for multiday time-boxes. */
	endDate: string | null;
	/** Start wall-clock time (`HH:mm`, 24-hour) in the block's own timezone. */
	startTime: string;
	/** End wall-clock time (`HH:mm`, 24-hour) in the block's own timezone. */
	endTime: string;
	/** IANA timezone name for this block. Empty string falls back to user's default timezone. */
	timezone: string;
	/** Optional recurring weekdays (`mon`..`sun`). Empty means one-off on `date`. */
	repeatDays: WeekdayKey[];
	/** Occurrence dates (`YYYY-MM-DD` in block timezone) skipped for a recurring block. */
	skippedDates: string[];
	/** Linked Idea ID (required for `idea` mode; optional attachment for other modes). */
	ideaId: string | null;
	/** Optional linked Task ID for single-action Focus in `idea` mode. */
	taskId: string | null;
	/** Optional attached vault note path or wikilink target (`note` frontmatter). */
	notePath: string | null;
	/** Project IDs (or `"unassigned"`) marked Included when `mode === "projects"`. */
	includedProjects: string[];
	/** Project IDs (or `"unassigned"`) marked Excluded when `mode === "projects"`. */
	excludedProjects: string[];
}

export interface TimeboxOccurrence {
	timebox: SkylineTimebox;
	/** Occurrence date (`YYYY-MM-DD`) in the block's native timezone (used for `skipped_dates`). */
	sourceDateIso: string;
	/** Exact UTC start timestamp in milliseconds. */
	startUtcMs: number;
	/** Exact UTC end timestamp in milliseconds. */
	endUtcMs: number;
	/** Duration of this occurrence in minutes. */
	durationMinutes: number;
	/** Effective IANA timezone used to compute this occurrence. */
	sourceTimezone: string;
}

export interface CalendarSegment {
	occurrence: TimeboxOccurrence;
	/** Date (`YYYY-MM-DD`) in the user's default view timezone. */
	viewDateIso: string;
	/** Minutes from 00:00 in the view timezone (`0..1440`). */
	startMinutes: number;
	/** Minutes from 00:00 in the view timezone (`0..1440`). */
	endMinutes: number;
	/** True when this segment continues from the previous day in the view timezone. */
	continuesFromPreviousDay: boolean;
	/** True when this segment continues into the next day in the view timezone. */
	continuesToNextDay: boolean;
	/** True when the block's timezone differs from the user's view timezone. */
	isConvertedTimezone: boolean;
	/** Side-by-side column index for overlapping blocks (`0`-based). */
	columnIndex: number;
	/** Total side-by-side columns in the overlapping cluster. */
	columnCount: number;
}

export interface ProjectHoursFilter {
	/** True when at least one project or Unassigned is Included or Excluded right now. */
	isActive: boolean;
	/** True when an Include rule is narrowing visibility strictly to `includedKeys`. */
	hasInclusions: boolean;
	/** Project IDs (and/or `"unassigned"`) explicitly Included. */
	includedKeys: string[];
	/** Project IDs (and/or `"unassigned"`) explicitly Excluded. */
	excludedKeys: string[];
	/** Active Project Hours occurrences contributing to this filter. */
	activeOccurrences: TimeboxOccurrence[];
}

export interface ActiveTimeboxState {
	/** Effective IANA view timezone used for evaluation. */
	viewTimezone: string;
	/** Active Idea Focus occurrences right now. */
	activeIdeaOccurrences: TimeboxOccurrence[];
	/** Active Idea IDs right now (deduplicated). */
	activeIdeaIds: string[];
	/** Explicitly selected Task IDs from active Note Focus occurrences. */
	activeTaskIds: string[];
	/** Project Hours filter active right now. */
	projectHours: ProjectHoursFilter;
	/** Active open Play occurrences right now. */
	activePlayOccurrences: TimeboxOccurrence[];
	/** Effective override applied to Priorities/Ideas (`"auto"`, `"allowed"`, or `"all"`). */
	appliedOverride: TimeboxFilterOverride;
}

export interface SkylineWorkspaceModel {
	rootExists: boolean;
	projects: SkylineProject[];
	activeProjects: SkylineProject[];
	ideas: SkylineIdea[];
	/** All parsed ideas unfiltered by active time-boxes or search (used by Calendar and Play Picker). */
	allIdeas: SkylineIdea[];
	tasks: ResolvedTask[];
	/** All resolved tasks before visibility and search filtering. */
	allTasks: ResolvedTask[];
	timeboxes: SkylineTimebox[];
	activeTimeboxState: ActiveTimeboxState;
	ideasBoard: IdeasBoardModel;
	priorities: PrioritiesModel;
	/** Project folder name to its relative group paths */
	projectGroups: Map<string, string[]>;
}
