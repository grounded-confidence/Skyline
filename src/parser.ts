import { CustomProperty, Priority, RawNoteEntry, SkylineItem, SkylineSettings } from "./types";

const RESERVED_FRONTMATTER_KEYS = new Set([
	"status",
	"priority",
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
 * Resolves a note's vault-relative path against `rootFolder` into `(project, groupPath)`.
 * Returns `null` if the note lies outside `rootFolder` and `includeOutsideRoot` is false.
 *
 * Rules (per Skyline spec):
 * - Project = top-level folder directly under `rootFolder`
 * - Group = any nested subfolder path between the project folder and the note
 * - A note directly inside the project folder is ungrouped (`groupPath: ""`)
 * - A note directly inside `rootFolder` (outside any project folder) is Unassigned (`project: null`)
 */
export function resolvePathHierarchy(
	notePath: string,
	rootFolder: string,
	includeOutsideRoot: boolean
): { project: string | null; groupPath: string; groupSegments: string[] } | null {
	const normalizedNote = normalizeFolderPath(notePath);
	const normalizedRoot = normalizeFolderPath(rootFolder);

	let relativePath: string;
	if (normalizedRoot === "") {
		relativePath = normalizedNote;
	} else if (normalizedNote.startsWith(normalizedRoot + "/")) {
		relativePath = normalizedNote.slice(normalizedRoot.length + 1);
	} else {
		if (!includeOutsideRoot) {
			return null;
		}
		// Outside rootFolder -> Unassigned, flat
		return { project: null, groupPath: "", groupSegments: [] };
	}

	const parts = relativePath.split("/");
	// Note directly inside rootFolder: e.g. "Skyline/quick-idea.md" -> parts = ["quick-idea.md"]
	if (parts.length <= 1) {
		return { project: null, groupPath: "", groupSegments: [] };
	}

	const project = parts[0] ?? null;
	// parts[0] = project, parts[parts.length - 1] = filename, middle = group segments
	const groupSegments = parts.slice(1, -1);
	const groupPath = groupSegments.join("/");

	return {
		project,
		groupPath,
		groupSegments,
	};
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
 * Parses a RawNoteEntry into a SkylineItem if it belongs on the Skyline board.
 * Only notes with a non-empty `status` frontmatter property are included.
 */
export function parseNoteEntry(
	entry: RawNoteEntry,
	settings: Pick<SkylineSettings, "rootFolder" | "columns" | "includeOutsideRootInUnassigned">
): SkylineItem | null {
	const fm = entry.frontmatter;
	if (!fm) return null;

	const rawStatus = fm["status"];
	if (typeof rawStatus !== "string" || rawStatus.trim().length === 0) {
		return null;
	}
	const status = rawStatus.trim();

	// Skip explicitly archived items if `archived: true` is present in frontmatter
	if (fm["archived"] === true) {
		return null;
	}

	const hierarchy = resolvePathHierarchy(
		entry.path,
		settings.rootFolder,
		settings.includeOutsideRootInUnassigned
	);
	if (!hierarchy) return null;

	const columnSet = new Set(settings.columns);
	const isNeedsAttention = !columnSet.has(status);

	// Merge frontmatter `tags` / `tag` and inline `#tags` without duplicates
	const mergedTags = normalizeTags(fm["tags"] ?? fm["tag"]);
	if (entry.inlineTags) {
		for (const inlineTag of normalizeTags(entry.inlineTags)) {
			if (!mergedTags.includes(inlineTag)) {
				mergedTags.push(inlineTag);
			}
		}
	}

	return {
		path: entry.path,
		title: entry.basename,
		project: hierarchy.project,
		groupPath: hierarchy.groupPath,
		groupSegments: hierarchy.groupSegments,
		status,
		isNeedsAttention,
		priority: normalizePriority(fm["priority"]),
		start: normalizeDateValue(fm["start"]),
		due: normalizeDateValue(fm["due"]),
		tags: mergedTags,
		estimate: normalizeStringField(fm["estimate"]),
		completed: normalizeDateValue(fm["completed"]),
		subtasksTotal: entry.subtasksTotal,
		subtasksDone: entry.subtasksDone,
		customProperties: extractCustomProperties(fm),
	};
}
