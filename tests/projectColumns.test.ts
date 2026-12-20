import { describe, expect, it } from "vitest";
import { buildWorkspaceModel, FolderSnapshot } from "../src/boardBuilder";
import {
	addProjectColumnFirst,
	buildProjectColumnOrder,
	getCompleteWorkflowColumn,
	getProjectWorkflowColumns,
	getProjectsStageColumns,
	normaliseProjectColumnOrder,
	normaliseProjectColumnOverrides,
	normaliseProjectsColumnLimit,
	pinProjectColumnFirst,
	projectsStageRowKey,
	reorderProjectColumnOrder,
	selectProjectBoardColumns,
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
				Journal: ["Archive", "Removed stage"],
				Everything: columns,
				Empty: [],
				Invalid: "Next",
				"": ["Next"],
			},
			columns
		);
		expect(overrides).toEqual({ Journal: ["Archive"] });

		const settings: SkylineSettings = {
			...DEFAULT_SETTINGS,
			projectColumnOverrides: overrides,
		};
		expect(getProjectWorkflowColumns(settings, "Journal")).toEqual(["Archive"]);
		expect(getProjectWorkflowColumns(settings, "Missing")).toEqual(columns);
		expect(getProjectWorkflowColumns(settings, null)).toEqual(columns);
	});

	it("limits each row and sends existing disallowed ideas to Needs attention", () => {
		const settings: SkylineSettings = {
			...DEFAULT_SETTINGS,
			projectColumnOverrides: {
				Journal: ["Next"],
				Archive: ["Archive"],
				Writing: ["Current", "Next"],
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
			idea("Skyline/Journal/Old draft.md", "Current"),
			idea("Skyline/Archive/Finished.md", "Archive"),
			idea("Skyline/Writing/Current draft.md", "Current"),
			idea("Skyline/Writing/Finished note.md", "Archive"),
			idea("Skyline/Loose thought.md"),
		];

		const workspace = buildWorkspaceModel(entries, folders, settings, { todayIso: TODAY });
		const journal = workspace.ideasBoard.rows.find((row) => row.name === "Journal")!;
		const archive = workspace.ideasBoard.rows.find((row) => row.name === "Archive")!;
		const writing = workspace.ideasBoard.rows.find((row) => row.name === "Writing")!;
		const unassigned = workspace.ideasBoard.rows.find((row) => row.isUnassigned)!;

		expect(journal.columns).toEqual(["Next", NEEDS_ATTENTION_COLUMN]);
		expect(journal.cells.get("Current")).toBeUndefined();
		expect(journal.cells.get("Archive")).toBeUndefined();
		expect(journal.cells.get("Next")?.ungroupedItems.map((item) => item.title)).toEqual([
			"Today",
		]);
		expect(
			journal.cells.get(NEEDS_ATTENTION_COLUMN)?.ungroupedItems.map((item) => item.title)
		).toEqual(["Old draft"]);

		expect(archive.columns).toEqual(["Archive"]);
		expect(archive.cells.get("Archive")?.totalCount).toBe(1);
		expect(writing.columns).toEqual(["Current", "Next", NEEDS_ATTENTION_COLUMN]);
		expect(
			writing.cells.get(NEEDS_ATTENTION_COLUMN)?.ungroupedItems.map((item) => item.title)
		).toEqual(["Finished note"]);
		expect(writing.cells.get("Current")?.ungroupedItems.map((item) => item.title)).toEqual([
			"Current draft",
		]);
		expect(unassigned.columns).toEqual(DEFAULT_SETTINGS.columns);
	});

	it("supports a separate workflow subset for unassigned files", () => {
		const settings: SkylineSettings = {
			...DEFAULT_SETTINGS,
			unassignedColumns: ["Current", "Next"],
		};
		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: [],
			projectGroups: new Map(),
		};
		const entries: RawNoteEntry[] = [
			idea("Skyline/Plain current.md"),
			idea("Skyline/Existing next.md", "Next"),
			idea("Skyline/Existing archived.md", "Archive"),
		];

		const workspace = buildWorkspaceModel(entries, folders, settings, { todayIso: TODAY });
		const unassigned = workspace.ideasBoard.rows.find((row) => row.isUnassigned)!;
		expect(unassigned.columns).toEqual(["Current", "Next", NEEDS_ATTENTION_COLUMN]);
		expect(unassigned.cells.get("Archive")).toBeUndefined();
		expect(unassigned.cells.get("Current")?.ungroupedItems.map((item) => item.title)).toEqual([
			"Plain current",
		]);
		expect(unassigned.cells.get("Next")?.ungroupedItems.map((item) => item.title)).toEqual([
			"Existing next",
		]);
		expect(
			unassigned.cells.get(NEEDS_ATTENTION_COLUMN)?.ungroupedItems.map((item) => item.title)
		).toEqual(["Existing archived"]);
	});
});

describe("Transposed Projects page settings helpers", () => {
	it("includes the complete workflow stage by default and respects global stage visibility", () => {
		expect(getCompleteWorkflowColumn(DEFAULT_SETTINGS)).toBe("Archive");
		expect(getCompleteWorkflowColumn({ completeColumn: "  " })).toBe("Archive");
		expect(getProjectsStageColumns(DEFAULT_SETTINGS, false)).toEqual([
			"Current",
			"Next",
			"Archive",
		]);
		expect(
			getProjectsStageColumns(
				{ ...DEFAULT_SETTINGS, projectsShowCompleteStage: false },
				false
			)
		).toEqual(["Current", "Next"]);
		expect(
			getProjectsStageColumns(
				{ ...DEFAULT_SETTINGS, projectsShowCompleteStage: false },
				true
			)
		).toEqual(["Current", "Next", NEEDS_ATTENTION_COLUMN]);

		const customSettings: SkylineSettings = {
			...DEFAULT_SETTINGS,
			columns: ["Current", "Next", "Archive"],
			completeColumn: "Archive",
			hiddenColumns: ["Next"],
			projectsShowCompleteStage: false,
		};
		expect(getProjectsStageColumns(customSettings, false)).toEqual(["Current"]);
		expect(
			getProjectsStageColumns({ ...customSettings, projectsShowCompleteStage: true }, false)
		).toEqual(["Current", "Archive"]);
	});

	it("normalises the project column limit and persisted order", () => {
		expect(normaliseProjectsColumnLimit(1)).toBe(3);
		expect(normaliseProjectsColumnLimit(4)).toBe(4);
		expect(normaliseProjectsColumnLimit(9)).toBe(5);
		expect(normaliseProjectsColumnLimit(4.8)).toBe(4);
		expect(normaliseProjectsColumnLimit(undefined)).toBe(
			DEFAULT_SETTINGS.projectsColumnLimit
		);
		expect(normaliseProjectsColumnLimit("4")).toBe(DEFAULT_SETTINGS.projectsColumnLimit);

		expect(normaliseProjectColumnOrder(["Beta", "", "Alpha", "Beta", 2])).toEqual([
			"Beta",
			"Alpha",
		]);
		expect(normaliseProjectColumnOrder("not-an-array")).toEqual([]);
		expect(
			buildProjectColumnOrder(["Gamma", "Removed", "Alpha"], ["Alpha", "Beta", "Gamma"])
		).toEqual(["Gamma", "Alpha", "Beta", "Removed"]);
		expect(buildProjectColumnOrder([], ["Beta", "Alpha", "Beta"])).toEqual([
			"Beta",
			"Alpha",
		]);
	});

	it("selects the top ordered project columns, keeps Unassigned last, and reports overflow", () => {
		const rows: Array<{
			key: string;
			name: string;
			projectFolderName: string | null;
			isUnassigned: boolean;
		}> = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon"].map((name, index) => ({
			key: `project:${index}`,
			name,
			projectFolderName: name,
			isUnassigned: false,
		}));
		rows.push({
			key: "unassigned",
			name: "Unassigned",
			projectFolderName: null,
			isUnassigned: true,
		});

		const selection = selectProjectBoardColumns(rows, {
			...DEFAULT_SETTINGS,
			projectsColumnLimit: 3,
			projectColumnOrder: ["Delta", "Alpha"],
		});
		expect(selection.rows.map((row) => row.name)).toEqual([
			"Delta",
			"Alpha",
			"Beta",
			"Unassigned",
		]);
		expect(selection.orderedFolderNames).toEqual([
			"Delta",
			"Alpha",
			"Beta",
			"Epsilon",
			"Gamma",
		]);
		expect(selection.hasOverflow).toBe(true);

		const expanded = selectProjectBoardColumns(rows, {
			...DEFAULT_SETTINGS,
			projectsColumnLimit: 5,
			projectColumnOrder: ["Delta", "Alpha"],
		});
		expect(expanded.rows.map((row) => row.name)).toEqual([
			"Delta",
			"Alpha",
			"Beta",
			"Epsilon",
			"Gamma",
			"Unassigned",
		]);
		expect(expanded.hasOverflow).toBe(false);
	});

	it("reorders and pins projects while preserving saved order for unavailable folders", () => {
		const known = ["Alpha", "Beta", "Gamma", "Delta"];
		const current = ["Alpha", "Beta", "Gamma", "Delta"];
		expect(
			reorderProjectColumnOrder(current, known, "Delta", "Alpha", "before")
		).toEqual(["Delta", "Alpha", "Beta", "Gamma"]);
		expect(
			reorderProjectColumnOrder(current, known, "Alpha", "Gamma", "after")
		).toEqual(["Beta", "Gamma", "Alpha", "Delta"]);
		expect(
			reorderProjectColumnOrder(current, known, "Alpha", "Alpha", "before")
		).toEqual(current);
		expect(
			reorderProjectColumnOrder(
				["Gamma", "Removed"],
				["Alpha", "Beta", "Gamma"],
				"Gamma",
				"Alpha",
				"before"
			)
		).toEqual(["Gamma", "Alpha", "Beta", "Removed"]);
		expect(pinProjectColumnFirst(current, known, "Gamma")).toEqual([
			"Gamma",
			"Alpha",
			"Beta",
			"Delta",
		]);
		expect(pinProjectColumnFirst(current, known, "Missing")).toEqual(current);
		expect(addProjectColumnFirst(["Beta", "Alpha"], "Gamma")).toEqual([
			"Gamma",
			"Beta",
			"Alpha",
		]);
		expect(addProjectColumnFirst(["Beta", "Gamma", "Alpha"], "Gamma")).toEqual([
			"Gamma",
			"Beta",
			"Alpha",
		]);
		expect(addProjectColumnFirst(["Beta"], "   ")).toEqual(["Beta"]);
		expect(projectsStageRowKey("Current")).toBe("stage:Current");
	});

	it("builds workspace rows that can be presented as ordered project columns", () => {
		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: ["Alpha", "Beta", "Gamma", "Delta"],
			projectGroups: new Map([
				["Alpha", []],
				["Beta", []],
				["Gamma", []],
				["Delta", []],
			]),
		};
		const entries: RawNoteEntry[] = [
			idea("Skyline/Alpha/Idea.md"),
			idea("Skyline/Loose.md"),
		];
		const workspace = buildWorkspaceModel(
			entries,
			folders,
			{
				...DEFAULT_SETTINGS,
				projectsColumnLimit: 3,
				projectColumnOrder: ["Gamma"],
			},
			{ todayIso: TODAY }
		);

		const selection = selectProjectBoardColumns(workspace.ideasBoard.rows, {
			...DEFAULT_SETTINGS,
			projectsColumnLimit: 3,
			projectColumnOrder: ["Gamma"],
		});
		expect(selection.rows.map((row) => row.name)).toEqual([
			"Gamma",
			"Alpha",
			"Beta",
			"Unassigned",
		]);
		expect(selection.orderedFolderNames).toEqual(["Gamma", "Alpha", "Beta", "Delta"]);
		expect(selection.hasOverflow).toBe(true);
	});
});
