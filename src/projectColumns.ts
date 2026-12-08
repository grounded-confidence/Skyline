import { SkylineSettings } from "./types";

type ProjectColumnSettings = Pick<
	SkylineSettings,
	"columns" | "projectColumnOverrides" | "unassignedColumns"
>;

/** Returns globally visible columns without changing their availability for capture or moves. */
export function getVisibleWorkflowColumns(
	settings: Pick<SkylineSettings, "columns" | "hiddenColumns">
): string[] {
	return settings.columns.filter((column) => !settings.hiddenColumns.includes(column));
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
