import { describe, expect, it } from "vitest";
import {
	addDaysIso,
	buildCellGroupTree,
	buildWorkspaceModel,
	compareIdeas,
	comparePriorityTasks,
	deriveTaskProject,
	FolderSnapshot,
} from "../src/boardBuilder";
import { generateEntityId } from "../src/id";
import {
	extractCustomProperties,
	normalizeFolderPath,
	parseIdeaNote,
	parseProjectNote,
	parseTaskNote,
	resolvePathHierarchy,
	stripFrontmatter,
} from "../src/parser";
import {
	DEFAULT_SETTINGS,
	NEEDS_ATTENTION_COLUMN,
	RawNoteEntry,
	SkylineSettings,
} from "../src/types";

const baseSettings: SkylineSettings = {
	...DEFAULT_SETTINGS,
	rootFolder: "Skyline",
	tasksFolder: "Tasks",
	columns: ["Inbox", "Draft", "Organised", "Archive"],
	completeColumn: "Archive",
	prioritiesTimeframe: "week",
};

const TODAY = "2026-12-07";

describe("ID generator & path hierarchy resolution", () => {
	it("generates short prefixed entity IDs", () => {
		expect(generateEntityId("proj")).toMatch(/^proj_[0-9a-z]{8}$/);
		expect(generateEntityId("idea")).toMatch(/^idea_[0-9a-z]{8}$/);
		expect(generateEntityId("task")).toMatch(/^task_[0-9a-z]{8}$/);
	});

	it("normalises slashes and trims leading/trailing separators", () => {
		expect(normalizeFolderPath(" /Skyline//Projects/ ")).toBe("Skyline/Projects");
		expect(normalizeFolderPath("\\Skyline\\")).toBe("Skyline");
		expect(normalizeFolderPath("/")).toBe("");
	});

	it("isolates Tasks folder from project folders and maps nested groups", () => {
		expect(
			resolvePathHierarchy("Skyline/Tasks/call-supplier.md", "Skyline", "Tasks")
		).toEqual({
			isInTasksFolder: true,
			isInTimeboxesFolder: false,
			projectFolder: null,
			groupPath: "",
			groupSegments: [],
		});

		expect(
			resolvePathHierarchy("Skyline/Content/YouTube/Shorts/short-idea.md", "Skyline", "Tasks")
		).toEqual({
			isInTasksFolder: false,
			isInTimeboxesFolder: false,
			projectFolder: "Content",
			groupPath: "YouTube/Shorts",
			groupSegments: ["YouTube", "Shorts"],
		});

		expect(
			resolvePathHierarchy("Skyline/Content/loose-idea.md", "Skyline", "Tasks")
		).toEqual({
			isInTasksFolder: false,
			isInTimeboxesFolder: false,
			projectFolder: "Content",
			groupPath: "",
			groupSegments: [],
		});

		expect(
			resolvePathHierarchy("Skyline/quick-thought.md", "Skyline", "Tasks")
		).toEqual({
			isInTasksFolder: false,
			isInTimeboxesFolder: false,
			projectFolder: null,
			groupPath: "",
			groupSegments: [],
		});

		expect(resolvePathHierarchy("Outside/note.md", "Skyline", "Tasks")).toBeNull();
	});
});

describe("Entity frontmatter parsing (Project, Idea, Task)", () => {
	it("parses Project notes and ignores project notes inside nested subfolders or Tasks", () => {
		const validProj: RawNoteEntry = {
			path: "Skyline/Content/Content.md",
			basename: "Content",
			frontmatter: {
				type: "project",
				id: "proj_content1",
				outcome: "Weekly series published",
				status: "active",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};

		const parsed = parseProjectNote(validProj, baseSettings);
		expect(parsed).toEqual({
			id: "proj_content1",
			title: "Content",
			folderName: "Content",
			folderPath: "Skyline/Content",
			path: "Skyline/Content/Content.md",
			outcome: "Weekly series published",
			status: "active",
			lane: "current",
			colour: "",
			isImplicit: false,
		});

		const parsedNextLane = parseProjectNote(
			{
				...validProj,
				frontmatter: { ...validProj.frontmatter, lane: "Next" },
			},
			baseSettings
		);
		expect(parsedNextLane?.lane).toBe("next");
		const parsedArchived = parseProjectNote(
			{
				...validProj,
				frontmatter: { ...validProj.frontmatter, status: "archived" },
			},
			baseSettings
		);
		expect(parsedArchived?.lane).toBe("done");

		const nestedFakeProj: RawNoteEntry = {
			path: "Skyline/Content/Subfolder/Sub.md",
			basename: "Sub",
			frontmatter: { type: "project", id: "proj_bad" },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		expect(parseProjectNote(nestedFakeProj, baseSettings)).toBeNull();
	});

	it("parses Idea notes with tags, custom properties, and unknown status detection", () => {
		const entry: RawNoteEntry = {
			path: "Skyline/Content/Blog/post-idea.md",
			basename: "post-idea",
			frontmatter: {
				type: "idea",
				id: "idea_post01",
				project_id: "proj_content1",
				status: "LegacyStage",
				priority: "HIGH",
				due: "2026-12-20",
				tags: ["#writing", "v1"],
				estimate: "3h",
				channel: "Newsletter",
			},
			inlineTags: ["#writing", "#launch"],
			subtasksTotal: 4,
			subtasksDone: 2,
		};

		const idea = parseIdeaNote(entry, baseSettings);
		expect(idea).not.toBeNull();
		expect(idea?.id).toBe("idea_post01");
		expect(idea?.projectId).toBe("proj_content1");
		expect(idea?.folderProjectName).toBe("Content");
		expect(idea?.groupPath).toBe("Blog");
		expect(idea?.isNeedsAttention).toBe(true);
		expect("priority" in (idea ?? {})).toBe(false);
		expect(idea?.tags).toEqual(["writing", "v1", "launch"]);
		expect(idea?.customProperties).toEqual([{ key: "channel", value: "Newsletter" }]);
		expect(extractCustomProperties({ type: "idea", id: "idea_1", status: "Draft" })).toEqual([]);
	});

	it("maps legacy workflow stages to Current, Next, and Archive while keeping each stage visible as a note tag", () => {
		const legacyNotes: RawNoteEntry[] = [
			{
				path: "Skyline/Content/Inbox note.md",
				basename: "Inbox note",
				frontmatter: { type: "idea", status: "Inbox" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Content/Draft note.md",
				basename: "Draft note",
				frontmatter: { type: "idea", status: "Draft" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Content/Organised note.md",
				basename: "Organised note",
				frontmatter: { type: "idea", status: "Organised" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Content/Archive note.md",
				basename: "Archive note",
				frontmatter: { type: "idea", status: "Archive" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];
		const parsed = legacyNotes.map((entry) => parseIdeaNote(entry, DEFAULT_SETTINGS));
		expect(parsed.map((idea) => idea?.status)).toEqual([
			"Next",
			"Current",
			"Current",
			"Archive",
		]);
		expect(parsed.map((idea) => idea?.tags)).toEqual([
			["Inbox"],
			["Draft"],
			["Organised"],
			["Archive"],
		]);
	});

	it("normalises legacy task buckets into Current and Next", () => {
		const parseBucket = (bucket: string): string | undefined =>
			parseTaskNote(
				{
					path: `Skyline/Tasks/${bucket}.md`,
					basename: bucket,
					frontmatter: { type: "task", bucket },
					subtasksTotal: 0,
					subtasksDone: 0,
				},
				DEFAULT_SETTINGS
			)?.bucket;
		expect(parseBucket("due-soon")).toBe("current");
		expect(parseBucket("current")).toBe("current");
		expect(parseBucket("next")).toBe("next");
		expect(parseBucket("later")).toBe("next");
	});

	it("parses Task notes and strictly ignores any stray project_id property", () => {
		const entry: RawNoteEntry = {
			path: "Skyline/Tasks/write-outline.md",
			basename: "write-outline",
			frontmatter: {
				type: "task",
				id: "task_01",
				status: "in-progress",
				idea_id: "idea_post01",
				project_id: "proj_should_be_ignored",
				priority: "high",
				due: "2026-12-08",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};

		const task = parseTaskNote(entry, baseSettings);
		expect(task).not.toBeNull();
		expect(task?.id).toBe("task_01");
		expect(task?.status).toBe("in-progress");
		expect(task?.ideaId).toBe("idea_post01");
		expect("projectId" in (task ?? {})).toBe(false);
		expect("project_id" in (task ?? {})).toBe(false);
		expect(task?.customProperties).toEqual([]);
	});

	it("strips YAML frontmatter cleanly when rendering card note content", () => {
		const raw = "---\r\ntype: idea\r\nstatus: Draft\r\n---\r\n\r\n## Notes\r\n- [ ] First point";
		expect(stripFrontmatter(raw)).toBe("## Notes\n- [ ] First point");
	});
});

describe("Relational invariant: task.idea.project derivation", () => {
	const baseFolders: FolderSnapshot = {
		rootExists: true,
		projectNames: ["Alpha", "Beta"],
		projectGroups: new Map([
			["Alpha", []],
			["Beta", []],
		]),
	};

	it("derives Task project strictly through Idea and updates automatically when Idea moves project", () => {
		const projAlpha: RawNoteEntry = {
			path: "Skyline/Alpha/Alpha.md",
			basename: "Alpha",
			frontmatter: { type: "project", id: "proj_alpha", status: "active" },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const projBeta: RawNoteEntry = {
			path: "Skyline/Beta/Beta.md",
			basename: "Beta",
			frontmatter: { type: "project", id: "proj_beta", status: "active" },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const ideaInAlpha: RawNoteEntry = {
			path: "Skyline/Alpha/Landing page.md",
			basename: "Landing page",
			frontmatter: {
				type: "idea",
				id: "idea_lp",
				status: "Draft",
				project_id: "proj_alpha",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const unassignedIdea: RawNoteEntry = {
			path: "Skyline/Loose concept.md",
			basename: "Loose concept",
			frontmatter: { type: "idea", id: "idea_loose", status: "Inbox" },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const linkedTask: RawNoteEntry = {
			path: "Skyline/Tasks/Draft hero copy.md",
			basename: "Draft hero copy",
			frontmatter: {
				type: "task",
				id: "task_hero",
				status: "todo",
				idea_id: "idea_lp",
				due: "2026-12-08",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const standaloneTask: RawNoteEntry = {
			path: "Skyline/Tasks/Buy domain.md",
			basename: "Buy domain",
			frontmatter: {
				type: "task",
				id: "task_domain",
				status: "todo",
				priority: "high",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const taskOnUnassignedIdea: RawNoteEntry = {
			path: "Skyline/Tasks/Research references.md",
			basename: "Research references",
			frontmatter: {
				type: "task",
				id: "task_ref",
				status: "todo",
				idea_id: "idea_loose",
				due: "2026-12-09",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};

		const ws1 = buildWorkspaceModel(
			[
				projAlpha,
				projBeta,
				ideaInAlpha,
				unassignedIdea,
				linkedTask,
				standaloneTask,
				taskOnUnassignedIdea,
			],
			baseFolders,
			baseSettings,
			{ todayIso: TODAY }
		);

		const heroResolved1 = ws1.tasks.find((t) => t.task.id === "task_hero");
		expect(heroResolved1?.idea?.title).toBe("Landing page");
		expect(heroResolved1?.project?.id).toBe("proj_alpha");
		expect(heroResolved1?.project?.title).toBe("Alpha");

		const standaloneResolved = ws1.tasks.find((t) => t.task.id === "task_domain");
		expect(standaloneResolved?.idea).toBeNull();
		expect(standaloneResolved?.project).toBeNull();

		const unassignedResolved = ws1.tasks.find((t) => t.task.id === "task_ref");
		expect(unassignedResolved?.idea?.id).toBe("idea_loose");
		expect(unassignedResolved?.project).toBeNull();

		// Move Idea to Project Beta without modifying the Task note at all
		const ideaMovedToBeta: RawNoteEntry = {
			...ideaInAlpha,
			path: "Skyline/Beta/Landing page.md",
			frontmatter: {
				type: "idea",
				id: "idea_lp",
				status: "Organised",
				project_id: "proj_beta",
			},
		};

		const ws2 = buildWorkspaceModel(
			[projAlpha, projBeta, ideaMovedToBeta, linkedTask],
			baseFolders,
			baseSettings,
			{ todayIso: TODAY }
		);

		const heroResolved2 = ws2.tasks.find((t) => t.task.id === "task_hero");
		expect(heroResolved2?.project?.id).toBe("proj_beta");
		expect(heroResolved2?.project?.title).toBe("Beta");
		expect(
			deriveTaskProject(
				heroResolved2!.task,
				new Map(ws2.ideas.map((i) => [i.id, i])),
				new Map(ws2.projects.map((p) => [p.id, p]))
			)?.id
		).toBe("proj_beta");
	});
});

describe("Priorities view & Ideas matrix models", () => {
	it("defaults tasks to Next and places them in Current, Next, and Done buckets", () => {
		expect(addDaysIso("2026-12-07", 7)).toBe("2026-12-14");

		const entries: RawNoteEntry[] = [
			{
				path: "Skyline/Tasks/Default task.md",
				basename: "Default task",
				frontmatter: {
					type: "task",
					id: "task_default",
					status: "todo",
					priority: "high",
					due: "2026-12-30",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Later explicit.md",
				basename: "Later explicit",
				frontmatter: {
					type: "task",
					id: "task_later",
					status: "todo",
					bucket: "later",
					priority: "low",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Next task.md",
				basename: "Next task",
				frontmatter: {
					type: "task",
					id: "task_next",
					status: "todo",
					bucket: "next",
					priority: "medium",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Due today.md",
				basename: "Due today",
				frontmatter: {
					type: "task",
					id: "task_today",
					status: "todo",
					bucket: "due-soon",
					priority: "medium",
					due: "2026-12-07",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Overdue item.md",
				basename: "Overdue item",
				frontmatter: {
					type: "task",
					id: "task_overdue",
					status: "todo",
					bucket: "due-soon",
					priority: "low",
					due: "2026-12-05",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Done today.md",
				basename: "Done today",
				frontmatter: {
					type: "task",
					id: "task_done_today",
					status: "done",
					bucket: "due-soon",
					due: "2026-12-07",
					completed: "2026-12-07",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Done last week.md",
				basename: "Done last week",
				frontmatter: {
					type: "task",
					id: "task_done_old",
					status: "done",
					bucket: "due-soon",
					completed: "2026-12-01",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];

		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: [],
			projectGroups: new Map(),
		};

		const ws = buildWorkspaceModel(entries, folders, baseSettings, { todayIso: TODAY });
		expect(ws.priorities.currentTasks.map((t) => t.task.title)).toEqual([
			"Overdue item",
			"Due today",
		]);
		expect(ws.priorities.nextTasks.map((t) => t.task.title)).toEqual([
			"Default task",
			"Next task",
			"Later explicit",
		]);
		expect(ws.priorities.doneTasks.map((t) => t.task.title)).toEqual([
			"Done today",
			"Done last week",
		]);
		expect(ws.priorities.doneTodayCount).toBe(1);
		expect(ws.priorities.totalDoneCount).toBe(2);
		expect(ws.priorities.totalActiveTasks).toBe(5);

		// Direct comparator check
		const sorted = ws.tasks.map((t) => t.task).sort(comparePriorityTasks);
		expect(sorted[0]?.title).toBe("Overdue item");
		expect(sorted[sorted.length - 1]?.title).toBe("Done last week");
	});

	it("orders Priorities notes by status order from Current to Next to Archive", () => {
		const entries: RawNoteEntry[] = [
			{
				path: "Skyline/Content/Next note.md",
				basename: "Next note",
				frontmatter: { type: "idea", id: "n1", status: "Next", in_priorities: true },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Content/Archive note.md",
				basename: "Archive note",
				frontmatter: { type: "idea", id: "n2", status: "Archive", in_priorities: true },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Content/Current note.md",
				basename: "Current note",
				frontmatter: { type: "idea", id: "n3", status: "Current", in_priorities: true },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];
		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: ["Content"],
			projectGroups: new Map([["Content", []]]),
		};
		const ws = buildWorkspaceModel(
			entries,
			folders,
			{
				...DEFAULT_SETTINGS,
				rootFolder: "Skyline",
				tasksFolder: "Tasks",
			},
			{ todayIso: TODAY }
		);
		expect(ws.priorities.ideas.map((i) => i.title)).toEqual([
			"Current note",
			"Next note",
			"Archive note",
		]);
	});

	it("shows only visible notes marked in_priorities in Priorities view, while showing all active projects in Ideas view", () => {
		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: ["Project 1", "Project 2", "InboxOnlyProj", "ArchivedProj"],
			projectGroups: new Map([
				["Project 1", ["YouTube", "YouTube/Shorts"]],
				["Project 2", []],
				["InboxOnlyProj", []],
				["ArchivedProj", []],
			]),
		};

		const entries: RawNoteEntry[] = [
			{
				path: "Skyline/Project 1/Project 1.md",
				basename: "Project 1",
				frontmatter: { type: "project", id: "proj_1", status: "active" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Project 2/Project 2.md",
				basename: "Project 2",
				frontmatter: { type: "project", id: "proj_2", status: "active" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/InboxOnlyProj/InboxOnlyProj.md",
				basename: "InboxOnlyProj",
				frontmatter: { type: "project", id: "proj_inbox", status: "active" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/ArchivedProj/ArchivedProj.md",
				basename: "ArchivedProj",
				frontmatter: { type: "project", id: "proj_arch", status: "archived" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Project 1/YouTube/Shorts/Short idea.md",
				basename: "Short idea",
				frontmatter: {
					type: "idea",
					id: "idea_1",
					status: "Draft",
					project_id: "proj_1",
					in_priorities: true,
					tags: ["beta"],
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Project 2/Organised Note.md",
				basename: "Organised Note",
				frontmatter: {
					type: "idea",
					id: "idea_2",
					status: "Organised",
					project_id: "proj_2",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/InboxOnlyProj/Raw thought.md",
				basename: "Raw thought",
				frontmatter: {
					type: "idea",
					id: "idea_3",
					status: "Inbox",
					project_id: "proj_inbox",
					in_priorities: true,
					tags: ["alpha"],
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/ArchivedProj/Old draft.md",
				basename: "Old draft",
				frontmatter: {
					type: "idea",
					id: "idea_4",
					status: "Draft",
					project_id: "proj_arch",
					in_priorities: true,
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Edit short.md",
				basename: "Edit short",
				frontmatter: { type: "task", id: "task_1", status: "done", idea_id: "idea_1" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Upload short.md",
				basename: "Upload short",
				frontmatter: { type: "task", id: "task_2", status: "todo", idea_id: "idea_1" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];

		const ws = buildWorkspaceModel(entries, folders, baseSettings, { todayIso: TODAY });

		// Ideas view shows all 3 active projects (excludes ArchivedProj by default)
		expect(ws.ideasBoard.rows.map((r) => r.name)).toEqual([
			"InboxOnlyProj",
			"Project 1",
			"Project 2",
		]);

		// Priorities view shows only visible notes marked in_priorities, ordered by configured stage
		expect(ws.priorities.ideas.map((i) => i.title)).toEqual(["Raw thought", "Short idea"]);
		// in_priorities is a reserved key and never leaks into customProperties
		expect(ws.priorities.ideas.every((i) => i.customProperties.length === 0)).toBe(true);

		// Linked task counts are aggregated onto the parent Idea
		const shortIdea = ws.ideas.find((i) => i.id === "idea_1");
		expect(shortIdea?.linkedTaskCount).toBe(2);
		expect(shortIdea?.linkedTaskDoneCount).toBe(1);

		// Nested group tree inside Ideas board Project 1 -> Draft cell preserves parent container
		const p1Row = ws.ideasBoard.rows.find((r) => r.name === "Project 1");
		const p1DraftCell = p1Row?.cells.get("Draft");
		expect(p1DraftCell?.groups[0]?.name).toBe("YouTube");
		expect(p1DraftCell?.groups[0]?.subtreeCount).toBe(1);
		expect(p1DraftCell?.groups[0]?.children[0]?.fullPath).toBe("YouTube/Shorts");
	});

	it("orders ideas by tags, due date, title and surfaces Needs attention when needed", () => {
		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: ["Alpha"],
			projectGroups: new Map([["Alpha", []]]),
		};
		const entries: RawNoteEntry[] = [
			{
				path: "Skyline/Alpha/B low.md",
				basename: "B low",
				frontmatter: { type: "idea", id: "i1", status: "Draft" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Alpha/Later high.md",
				basename: "Later high",
				frontmatter: {
					type: "idea",
					id: "i2",
					status: "Draft",
					tags: ["beta"],
					due: "2026-12-20",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Alpha/Sooner high.md",
				basename: "Sooner high",
				frontmatter: {
					type: "idea",
					id: "i3",
					status: "Draft",
					tags: ["beta"],
					due: "2026-12-10",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Alpha/Mystery.md",
				basename: "Mystery",
				frontmatter: { type: "idea", id: "i4", status: "CustomStage" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];

		const ws = buildWorkspaceModel(entries, folders, baseSettings, { todayIso: TODAY });
		expect(ws.ideasBoard.hasNeedsAttention).toBe(true);
		expect(ws.ideasBoard.columns).toContain(NEEDS_ATTENTION_COLUMN);

		const draftIdeas = [...ws.ideas.filter((i) => i.status === "Draft")].sort(compareIdeas);
		expect(draftIdeas.map((i) => i.title)).toEqual(["Sooner high", "Later high", "B low"]);

		const cell = buildCellGroupTree("project:folder:Alpha", "folder:Alpha", "Alpha", "Draft", false, draftIdeas);
		expect(cell.ungroupedItems.map((i) => i.title)).toEqual([
			"Sooner high",
			"Later high",
			"B low",
		]);
	});
});

describe("Regular Markdown file compatibility (notes created outside Skyline)", () => {
	it("parses plain notes without frontmatter or type as Ideas defaulting to the first column", () => {
		const plainInProject: RawNoteEntry = {
			path: "Skyline/Content/YouTube/Raw concept.md",
			basename: "Raw concept",
			inlineTags: ["#video"],
			subtasksTotal: 2,
			subtasksDone: 1,
		};
		const parsedProjectIdea = parseIdeaNote(plainInProject, baseSettings);
		expect(parsedProjectIdea).not.toBeNull();
		expect(parsedProjectIdea?.id).toBe("path:Skyline/Content/YouTube/Raw concept.md");
		expect(parsedProjectIdea?.status).toBe("Inbox");
		expect(parsedProjectIdea?.isNeedsAttention).toBe(false);
		expect(parsedProjectIdea?.folderProjectName).toBe("Content");
		expect(parsedProjectIdea?.groupPath).toBe("YouTube");
		expect(parsedProjectIdea?.tags).toEqual(["video"]);

		const plainInRoot: RawNoteEntry = {
			path: "Skyline/Scratch note.md",
			basename: "Scratch note",
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const parsedRootIdea = parseIdeaNote(plainInRoot, baseSettings);
		expect(parsedRootIdea).not.toBeNull();
		expect(parsedRootIdea?.folderProjectName).toBeNull();
		expect(parsedRootIdea?.status).toBe("Inbox");

		const partialFmIdea: RawNoteEntry = {
			path: "Skyline/Content/Outline.md",
			basename: "Outline",
			frontmatter: { status: "Draft", priority: "high" },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const parsedPartial = parseIdeaNote(partialFmIdea, baseSettings);
		expect(parsedPartial?.status).toBe("Draft");
		expect("priority" in (parsedPartial ?? {})).toBe(false);
		expect(parsedPartial?.customProperties).toEqual([]);

		const archivedPlain: RawNoteEntry = {
			path: "Skyline/Content/Hidden.md",
			basename: "Hidden",
			frontmatter: { archived: true },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		expect(parseIdeaNote(archivedPlain, baseSettings)).toBeNull();

		const explicitTaskInProject: RawNoteEntry = {
			path: "Skyline/Content/Send email.md",
			basename: "Send email",
			frontmatter: { type: "task" },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		expect(parseIdeaNote(explicitTaskInProject, baseSettings)).toBeNull();
		expect(parseTaskNote(explicitTaskInProject, baseSettings)?.status).toBe("todo");
	});

	it("parses plain notes inside Tasks folder without frontmatter or type as Tasks", () => {
		const plainTask: RawNoteEntry = {
			path: "Skyline/Tasks/Call supplier.md",
			basename: "Call supplier",
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const parsedTask = parseTaskNote(plainTask, baseSettings);
		expect(parsedTask).not.toBeNull();
		expect(parsedTask?.id).toBe("path:Skyline/Tasks/Call supplier.md");
		expect(parsedTask?.status).toBe("todo");
		expect(parsedTask?.ideaId).toBeNull();
		expect(parseIdeaNote(plainTask, baseSettings)).toBeNull();

		const datedTaskNoType: RawNoteEntry = {
			path: "Skyline/Tasks/Pay invoice.md",
			basename: "Pay invoice",
			frontmatter: { due: "2026-12-09", priority: "high" },
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const parsedDated = parseTaskNote(datedTaskNoType, baseSettings);
		expect(parsedDated?.status).toBe("todo");
		expect(parsedDated?.priority).toBe("high");
		expect(parsedDated?.due).toBe("2026-12-09");
	});

	it("surfaces regular folders, ideas, and tasks together in the workspace model", () => {
		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: ["Writing"],
			projectGroups: new Map([["Writing", ["Essays"]]]),
		};
		const entries: RawNoteEntry[] = [
			{
				path: "Skyline/Writing/Essays/First draft.md",
				basename: "First draft",
				frontmatter: { status: "Draft" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Writing/Raw note.md",
				basename: "Raw note",
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Proofread intro.md",
				basename: "Proofread intro",
				frontmatter: { due: "2026-12-08" },
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];

		const ws = buildWorkspaceModel(entries, folders, baseSettings, { todayIso: TODAY });
		expect(ws.projects.map((p) => p.title)).toEqual(["Writing"]);
		expect(ws.ideas.map((i) => ({ title: i.title, status: i.status, projectId: i.projectId }))).toEqual([
			{ title: "First draft", status: "Draft", projectId: "folder:Writing" },
			{ title: "Raw note", status: "Inbox", projectId: "folder:Writing" },
		]);
		expect(ws.tasks.map((t) => ({ title: t.task.title, status: t.task.status }))).toEqual([
			{ title: "Proofread intro", status: "todo" },
		]);
		expect(ws.priorities.currentTasks.map((t) => t.task.title)).toEqual(["Proofread intro"]);
		expect(ws.priorities.ideas).toEqual([]);
	});
});
