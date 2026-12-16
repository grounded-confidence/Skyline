import { describe, expect, it } from "vitest";
import { buildWorkspaceModel, FolderSnapshot } from "../src/boardBuilder";
import { parseIdeaNote, parseTimeboxNote, resolvePathHierarchy } from "../src/parser";
import {
	buildCalendarSegments,
	buildPlayCandidates,
	evaluateActiveTimeboxState,
	expandTimeboxOccurrences,
	parseEstimateToMinutes,
} from "../src/timeboxEngine";
import { zonedWallTimeToUtcMs } from "../src/timezone";
import { DEFAULT_SETTINGS, RawNoteEntry, SkylineSettings, SkylineTimebox } from "../src/types";

const BASE_SETTINGS: SkylineSettings = {
	...DEFAULT_SETTINGS,
	defaultTimezone: "America/New_York",
};

function makeFolders(projectNames: string[]): FolderSnapshot {
	return {
		rootExists: true,
		projectNames,
		projectGroups: new Map(projectNames.map((n) => [n, []])),
	};
}

describe("Timeboxes folder and parser", () => {
	it("treats Timeboxes folder as reserved and excludes notes from Idea parsing", () => {
		const h = resolvePathHierarchy("Skyline/Timeboxes/Work Hours.md", "Skyline", "Tasks", "Timeboxes");
		expect(h?.isInTimeboxesFolder).toBe(true);
		expect(h?.projectFolder).toBeNull();

		const entry: RawNoteEntry = {
			path: "Skyline/Timeboxes/Work Hours.md",
			basename: "Work Hours",
			frontmatter: {
				type: "timebox",
				id: "tb_work",
				mode: "projects",
				start_time: "09:00",
				end_time: "17:00",
				repeat_days: ["mon", "tue", "wed", "thu", "fri"],
				included_projects: ["proj_work"],
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};

		expect(parseIdeaNote(entry, BASE_SETTINGS)).toBeNull();
		const tb = parseTimeboxNote(entry, BASE_SETTINGS);
		expect(tb).not.toBeNull();
		expect(tb?.mode).toBe("projects");
		expect(tb?.repeatDays).toEqual(["mon", "tue", "wed", "thu", "fri"]);
		expect(tb?.includedProjects).toEqual(["proj_work"]);
	});

	it("parses a general Event without an Idea or Project relationship", () => {
		const entry: RawNoteEntry = {
			path: "Skyline/Timeboxes/Dentist.md",
			basename: "Dentist",
			frontmatter: {
				type: "timebox",
				id: "tb_dentist",
				mode: "event",
				date: "2026-12-10",
				start_time: "14:00",
				end_time: "15:00",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const event = parseTimeboxNote(entry, BASE_SETTINGS);
		expect(event?.mode).toBe("event");
		expect(event?.title).toBe("Dentist");
		expect(event?.ideaId).toBeNull();
		expect(event?.notePath).toBeNull();
		expect(event?.includedProjects).toEqual([]);
		expect(event?.excludedProjects).toEqual([]);
	});

	it("parses optional idea_id and note attachments on Event and Play time-boxes without enabling Idea focus", () => {
		const eventEntry: RawNoteEntry = {
			path: "Skyline/Timeboxes/Herat Trip.md",
			basename: "Herat Trip",
			frontmatter: {
				type: "timebox",
				id: "tb_herat",
				mode: "event",
				date: "2026-12-10",
				start_time: "09:00",
				end_time: "17:00",
				timezone: "UTC",
				idea_id: "idea_trip_plan",
				note: "[[Trips/Herat 2026|Itinerary]]",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const playEntry: RawNoteEntry = {
			path: "Skyline/Timeboxes/Open Play.md",
			basename: "Open Play",
			frontmatter: {
				type: "timebox",
				id: "tb_play_note",
				mode: "play",
				date: "2026-12-10",
				start_time: "18:00",
				end_time: "20:00",
				timezone: "UTC",
				idea_id: "idea_side_quest",
				note: "Reference/Reading List.md",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};

		const eventTb = parseTimeboxNote(eventEntry, BASE_SETTINGS);
		const playTb = parseTimeboxNote(playEntry, BASE_SETTINGS);
		expect(eventTb?.mode).toBe("event");
		expect(eventTb?.ideaId).toBe("idea_trip_plan");
		expect(eventTb?.notePath).toBe("Trips/Herat 2026");

		expect(playTb?.mode).toBe("play");
		expect(playTb?.ideaId).toBe("idea_side_quest");
		expect(playTb?.notePath).toBe("Reference/Reading List.md");

		const activeDuringEvent = evaluateActiveTimeboxState(
			[eventTb!],
			zonedWallTimeToUtcMs("2026-12-10", 10 * 60, "UTC"),
			"UTC"
		);
		expect(activeDuringEvent.activeIdeaIds).toEqual([]);

		const activeDuringPlay = evaluateActiveTimeboxState(
			[playTb!],
			zonedWallTimeToUtcMs("2026-12-10", 19 * 60, "UTC"),
			"UTC"
		);
		expect(activeDuringPlay.activeIdeaIds).toEqual([]);
		expect(activeDuringPlay.activePlayOccurrences).toHaveLength(1);
	});

	it("parses task_id only for Note Focus time-boxes", () => {
		const entry: RawNoteEntry = {
			path: "Skyline/Timeboxes/Write introduction.md",
			basename: "Write introduction",
			frontmatter: {
				type: "timebox",
				id: "tb_intro",
				mode: "idea",
				date: "2026-12-10",
				start_time: "09:00",
				end_time: "10:00",
				idea_id: "idea_launch",
				task_id: "task_intro",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		expect(parseTimeboxNote(entry, BASE_SETTINGS)?.taskId).toBe("task_intro");
		expect(
			parseTimeboxNote(
				{ ...entry, frontmatter: { ...entry.frontmatter, mode: "event" } },
				BASE_SETTINGS
			)?.taskId
		).toBeNull();
	});
});

describe("Calendar timezone projection and recurrence", () => {
	it("converts an event in another timezone to the default view timezone and splits across midnight", () => {
		// 2026-12-10 04:00 - 06:00 Europe/London (UTC+0) -> 2026-12-09 23:00 - 2026-12-10 01:00 America/New_York (UTC-5)
		const tb: SkylineTimebox = {
			id: "tb_london",
			path: "Skyline/Timeboxes/London Call.md",
			title: "London Call",
			mode: "play",
			colour: "",
			date: "2026-12-10",
			endDate: null,
			startTime: "04:00",
			endTime: "06:00",
			timezone: "Europe/London",
			repeatDays: [],
			skippedDates: [],
			ideaId: null,
			taskId: null,
			notePath: null,
			includedProjects: [],
			excludedProjects: [],
		};

		const segments = buildCalendarSegments(
			[tb],
			["2026-12-09", "2026-12-10"],
			"America/New_York"
		);

		const dec9 = segments.get("2026-12-09") ?? [];
		const dec10 = segments.get("2026-12-10") ?? [];
		expect(dec9).toHaveLength(1);
		expect(dec9[0]!.startMinutes).toBe(23 * 60);
		expect(dec9[0]!.endMinutes).toBe(24 * 60);
		expect(dec9[0]!.continuesToNextDay).toBe(true);
		expect(dec9[0]!.isConvertedTimezone).toBe(true);

		expect(dec10).toHaveLength(1);
		expect(dec10[0]!.startMinutes).toBe(0);
		expect(dec10[0]!.endMinutes).toBe(60);
		expect(dec10[0]!.continuesFromPreviousDay).toBe(true);
	});

	it("skips only a single Saturday on a recurring Play block when skipped_dates contains that date", () => {
		const recurringPlay: SkylineTimebox = {
			id: "tb_play_sat",
			path: "Skyline/Timeboxes/Weekend Play.md",
			title: "Weekend Play",
			mode: "play",
			colour: "",
			date: "2026-12-01",
			endDate: null,
			startTime: "10:00",
			endTime: "12:00",
			timezone: "America/New_York",
			repeatDays: ["sat"],
			skippedDates: ["2026-12-12"],
			ideaId: null,
			taskId: null,
			notePath: null,
			includedProjects: [],
			excludedProjects: [],
		};

		const sat12Start = zonedWallTimeToUtcMs("2026-12-12", 0, "America/New_York");
		const sat19End = zonedWallTimeToUtcMs("2026-12-20", 0, "America/New_York");
		const occs = expandTimeboxOccurrences(
			recurringPlay,
			sat12Start,
			sat19End,
			"America/New_York"
		);

		expect(occs.map((o) => o.sourceDateIso)).toEqual(["2026-12-19"]);
	});

	it("expands multiday time-blocks across start, middle, and end days", () => {
		const multidayEntry: RawNoteEntry = {
			path: "Skyline/Timeboxes/Design Sprint.md",
			basename: "Design Sprint",
			frontmatter: {
				type: "timebox",
				id: "tb_sprint",
				mode: "event",
				colour: "#2563eb",
				date: "2026-12-10",
				end_date: "2026-12-12",
				start_time: "09:00",
				end_time: "17:00",
				timezone: "America/New_York",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};

		const parsed = parseTimeboxNote(multidayEntry, BASE_SETTINGS);
		expect(parsed?.endDate).toBe("2026-12-12");
		expect(parsed?.colour).toBe("#2563eb");

		const segments = buildCalendarSegments(
			[parsed!],
			["2026-12-10", "2026-12-11", "2026-12-12"],
			"America/New_York"
		);

		const day1 = segments.get("2026-12-10") ?? [];
		const day2 = segments.get("2026-12-11") ?? [];
		const day3 = segments.get("2026-12-12") ?? [];

		expect(day1).toHaveLength(1);
		expect(day1[0]!.startMinutes).toBe(9 * 60);
		expect(day1[0]!.endMinutes).toBe(24 * 60);
		expect(day1[0]!.continuesFromPreviousDay).toBe(false);
		expect(day1[0]!.continuesToNextDay).toBe(true);

		expect(day2).toHaveLength(1);
		expect(day2[0]!.startMinutes).toBe(0);
		expect(day2[0]!.endMinutes).toBe(24 * 60);
		expect(day2[0]!.continuesFromPreviousDay).toBe(true);
		expect(day2[0]!.continuesToNextDay).toBe(true);

		expect(day3).toHaveLength(1);
		expect(day3[0]!.startMinutes).toBe(0);
		expect(day3[0]!.endMinutes).toBe(17 * 60);
		expect(day3[0]!.continuesFromPreviousDay).toBe(true);
		expect(day3[0]!.continuesToNextDay).toBe(false);
	});

	it("expands recurring blocks across a full year for the Year view", () => {
		const daily: SkylineTimebox = {
			id: "tb_daily",
			path: "Skyline/Timeboxes/Daily.md",
			title: "Daily focus",
			mode: "idea",
			colour: "",
			date: "2026-01-01",
			endDate: null,
			startTime: "10:00",
			endTime: "11:00",
			timezone: "UTC",
			repeatDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
			skippedDates: [],
			ideaId: null,
			taskId: null,
			notePath: null,
			includedProjects: [],
			excludedProjects: [],
		};
		const occurrences = expandTimeboxOccurrences(
			daily,
			Date.UTC(2026, 0, 1),
			Date.UTC(2027, 0, 1),
			"UTC"
		);
		expect(occurrences).toHaveLength(365);
		expect(occurrences[0]?.sourceDateIso).toBe("2026-01-01");
		expect(occurrences[occurrences.length - 1]?.sourceDateIso).toBe("2026-12-31");
	});
});

describe("Live Project Hours and Idea Focus filtering", () => {
	const entries: RawNoteEntry[] = [
		{
			path: "Skyline/Work/Work.md",
			basename: "Work",
			frontmatter: { type: "project", id: "proj_work", status: "active" },
			subtasksTotal: 0,
			subtasksDone: 0,
		},
		{
			path: "Skyline/Personal/Personal.md",
			basename: "Personal",
			frontmatter: { type: "project", id: "proj_personal", status: "active" },
			subtasksTotal: 0,
			subtasksDone: 0,
		},
		{
			path: "Skyline/Work/Ship Q4 report.md",
			basename: "Ship Q4 report",
			frontmatter: {
				type: "idea",
				id: "idea_work_1",
				project_id: "proj_work",
				status: "Draft",
				in_priorities: true,
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		},
		{
			path: "Skyline/Personal/Build synth.md",
			basename: "Build synth",
			frontmatter: {
				type: "idea",
				id: "idea_personal_1",
				project_id: "proj_personal",
				status: "Draft",
				in_priorities: true,
				estimate: "1h",
				priority: "high",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		},
		{
			path: "Skyline/Tasks/Draft slides.md",
			basename: "Draft slides",
			frontmatter: {
				type: "task",
				id: "task_w1",
				idea_id: "idea_work_1",
				status: "todo",
				priority: "high",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		},
		{
			path: "Skyline/Tasks/Order knobs.md",
			basename: "Order knobs",
			frontmatter: {
				type: "task",
				id: "task_p1",
				idea_id: "idea_personal_1",
				status: "todo",
				priority: "high",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		},
		// Mon-Fri 09:00-17:00: Include ONLY Work
		{
			path: "Skyline/Timeboxes/Work Hours.md",
			basename: "Work Hours",
			frontmatter: {
				type: "timebox",
				id: "tb_work_hours",
				mode: "projects",
				start_time: "09:00",
				end_time: "17:00",
				timezone: "America/New_York",
				repeat_days: ["mon", "tue", "wed", "thu", "fri"],
				included_projects: ["proj_work"],
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		},
		// Mon-Fri 17:00-23:00: Exclude Work
		{
			path: "Skyline/Timeboxes/After Work.md",
			basename: "After Work",
			frontmatter: {
				type: "timebox",
				id: "tb_after_work",
				mode: "projects",
				start_time: "17:00",
				end_time: "23:00",
				timezone: "America/New_York",
				repeat_days: ["mon", "tue", "wed", "thu", "fri"],
				excluded_projects: ["proj_work"],
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		},
		// Specific Idea Focus on Wed 2026-12-09 10:00-11:00
		{
			path: "Skyline/Timeboxes/Focus Q4.md",
			basename: "Focus Q4",
			frontmatter: {
				type: "timebox",
				id: "tb_focus_q4",
				mode: "idea",
				date: "2026-12-09",
				start_time: "10:00",
				end_time: "11:00",
				timezone: "America/New_York",
				idea_id: "idea_work_1",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		},
	];

	it("shows ONLY Included projects during Work Hours (Wed 14:00) and allows Show All override", () => {
		const wed14 = zonedWallTimeToUtcMs("2026-12-09", 14 * 60, "America/New_York");
		const ws = buildWorkspaceModel(entries, makeFolders(["Work", "Personal"]), BASE_SETTINGS, {
			todayIso: "2026-12-09",
			nowUtcMs: wed14,
		});

		expect(ws.ideasBoard.rows.map((r) => r.name)).toEqual(["Work"]);
		expect(ws.priorities.ideas.map((i) => i.id)).toEqual(["idea_work_1"]);
		expect(ws.priorities.laterTasks.map((t) => t.task.id)).toEqual(["task_w1"]);
		// Calendar still retains every idea and time-box unfiltered.
		expect(ws.allIdeas).toHaveLength(2);
		expect(ws.timeboxes).toHaveLength(3);

		const wsAll = buildWorkspaceModel(entries, makeFolders(["Work", "Personal"]), BASE_SETTINGS, {
			todayIso: "2026-12-09",
			nowUtcMs: wed14,
			timeboxOverride: "all",
		});
		expect(wsAll.ideasBoard.rows.map((r) => r.name)).toEqual(["Personal", "Work"]);
	});

	it("excludes ONLY Excluded projects during After Work hours (Wed 19:00)", () => {
		const wed19 = zonedWallTimeToUtcMs("2026-12-09", 19 * 60, "America/New_York");
		const ws = buildWorkspaceModel(entries, makeFolders(["Work", "Personal"]), BASE_SETTINGS, {
			todayIso: "2026-12-09",
			nowUtcMs: wed19,
		});

		expect(ws.ideasBoard.rows.map((r) => r.name)).toEqual(["Personal"]);
		expect(ws.priorities.laterTasks.map((t) => t.task.id)).toEqual(["task_p1"]);
	});

	it("focuses Priorities on the active Idea time-box and its linked tasks (Wed 10:30)", () => {
		const wed1030 = zonedWallTimeToUtcMs("2026-12-09", 10 * 60 + 30, "America/New_York");
		const ws = buildWorkspaceModel(entries, makeFolders(["Work", "Personal"]), BASE_SETTINGS, {
			todayIso: "2026-12-09",
			nowUtcMs: wed1030,
		});

		expect(ws.activeTimeboxState.activeIdeaIds).toEqual(["idea_work_1"]);
		expect(ws.priorities.ideas.map((i) => i.id)).toEqual(["idea_work_1"]);
		expect(ws.priorities.laterTasks.map((t) => t.task.id)).toEqual(["task_w1"]);
		expect(ws.ideasBoard.rows.map((r) => r.name)).toEqual(["Work"]);
	});

	it("filters to a valid task_id without hiding other tasks during an overlapping whole-note Focus", () => {
		const extraTask: RawNoteEntry = {
			path: "Skyline/Tasks/Check sources.md",
			basename: "Check sources",
			frontmatter: {
				type: "task",
				id: "task_w2",
				idea_id: "idea_work_1",
				status: "todo",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const taskScopedEntries = [...entries, extraTask].map((entry) =>
			entry.basename === "Focus Q4"
				? { ...entry, frontmatter: { ...entry.frontmatter, task_id: "task_w1" } }
				: entry
		);
		const wed1030 = zonedWallTimeToUtcMs("2026-12-09", 10 * 60 + 30, "America/New_York");
		const scoped = buildWorkspaceModel(
			taskScopedEntries,
			makeFolders(["Work", "Personal"]),
			BASE_SETTINGS,
			{ todayIso: "2026-12-09", nowUtcMs: wed1030 }
		);
		expect(scoped.tasks.map((resolved) => resolved.task.id)).toEqual(["task_w1"]);
		expect(scoped.allTasks).toHaveLength(3);

		const overlappingBroadFocus: RawNoteEntry = {
			path: "Skyline/Timeboxes/Whole note.md",
			basename: "Whole note",
			frontmatter: {
				type: "timebox",
				id: "tb_whole_note",
				mode: "idea",
				date: "2026-12-09",
				start_time: "10:00",
				end_time: "11:00",
				timezone: "America/New_York",
				idea_id: "idea_work_1",
			},
			subtasksTotal: 0,
			subtasksDone: 0,
		};
		const overlapping = buildWorkspaceModel(
			[...taskScopedEntries, overlappingBroadFocus],
			makeFolders(["Work", "Personal"]),
			BASE_SETTINGS,
			{ todayIso: "2026-12-09", nowUtcMs: wed1030 }
		);
		expect(overlapping.tasks.map((resolved) => resolved.task.id)).toEqual(["task_w1", "task_w2"]);
	});

	it("does not fall back to whole-note tasks when task_id is invalid", () => {
		const invalidEntries = entries.map((entry) =>
			entry.basename === "Focus Q4"
				? { ...entry, frontmatter: { ...entry.frontmatter, task_id: "task_missing" } }
				: entry
		);
		const wed1030 = zonedWallTimeToUtcMs("2026-12-09", 10 * 60 + 30, "America/New_York");
		const ws = buildWorkspaceModel(invalidEntries, makeFolders(["Work", "Personal"]), BASE_SETTINGS, {
			todayIso: "2026-12-09",
			nowUtcMs: wed1030,
		});
		expect(ws.activeTimeboxState.activeIdeaIds).toEqual(["idea_work_1"]);
		expect(ws.tasks).toEqual([]);
	});

	it("parses estimates and filters Play Picker candidates against active exclusions and block duration", () => {
		expect(parseEstimateToMinutes("30m")).toBe(30);
		expect(parseEstimateToMinutes("1.5h")).toBe(90);
		expect(parseEstimateToMinutes("1h 15m")).toBe(75);

		const wed19 = zonedWallTimeToUtcMs("2026-12-09", 19 * 60, "America/New_York");
		const ws = buildWorkspaceModel(entries, makeFolders(["Work", "Personal"]), BASE_SETTINGS, {
			todayIso: "2026-12-09",
			nowUtcMs: wed19,
		});

		const playOccurrence = {
			timebox: {
				id: "tb_play_eve",
				path: "Skyline/Timeboxes/Evening Play.md",
				title: "Evening Play",
				mode: "play" as const,
				colour: "" as const,
				date: "2026-12-09",
				endDate: null,
				startTime: "19:00",
				endTime: "20:30",
				timezone: "America/New_York",
				repeatDays: [],
				skippedDates: [],
				ideaId: null,
				taskId: null,
				notePath: null,
				includedProjects: [],
				excludedProjects: [],
			},
			sourceDateIso: "2026-12-09",
			startUtcMs: wed19,
			endUtcMs: wed19 + 90 * 60_000,
			durationMinutes: 90,
			sourceTimezone: "America/New_York",
		};

		const candidates = buildPlayCandidates({
			ideas: ws.allIdeas,
			projects: ws.projects,
			timeboxes: ws.timeboxes,
			occurrence: playOccurrence,
			completeColumn: "Archive",
			defaultTimezone: "America/New_York",
			filterMode: "fits",
			nowUtcMs: wed19,
		});

		// Work is excluded at 19:00; Personal "Build synth" (1h) fits in the 90m Play slot.
		expect(candidates.map((c) => c.idea.id)).toEqual(["idea_personal_1"]);
	});
});
