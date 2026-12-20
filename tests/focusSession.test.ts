import { describe, expect, it } from "vitest";
import {
	createFocusSession,
	extendFocusSession,
	formatFocusElapsed,
	formatFocusTimer,
	getFocusElapsedMs,
	getNextChecklistItem,
	getWorkInProgressSummary,
	normaliseFocusSession,
	resolveTimeboxTask,
	toggleFocusPause,
} from "../src/focusSession";
import {
	ResolvedTask,
	SkylineFocusSession,
	SkylineTask,
	SkylineTimebox,
	TimeboxOccurrence,
} from "../src/types";

function makeResolved(overrides: Partial<SkylineTask> = {}): ResolvedTask {
	return {
		task: {
			id: "task_1",
			path: "Skyline/Tasks/Task.md",
			title: "Task",
			status: "todo",
			bucket: "next",
			ideaId: "idea_1",
			priority: "",
			colour: "",
			start: null,
			due: null,
			completed: null,
			customProperties: [],
			...overrides,
		},
		idea: null,
		project: null,
	};
}

function makeTimebox(overrides: Partial<SkylineTimebox> = {}): SkylineTimebox {
	return {
		id: "tb_1",
		path: "Skyline/Timeboxes/Focus.md",
		title: "Focus",
		mode: "idea",
		colour: "",
		date: "2026-12-16",
		endDate: null,
		startTime: "09:00",
		endTime: "10:00",
		timezone: "UTC",
		repeatDays: [],
		skippedDates: [],
		ideaId: "idea_1",
		taskId: "task_1",
		notePath: null,
		includedProjects: [],
		excludedProjects: [],
		...overrides,
	};
}

const NOW = Date.UTC(2026, 11, 16, 9, 0, 0);
const OCCURRENCE: TimeboxOccurrence = {
	timebox: makeTimebox(),
	sourceDateIso: "2026-12-16",
	startUtcMs: NOW,
	endUtcMs: NOW + 25 * 60_000,
	durationMinutes: 25,
	sourceTimezone: "UTC",
};

describe("Focus session state", () => {
	it("creates timed and untimed sessions", () => {
		expect(createFocusSession("task_1", NOW)).toMatchObject({
			taskId: "task_1",
			timeboxId: null,
			endAtMs: null,
			paused: false,
		});
		expect(createFocusSession("task_1", NOW, OCCURRENCE)).toMatchObject({
			timeboxId: "tb_1",
			occurrenceDateIso: "2026-12-16",
			endAtMs: NOW + 25 * 60_000,
		});
	});

	it("supports note and project focus targets", () => {
		const noteSession = createFocusSession("idea_1", NOW, undefined, "note");
		expect(noteSession.focusType).toBe("note");
		expect(noteSession.targetId).toBe("idea_1");
		expect(normaliseFocusSession(noteSession)).toEqual(noteSession);

		const projectSession = createFocusSession("proj_1", NOW, OCCURRENCE, "project");
		expect(projectSession.focusType).toBe("project");
		expect(projectSession.timeboxId).toBe("tb_1");
		expect(normaliseFocusSession(projectSession)).toEqual(projectSession);
		expect(
			normaliseFocusSession({ ...projectSession, focusType: "project", targetId: "" })
		).toBeNull();
	});

	it("starts early or expired calendar blocks without a misleading countdown", () => {
		expect(createFocusSession("task_1", NOW - 60_000, OCCURRENCE).endAtMs).toBeNull();
		expect(createFocusSession("task_1", NOW + 25 * 60_000, OCCURRENCE).endAtMs).toBeNull();
	});

	it("normalises persisted sessions and rejects malformed values", () => {
		const session = createFocusSession("task_1", NOW, OCCURRENCE);
		expect(normaliseFocusSession(session)).toEqual(session);
		expect(normaliseFocusSession(null)).toBeNull();
		expect(normaliseFocusSession({ ...session, taskId: "" })).toBeNull();
		expect(normaliseFocusSession({ ...session, startedAtMs: -1 })).toBeNull();
		expect(normaliseFocusSession({ ...session, endAtMs: "later" })).toBeNull();
	});

	it("pauses, resumes, formats, and extends without changing the calendar occurrence", () => {
		const session = createFocusSession("task_1", NOW, OCCURRENCE);
		expect(formatFocusTimer(session, NOW)).toBe("25:00");

		const paused = toggleFocusPause(session, NOW + 60_000);
		expect(paused.paused).toBe(true);
		expect(paused.pausedRemainingMs).toBe(24 * 60_000);
		expect(formatFocusTimer(paused, NOW + 120_000)).toBe("Paused · 24:00");

		const resumed = toggleFocusPause(paused, NOW + 120_000);
		expect(resumed.endAtMs).toBe(NOW + 26 * 60_000);
		expect(resumed.pausedRemainingMs).toBeNull();

		const extended = extendFocusSession(resumed, NOW + 26 * 60_000);
		expect(extended.endAtMs).toBe(NOW + 41 * 60_000);
		expect(formatFocusTimer(extended, NOW + 26 * 60_000)).toBe("15:00");
		expect(OCCURRENCE.endUtcMs).toBe(NOW + 25 * 60_000);
	});

	it("keeps a completed timer visible as time is up", () => {
		const session: SkylineFocusSession = {
			...createFocusSession("task_1", NOW, OCCURRENCE),
			endAtMs: NOW - 1,
		};
		expect(formatFocusTimer(session, NOW)).toBe("Time is up");
		expect(extendFocusSession(session, NOW).endAtMs).toBe(NOW + 15 * 60_000);
	});

	it("tracks elapsed focus time across pauses and resumes", () => {
		const session = createFocusSession("task_1", NOW);
		expect(formatFocusTimer(session, NOW)).toBe("00:00");
		expect(formatFocusTimer(session, NOW + 95_000)).toBe("01:35");

		const paused = toggleFocusPause(session, NOW + 95_000);
		expect(getFocusElapsedMs(paused, NOW + 300_000)).toBe(95_000);
		expect(formatFocusTimer(paused, NOW + 300_000)).toBe("Paused · 01:35");

		const resumed = toggleFocusPause(paused, NOW + 300_000);
		expect(formatFocusElapsed(resumed, NOW + 300_000 + 3600_000)).toBe("1:01:35");
	});
});

describe("Next checklist step", () => {
	it("skips completed items and fenced examples, and supports ordered and quoted items", () => {
		const markdown = [
			"- [x] Already done",
			"```md",
			"- [ ] Example only",
			"```",
			"> 1. [ ] Draft [[Note|the opening]] with **care**",
		].join("\n");
		expect(getNextChecklistItem(markdown)).toBe("Draft the opening with care");
	});

	it("handles CRLF and returns null when no unchecked item exists", () => {
		expect(getNextChecklistItem("- [x] Done\r\n* [ ] Next\r\n")).toBe("Next");
		expect(getNextChecklistItem("- [x] Done\n- [ ]   \nordinary text")).toBeNull();
	});
});

describe("Work-in-progress guidance", () => {
	it("warns only above one in-progress task and the configured Next limit", () => {
		const tasks = [
			makeResolved({ id: "task_1", status: "in-progress", bucket: "current" }),
			makeResolved({ id: "task_2", status: "in-progress", bucket: "next" }),
			makeResolved({ id: "task_3", bucket: "next" }),
			makeResolved({ id: "task_4", bucket: "next" }),
			makeResolved({ id: "task_5", bucket: "next" }),
			makeResolved({ id: "task_6", status: "done", bucket: "next" }),
		];
		const summary = getWorkInProgressSummary(tasks, 3);
		expect(summary.hasTooManyInProgress).toBe(true);
		expect(summary.hasTooManyNext).toBe(true);
		expect(summary.next).toHaveLength(4);
		expect(getWorkInProgressSummary(tasks.slice(0, 1), 3).hasTooManyInProgress).toBe(false);
		expect(getWorkInProgressSummary(tasks, 0).hasTooManyNext).toBe(false);
	});
});

describe("TimeBox task resolution", () => {
	it("accepts only an active Task belonging to the Note Focus Idea", () => {
		const resolved = makeResolved();
		expect(resolveTimeboxTask(makeTimebox(), [resolved])).toBe(resolved);
		expect(resolveTimeboxTask(makeTimebox({ taskId: null }), [resolved])).toBeNull();
		expect(resolveTimeboxTask(makeTimebox({ ideaId: "idea_other" }), [resolved])).toBeNull();
		expect(resolveTimeboxTask(makeTimebox(), [makeResolved({ status: "done" })])).toBeNull();
		expect(resolveTimeboxTask(makeTimebox({ mode: "event" }), [resolved])).toBeNull();
	});
});
