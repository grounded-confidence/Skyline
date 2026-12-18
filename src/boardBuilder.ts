import { shiftIsoMonth } from "./calendarRanges";
import { parseIdeaNote, parseProjectNote, parseTaskNote, parseTimeboxNote } from "./parser";
import { getProjectWorkflowColumns, getVisibleWorkflowColumns } from "./projectColumns";
import {
	evaluateProjectPriorityVisibility,
	projectScheduleKey,
} from "./projectSchedule";
import { evaluateActiveTimeboxState, isProjectKeyAllowedByFilter } from "./timeboxEngine";
import {
	BoardCell,
	BoardRow,
	GroupTreeNode,
	IdeasBoardModel,
	NEEDS_ATTENTION_COLUMN,
	NoteSortBy,
	PrioritiesModel,
	PrioritiesTimeframe,
	Priority,
	RawNoteEntry,
	ResolvedTask,
	SkylineIdea,
	SkylineProject,
	SkylineSettings,
	SkylineTask,
	SkylineTimebox,
	SkylineWorkspaceModel,
	TaskBucket,
	TimeboxFilterOverride,
	UNASSIGNED_LABEL,
	UNASSIGNED_ROW_KEY,
} from "./types";

const PRIORITY_RANK: Record<Priority, number> = {
	high: 0,
	medium: 1,
	low: 2,
	"": 3,
};

const COLLATOR = new Intl.Collator(undefined, {
	sensitivity: "base",
	numeric: true,
});

/** Compares optional ISO dates ascending, with dated values before undated ones. */
function compareDueAscending(a: string | null, b: string | null): number {
	if (a && b) return a.localeCompare(b);
	if (a && !b) return -1;
	if (!a && b) return 1;
	return 0;
}

export const NOTE_SORT_OPTIONS: ReadonlyArray<{ value: NoteSortBy; label: string }> = [
	{ value: "priority", label: "Priority" },
	{ value: "date-added-desc", label: "Date added (newest)" },
	{ value: "date-added-asc", label: "Date added (oldest)" },
	{ value: "date-modified-desc", label: "Recently updated" },
	{ value: "due-asc", label: "Due date" },
	{ value: "name-asc", label: "Name (A to Z)" },
	{ value: "name-desc", label: "Name (Z to A)" },
];

/** Compares two notes according to the chosen sort order. */
export function compareIdeas(
	a: SkylineIdea,
	b: SkylineIdea,
	sortBy: NoteSortBy = "priority"
): number {
	switch (sortBy) {
		case "date-added-desc": {
			const diff = b.ctime - a.ctime;
			if (diff !== 0) return diff;
			return COLLATOR.compare(a.title, b.title);
		}
		case "date-added-asc": {
			const diff = a.ctime - b.ctime;
			if (diff !== 0) return diff;
			return COLLATOR.compare(a.title, b.title);
		}
		case "date-modified-desc": {
			const diff = b.mtime - a.mtime;
			if (diff !== 0) return diff;
			return COLLATOR.compare(a.title, b.title);
		}
		case "due-asc": {
			const dueDiff = compareDueAscending(a.due, b.due);
			if (dueDiff !== 0) return dueDiff;
			const prioDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
			if (prioDiff !== 0) return prioDiff;
			return COLLATOR.compare(a.title, b.title);
		}
		case "name-asc":
			return COLLATOR.compare(a.title, b.title);
		case "name-desc":
			return COLLATOR.compare(b.title, a.title);
		case "priority":
		default: {
			const prioDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
			if (prioDiff !== 0) return prioDiff;
			const dueDiff = compareDueAscending(a.due, b.due);
			if (dueDiff !== 0) return dueDiff;
			return COLLATOR.compare(a.title, b.title);
		}
	}
}

/**
 * Task ordering: active before done; active by due date, priority, in-progress first, title;
 * done by completed date descending, then title.
 */
export function comparePriorityTasks(a: SkylineTask, b: SkylineTask): number {
	const aDone = a.status === "done";
	const bDone = b.status === "done";
	if (aDone !== bDone) return aDone ? 1 : -1;

	if (aDone && bDone) {
		const completedDiff = (b.completed ?? "").localeCompare(a.completed ?? "");
		if (completedDiff !== 0) return completedDiff;
		return COLLATOR.compare(a.title, b.title);
	}

	const dueDiff = compareDueAscending(a.due, b.due);
	if (dueDiff !== 0) return dueDiff;
	const prioDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
	if (prioDiff !== 0) return prioDiff;
	if (a.status !== b.status) return a.status === "in-progress" ? -1 : 1;
	return COLLATOR.compare(a.title, b.title);
}

/** Adds whole days to an ISO date (YYYY-MM-DD) using UTC maths so it is timezone safe. */
export function addDaysIso(iso: string, days: number): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
	if (!match) return iso;
	const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days);
	const date = new Date(ms);
	const y = String(date.getUTCFullYear()).padStart(4, "0");
	const m = String(date.getUTCMonth() + 1).padStart(2, "0");
	const d = String(date.getUTCDate()).padStart(2, "0");
	return `${y}-${m}-${d}`;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Returns the inclusive end ISO date for the Priorities Day / Week / Month horizon. */
export function getPrioritiesHorizonEndIso(
	todayIso: string,
	timeframe: PrioritiesTimeframe
): string {
	switch (timeframe) {
		case "day":
			return todayIso;
		case "month":
			return shiftIsoMonth(todayIso, 1);
		case "week":
		default:
			return addDaysIso(todayIso, 7);
	}
}

/** Returns the list of ISO dates covered by the Priorities Day / Week / Month horizon. */
export function getPrioritiesTimeframeDates(
	todayIso: string,
	timeframe: PrioritiesTimeframe
): string[] {
	const count = timeframe === "day" ? 1 : timeframe === "month" ? 30 : 7;
	return Array.from({ length: count }, (_, idx) => addDaysIso(todayIso, idx));
}

/**
 * Returns the Priorities bucket for an active task (`due-soon`, `next`, or `later`),
 * or `null` for completed tasks (which belong in `doneTasks`).
 *
 * When `todayIso` is provided, the active Day / Week / Month `timeframe` dynamically updates:
 * - Tasks with `due <= horizonEnd` -> `"due-soon"`
 * - Tasks with `start > horizonEnd` -> `"later"`
 * - Tasks with `todayIso < start <= horizonEnd` -> `"next"`
 * - Tasks with `start <= todayIso` -> `"due-soon"` when stored in `"later"`, otherwise `task.bucket`
 */
export function classifyTaskBucket(
	task: SkylineTask,
	todayIso?: string,
	timeframe: PrioritiesTimeframe = "week"
): TaskBucket | null {
	if (task.status === "done") return null;
	if (todayIso) {
		const horizonEnd = getPrioritiesHorizonEndIso(todayIso, timeframe);
		const due = task.due?.trim() ?? "";
		if (due && ISO_DATE_PATTERN.test(due) && due <= horizonEnd) {
			return "due-soon";
		}
		const start = task.start?.trim() ?? "";
		if (start && ISO_DATE_PATTERN.test(start)) {
			if (start > horizonEnd) return "later";
			if (start > todayIso) return "next";
			return task.bucket === "later" ? "due-soon" : task.bucket;
		}
	}
	return task.bucket;
}

/** The project of a task is always derived through its idea; it is never stored on the task. */
export function deriveTaskProject(
	task: SkylineTask,
	ideaById: Map<string, SkylineIdea>,
	projectById: Map<string, SkylineProject>
): SkylineProject | null {
	if (!task.ideaId) return null;
	const idea = ideaById.get(task.ideaId);
	if (idea) {
		return idea.projectId ? projectById.get(idea.projectId) ?? null : null;
	}
	return projectById.get(task.ideaId) ?? null;
}

interface MutableGroupNode {
	name: string;
	fullPath: string;
	depth: number;
	directItems: SkylineIdea[];
	childrenMap: Map<string, MutableGroupNode>;
}

function finalizeGroupNode(node: MutableGroupNode, sortBy: NoteSortBy): GroupTreeNode {
	const children = Array.from(node.childrenMap.values())
		.sort((a, b) => COLLATOR.compare(a.name, b.name))
		.map((child) => finalizeGroupNode(child, sortBy))
		.filter((child) => child.subtreeCount > 0);

	const sortedDirect = [...node.directItems].sort((a, b) => compareIdeas(a, b, sortBy));
	const childrenTotal = children.reduce((sum, child) => sum + child.subtreeCount, 0);

	return {
		name: node.name,
		fullPath: node.fullPath,
		depth: node.depth,
		directItems: sortedDirect,
		children,
		subtreeCount: sortedDirect.length + childrenTotal,
	};
}

/**
 * Builds the collapsible group tree and ungrouped list for one `(row, column)` cell.
 * Parent groups stay visible when only children hold cards; siblings sort alphabetically;
 * ungrouped ideas are kept separate so they render last.
 */
export function buildCellGroupTree(
	rowKey: string,
	projectId: string | null,
	projectFolderName: string | null,
	column: string,
	isNeedsAttentionColumn: boolean,
	items: SkylineIdea[],
	sortBy: NoteSortBy = "priority"
): BoardCell {
	const rootMap = new Map<string, MutableGroupNode>();
	const ungrouped: SkylineIdea[] = [];

	for (const item of items) {
		if (item.groupSegments.length === 0) {
			ungrouped.push(item);
			continue;
		}

		let currentMap = rootMap;
		let pathSoFar = "";
		for (let i = 0; i < item.groupSegments.length; i++) {
			const segment = item.groupSegments[i]!;
			pathSoFar = pathSoFar ? `${pathSoFar}/${segment}` : segment;

			let groupNode = currentMap.get(segment);
			if (!groupNode) {
				groupNode = {
					name: segment,
					fullPath: pathSoFar,
					depth: i,
					directItems: [],
					childrenMap: new Map(),
				};
				currentMap.set(segment, groupNode);
			}
			if (i === item.groupSegments.length - 1) {
				groupNode.directItems.push(item);
			}
			currentMap = groupNode.childrenMap;
		}
	}

	const groups = Array.from(rootMap.values())
		.sort((a, b) => COLLATOR.compare(a.name, b.name))
		.map((group) => finalizeGroupNode(group, sortBy))
		.filter((g) => g.subtreeCount > 0);

	return {
		rowKey,
		projectId,
		projectFolderName,
		column,
		isNeedsAttentionColumn,
		groups,
		ungroupedItems: ungrouped.sort((a, b) => compareIdeas(a, b, sortBy)),
		totalCount: items.length,
	};
}

function collectGroupIdeas(nodes: GroupTreeNode[], out: SkylineIdea[]): void {
	for (const node of nodes) {
		for (const item of node.directItems) {
			out.push(item);
		}
		collectGroupIdeas(node.children, out);
	}
}

/**
 * Returns a display copy of `cell` capped to the top `maxNotes` items according to `sortBy`,
 * while preserving the true `totalCount` and reporting how many notes were hidden.
 */
export function limitCellForDisplay(
	cell: BoardCell,
	maxNotes: number,
	sortBy: NoteSortBy = "priority"
): { visibleCell: BoardCell; hiddenCount: number } {
	if (maxNotes <= 0 || cell.totalCount <= maxNotes) {
		return { visibleCell: cell, hiddenCount: 0 };
	}

	const allItems: SkylineIdea[] = [];
	collectGroupIdeas(cell.groups, allItems);
	for (const item of cell.ungroupedItems) {
		allItems.push(item);
	}

	const topItems = allItems
		.sort((a, b) => compareIdeas(a, b, sortBy))
		.slice(0, maxNotes);

	const rebuilt = buildCellGroupTree(
		cell.rowKey,
		cell.projectId,
		cell.projectFolderName,
		cell.column,
		cell.isNeedsAttentionColumn,
		topItems,
		sortBy
	);

	return {
		visibleCell: {
			...rebuilt,
			totalCount: cell.totalCount,
		},
		hiddenCount: Math.max(0, cell.totalCount - topItems.length),
	};
}

export interface FolderSnapshot {
	/** Whether the configured rootFolder exists in the vault */
	rootExists: boolean;
	/** Project folder names directly under rootFolder (the tasks folder excluded) */
	projectNames: string[];
	/** Map of project folder name to all relative nested folder paths inside it */
	projectGroups: Map<string, string[]>;
}

export function rowKeyForProject(project: SkylineProject | null): string {
	return project === null ? UNASSIGNED_ROW_KEY : `project:${project.id}`;
}

export function groupCollapseKey(rowKey: string, column: string, groupPath: string): string {
	return `${rowKey}::${column}::${groupPath}`;
}

function buildRow(
	project: SkylineProject | null,
	ideas: SkylineIdea[],
	columns: string[],
	knownGroups: string[],
	settings: SkylineSettings,
	projectById: Map<string, SkylineProject>,
	columnSearchQueries?: ReadonlyMap<string, string>,
	columnSortBy?: ReadonlyMap<string, NoteSortBy>
): BoardRow {
	const key = rowKeyForProject(project);
	const cells = new Map<string, BoardCell>();
	const projectColumns = getProjectWorkflowColumns(settings, project?.folderName ?? null);
	const needsAttention = (idea: SkylineIdea): boolean =>
		idea.isNeedsAttention || !projectColumns.includes(idea.status);
	const showNeedsAttention = columns.includes(NEEDS_ATTENTION_COLUMN) && ideas.some(needsAttention);
	const rowColumns = columns.filter((column) =>
		column === NEEDS_ATTENTION_COLUMN ? showNeedsAttention : projectColumns.includes(column)
	);
	let total = 0;

	for (const column of rowColumns) {
		const isAttention = column === NEEDS_ATTENTION_COLUMN;
		const colQuery = (columnSearchQueries?.get(column) ?? "").trim().toLowerCase();
		const cellItems = ideas.filter((idea) => {
			const inCol = isAttention
				? needsAttention(idea)
				: !needsAttention(idea) && idea.status === column;
			if (!inCol) return false;
			return colQuery ? matchesIdeaSearch(idea, projectById, colQuery) : true;
		});
		total += cellItems.length;
		const sortBy = columnSortBy?.get(column) ?? settings.noteSortBy;
		cells.set(
			column,
			buildCellGroupTree(
				key,
				project?.id ?? null,
				project?.folderName ?? null,
				column,
				isAttention,
				cellItems,
				sortBy
			)
		);
	}

	return {
		key,
		name: project ? project.title : UNASSIGNED_LABEL,
		project,
		projectId: project?.id ?? null,
		projectFolderName: project?.folderName ?? null,
		isUnassigned: project === null,
		totalItems: total,
		columns: rowColumns,
		knownGroups: [...knownGroups].sort((a, b) => COLLATOR.compare(a, b)),
		cells,
	};
}

export interface WorkspaceOptions {
	searchQuery?: string;
	/** Per-column search queries in the Projects matrix */
	columnSearchQueries?: ReadonlyMap<string, string>;
	/** Per-column note sort overrides in the Projects matrix */
	columnSortBy?: ReadonlyMap<string, NoteSortBy>;
	/** ISO date (YYYY-MM-DD) treated as today; injectable for tests */
	todayIso: string;
	/** Current UTC timestamp in ms for active time-box evaluation; injectable for tests */
	nowUtcMs?: number;
	/** Temporary toolbar override for live time-box / Project Hours filtering */
	timeboxOverride?: TimeboxFilterOverride;
}

/**
 * Builds the full workspace (ideas matrix, priorities model, and time-boxes) from vault entries.
 */
export function buildWorkspaceModel(
	entries: RawNoteEntry[],
	folders: FolderSnapshot,
	settings: SkylineSettings,
	options: WorkspaceOptions
): SkylineWorkspaceModel {
	const query = (options.searchQuery ?? "").trim().toLowerCase();
	const nowUtcMs = options.nowUtcMs ?? Date.now();
	const timeboxOverride: TimeboxFilterOverride = options.timeboxOverride ?? "auto";

	const parsedProjects: SkylineProject[] = [];
	const parsedIdeas: SkylineIdea[] = [];
	const parsedTasks: SkylineTask[] = [];
	const parsedTimeboxes: SkylineTimebox[] = [];
	for (const entry of entries) {
		const project = parseProjectNote(entry, settings);
		if (project) {
			parsedProjects.push(project);
			continue;
		}
		const timebox = parseTimeboxNote(entry, settings);
		if (timebox) {
			parsedTimeboxes.push(timebox);
			continue;
		}
		const idea = parseIdeaNote(entry, settings);
		if (idea) {
			parsedIdeas.push(idea);
			continue;
		}
		const task = parseTaskNote(entry, settings);
		if (task) parsedTasks.push(task);
	}

	// Projects: explicit notes first, then implicit ones for folders without a project note
	const projectByFolder = new Map<string, SkylineProject>();
	for (const project of parsedProjects) {
		if (!projectByFolder.has(project.folderName)) {
			projectByFolder.set(project.folderName, project);
		}
	}
	const root = settings.rootFolder.replace(/^\/+|\/+$/g, "");
	for (const folderName of folders.projectNames) {
		if (projectByFolder.has(folderName)) continue;
		projectByFolder.set(folderName, {
			id: `folder:${folderName}`,
			title: folderName,
			folderName,
			folderPath: root ? `${root}/${folderName}` : folderName,
			path: "",
			outcome: "",
			status: "active",
			colour: "",
			isImplicit: true,
		});
	}

	const projects = Array.from(projectByFolder.values()).sort((a, b) =>
		COLLATOR.compare(a.title, b.title)
	);
	const projectById = new Map(projects.map((p) => [p.id, p]));
	const activeProjects = projects.filter((p) => p.status === "active");

	// Reconcile each idea with a known project: stored id first, folder second
	for (const idea of parsedIdeas) {
		if (idea.projectId && projectById.has(idea.projectId)) continue;
		const byFolder = idea.folderProjectName
			? projectByFolder.get(idea.folderProjectName)
			: undefined;
		idea.projectId = byFolder ? byFolder.id : null;
	}

	const ideaById = new Map(parsedIdeas.map((i) => [i.id, i]));
	for (const task of parsedTasks) {
		if (!task.ideaId) continue;
		const idea = ideaById.get(task.ideaId);
		if (!idea) continue;
		idea.linkedTaskCount++;
		if (task.status === "done") idea.linkedTaskDoneCount++;
	}

	const resolvedAll: ResolvedTask[] = parsedTasks.map((task) => ({
		task,
		idea: task.ideaId ? ideaById.get(task.ideaId) ?? null : null,
		project: deriveTaskProject(task, ideaById, projectById),
	}));

	const ideas = query ? parsedIdeas.filter((i) => matchesIdeaSearch(i, projectById, query)) : parsedIdeas;
	const tasks = query ? resolvedAll.filter((t) => matchesTaskSearch(t, query)) : resolvedAll;

	const activeTimeboxState = evaluateActiveTimeboxState(
		parsedTimeboxes,
		nowUtcMs,
		settings.defaultTimezone,
		timeboxOverride
	);

	// Resolve valid active Idea Focus items (only those that still exist in the vault).
	const activeFocusedIdeaIds =
		timeboxOverride === "auto"
			? new Set(activeTimeboxState.activeIdeaIds.filter((id) => ideaById.has(id)))
			: new Set<string>();
	const isIdeaFocusActive = activeFocusedIdeaIds.size > 0;
	const activeFocusedTaskIds = new Set<string>();
	const activeBroadIdeaIds = new Set<string>();
	if (timeboxOverride === "auto") {
		const resolvedTaskById = new Map(resolvedAll.map((resolved) => [resolved.task.id, resolved]));
		for (const occurrence of activeTimeboxState.activeIdeaOccurrences) {
			const { ideaId, taskId } = occurrence.timebox;
			if (!ideaId || !activeFocusedIdeaIds.has(ideaId)) continue;
			if (!taskId) {
				activeBroadIdeaIds.add(ideaId);
				continue;
			}
			const resolved = resolvedTaskById.get(taskId);
			if (
				resolved &&
				resolved.task.status !== "done" &&
				resolved.task.ideaId === ideaId
			) {
				activeFocusedTaskIds.add(taskId);
			}
		}
	}
	const applyProjectHours =
		timeboxOverride !== "all" && activeTimeboxState.projectHours.isActive;

	let visibleProjects = (settings.showArchivedProjects ? projects : activeProjects).filter(
		(project) => !settings.hiddenProjects.includes(project.folderName)
	);
	let allowUnassigned = true;

	if (isIdeaFocusActive) {
		const focusedProjectIds = new Set<string>();
		let focusedIncludesUnassigned = false;
		for (const id of activeFocusedIdeaIds) {
			const focusedIdea = ideaById.get(id);
			if (!focusedIdea) continue;
			if (focusedIdea.projectId) {
				focusedProjectIds.add(focusedIdea.projectId);
			} else {
				focusedIncludesUnassigned = true;
			}
		}
		visibleProjects = visibleProjects.filter((project) => focusedProjectIds.has(project.id));
		allowUnassigned = focusedIncludesUnassigned;
	} else if (applyProjectHours) {
		visibleProjects = visibleProjects.filter((project) =>
			isProjectKeyAllowedByFilter(project.id, activeTimeboxState.projectHours)
		);
		allowUnassigned = isProjectKeyAllowedByFilter(null, activeTimeboxState.projectHours);
	}

	const visibleIds = new Set(visibleProjects.map((p) => p.id));
	const visibleIdeas = ideas.filter(
		(idea) =>
			((idea.projectId === null && allowUnassigned) ||
				(idea.projectId !== null && visibleIds.has(idea.projectId))) &&
			!settings.hiddenColumns.includes(idea.status)
	);
	const visibleTasks = tasks.filter((resolved) => {
		if (isIdeaFocusActive) {
			if (resolved.task.ideaId && activeBroadIdeaIds.has(resolved.task.ideaId)) return true;
			return activeFocusedTaskIds.has(resolved.task.id);
		}
		if (resolved.project === null) {
			return allowUnassigned;
		}
		return visibleIds.has(resolved.project.id);
	});

	const ideasBoard = buildIdeasBoard(
		visibleProjects,
		visibleIdeas,
		settings,
		folders,
		query.length > 0 || applyProjectHours || isIdeaFocusActive,
		options.columnSearchQueries,
		options.columnSortBy
	);
	const priorities = buildPriorities(
		visibleIdeas,
		visibleTasks,
		projects,
		settings,
		options.todayIso,
		nowUtcMs,
		isIdeaFocusActive ? activeFocusedIdeaIds : null
	);

	return {
		rootExists: folders.rootExists,
		projects,
		activeProjects,
		ideas,
		allIdeas: parsedIdeas,
		tasks: visibleTasks,
		allTasks: resolvedAll,
		timeboxes: parsedTimeboxes,
		activeTimeboxState,
		ideasBoard: { ...ideasBoard, rootExists: folders.rootExists },
		priorities,
		projectGroups: folders.projectGroups,
	};
}

function ideasForProject(ideas: SkylineIdea[], project: SkylineProject | null): SkylineIdea[] {
	return ideas.filter((i) => (project ? i.projectId === project.id : i.projectId === null));
}

function buildIdeasBoard(
	visibleProjects: SkylineProject[],
	ideas: SkylineIdea[],
	settings: SkylineSettings,
	folders: FolderSnapshot,
	isFiltering: boolean,
	columnSearchQueries?: ReadonlyMap<string, string>,
	columnSortBy?: ReadonlyMap<string, NoteSortBy>
): IdeasBoardModel {
	const projectById = new Map(visibleProjects.map((project) => [project.id, project]));
	const hasNeedsAttention = ideas.some((idea) => {
		const project = idea.projectId ? projectById.get(idea.projectId) ?? null : null;
		const projectColumns = getProjectWorkflowColumns(settings, project?.folderName ?? null);
		return idea.isNeedsAttention || !projectColumns.includes(idea.status);
	});
	const visibleColumns = getVisibleWorkflowColumns(settings);
	const columns = hasNeedsAttention
		? [...visibleColumns, NEEDS_ATTENTION_COLUMN]
		: visibleColumns;

	const rows: BoardRow[] = visibleProjects.map((project) =>
		buildRow(
			project,
			ideasForProject(ideas, project),
			columns,
			folders.projectGroups.get(project.folderName) ?? [],
			settings,
			projectById,
			columnSearchQueries,
			columnSortBy
		)
	);

	const unassigned = ideasForProject(ideas, null);
	if (unassigned.length > 0 || (visibleProjects.length === 0 && !isFiltering)) {
		rows.push(
			buildRow(
				null,
				unassigned,
				columns,
				[],
				settings,
				projectById,
				columnSearchQueries,
				columnSortBy
			)
		);
	}

	const totalItems = rows.reduce((sum, row) => sum + row.totalItems, 0);

	return {
		rootExists: folders.rootExists,
		columns,
		hasNeedsAttention,
		rows,
		totalItems,
	};
}

function buildPriorities(
	ideas: SkylineIdea[],
	tasks: ResolvedTask[],
	projects: SkylineProject[],
	settings: SkylineSettings,
	todayIso: string,
	nowUtcMs: number,
	focusedIdeaIds: Set<string> | null = null
): PrioritiesModel {
	const projectById = new Map(projects.map((p) => [p.id, p]));
	const priorityIdeas = (
		focusedIdeaIds
			? ideas.filter((idea) => focusedIdeaIds.has(idea.id))
			: ideas.filter((idea) => {
					if (!idea.inPriorities) return false;
					const folderName = idea.projectId
						? projectById.get(idea.projectId)?.folderName ?? idea.folderProjectName
						: null;
					return evaluateProjectPriorityVisibility(
						projectScheduleKey(folderName),
						settings,
						nowUtcMs
					).visible;
				})
	).sort((a, b) => compareIdeas(a, b, settings.noteSortBy));

	const byTask = (a: ResolvedTask, b: ResolvedTask): number =>
		comparePriorityTasks(a.task, b.task);

	const dueSoonTasks: ResolvedTask[] = [];
	const nextTasks: ResolvedTask[] = [];
	const laterTasks: ResolvedTask[] = [];
	const doneTasks: ResolvedTask[] = [];

	for (const resolved of tasks) {
		const bucket = classifyTaskBucket(
			resolved.task,
			todayIso,
			settings.prioritiesTimeframe
		);
		if (bucket === "due-soon") dueSoonTasks.push(resolved);
		else if (bucket === "next") nextTasks.push(resolved);
		else if (bucket === "later") laterTasks.push(resolved);
		else doneTasks.push(resolved);
	}

	dueSoonTasks.sort(byTask);
	nextTasks.sort(byTask);
	laterTasks.sort(byTask);
	doneTasks.sort(byTask);

	return {
		ideas: priorityIdeas,
		dueSoonTasks,
		nextTasks,
		laterTasks,
		doneTasks,
		doneTodayCount: doneTasks.filter((t) => t.task.completed === todayIso).length,
		totalDoneCount: doneTasks.length,
		totalActiveTasks: dueSoonTasks.length + nextTasks.length + laterTasks.length,
	};
}

function includesQuery(value: string | null | undefined, query: string): boolean {
	return Boolean(value) && value!.toLowerCase().includes(query);
}

function matchesIdeaSearch(
	idea: SkylineIdea,
	projectById: Map<string, SkylineProject>,
	query: string
): boolean {
	const project = idea.projectId ? projectById.get(idea.projectId) : undefined;
	return (
		includesQuery(idea.title, query) ||
		includesQuery(project?.title, query) ||
		includesQuery(project?.outcome, query) ||
		includesQuery(idea.groupPath, query) ||
		includesQuery(idea.priority, query) ||
		includesQuery(idea.due, query) ||
		includesQuery(idea.start, query) ||
		includesQuery(idea.estimate, query) ||
		idea.tags.some((t) => includesQuery(t, query)) ||
		idea.customProperties.some((p) => includesQuery(p.key, query) || includesQuery(p.value, query))
	);
}

function matchesTaskSearch(resolved: ResolvedTask, query: string): boolean {
	const { task, idea, project } = resolved;
	return (
		includesQuery(task.title, query) ||
		includesQuery(idea?.title, query) ||
		includesQuery(project?.title, query) ||
		includesQuery(task.priority, query) ||
		includesQuery(task.start, query) ||
		includesQuery(task.due, query) ||
		includesQuery(task.status, query) ||
		task.customProperties.some((p) => includesQuery(p.key, query) || includesQuery(p.value, query))
	);
}
