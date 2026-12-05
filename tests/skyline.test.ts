import { describe, expect, it } from "vitest";
import { buildBoardModel, buildCellGroupTree, compareItems } from "../src/boardBuilder";
import {
	extractCustomProperties,
	normalizeFolderPath,
	parseNoteEntry,
	resolvePathHierarchy,
	stripFrontmatter,
} from "../src/parser";
import { DEFAULT_SETTINGS, NEEDS_ATTENTION_COLUMN, RawNoteEntry, SkylineSettings } from "../src/types";

const baseSettings: SkylineSettings = {
	...DEFAULT_SETTINGS,
	rootFolder: "Skyline",
	columns: ["Inbox", "Draft", "Organised", "Archive"],
	completeColumn: "Archive",
};

describe("Path hierarchy resolution", () => {
	it("normalizes slashes and trims leading/trailing separators", () => {
		expect(normalizeFolderPath(" /Skyline//Projects/ ")).toBe("Skyline/Projects");
		expect(normalizeFolderPath("\\Skyline\\")).toBe("Skyline");
		expect(normalizeFolderPath("/")).toBe("");
	});

	it("maps project, nested groups, ungrouped project notes, and unassigned root notes", () => {
		expect(
			resolvePathHierarchy("Skyline/Content/YouTube/Shorts/short-idea.md", "Skyline", false)
		).toEqual({
			project: "Content",
			groupPath: "YouTube/Shorts",
			groupSegments: ["YouTube", "Shorts"],
		});

		expect(resolvePathHierarchy("Skyline/Content/loose-idea.md", "Skyline", false)).toEqual({
			project: "Content",
			groupPath: "",
			groupSegments: [],
		});

		expect(resolvePathHierarchy("Skyline/quick-thought.md", "Skyline", false)).toEqual({
			project: null,
			groupPath: "",
			groupSegments: [],
		});
	});

	it("excludes notes outside rootFolder unless includeOutsideRoot is enabled", () => {
		expect(resolvePathHierarchy("Reading/book.md", "Skyline", false)).toBeNull();
		expect(resolvePathHierarchy("Reading/book.md", "Skyline", true)).toEqual({
			project: null,
			groupPath: "",
			groupSegments: [],
		});
	});

	it("supports vault root when rootFolder is empty", () => {
		expect(resolvePathHierarchy("Merch/Hoodies/design.md", "", false)).toEqual({
			project: "Merch",
			groupPath: "Hoodies",
			groupSegments: ["Hoodies"],
		});
		expect(resolvePathHierarchy("unassigned.md", "", false)).toEqual({
			project: null,
			groupPath: "",
			groupSegments: [],
		});
	});
});

describe("Frontmatter parsing", () => {
	it("ignores notes without a status property or with archived: true", () => {
		const noStatus: RawNoteEntry = {
			path: "Skyline/Content/readme.md",
			basename: "readme",
			frontmatter: { priority: "high" },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		expect(parseNoteEntry(noStatus, baseSettings)).toBeNull();

		const archived: RawNoteEntry = {
			path: "Skyline/Content/old.md",
			basename: "old",
			frontmatter: { status: "Archive", archived: true },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		expect(parseNoteEntry(archived, baseSettings)).toBeNull();
	});

	it("normalizes priority, tags, dates, estimate, and unknown statuses", () => {
		const entry: RawNoteEntry = {
			path: "Skyline/Content/Blog/post-idea.md",
			basename: "post-idea",
			frontmatter: {
				status: "LegacyStage",
				priority: "HIGH",
				due: "2026-12-20",
				tags: ["#writing", "v1"],
				estimate: "3h",
			},
			subtasksTotal: 4,
			subtasksDone: 2,
		};

		const parsed = parseNoteEntry(entry, baseSettings);
		expect(parsed).not.toBeNull();
		expect(parsed?.project).toBe("Content");
		expect(parsed?.groupPath).toBe("Blog");
		expect(parsed?.isNeedsAttention).toBe(true);
		expect(parsed?.priority).toBe("high");
		expect(parsed?.tags).toEqual(["writing", "v1"]);
		expect(parsed?.estimate).toBe("3h");
		expect(parsed?.subtasksDone).toBe(2);
		expect(parsed?.subtasksTotal).toBe(4);
	});

	it("merges inline #tags with frontmatter tags and extracts custom user properties", () => {
		const entry: RawNoteEntry = {
			path: "Skyline/Clothing Designs/SelfLess.md",
			basename: "SelfLess",
			frontmatter: {
				status: "Inbox",
				priority: "low",
				tags: ["streetwear"],
				fabric: "Heavyweight cotton",
				gsm: 320,
				aliases: ["SL-01"],
			},
			inlineTags: ["#streetwear", "#summer-drop"],
			subtasksTotal: 0,
			subtasksDone: 0,
		};

		const parsed = parseNoteEntry(entry, baseSettings);
		expect(parsed).not.toBeNull();
		expect(parsed?.tags).toEqual(["streetwear", "summer-drop"]);
		expect(parsed?.customProperties).toEqual([
			{ key: "fabric", value: "Heavyweight cotton" },
			{ key: "gsm", value: "320" },
		]);
		expect(extractCustomProperties({ status: "Inbox", cssclasses: ["wide"] })).toEqual([]);
	});

	it("strips YAML frontmatter cleanly when rendering card note content", () => {
		const raw = "---\r\nstatus: Inbox\r\npriority: low\r\n---\r\n\r\n## Sketch notes\r\n- [ ] Front print";
		expect(stripFrontmatter(raw)).toBe("## Sketch notes\n- [ ] Front print");
		expect(stripFrontmatter("Plain body without frontmatter")).toBe(
			"Plain body without frontmatter"
		);
	});
});

describe("Card ordering & nested group tree", () => {
	it("orders cards by priority, then due date ascending, then title", () => {
		const entries: RawNoteEntry[] = [
			{
				path: "Skyline/Todo/b.md",
				basename: "B task",
				frontmatter: { status: "Inbox", priority: "low" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Todo/a-later.md",
				basename: "Later high",
				frontmatter: { status: "Inbox", priority: "high", due: "2026-12-25" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Todo/a-sooner.md",
				basename: "Sooner high",
				frontmatter: { status: "Inbox", priority: "high", due: "2026-12-10" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];

		const items = entries.map((e) => parseNoteEntry(e, baseSettings)!);
		items.sort(compareItems);

		expect(items.map((i) => i.title)).toEqual(["Sooner high", "Later high", "B task"]);
	});

	it("keeps parent container groups visible with accurate subtree counts and keeps ungrouped separate", () => {
		const entries: RawNoteEntry[] = [
			{
				path: "Skyline/Content/YouTube/Shorts/short-idea.md",
				basename: "short-idea",
				frontmatter: { status: "Organised" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Content/Blog/post-1.md",
				basename: "post-1",
				frontmatter: { status: "Organised" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Content/loose.md",
				basename: "loose",
				frontmatter: { status: "Organised" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];

		const items = entries.map((e) => parseNoteEntry(e, baseSettings)!);
		const cell = buildCellGroupTree("project:Content", "Content", "Organised", false, items);

		expect(cell.totalCount).toBe(3);
		// Sibling groups sorted alphabetically: Blog, then YouTube
		expect(cell.groups.map((g) => g.name)).toEqual(["Blog", "YouTube"]);
		// YouTube has 0 direct items in Organised, 1 child in Shorts -> subtreeCount === 1
		const yt = cell.groups[1]!;
		expect(yt.directItems).toHaveLength(0);
		expect(yt.subtreeCount).toBe(1);
		expect(yt.children[0]?.fullPath).toBe("YouTube/Shorts");
		expect(yt.children[0]?.subtreeCount).toBe(1);
		// Ungrouped sits separately
		expect(cell.ungroupedItems.map((i) => i.title)).toEqual(["loose"]);
	});

	it("surfaces Needs attention column only when unmapped statuses exist", () => {
		const folders = {
			rootExists: true,
			projectNames: ["Content", "EmptyList"],
			projectGroups: new Map([
				["Content", ["YouTube", "YouTube/Shorts", "EmptyGroup"]],
				["EmptyList", []],
			]),
		};

		const normalEntries: RawNoteEntry[] = [
			{
				path: "Skyline/Content/item.md",
				basename: "item",
				frontmatter: { status: "Inbox" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];

		const cleanBoard = buildBoardModel(normalEntries, folders, baseSettings);
		expect(cleanBoard.hasNeedsAttention).toBe(false);
		expect(cleanBoard.columns).toEqual(["Inbox", "Draft", "Organised", "Archive"]);
		expect(cleanBoard.rows.map((r) => r.name)).toEqual(["Content", "EmptyList"]);

		const strayEntries: RawNoteEntry[] = [
			...normalEntries,
			{
				path: "Skyline/Content/mystery.md",
				basename: "mystery",
				frontmatter: { status: "OldColumn" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];

		const attentionBoard = buildBoardModel(strayEntries, folders, baseSettings);
		expect(attentionBoard.hasNeedsAttention).toBe(true);
		expect(attentionBoard.columns).toContain(NEEDS_ATTENTION_COLUMN);
		expect(
			attentionBoard.rows[0]?.cells.get(NEEDS_ATTENTION_COLUMN)?.totalCount
		).toBe(1);
	});
});
