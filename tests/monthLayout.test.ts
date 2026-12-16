import { describe, expect, it } from "vitest";
import { buildMonthWeekLayout } from "../src/monthLayout";
import { buildCalendarSegments } from "../src/timeboxEngine";
import { SkylineTimebox } from "../src/types";

function makeTimebox(overrides: Partial<SkylineTimebox>): SkylineTimebox {
	return {
		id: "tb_1",
		path: "Skyline/Timeboxes/block.md",
		title: "Block",
		mode: "play",
		colour: "",
		date: "2026-08-24",
		endDate: null,
		startTime: "09:00",
		endTime: "10:00",
		timezone: "UTC",
		repeatDays: [],
		skippedDates: [],
		ideaId: null,
		taskId: null,
		notePath: null,
		includedProjects: [],
		excludedProjects: [],
		...overrides,
	};
}

describe("Month week continuous span layout", () => {
	const week1 = [
		"2026-08-24",
		"2026-08-25",
		"2026-08-26",
		"2026-08-27",
		"2026-08-28",
		"2026-08-29",
		"2026-08-30",
	];
	const week2 = [
		"2026-08-31",
		"2026-09-01",
		"2026-09-02",
		"2026-09-03",
		"2026-09-04",
		"2026-09-05",
		"2026-09-06",
	];

	it("merges a 4-day multiday time-box into one continuous span", () => {
		const trip = makeTimebox({
			id: "tb_trip",
			title: "Herat 2026 Trip",
			date: "2026-08-24",
			endDate: "2026-08-27",
			startTime: "01:00",
			endTime: "05:00",
		});

		const segmentsByDay = buildCalendarSegments([trip], week1, "UTC");
		const layout = buildMonthWeekLayout(week1, segmentsByDay);

		expect(layout.visibleSpans).toHaveLength(1);
		const span = layout.visibleSpans[0]!;
		expect(span.startCol).toBe(0);
		expect(span.endCol).toBe(3);
		expect(span.colSpan).toBe(4);
		expect(span.lane).toBe(0);
		expect(span.isMultiDay).toBe(true);
		expect(span.continuesFromPreviousWeek).toBe(false);
		expect(span.continuesToNextWeek).toBe(false);
		expect(span.firstSegment.startMinutes).toBe(60);
		expect(span.lastSegment.endMinutes).toBe(300);
		expect(layout.overflowByDay).toEqual([0, 0, 0, 0, 0, 0, 0]);
	});

	it("splits a multiday time-box cleanly across a week boundary with continuation flags", () => {
		const trip = makeTimebox({
			id: "tb_cross",
			title: "Cross-week retreat",
			date: "2026-08-29",
			endDate: "2026-09-02",
			startTime: "10:00",
			endTime: "16:00",
		});

		const allDates = [...week1, ...week2];
		const segmentsByDay = buildCalendarSegments([trip], allDates, "UTC");

		const layout1 = buildMonthWeekLayout(week1, segmentsByDay);
		expect(layout1.visibleSpans).toHaveLength(1);
		expect(layout1.visibleSpans[0]).toMatchObject({
			startCol: 5,
			endCol: 6,
			colSpan: 2,
			continuesFromPreviousWeek: false,
			continuesToNextWeek: true,
			isMultiDay: true,
			lane: 0,
		});

		const layout2 = buildMonthWeekLayout(week2, segmentsByDay);
		expect(layout2.visibleSpans).toHaveLength(1);
		expect(layout2.visibleSpans[0]).toMatchObject({
			startCol: 0,
			endCol: 2,
			colSpan: 3,
			continuesFromPreviousWeek: true,
			continuesToNextWeek: false,
			isMultiDay: true,
			lane: 0,
		});
	});

	it("packs non-overlapping spans into the same lane and stacks overlapping ones", () => {
		const multi = makeTimebox({
			id: "tb_multi",
			title: "Trip",
			date: "2026-08-24",
			endDate: "2026-08-26",
			startTime: "09:00",
			endTime: "17:00",
		});
		const overlapDay = makeTimebox({
			id: "tb_tue",
			title: "Tuesday standup",
			date: "2026-08-25",
			startTime: "10:00",
			endTime: "11:00",
		});
		const laterDay = makeTimebox({
			id: "tb_thu",
			title: "Thursday review",
			date: "2026-08-27",
			startTime: "14:00",
			endTime: "15:00",
		});

		const segmentsByDay = buildCalendarSegments(
			[multi, overlapDay, laterDay],
			week1,
			"UTC"
		);
		const layout = buildMonthWeekLayout(week1, segmentsByDay);

		const byId = new Map(layout.visibleSpans.map((s) => [s.occurrence.timebox.id, s]));
		expect(byId.get("tb_multi")?.lane).toBe(0);
		expect(byId.get("tb_tue")?.lane).toBe(1);
		expect(byId.get("tb_thu")?.lane).toBe(0);
		expect(layout.usedLaneCount).toBe(2);
	});

	it("counts overflow per day when spans exceed the visible lane limit", () => {
		const boxes = [
			makeTimebox({ id: "tb_1", title: "A", date: "2026-08-24", endDate: "2026-08-25" }),
			makeTimebox({ id: "tb_2", title: "B", date: "2026-08-24", startTime: "11:00", endTime: "12:00" }),
			makeTimebox({ id: "tb_3", title: "C", date: "2026-08-24", startTime: "13:00", endTime: "14:00" }),
			makeTimebox({ id: "tb_4", title: "D", date: "2026-08-24", endDate: "2026-08-25", startTime: "15:00", endTime: "16:00" }),
		];

		const segmentsByDay = buildCalendarSegments(boxes, week1, "UTC");
		const layout = buildMonthWeekLayout(week1, segmentsByDay, 3);

		expect(layout.visibleSpans).toHaveLength(3);
		expect(layout.usedLaneCount).toBe(3);
		// The 4th item is a single-day event on Monday (col 0) because the 2-day spans sort ahead of single-day ones.
		expect(layout.overflowByDay).toEqual([1, 0, 0, 0, 0, 0, 0]);
	});
});
