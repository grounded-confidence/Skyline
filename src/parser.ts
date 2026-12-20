import {
	CustomProperty,
	Priority,
	ProjectLane,
	ProjectStatus,
	RawNoteEntry,
	SkylineIdea,
	SkylineProject,
	SkylineSettings,
	SkylineTask,
	SkylineTimebox,
	TaskBucket,
	TaskStatus,
	TimeboxMode,
	WEEKDAY_KEYS,
	WeekdayKey,
} from "./types";
import { normaliseSkylineColour } from "./colours";
import { getProjectWorkflowColumns } from "./projectColumns";
import { normaliseHHMM } from "./timezone";

const RESERVED_FRONTMATTER_KEYS = new Set([
	"type",
	"id",
	"project_id",
	"idea_id",
	"task_id",
	"outcome",
	"status",
	"bucket",
	"priority",
	"colour",
	"color",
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

export const LEGACY_STAGE_TAGS: Record<string, { status: string; tag: string }> = {
	inbox: { status: "Next", tag: "Inbox" },
	draft: { status: "Current", tag: "Draft" },
	organised: { status: "Current", tag: "Organised" },
	organized: { status: "Current", tag: "Organised" },
	archive: { status: "Archive", tag: "Archive" },
	done: { status: "Archive", tag: "Archive" },
};

/** Returns the visible tag name for a legacy workflow stage status, if any. */
export function legacyStageTagForStatus(status: unknown): string | null {
	if (typeof status !== "string") return null;
	return LEGACY_STAGE_TAGS[status.trim().toLowerCase()]?.tag ?? null;
}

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
	isInTimeboxesFolder: boolean;
	projectFolder: string | null;
	groupPath: string;
	groupSegments: string[];
}

export function resolvePathHierarchy(
	notePath: string,
	rootFolder: string,
	tasksFolder: string,
	timeboxesFolder = "Timeboxes"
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
	const timeboxesName = normalizeFolderPath(timeboxesFolder).toLowerCase();

	if (parts.length > 1 && tasksName !== "" && parts[0]!.toLowerCase() === tasksName) {
		return {
			isInTasksFolder: true,
			isInTimeboxesFolder: false,
			projectFolder: null,
			groupPath: "",
			groupSegments: [],
		};
	}

	if (parts.length > 1 && timeboxesName !== "" && parts[0]!.toLowerCase() === timeboxesName) {
		return {
			isInTasksFolder: false,
			isInTimeboxesFolder: true,
			projectFolder: null,
			groupPath: "",
			groupSegments: [],
		};
	}

	if (parts.length <= 1) {
		return {
			isInTasksFolder: false,
			isInTimeboxesFolder: false,
			projectFolder: null,
			groupPath: "",
			groupSegments: [],
		};
	}

	const groupSegments = parts.slice(1, -1);
	return {
		isInTasksFolder: false,
		isInTimeboxesFolder: false,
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

export function normalizeTaskBucket(raw: unknown): TaskBucket {
	if (typeof raw !== "string") return "next";
	const cleaned = raw.trim().toLowerCase();
	if (cleaned === "current" || cleaned === "due-soon" || cleaned === "due soon") {
		return "current";
	}
	return "next";
}

export function normalizeProjectLane(raw: unknown): ProjectLane {
	if (typeof raw === "string") {
		const cleaned = raw.trim().toLowerCase();
		if (cleaned === "current" || cleaned === "next" || cleaned === "done") {
			return cleaned;
		}
	}
	return "current";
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

/**
 * Replaces the Markdown body of a note while preserving any leading YAML frontmatter
 * block and existing line ending style.
 */
export function replaceNoteBody(markdown: string, nextBody: string): string {
	const eol = markdown.includes("\r\n") ? "\r\n" : "\n";
	const normalized = markdown.replace(/\r\n/g, "\n");
	const cleanedBody = nextBody.replace(/\r\n/g, "\n").trim();

	const fmMatch = normalized.match(/^---\n(?:[\s\S]*?\n)?---[ \t]*(?:\n|$)/);
	if (fmMatch) {
		const frontmatterBlock = fmMatch[0].replace(/\n$/, "");
		const combined = cleanedBody
			? `${frontmatterBlock}\n\n${cleanedBody}\n`
			: `${frontmatterBlock}\n`;
		return eol === "\n" ? combined : combined.replace(/\n/g, eol);
	}

	if (!cleanedBody) return "";
	const combined = `${cleanedBody}\n`;
	return eol === "\n" ? combined : combined.replace(/\n/g, eol);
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
> & {
	timeboxesFolder?: string;
};

/**
 * Parses a project note (`type: project`) located at `<root>/<Project>/<anything>.md`.
 */
export function parseProjectNote(
	entry: RawNoteEntry,
	settings: ParseSettings
): SkylineProject | null {
	if (entryType(entry) !== "project") return null;
	const hierarchy = resolvePathHierarchy(
		entry.path,
		settings.rootFolder,
		settings.tasksFolder,
		settings.timeboxesFolder ?? "Timeboxes"
	);
	if (
		!hierarchy ||
		hierarchy.isInTasksFolder ||
		hierarchy.isInTimeboxesFolder ||
		hierarchy.projectFolder === null
	) {
		return null;
	}
	if (hierarchy.groupSegments.length > 0) return null;

	const fm = entry.frontmatter ?? {};
	const root = normalizeFolderPath(settings.rootFolder);
	const folderName = hierarchy.projectFolder;
	const status = normalizeProjectStatus(fm["status"]);
	const lane =
		fm["lane"] !== undefined
			? normalizeProjectLane(fm["lane"])
			: status === "archived"
				? "done"
				: "current";
	return {
		id: optionalId(fm["id"]) ?? `folder:${folderName}`,
		title: entry.basename,
		folderName,
		folderPath: root ? `${root}/${folderName}` : folderName,
		path: entry.path,
		outcome: normalizeStringField(fm["outcome"]) ?? "",
		status,
		lane,
		colour: normaliseSkylineColour(fm["colour"] ?? fm["color"]),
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
	if (
		type === "project" ||
		type === "task" ||
		type === "timebox" ||
		type === "direction" ||
		type === "direction-log"
	) {
		return null;
	}
	const fm = entry.frontmatter ?? {};
	if (fm["archived"] === true) return null;

	const hierarchy = resolvePathHierarchy(
		entry.path,
		settings.rootFolder,
		settings.tasksFolder,
		settings.timeboxesFolder ?? "Timeboxes"
	);
	if (!hierarchy || hierarchy.isInTasksFolder || hierarchy.isInTimeboxesFolder) return null;

	const projectColumns = getProjectWorkflowColumns(settings, hierarchy.projectFolder);
	const rawStatus = fm["status"];
	let status =
		typeof rawStatus === "string" && rawStatus.trim().length > 0
			? rawStatus.trim()
			: projectColumns[0] ?? settings.columns[0] ?? "Current";
	const mergedTags = normalizeTags(fm["tags"] ?? fm["tag"]);
	for (const inlineTag of normalizeTags(entry.inlineTags)) {
		if (!mergedTags.includes(inlineTag)) mergedTags.push(inlineTag);
	}
	const legacyStage = LEGACY_STAGE_TAGS[status.toLowerCase()];
	if (legacyStage && settings.columns.includes(legacyStage.status)) {
		status = legacyStage.status;
		if (legacyStage.tag && !mergedTags.includes(legacyStage.tag)) {
			mergedTags.push(legacyStage.tag);
		}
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
		colour: normaliseSkylineColour(fm["colour"] ?? fm["color"]),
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
		ctime: entry.ctime ?? 0,
		mtime: entry.mtime ?? 0,
	};
}

/**
 * Parses a task note (`type: task` anywhere under `rootFolder`, or any regular note
 * without a conflicting `type` inside `tasksFolder`).
 * The project is intentionally never read: it is derived through the linked idea.
 */
export function parseTaskNote(entry: RawNoteEntry, settings: ParseSettings): SkylineTask | null {
	const hierarchy = resolvePathHierarchy(
		entry.path,
		settings.rootFolder,
		settings.tasksFolder,
		settings.timeboxesFolder ?? "Timeboxes"
	);
	if (!hierarchy || hierarchy.isInTimeboxesFolder) return null;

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
		bucket: normalizeTaskBucket(fm["bucket"]),
		ideaId: optionalId(fm["idea_id"]),
		priority: normalizePriority(fm["priority"]),
		colour: normaliseSkylineColour(fm["colour"] ?? fm["color"]),
		start: normalizeDateValue(fm["start"]),
		due: normalizeDateValue(fm["due"]),
		completed: normalizeDateValue(fm["completed"]),
		customProperties: extractCustomProperties(fm),
	};
}

function normaliseStringList(raw: unknown): string[] {
	if (!raw) return [];
	const items = Array.isArray(raw)
		? raw
		: typeof raw === "string"
			? raw.split(",")
			: [];
	const out: string[] = [];
	for (const entry of items) {
		const cleaned = normalizeDateValue(entry);
		if (cleaned && !out.includes(cleaned)) {
			out.push(cleaned);
		}
	}
	return out;
}

function normaliseWeekdays(raw: unknown): WeekdayKey[] {
	const rawList = normaliseStringList(raw);
	const validSet = new Set<string>(WEEKDAY_KEYS);
	const out: WeekdayKey[] = [];
	for (const item of rawList) {
		const lowered = item.toLowerCase().slice(0, 3);
		if (validSet.has(lowered) && !out.includes(lowered as WeekdayKey)) {
			out.push(lowered as WeekdayKey);
		}
	}
	return out;
}

/**
 * Extracts a clean vault note link target from frontmatter (`[[Path/Note|Alias]]`,
 * `Path/Note.md`, or a 1-element list containing one).
 */
export function normaliseNoteLink(raw: unknown): string | null {
	const value: unknown = Array.isArray(raw) ? raw[0] : raw;
	if (typeof value !== "string") return null;
	let cleaned = value.trim();
	if (!cleaned) return null;
	if (cleaned.startsWith("[[") && cleaned.endsWith("]]")) {
		cleaned = cleaned.slice(2, -2).trim();
	}
	const pipeIdx = cleaned.indexOf("|");
	if (pipeIdx !== -1) {
		cleaned = cleaned.slice(0, pipeIdx).trim();
	}
	const hashIdx = cleaned.indexOf("#");
	if (hashIdx !== -1) {
		cleaned = cleaned.slice(0, hashIdx).trim();
	}
	cleaned = cleaned.replace(/\\/g, "/").replace(/^\/+/, "").trim();
	return cleaned || null;
}

function normaliseTimeboxMode(raw: unknown, hasIdeaId: boolean): TimeboxMode {
	if (typeof raw === "string") {
		const cleaned = raw.trim().toLowerCase();
		if (
			cleaned === "idea" ||
			cleaned === "event" ||
			cleaned === "projects" ||
			cleaned === "play"
		) {
			return cleaned;
		}
	}
	return hasIdeaId ? "idea" : "play";
}

/**
 * Parses a time-box note (`type: timebox` anywhere under `rootFolder`, or any regular note
 * without a conflicting `type` inside `timeboxesFolder`).
 */
export function parseTimeboxNote(
	entry: RawNoteEntry,
	settings: ParseSettings
): SkylineTimebox | null {
	const hierarchy = resolvePathHierarchy(
		entry.path,
		settings.rootFolder,
		settings.tasksFolder,
		settings.timeboxesFolder ?? "Timeboxes"
	);
	if (!hierarchy || hierarchy.isInTasksFolder) return null;

	const type = entryType(entry);
	const isExplicit = type === "timebox";
	const isRegularInFolder = hierarchy.isInTimeboxesFolder && type === "";
	if (!isExplicit && !isRegularInFolder) return null;

	const fm = entry.frontmatter ?? {};
	const startTime = normaliseHHMM(fm["start_time"]);
	const endTime = normaliseHHMM(fm["end_time"]);
	if (!startTime || !endTime) return null;

	const repeatDays = normaliseWeekdays(fm["repeat_days"]);
	const date = normalizeDateValue(fm["date"]);
	const rawEndDate = normalizeDateValue(fm["end_date"]);
	const endDate = rawEndDate && date && rawEndDate >= date ? rawEndDate : null;
	if (repeatDays.length === 0 && !date) return null;

	const ideaId = optionalId(fm["idea_id"]);
	const notePath = normaliseNoteLink(fm["note"]);
	const mode = normaliseTimeboxMode(fm["mode"], Boolean(ideaId));

	return {
		id: optionalId(fm["id"]) ?? `path:${entry.path}`,
		path: entry.path,
		title: entry.basename,
		mode,
		colour: normaliseSkylineColour(fm["colour"] ?? fm["color"]),
		date,
		endDate,
		startTime,
		endTime,
		timezone: normalizeStringField(fm["timezone"]) ?? "",
		repeatDays,
		skippedDates: normaliseStringList(fm["skipped_dates"]),
		ideaId,
		taskId: mode === "idea" ? optionalId(fm["task_id"]) : null,
		notePath,
		includedProjects: normaliseStringList(fm["included_projects"]),
		excludedProjects: normaliseStringList(fm["excluded_projects"]),
	};
}
