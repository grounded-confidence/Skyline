import { describe, expect, it } from "vitest";
import { buildWorkspaceModel, FolderSnapshot } from "../src/boardBuilder";
import {
	getProjectWorkflowColumns,
	normaliseProjectColumnOverrides,
} from "../src/projectColumns";
import {
	DEFAULT_SETTINGS,
	NEEDS_ATTENTION_COLUMN,
	RawNoteEntry,
	SkylineSettings,
} from "../src/types";

const TODAY = "2026-12-08";

function idea(path: string, status?: string): RawNoteEntry {
	return {
		path,
		basename: path.split("/").pop()!.replace(/\.md$/, ""),
		frontmatter: status ? { status } : undefined,
		subtasksTotal: 0,
		subtasksDone: 0,
	};
}

describe("Per-project workflow columns", () => {
	it("normalises overrides and falls back to all columns when no valid subset remains", () => {
		const columns = DEFAULT_SETTINGS.columns;
		const overrides = normaliseProjectColumnOverrides(
			{
				Journal: ["Organised", "Removed stage"],
				Everything: columns,
				Empty: [],
				Invalid: "Draft",
				"": ["Draft"],
			},
			columns
		);
		expect(overrides).toEqual({ Journal: ["Organised"] });

		const settings: SkylineSettings = {
			...DEFAULT_SETTINGS,
			projectColumnOverrides: overrides,
		};
		expect(getProjectWorkflowColumns(settings, "Journal")).toEqual(["Organised"]);
		expect(getProjectWorkflowColumns(settings, "Missing")).toEqual(columns);
		expect(getProjectWorkflowColumns(settings, null)).toEqual(columns);
	});

	it("limits each row and sends existing disallowed ideas to Needs attention", () => {
		const settings: SkylineSettings = {
			...DEFAULT_SETTINGS,
			projectColumnOverrides: {
				Journal: ["Organised"],
				Archive: ["Archive"],
				Writing: ["Draft", "Organised"],
			},
		};
		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: ["Journal", "Archive", "Writing"],
			projectGroups: new Map([
				["Journal", []],
				["Archive", []],
				["Writing", []],
			]),
		};
		const entries: RawNoteEntry[] = [
			idea("Skyline/Journal/Today.md"),
			idea("Skyline/Journal/Old draft.md", "Draft"),
			idea("Skyline/Archive/Finished.md", "Archive"),
			idea("Skyline/Writing/Current draft.md", "Draft"),
			idea("Skyline/Writing/Inbox note.md", "Inbox"),
			idea("Skyline/Loose thought.md"),
		];

		const workspace = buildWorkspaceModel(entries, folders, settings, { todayIso: TODAY });
		const journal = workspace.ideasBoard.rows.find((row) => row.name === "Journal")!;
		const archive = workspace.ideasBoard.rows.find((row) => row.name === "Archive")!;
		const writing = workspace.ideasBoard.rows.find((row) => row.name === "Writing")!;
		const unassigned = workspace.ideasBoard.rows.find((row) => row.isUnassigned)!;

		expect(journal.columns).toEqual(["Organised", NEEDS_ATTENTION_COLUMN]);
		expect(journal.cells.get("Inbox")).toBeUndefined();
		expect(journal.cells.get("Draft")).toBeUndefined();
		expect(journal.cells.get("Organised")?.ungroupedItems.map((item) => item.title)).toEqual([
			"Today",
		]);
		expect(
			journal.cells.get(NEEDS_ATTENTION_COLUMN)?.ungroupedItems.map((item) => item.title)
		).toEqual(["Old draft"]);

		expect(archive.columns).toEqual(["Archive"]);
		expect(archive.cells.get("Archive")?.totalCount).toBe(1);
		expect(writing.columns).toEqual(["Draft", "Organised", NEEDS_ATTENTION_COLUMN]);
		expect(
			writing.cells.get(NEEDS_ATTENTION_COLUMN)?.ungroupedItems.map((item) => item.title)
		).toEqual(["Inbox note"]);
		expect(unassigned.columns).toEqual(DEFAULT_SETTINGS.columns);

		expect(workspace.priorities.rows.map((row) => row.name)).toEqual(["Journal", "Writing"]);
		const journalPriorities = workspace.priorities.rows.find((row) => row.name === "Journal")!;
		expect(journalPriorities.columns).toEqual(["Organised"]);
		expect(journalPriorities.cells.get("Draft")).toBeUndefined();
	});

	it("supports a separate workflow subset for unassigned files", () => {
		const settings: SkylineSettings = {
			...DEFAULT_SETTINGS,
			unassignedColumns: ["Inbox", "Draft"],
		};
		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: [],
			projectGroups: new Map(),
		};
		const entries: RawNoteEntry[] = [
			idea("Skyline/Plain inbox.md"),
			idea("Skyline/Current draft.md", "Draft"),
			idea("Skyline/Existing organised.md", "Organised"),
		];

		const workspace = buildWorkspaceModel(entries, folders, settings, { todayIso: TODAY });
		const unassigned = workspace.ideasBoard.rows.find((row) => row.isUnassigned)!;
		expect(unassigned.columns).toEqual(["Inbox", "Draft", NEEDS_ATTENTION_COLUMN]);
		expect(unassigned.cells.get("Organised")).toBeUndefined();
		expect(unassigned.cells.get("Archive")).toBeUndefined();
		expect(unassigned.cells.get("Inbox")?.ungroupedItems.map((item) => item.title)).toEqual([
			"Plain inbox",
		]);
		expect(unassigned.cells.get("Draft")?.ungroupedItems.map((item) => item.title)).toEqual([
			"Current draft",
		]);
		expect(
			unassigned.cells.get(NEEDS_ATTENTION_COLUMN)?.ungroupedItems.map((item) => item.title)
		).toEqual(["Existing organised"]);

		const unassignedPriorities = workspace.priorities.rows.find((row) => row.isUnassigned)!;
		expect(unassignedPriorities.columns).toEqual(["Draft"]);
		expect(unassignedPriorities.cells.get("Organised")).toBeUndefined();
	});
});
