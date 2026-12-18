import { stripFrontmatter } from "./parser";

export type DirectionCellKey =
	| "generalGoal"
	| "generalHabit"
	| "specificGoal"
	| "specificHabit";

export type DirectionItemKind = "list" | "checklist";

export interface DirectionItem {
	text: string;
	kind: DirectionItemKind;
	checked: boolean;
}

export type DirectionData = Record<DirectionCellKey, DirectionItem[]>;

export interface DirectionCellMeta {
	key: DirectionCellKey;
	title: string;
	placeholder: string;
	defaultKind: DirectionItemKind;
}

export interface DirectionLogEntry {
	dateIso: string;
	data: DirectionData;
}

export interface DirectionLogResult {
	liveData: DirectionData;
	logEntry: DirectionLogEntry;
	movedCount: number;
	hadExistingLog: boolean;
}

export const DIRECTION_FOLDER_NAME = "Direction";
export const DIRECTION_LIVE_FILE_NAME = "Direction.md";
export const DIRECTION_LOG_FOLDER_NAME = "Log";

export const DIRECTION_CELL_META: readonly DirectionCellMeta[] = [
	{
		key: "generalGoal",
		title: "General Goal",
		placeholder: "Add general goals / long-term vision",
		defaultKind: "list",
	},
	{
		key: "generalHabit",
		title: "General Habit",
		placeholder: "Add general habits / routines",
		defaultKind: "list",
	},
	{
		key: "specificGoal",
		title: "Specific Goal",
		placeholder: "Add specific targets / milestones",
		defaultKind: "list",
	},
	{
		key: "specificHabit",
		title: "Specific Habit",
		placeholder: "Add specific weekly habits / triggers",
		defaultKind: "checklist",
	},
];

export const DEFAULT_DIRECTION_ADD_KINDS: Readonly<Record<DirectionCellKey, DirectionItemKind>> = {
	generalGoal: "list",
	generalHabit: "list",
	specificGoal: "list",
	specificHabit: "checklist",
};

const CELL_KEYS: readonly DirectionCellKey[] = [
	"generalGoal",
	"generalHabit",
	"specificGoal",
	"specificHabit",
];

const CHECKLIST_LINE_PATTERN = /^\s*[-*+]\s+\[([ xX])\]\s*(.*)$/;
const LIST_LINE_PATTERN = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;
const HEADING_PATTERN = /^\s*#{1,6}\s+(.+?)\s*#*\s*$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function createEmptyDirectionData(): DirectionData {
	return {
		generalGoal: [],
		generalHabit: [],
		specificGoal: [],
		specificHabit: [],
	};
}

export function cloneDirectionData(data: DirectionData): DirectionData {
	const copy = createEmptyDirectionData();
	for (const key of CELL_KEYS) {
		copy[key] = data[key].map((item) => ({ ...item }));
	}
	return copy;
}

function normalizeItemText(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}

function cellKeyFromHeading(rawHeading: string): DirectionCellKey | null {
	const normalized = rawHeading
		.trim()
		.toLowerCase()
		.replace(/[^a-z]+/g, " ")
		.trim();
	switch (normalized) {
		case "general goal":
		case "general goals":
			return "generalGoal";
		case "general habit":
		case "general habits":
			return "generalHabit";
		case "specific goal":
		case "specific goals":
			return "specificGoal";
		case "specific habit":
		case "specific habits":
			return "specificHabit";
		default:
			return null;
	}
}

/** Parses the four Direction matrix sections from a Markdown body or full note. */
export function parseDirectionBody(markdown: string): DirectionData {
	const data = createEmptyDirectionData();
	const body = stripFrontmatter(markdown.replace(/^\uFEFF/, ""));
	let currentCell: DirectionCellKey | null = null;

	for (const line of body.split(/\r?\n/)) {
		const heading = HEADING_PATTERN.exec(line);
		if (heading) {
			currentCell = cellKeyFromHeading(heading[1] ?? "");
			continue;
		}
		if (!currentCell) continue;

		const checklist = CHECKLIST_LINE_PATTERN.exec(line);
		if (checklist) {
			const text = normalizeItemText(checklist[2] ?? "");
			if (text) {
				data[currentCell].push({
					text,
					kind: "checklist",
					checked: (checklist[1] ?? " ").toLowerCase() === "x",
				});
			}
			continue;
		}

		const listItem = LIST_LINE_PATTERN.exec(line);
		if (listItem) {
			const text = normalizeItemText(listItem[1] ?? "");
			if (text) {
				data[currentCell].push({ text, kind: "list", checked: false });
			}
		}
	}

	return data;
}

/** Serialises Direction data as the four canonical Markdown sections. */
export function serializeDirectionBody(data: DirectionData): string {
	const sections: string[] = [];
	for (const meta of DIRECTION_CELL_META) {
		const lines = [`## ${meta.title}`];
		for (const item of data[meta.key]) {
			const text = normalizeItemText(item.text);
			if (!text) continue;
			if (item.kind === "checklist") {
				lines.push(`- [${item.checked ? "x" : " "}] ${text}`);
			} else {
				lines.push(`- ${text}`);
			}
		}
		sections.push(lines.join("\n"));
	}
	return sections.join("\n\n");
}

/** Builds the complete live Direction Markdown document. */
export function serializeDirectionDocument(data: DirectionData): string {
	return `---\ntype: direction\n---\n\n${serializeDirectionBody(data)}\n`;
}

/** Builds the complete Markdown snapshot file for a dated Direction log. */
export function serializeDirectionLog(
	dateIso: string,
	data: DirectionData,
	loggedAtIso = ""
): string {
	const loggedAtLine = loggedAtIso ? `logged_at: ${loggedAtIso}\n` : "";
	return `---\ntype: direction-log\ndate: ${dateIso}\n${loggedAtLine}---\n\n${serializeDirectionBody(data)}\n`;
}

export function countDirectionItems(data: DirectionData): number {
	return CELL_KEYS.reduce((total, key) => total + data[key].length, 0);
}

export function isCheckedSpecificHabit(item: DirectionItem): boolean {
	return item.kind === "checklist" && item.checked;
}

export function isValidDirectionDate(dateIso: string): boolean {
	const match = DATE_PATTERN.exec(dateIso);
	if (!match) return false;
	const year = Number.parseInt(match[1]!, 10);
	const month = Number.parseInt(match[2]!, 10);
	const day = Number.parseInt(match[3]!, 10);
	if (month < 1 || month > 12 || day < 1 || day > 31) return false;
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}

/** True when `notePath` lives inside the reserved top-level Direction folder under the root. */
export function isDirectionNotePath(notePath: string, rootFolder: string): boolean {
	const clean = (value: string): string =>
		value.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
	const cleanNote = clean(notePath);
	const cleanRoot = clean(rootFolder);
	let relative: string;
	if (cleanRoot === "") {
		relative = cleanNote;
	} else if (cleanNote.toLowerCase().startsWith(`${cleanRoot.toLowerCase()}/`)) {
		relative = cleanNote.slice(cleanRoot.length + 1);
	} else {
		return false;
	}
	if (!relative) return false;
	const firstSegment = relative.split("/")[0] ?? "";
	return firstSegment.toLowerCase() === DIRECTION_FOLDER_NAME.toLowerCase();
}

export function addDirectionItem(
	data: DirectionData,
	cell: DirectionCellKey,
	kind: DirectionItemKind,
	text: string
): DirectionData {
	const cleaned = normalizeItemText(text);
	if (!cleaned) return data;
	const next = cloneDirectionData(data);
	next[cell].push({ text: cleaned, kind, checked: false });
	return next;
}

export function updateDirectionItemText(
	data: DirectionData,
	cell: DirectionCellKey,
	index: number,
	text: string
): DirectionData {
	const cleaned = normalizeItemText(text);
	if (!cleaned) return data;
	const existing = data[cell][index];
	if (!existing) return data;
	if (existing.text === cleaned) return data;
	const next = cloneDirectionData(data);
	const target = next[cell][index];
	if (!target) return data;
	target.text = cleaned;
	return next;
}

export function toggleDirectionItem(
	data: DirectionData,
	cell: DirectionCellKey,
	index: number,
	checked: boolean
): DirectionData {
	const existing = data[cell][index];
	if (!existing || existing.kind !== "checklist") return data;
	if (existing.checked === checked) return data;
	const next = cloneDirectionData(data);
	const target = next[cell][index];
	if (!target) return data;
	target.checked = checked;
	return next;
}

export function removeDirectionItem(
	data: DirectionData,
	cell: DirectionCellKey,
	index: number
): DirectionData {
	if (!data[cell][index]) return data;
	const next = cloneDirectionData(data);
	next[cell].splice(index, 1);
	return next;
}

/**
 * Moves checked-off Specific Habit items out of the live Direction and into the day's log.
 * Earlier checked completions from the same day's existing log are retained when the log is
 * updated, while the other cells and unchecked habits reflect the current live Direction.
 */
export function moveCheckedSpecificHabits(
	live: DirectionData,
	existingLog: DirectionData | null,
	dateIso: string
): DirectionLogResult {
	const previousCompleted = existingLog
		? existingLog.specificHabit.filter(isCheckedSpecificHabit).map((item) => ({ ...item }))
		: [];
	const liveCopy = cloneDirectionData(live);
	const newlyCompleted = liveCopy.specificHabit.filter(isCheckedSpecificHabit);
	const remainingHabits = liveCopy.specificHabit.filter((item) => !isCheckedSpecificHabit(item));

	const logData = cloneDirectionData(live);
	logData.specificHabit = [
		...previousCompleted,
		...live.specificHabit.map((item) => ({ ...item })),
	];

	liveCopy.specificHabit = remainingHabits;

	return {
		liveData: liveCopy,
		logEntry: { dateIso, data: logData },
		movedCount: newlyCompleted.length,
		hadExistingLog: existingLog !== null,
	};
}

export function formatDirectionDate(dateIso: string): string {
	const match = DATE_PATTERN.exec(dateIso);
	if (!match || !isValidDirectionDate(dateIso)) return dateIso;
	const date = new Date(
		Date.UTC(
			Number.parseInt(match[1]!, 10),
			Number.parseInt(match[2]!, 10) - 1,
			Number.parseInt(match[3]!, 10)
		)
	);
	if (Number.isNaN(date.getTime())) return dateIso;
	return new Intl.DateTimeFormat("en-GB", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	}).format(date);
}
