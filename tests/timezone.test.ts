import { describe, expect, it } from "vitest";
import {
	formatMinutesToHHMM,
	getIsoWeekday,
	getWeekStartIso,
	getZonedParts,
	parseTimeToMinutes,
	shiftIsoDate,
	zonedWallTimeToUtcMs,
} from "../src/timezone";

describe("timezone utilities", () => {
	it("parses and formats HH:mm time strings", () => {
		expect(parseTimeToMinutes("09:30")).toBe(570);
		expect(parseTimeToMinutes("24:00")).toBe(1440);
		expect(parseTimeToMinutes("25:00")).toBeNull();
		expect(formatMinutesToHHMM(570)).toBe("09:30");
		expect(formatMinutesToHHMM(1440)).toBe("24:00");
	});

	it("computes ISO weekdays and Monday week starts", () => {
		// 2026-12-09 is a Wednesday.
		expect(getIsoWeekday("2026-12-09")).toBe("wed");
		expect(getWeekStartIso("2026-12-09")).toBe("2026-12-07");
		expect(getIsoWeekday("2026-12-12")).toBe("sat");
		expect(shiftIsoDate("2026-12-09", 3)).toBe("2026-12-12");
	});

	it("converts wall-clock times accurately between IANA timezones", () => {
		// 14:00 in Europe/London on 2026-12-09 (GMT, UTC+0) is 09:00 in America/New_York (EST, UTC-5).
		const utcMs = zonedWallTimeToUtcMs("2026-12-09", 14 * 60, "Europe/London");
		const nyParts = getZonedParts(utcMs, "America/New_York");
		expect(nyParts.dateIso).toBe("2026-12-09");
		expect(nyParts.hour).toBe(9);
		expect(nyParts.minute).toBe(0);
	});

	it("handles date shifts across midnight when converting timezones", () => {
		// 02:00 on 2026-12-10 in Asia/Tokyo (UTC+9) is 12:00 on 2026-12-09 in America/New_York (UTC-5).
		const utcMs = zonedWallTimeToUtcMs("2026-12-10", 2 * 60, "Asia/Tokyo");
		const nyParts = getZonedParts(utcMs, "America/New_York");
		expect(nyParts.dateIso).toBe("2026-12-09");
		expect(nyParts.hour).toBe(12);
		expect(nyParts.minute).toBe(0);
	});

	it("handles summer daylight-saving offsets correctly", () => {
		// 2026-07-15: Europe/London is BST (UTC+1), America/New_York is EDT (UTC-4), still 5h apart.
		const utcMs = zonedWallTimeToUtcMs("2026-07-15", 15 * 60, "Europe/London");
		const nyParts = getZonedParts(utcMs, "America/New_York");
		expect(nyParts.dateIso).toBe("2026-07-15");
		expect(nyParts.hour).toBe(10);
		expect(nyParts.minute).toBe(0);
	});
});
