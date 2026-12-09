import {
	CustomProperty,
	Priority,
	ProjectStatus,
	RawNoteEntry,
	SkylineIdea,
	SkylineProject,
	SkylineSettings,
	SkylineTask,
	TaskStatus,
} from "./types";
import { getProjectWorkflowColumns } from "./projectColumns";

const RESERVED_FRONTMATTER_KEYS = new Set([
	"type",
	"id",
	"project_id",
	"idea_id",
	"outcome",
	"status",
	"priority",
	"in_priorities",
	"start",
	"due",
	"tags",
	"tag",
	"estimate",
	"completed",
	"archived",
	"position",
	"aliases",
	"alias",
	"cssclasses",
	"cssclass",
]);

/**
 * Normalizes a vault folder path by stripping leading/trailing slashes and collapsing repeats.
 */
export function normalizeFolderPath(folderPath: string): string {
	return folderPath
		.replace(/\\/g, "/")
		.trim()
		.replace(/^\/+|\/+$/g, "")
		.replace(/\/+/g, "/");
}

/**
 * Resolves a note's vault-relative path against `rootFolder`.
 * Returns `null` if the note lies outside a non-empty `rootFolder`.
 *
 * - First segment equal to `tasksFolder` (case-insensitive): task area, never a project
 * - Otherwise the first segment under the root is the project folder
 * - Segments between the project folder and the file form the group path
 * - A file directly in the root has no project folder (Unassigned)
 */
export interface PathHierarchy {
	isInTasksFolder: boolean;
	projectFolder: string | null;
	groupPath: string;
	groupSegments: string[];
}

export function resolvePathHierarchy(
	notePath: string,
	rootFolder: string,
	tasksFolder: string
): PathHierarchy | null {
	const normalizedNote = normalizeFolderPath(notePath);
	const normalizedRoot = normalizeFolderPath(rootFolder);

	let relativePath: string;
	if (normalizedRoot === "") {
		relativePath = normalizedNote;
	} else if (normalizedNote.startsWith(normalizedRoot + "/")) {
		relativePath = normalizedNote.slice(normalizedRoot.length + 1);
	} else {
		return null;
	}

	const parts = relativePath.split("/");
	const tasksName = normalizeFolderPath(tasksFolder).toLowerCase();

	if (parts.length > 1 && tasksName !== "" && parts[0]!.toLowerCase() === tasksName) {
		return { isInTasksFolder: true, projectFolder: null, groupPath: "", groupSegments: [] };
	}

	if (parts.length <= 1) {
		return { isInTasksFolder: false, projectFolder: null, groupPath: "", groupSegments: [] };
	}

	const groupSegments = parts.slice(1, -1);
	return {
		isInTasksFolder: false,
		projectFolder: parts[0] ?? null,
		groupPath: groupSegments.join("/"),
		groupSegments,
	};
}

export function normalizeProjectStatus(raw: unknown): ProjectStatus {
	return typeof raw === "string" && raw.trim().toLowerCase() === "archived" ? "archived" : "active";
}

export function normalizeTaskStatus(raw: unknown): TaskStatus {
	if (typeof raw !== "string") return "todo";
	const cleaned = raw.trim().toLowerCase();
	if (cleaned === "done") return "done";
	if (cleaned === "in-progress" || cleaned === "in progress") return "in-progress";
	return "todo";
}

export function normalizePriority(raw: unknown): Priority {
	if (typeof raw !== "string") return "";
	const cleaned = raw.trim().toLowerCase();
	if (cleaned === "high" || cleaned === "medium" || cleaned === "low") {
		return cleaned;
	}
	return "";
}

export function normalizeDateValue(raw: unknown): string | null {
	if (raw === null || raw === undefined) return null;
	if (raw instanceof Date && !isNaN(raw.getTime())) {
		return raw.toISOString().slice(0, 10);
	}
	if (typeof raw === "string") {
		const trimmed = raw.trim();
		return trimmed.length > 0 ? trimmed : null;
	}
	if (typeof raw === "number") {
		return String(raw);
	}
	return null;
}

export function normalizeTags(raw: unknown): string[] {
	if (!raw) return [];
	const list = Array.isArray(raw)
		? raw
		: typeof raw === "string"
			? raw.split(/[,\s]+/)
			: [];
	const result: string[] = [];
	for (const entry of list) {
		if (typeof entry === "string") {
			const cleaned = entry.trim().replace(/^#+/, "");
			if (cleaned.length > 0 && !result.includes(cleaned)) {
				result.push(cleaned);
			}
		}
	}
	return result;
}

export function normalizeStringField(raw: unknown): string | null {
	if (raw === null || raw === undefined) return null;
	if (typeof raw === "string") {
		const trimmed = raw.trim();
		return trimmed.length > 0 ? trimmed : null;
	}
	if (typeof raw === "number") {
		return String(raw);
	}
	return null;
}

export function extractCustomProperties(fm: Record<string, unknown>): CustomProperty[] {
	const result: CustomProperty[] = [];
	for (const [key, raw] of Object.entries(fm)) {
		if (RESERVED_FRONTMATTER_KEYS.has(key.toLowerCase())) continue;
		if (raw === null || raw === undefined || raw === "") continue;

		if (typeof raw === "string") {
			const trimmed = raw.trim();
			if (trimmed.length > 0) result.push({ key, value: trimmed });
		} else if (typeof raw === "number" || typeof raw === "boolean") {
			result.push({ key, value: String(raw) });
		} else if (raw instanceof Date && !isNaN(raw.getTime())) {
			result.push({ key, value: raw.toISOString().slice(0, 10) });
		} else if (Array.isArray(raw)) {
			const formatted = raw
				.map((v) => (v === null || v === undefined ? "" : String(v).trim()))
				.filter((v) => v.length > 0)
				.join(", ");
			if (formatted.length > 0) result.push({ key, value: formatted });
		}
	}
	return result;
}

/**
 * Strips a leading YAML frontmatter block (`--- ... ---`) from raw Markdown content
 * so only the note body is rendered inside card previews.
 */
export function stripFrontmatter(markdown: string): string {
	const normalized = markdown.replace(/\r\n/g, "\n");
	if (!normalized.startsWith("---\n") && normalized !== "---") {
		return markdown.trim();
	}
	const closingIdx = normalized.indexOf("\n---", 4);
	if (closingIdx === -1) {
		return "";
	}
	const afterFence = normalized.slice(closingIdx + 4);
	const nextNewline = afterFence.indexOf("\n");
	if (nextNewline === -1) {
		return afterFence.trim();
	}
	return afterFence.slice(nextNewline + 1).trim();
}

function entryType(entry: RawNoteEntry): string {
	const raw = entry.frontmatter?.["type"];
	return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

function optionalId(raw: unknown): string | null {
	return normalizeStringField(raw);
}

type ParseSettings = Pick<
	SkylineSettings,
	"rootFolder" | "tasksFolder" | "columns" | "projectColumnOverrides" | "unassignedColumns"
>;

/**
 * Parses a project note (`type: project`) located at `<root>/<Project>/<anything>.md`.
 */
export function parseProjectNote(
	entry: RawNoteEntry,
	settings: ParseSettings
): SkylineProject | null {
	if (entryType(entry) !== "project") return null;
	const hierarchy = resolvePathHierarchy(entry.path, settings.rootFolder, settings.tasksFolder);
	if (!hierarchy || hierarchy.isInTasksFolder || hierarchy.projectFolder === null) return null;
	if (hierarchy.groupSegments.length > 0) return null;

	const fm = entry.frontmatter ?? {};
	const root = normalizeFolderPath(settings.rootFolder);
	const folderName = hierarchy.projectFolder;
	return {
		id: optionalId(fm["id"]) ?? `folder:${folderName}`,
		title: entry.basename,
		folderName,
		folderPath: root ? `${root}/${folderName}` : folderName,
		path: entry.path,
		outcome: normalizeStringField(fm["outcome"]) ?? "",
		status: normalizeProjectStatus(fm["status"]),
		isImplicit: false,
	};
}

/**
 * Parses an idea note located under `rootFolder` (outside `tasksFolder`).
 * Regular Markdown notes without `type: idea` or `status` frontmatter are supported
 * and default to the project's first allowed workflow column.
 * `projectId` here is the stored value; the workspace builder reconciles it with the folder.
 */
export function parseIdeaNote(entry: RawNoteEntry, settings: ParseSettings): SkylineIdea | null {
	const type = entryType(entry);
	if (type === "project" || type === "task") return null;
	const fm = entry.frontmatter ?? {};
	if (fm["archived"] === true) return null;

	const hierarchy = resolvePathHierarchy(entry.path, settings.rootFolder, settings.tasksFolder);
	if (!hierarchy || hierarchy.isInTasksFolder) return null;

	const projectColumns = getProjectWorkflowColumns(settings, hierarchy.projectFolder);
	const rawStatus = fm["status"];
	const status =
		typeof rawStatus === "string" && rawStatus.trim().length > 0
			? rawStatus.trim()
			: projectColumns[0] ?? settings.columns[0] ?? "Inbox";
	const mergedTags = normalizeTags(fm["tags"] ?? fm["tag"]);
	for (const inlineTag of normalizeTags(entry.inlineTags)) {
		if (!mergedTags.includes(inlineTag)) mergedTags.push(inlineTag);
	}

	return {
		id: optionalId(fm["id"]) ?? `path:${entry.path}`,
		path: entry.path,
		title: entry.basename,
		projectId: optionalId(fm["project_id"]),
		folderProjectName: hierarchy.projectFolder,
		groupPath: hierarchy.groupPath,
		groupSegments: hierarchy.groupSegments,
		status,
		isNeedsAttention: !settings.columns.includes(status),
		priority: normalizePriority(fm["priority"]),
		inPriorities: fm["in_priorities"] === true,
		start: normalizeDateValue(fm["start"]),
		due: normalizeDateValue(fm["due"]),
		tags: mergedTags,
		estimate: normalizeStringField(fm["estimate"]),
		completed: normalizeDateValue(fm["completed"]),
		subtasksTotal: entry.subtasksTotal,
		subtasksDone: entry.subtasksDone,
		customProperties: extractCustomProperties(fm),
		linkedTaskCount: 0,
		linkedTaskDoneCount: 0,
	};
}

/**
 * Parses a task note (`type: task` anywhere under `rootFolder`, or any regular note
 * without a conflicting `type` inside `tasksFolder`).
 * The project is intentionally never read: it is derived through the linked idea.
 */
export function parseTaskNote(entry: RawNoteEntry, settings: ParseSettings): SkylineTask | null {
	const hierarchy = resolvePathHierarchy(entry.path, settings.rootFolder, settings.tasksFolder);
	if (!hierarchy) return null;

	const type = entryType(entry);
	const isExplicitTask = type === "task";
	const isRegularTaskFile = hierarchy.isInTasksFolder && type === "";
	if (!isExplicitTask && !isRegularTaskFile) return null;

	const fm = entry.frontmatter ?? {};
	return {
		id: optionalId(fm["id"]) ?? `path:${entry.path}`,
		path: entry.path,
		title: entry.basename,
		status: normalizeTaskStatus(fm["status"]),
		ideaId: optionalId(fm["idea_id"]),
		priority: normalizePriority(fm["priority"]),
		due: normalizeDateValue(fm["due"]),
		completed: normalizeDateValue(fm["completed"]),
		customProperties: extractCustomProperties(fm),
	};
}
