import { describe, expect, it } from "vitest";
import { buildWorkspaceModel, compareIdeas, limitCellForDisplay } from "../src/boardBuilder";
import { DEFAULT_SETTINGS, RawNoteEntry, SkylineSettings } from "../src/types";

function makeEntry(
	name: string,
	opts: {
		folder?: string;
		priority?: string;
		due?: string;
		ctime?: number;
		mtime?: number;
	} = {}
): RawNoteEntry {
	const folder = opts.folder ?? "Skyline/Content Ideas";
	return {
		path: `${folder}/${name}.md`,
		basename: name,
		frontmatter: {
			status: "Inbox",
			...(opts.priority ? { priority: opts.priority } : {}),
			...(opts.due ? { due: opts.due } : {}),
		},
		subtasksTotal: 0,
		subtasksDone: 0,
		ctime: opts.ctime ?? 0,
		mtime: opts.mtime ?? 0,
	};
}

function buildSingleProjectCell(entries: RawNoteEntry[], overrides: Partial<SkylineSettings> = {}) {
	const settings: SkylineSettings = {
		...DEFAULT_SETTINGS,
		...overrides,
	};
	const ws = buildWorkspaceModel(
		entries,
		{
			rootExists: true,
			projectNames: ["Content Ideas"],
			projectGroups: new Map([["Content Ideas", ["Viral"]]]),
		},
		settings,
		{ todayIso: "2026-12-17" }
	);
	const row = ws.ideasBoard.rows.find((r) => r.name === "Content Ideas")!;
	return row.cells.get("Inbox")!;
}

describe("Note sorting and per-column display limit", () => {
	const sampleEntries: RawNoteEntry[] = [
		makeEntry("Zulu", { priority: "low", due: "2026-12-20", ctime: 3000, mtime: 100 }),
		makeEntry("Alpha", { priority: "high", due: "2026-12-25", ctime: 1000, mtime: 500 }),
		makeEntry("Mango", { priority: "medium", due: "2026-12-18", ctime: 4000, mtime: 200 }),
		makeEntry("Bravo", { priority: "", ctime: 2000, mtime: 400 }),
		makeEntry("Delta", { priority: "low", ctime: 5000, mtime: 300 }),
		makeEntry("Charlie", { priority: "high", due: "2026-12-19", ctime: 6000, mtime: 600 }),
	];

	it("sorts notes by date added, priority, due date, recently updated, and name", () => {
		const cell = buildSingleProjectCell(sampleEntries);
		const ideas = cell.ungroupedItems;

		expect([...ideas].sort((a, b) => compareIdeas(a, b, "priority")).map((i) => i.title)).toEqual([
			"Charlie",
			"Alpha",
			"Mango",
			"Zulu",
			"Delta",
			"Bravo",
		]);
		expect(
			[...ideas].sort((a, b) => compareIdeas(a, b, "date-added-desc")).map((i) => i.title)
		).toEqual(["Charlie", "Delta", "Mango", "Zulu", "Bravo", "Alpha"]);
		expect(
			[...ideas].sort((a, b) => compareIdeas(a, b, "date-added-asc")).map((i) => i.title)
		).toEqual(["Alpha", "Bravo", "Zulu", "Mango", "Delta", "Charlie"]);
		expect(
			[...ideas].sort((a, b) => compareIdeas(a, b, "date-modified-desc")).map((i) => i.title)
		).toEqual(["Charlie", "Alpha", "Bravo", "Delta", "Mango", "Zulu"]);
		expect([...ideas].sort((a, b) => compareIdeas(a, b, "due-asc")).map((i) => i.title)).toEqual([
			"Mango",
			"Charlie",
			"Zulu",
			"Alpha",
			"Delta",
			"Bravo",
		]);
		expect([...ideas].sort((a, b) => compareIdeas(a, b, "name-asc")).map((i) => i.title)).toEqual([
			"Alpha",
			"Bravo",
			"Charlie",
			"Delta",
			"Mango",
			"Zulu",
		]);
		expect([...ideas].sort((a, b) => compareIdeas(a, b, "name-desc")).map((i) => i.title)).toEqual([
			"Zulu",
			"Mango",
			"Delta",
			"Charlie",
			"Bravo",
			"Alpha",
		]);
	});

	it("limits displayed notes per cell to the configured top N while keeping totalCount accurate", () => {
		const cell = buildSingleProjectCell(sampleEntries, { noteSortBy: "date-added-desc" });
		const { visibleCell, hiddenCount } = limitCellForDisplay(cell, 5, "date-added-desc");

		expect(visibleCell.totalCount).toBe(6);
		expect(hiddenCount).toBe(1);
		expect(visibleCell.ungroupedItems.map((i) => i.title)).toEqual([
			"Charlie",
			"Delta",
			"Mango",
			"Zulu",
			"Bravo",
		]);
	});

	it("shows all notes when maxNotesPerCell is 0", () => {
		const cell = buildSingleProjectCell(sampleEntries);
		const { visibleCell, hiddenCount } = limitCellForDisplay(cell, 0, "priority");

		expect(hiddenCount).toBe(0);
		expect(visibleCell.ungroupedItems).toHaveLength(6);
	});

	it("limits mixed grouped and ungrouped notes by the active sort order", () => {
		const mixedEntries: RawNoteEntry[] = [
			makeEntry("OlderGrouped", { folder: "Skyline/Content Ideas/Viral", ctime: 100 }),
			makeEntry("NewestGrouped", { folder: "Skyline/Content Ideas/Viral", ctime: 900 }),
			makeEntry("NewestUngrouped", { ctime: 800 }),
			makeEntry("OlderUngrouped", { ctime: 200 }),
		];
		const cell = buildSingleProjectCell(mixedEntries, { noteSortBy: "date-added-desc" });
		const { visibleCell, hiddenCount } = limitCellForDisplay(cell, 2, "date-added-desc");

		expect(visibleCell.totalCount).toBe(4);
		expect(hiddenCount).toBe(2);
		expect(visibleCell.groups).toHaveLength(1);
		expect(visibleCell.groups[0]!.directItems.map((i) => i.title)).toEqual(["NewestGrouped"]);
		expect(visibleCell.ungroupedItems.map((i) => i.title)).toEqual(["NewestUngrouped"]);
	});

	it("applies per-column search filters and sort orders only to the targeted column", () => {
		const entries: RawNoteEntry[] = [
			makeEntry("Beta Inbox", { ctime: 100 }),
			makeEntry("Alpha Inbox", { ctime: 500 }),
			{
				...makeEntry("Zulu Draft", { ctime: 100 }),
				frontmatter: { status: "Draft" },
			},
			{
				...makeEntry("Alpha Draft", { ctime: 500 }),
				frontmatter: { status: "Draft" },
			},
		];

		const ws = buildWorkspaceModel(
			entries,
			{
				rootExists: true,
				projectNames: ["Content Ideas"],
				projectGroups: new Map([["Content Ideas", []]]),
			},
			{ ...DEFAULT_SETTINGS, noteSortBy: "name-asc" },
			{
				todayIso: "2026-12-18",
				columnSearchQueries: new Map([["Inbox", "beta"]]),
				columnSortBy: new Map([["Draft", "name-desc"]]),
			}
		);

		const row = ws.ideasBoard.rows.find((r) => r.name === "Content Ideas")!;
		// Inbox is filtered to "beta" only
		expect(row.cells.get("Inbox")!.ungroupedItems.map((i) => i.title)).toEqual(["Beta Inbox"]);
		// Draft is unfiltered, and sorted descending by name
		expect(row.cells.get("Draft")!.ungroupedItems.map((i) => i.title)).toEqual([
			"Zulu Draft",
			"Alpha Draft",
		]);
		expect(ws.ideasBoard.totalItems).toBe(3);
	});
});
