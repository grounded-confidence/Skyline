import { describe, expect, it } from "vitest";
import {
	getMonthCalendarDates,
	getMonthStartIso,
	getYearOverviewDates,
	shiftCalendarAnchor,
	shiftIsoMonth,
	shiftIsoYear,
} from "../src/calendarRanges";
import { getIsoWeekday } from "../src/timezone";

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
});
