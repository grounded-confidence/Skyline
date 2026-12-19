import {
	DEFAULT_PROJECTS_COLUMN_LIMIT,
	NEEDS_ATTENTION_COLUMN,
	PROJECTS_COLUMN_LIMIT_MAX,
	PROJECTS_COLUMN_LIMIT_MIN,
	SkylineSettings,
} from "./types";

const COLLATOR = new Intl.Collator(undefined, {
	sensitivity: "base",
	numeric: true,
});

type ProjectColumnSettings = Pick<
	SkylineSettings,
	"columns" | "projectColumnOverrides" | "unassignedColumns"
>;

type ProjectsPageSettings = Pick<
	SkylineSettings,
	"columns" | "hiddenColumns" | "completeColumn" | "projectsShowCompleteStage"
>;

export interface ProjectBoardRowLike {
	key: string;
	name: string;
	projectFolderName: string | null;
	isUnassigned: boolean;
}

export interface ProjectBoardSelection<T extends ProjectBoardRowLike> {
	/** Project columns to display, including Unassigned at the end when present. */
	rows: T[];
	/** Every visible Project folder in persisted order, including Projects beyond the column limit. */
	orderedFolderNames: string[];
	hasOverflow: boolean;
}

/** Returns globally visible columns without changing their availability for capture or moves. */
export function getVisibleWorkflowColumns(
	settings: Pick<SkylineSettings, "columns" | "hiddenColumns">
): string[] {
	return settings.columns.filter((column) => !settings.hiddenColumns.includes(column));
}

/** Returns the stage that completion stamps, falling back to Archive like the board actions. */
export function getCompleteWorkflowColumn(
	settings: Pick<SkylineSettings, "completeColumn">
): string {
	return settings.completeColumn.trim() || "Archive";
}

/**
 * Returns the stage rows shown on the Projects page.
 * Globally hidden stages are excluded, and the complete stage is hidden by default.
 */
export function getProjectsStageColumns(
	settings: ProjectsPageSettings,
	includeNeedsAttention: boolean
): string[] {
	const completeStage = getCompleteWorkflowColumn(settings);
	const stages = getVisibleWorkflowColumns(settings).filter(
		(column) => settings.projectsShowCompleteStage || column !== completeStage
	);
	if (includeNeedsAttention) stages.push(NEEDS_ATTENTION_COLUMN);
	return stages;
}

/** Clamps the Projects page column limit to the supported 3 to 5 range. */
export function normaliseProjectsColumnLimit(raw: unknown): number {
	if (typeof raw !== "number" || !Number.isFinite(raw)) {
		return DEFAULT_PROJECTS_COLUMN_LIMIT;
	}
	return Math.min(
		PROJECTS_COLUMN_LIMIT_MAX,
		Math.max(PROJECTS_COLUMN_LIMIT_MIN, Math.floor(raw))
	);
}

/** Removes empty and duplicate Project folder names from a saved column order. */
export function normaliseProjectColumnOrder(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	const seen = new Set<string>();
	const order: string[] = [];
	for (const value of raw) {
		if (typeof value !== "string" || value.trim().length === 0 || seen.has(value)) continue;
		seen.add(value);
		order.push(value);
	}
	return order;
}

/**
 * Builds a complete Project order: known folders follow the saved order first,
 * new folders follow in their provided order, and saved names for unavailable
 * Projects stay at the end so their relative order returns if they reappear.
 */
export function buildProjectColumnOrder(
	currentOrder: readonly string[],
	knownFolderNames: readonly string[]
): string[] {
	const normalised = normaliseProjectColumnOrder(currentOrder);
	const known = new Set(knownFolderNames.filter((name) => name.trim().length > 0));
	const result: string[] = [];
	const seen = new Set<string>();

	for (const name of normalised) {
		if (!known.has(name) || seen.has(name)) continue;
		seen.add(name);
		result.push(name);
	}
	for (const name of knownFolderNames) {
		if (!known.has(name) || seen.has(name)) continue;
		seen.add(name);
		result.push(name);
	}
	for (const name of normalised) {
		if (seen.has(name)) continue;
		seen.add(name);
		result.push(name);
	}
	return result;
}

/** Orders Project rows by the saved folder order, then title, keeping Unassigned last. */
export function orderProjectRowsForBoard<T extends ProjectBoardRowLike>(
	rows: readonly T[],
	currentOrder: readonly string[]
): T[] {
	const rank = new Map(
		normaliseProjectColumnOrder(currentOrder).map((name, index) => [name, index])
	);
	return [...rows].sort((a, b) => {
		if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
		const aRank = a.projectFolderName ? rank.get(a.projectFolderName) : undefined;
		const bRank = b.projectFolderName ? rank.get(b.projectFolderName) : undefined;
		if (aRank !== undefined && bRank !== undefined) return aRank - bRank;
		if (aRank !== undefined) return -1;
		if (bRank !== undefined) return 1;
		return COLLATOR.compare(a.name, b.name);
	});
}

/**
 * Selects the top Project columns for the Projects page while keeping Unassigned
 * available as a trailing column that does not consume a Project slot.
 */
export function selectProjectBoardColumns<T extends ProjectBoardRowLike>(
	rows: readonly T[],
	settings: Pick<SkylineSettings, "projectsColumnLimit" | "projectColumnOrder">
): ProjectBoardSelection<T> {
	const ordered = orderProjectRowsForBoard(rows, settings.projectColumnOrder);
	const projectRows = ordered.filter((row) => !row.isUnassigned);
	const unassignedRows = ordered.filter((row) => row.isUnassigned);
	const limit = normaliseProjectsColumnLimit(settings.projectsColumnLimit);
	const orderedFolderNames = projectRows
		.map((row) => row.projectFolderName)
		.filter((name): name is string => Boolean(name));
	return {
		rows: [...projectRows.slice(0, limit), ...unassignedRows],
		orderedFolderNames,
		hasOverflow: projectRows.length > limit,
	};
}

/** Moves one Project column beside another and returns the complete persisted order. */
export function reorderProjectColumnOrder(
	currentOrder: readonly string[],
	knownFolderNames: readonly string[],
	draggedFolderName: string,
	targetFolderName: string,
	placement: "before" | "after"
): string[] {
	const order = buildProjectColumnOrder(currentOrder, knownFolderNames);
	if (draggedFolderName === targetFolderName || !order.includes(draggedFolderName)) {
		return order;
	}
	const withoutDragged = order.filter((name) => name !== draggedFolderName);
	const targetIndex = withoutDragged.indexOf(targetFolderName);
	if (targetIndex < 0) return order;
	const insertAt = placement === "before" ? targetIndex : targetIndex + 1;
	withoutDragged.splice(insertAt, 0, draggedFolderName);
	return withoutDragged;
}

/** Promotes a Project to the first column without losing the remaining order. */
export function pinProjectColumnFirst(
	currentOrder: readonly string[],
	knownFolderNames: readonly string[],
	folderName: string
): string[] {
	const order = buildProjectColumnOrder(currentOrder, knownFolderNames);
	if (!order.includes(folderName)) return order;
	return [folderName, ...order.filter((name) => name !== folderName)];
}

/** Puts a newly created Project first in the saved order so it appears on the board immediately. */
export function addProjectColumnFirst(
	currentOrder: readonly string[],
	folderName: string
): string[] {
	const normalised = normaliseProjectColumnOrder(currentOrder);
	if (folderName.trim().length === 0) return normalised;
	return [folderName, ...normalised.filter((name) => name !== folderName)];
}

/** Namespace for persisted collapsed stage rows on the Projects page. */
export function projectsStageRowKey(column: string): string {
	return `stage:${column}`;
}

/** Returns the global workflow or a project's non-empty subset in global column order. */
export function getProjectWorkflowColumns(
	settings: ProjectColumnSettings,
	projectFolderName: string | null
): string[] {
	if (!projectFolderName) {
		const unassigned = settings.columns.filter((column) =>
			settings.unassignedColumns.includes(column)
		);
		return unassigned.length > 0 ? unassigned : [...settings.columns];
	}
	const override = settings.projectColumnOverrides[projectFolderName];
	if (!Array.isArray(override)) return [...settings.columns];
	const allowed = settings.columns.filter((column) => override.includes(column));
	return allowed.length > 0 ? allowed : [...settings.columns];
}

/** Removes stale, empty, unknown, and redundant overrides loaded from disk or edited in settings. */
export function normaliseProjectColumnOverrides(
	raw: unknown,
	columns: string[]
): Record<string, string[]> {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
	const normalised: Record<string, string[]> = {};
	for (const [folderName, value] of Object.entries(raw)) {
		if (!folderName || !Array.isArray(value)) continue;
		const allowed = columns.filter((column) => value.includes(column));
		if (allowed.length > 0 && allowed.length < columns.length) {
			normalised[folderName] = allowed;
		}
	}
	return normalised;
}
