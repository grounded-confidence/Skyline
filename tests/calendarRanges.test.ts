import { describe, expect, it } from "vitest";
import {
	buildWorkspaceModel,
	classifyTaskBucket,
	getPrioritiesTimeframeDates,
} from "../src/boardBuilder";
import {
	getMonthCalendarDates,
	getMonthStartIso,
	getYearOverviewDates,
	groupTasksByDueDate,
	groupTasksForCalendar,
	shiftCalendarAnchor,
	shiftIsoMonth,
	shiftIsoYear,
} from "../src/calendarRanges";
import { getIsoWeekday } from "../src/timezone";
import { DEFAULT_SETTINGS, RawNoteEntry, ResolvedTask, SkylineTask } from "../src/types";

describe("Calendar month and year ranges", () => {
	it("navigates months and years while clamping to valid dates", () => {
		expect(getMonthStartIso("2026-12-09")).toBe("2026-12-01");
		expect(shiftIsoMonth("2026-01-31", 1)).toBe("2026-02-28");
		expect(shiftIsoMonth("2024-01-31", 1)).toBe("2024-02-29");
		expect(shiftIsoYear("2024-02-29", 1)).toBe("2025-02-28");
		expect(shiftCalendarAnchor("month", "2026-12-09", 1)).toBe("2027-01-09");
		expect(shiftCalendarAnchor("year", "2026-12-09", -1)).toBe("2025-12-09");
		expect(shiftCalendarAnchor("week", "2026-12-09", 1)).toBe("2026-12-16");
		expect(shiftCalendarAnchor("day", "2026-12-09", -1)).toBe("2026-12-08");
	});

	it("builds a fixed Monday-first six-week month grid", () => {
		const dates = getMonthCalendarDates("2026-12-09");
		expect(dates).toHaveLength(42);
		expect(dates[0]).toBe("2026-11-30");
		expect(dates[41]).toBe("2027-01-10");
		expect(getIsoWeekday(dates[0]!)).toBe("mon");
		expect(getIsoWeekday(dates[41]!)).toBe("sun");
	});

	it("includes the whole year and adjacent mini-month days in a year overview", () => {
		const dates = getYearOverviewDates("2026-12-09");
		expect(dates).toContain("2026-01-01");
		expect(dates).toContain("2026-12-31");
		expect(dates.length).toBeGreaterThanOrEqual(365);
		expect(dates[0]! < "2026-01-01").toBe(true);
		expect(dates[dates.length - 1]! > "2026-12-31").toBe(true);
		expect(new Set(dates).size).toBe(dates.length);
	});

	it("groups due tasks by date and sorts active, priority, then title", () => {
		const makeTask = (overrides: Partial<SkylineTask>): ResolvedTask => ({
			task: {
				id: overrides.id ?? "task_1",
				path: overrides.path ?? "Skyline/Tasks/task.md",
				title: overrides.title ?? "Task",
				status: overrides.status ?? "todo",
				bucket: overrides.bucket ?? "next",
				ideaId: null,
				priority: overrides.priority ?? "",
				colour: overrides.colour ?? "",
				start: overrides.start ?? null,
				due: overrides.due ?? null,
				completed: null,
				customProperties: [],
			},
			idea: null,
			project: null,
		});

		const tasks: ResolvedTask[] = [
			makeTask({ id: "t1", title: "No due date", due: null }),
			makeTask({ id: "t2", title: "Done high", due: "2026-12-15", status: "done", priority: "high" }),
			makeTask({ id: "t3", title: "Low task", due: "2026-12-15", priority: "low" }),
			makeTask({ id: "t4", title: "High B", due: "2026-12-15", priority: "high" }),
			makeTask({ id: "t5", title: "High A", due: "2026-12-15", priority: "high" }),
			makeTask({ id: "t6", title: "Outside range", due: "2026-12-25", priority: "medium" }),
		];

		const grouped = groupTasksByDueDate(tasks, ["2026-12-14", "2026-12-15"]);
		expect(grouped.size).toBe(1);
		expect(grouped.get("2026-12-15")?.map((r) => r.task.title)).toEqual([
			"High A",
			"High B",
			"Low task",
			"Done high",
		]);
		expect(grouped.has("2026-12-25")).toBe(false);
	});

	it("groups both task start dates and due dates for Calendar and deduplicates same-day entries", () => {
		const makeTask = (overrides: Partial<SkylineTask>): ResolvedTask => ({
			task: {
				id: overrides.id ?? "task_1",
				path: overrides.path ?? "Skyline/Tasks/task.md",
				title: overrides.title ?? "Task",
				status: overrides.status ?? "todo",
				bucket: overrides.bucket ?? "next",
				ideaId: null,
				priority: overrides.priority ?? "",
				colour: overrides.colour ?? "blue",
				start: overrides.start ?? null,
				due: overrides.due ?? null,
				completed: null,
				customProperties: [],
			},
			idea: null,
			project: null,
		});

		const tasks: ResolvedTask[] = [
			makeTask({ id: "t1", title: "Split dates", start: "2026-12-14", due: "2026-12-16" }),
			makeTask({ id: "t2", title: "Same day", start: "2026-12-14", due: "2026-12-14" }),
			makeTask({ id: "t3", title: "Start only", start: "2026-12-15", due: null }),
		];

		const grouped = groupTasksForCalendar(tasks, ["2026-12-14", "2026-12-15", "2026-12-16"]);
		expect(grouped.get("2026-12-14")?.map((e) => `${e.kind}:${e.resolved.task.title}`)).toEqual([
			"due:Same day",
			"start:Split dates",
		]);
		expect(grouped.get("2026-12-15")?.map((e) => `${e.kind}:${e.resolved.task.title}`)).toEqual([
			"start:Start only",
		]);
		expect(grouped.get("2026-12-16")?.map((e) => `${e.kind}:${e.resolved.task.title}`)).toEqual([
			"due:Split dates",
		]);
	});

	it("places tasks with start dates into Later, Next when approaching, and Due Soon on start day", () => {
		const entries: RawNoteEntry[] = [
			{
				path: "Skyline/Tasks/Far future task.md",
				basename: "Far future task",
				frontmatter: {
					type: "task",
					status: "todo",
					bucket: "later",
					start: "2026-12-30",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Upcoming task.md",
				basename: "Upcoming task",
				frontmatter: {
					type: "task",
					status: "todo",
					bucket: "later",
					start: "2026-12-20",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
			{
				path: "Skyline/Tasks/Started task.md",
				basename: "Started task",
				frontmatter: {
					type: "task",
					status: "todo",
					bucket: "later",
					start: "2026-12-17",
				},
				subtasksTotal: 0,
				subtasksDone: 0,
			},
		];

		const ws = buildWorkspaceModel(
			entries,
			{ rootExists: true, projectNames: [], projectGroups: new Map() },
			{ ...DEFAULT_SETTINGS, prioritiesTimeframe: "week" },
			{ todayIso: "2026-12-17" }
		);
		expect(ws.priorities.laterTasks.map((r) => r.task.title)).toEqual(["Far future task"]);
		expect(ws.priorities.nextTasks.map((r) => r.task.title)).toEqual(["Upcoming task"]);
		expect(ws.priorities.dueSoonTasks.map((r) => r.task.title)).toEqual(["Started task"]);
		expect(ws.priorities.totalActiveTasks).toBe(3);

		const upcoming = ws.tasks.find((r) => r.task.title === "Upcoming task")!.task;
		expect(classifyTaskBucket(upcoming, "2026-12-17", "day")).toBe("later");
		expect(classifyTaskBucket(upcoming, "2026-12-17", "week")).toBe("next");
		expect(classifyTaskBucket(upcoming, "2026-12-20", "day")).toBe("due-soon");

		const dueInTwoWeeks = { ...upcoming, start: null, due: "2026-12-30", bucket: "later" as const };
		expect(classifyTaskBucket(dueInTwoWeeks, "2026-12-17", "day")).toBe("later");
		expect(classifyTaskBucket(dueInTwoWeeks, "2026-12-17", "week")).toBe("later");
		expect(classifyTaskBucket(dueInTwoWeeks, "2026-12-17", "month")).toBe("due-soon");

		expect(getPrioritiesTimeframeDates("2026-12-17", "day")).toHaveLength(1);
		expect(getPrioritiesTimeframeDates("2026-12-17", "week")).toHaveLength(7);
		expect(getPrioritiesTimeframeDates("2026-12-17", "month")).toHaveLength(30);
	});
});
