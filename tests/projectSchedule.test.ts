import { describe, expect, it } from "vitest";
import {
	evaluateProjectPriorityVisibility,
	formatScheduleSummary,
	isScheduleWindowActive,
	normaliseProjectSchedules,
} from "../src/projectSchedule";
import { DEFAULT_SETTINGS, ProjectScheduleWindow, SkylineSettings } from "../src/types";

describe("Priorities project visibility and scheduling", () => {
	const makeSettings = (overrides: Partial<SkylineSettings> = {}): SkylineSettings => ({
		...DEFAULT_SETTINGS,
		defaultTimezone: "UTC",
		...overrides,
	});

	it("evaluates same-day and overnight windows accurately", () => {
		const workWin: ProjectScheduleWindow = {
			id: "w1",
			action: "show",
			days: ["mon", "tue", "wed", "thu", "fri"],
			startTime: "09:00",
			endTime: "17:00",
		};
		expect(isScheduleWindowActive(workWin, "mon", 9 * 60)).toBe(true);
		expect(isScheduleWindowActive(workWin, "mon", 16 * 60 + 59)).toBe(true);
		expect(isScheduleWindowActive(workWin, "mon", 17 * 60)).toBe(false);
		expect(isScheduleWindowActive(workWin, "sat", 12 * 60)).toBe(false);

		const nightWin: ProjectScheduleWindow = {
			id: "w2",
			action: "hide",
			days: [],
			startTime: "22:00",
			endTime: "06:00",
		};
		expect(isScheduleWindowActive(nightWin, "wed", 23 * 60)).toBe(true);
		expect(isScheduleWindowActive(nightWin, "wed", 2 * 60)).toBe(true);
		expect(isScheduleWindowActive(nightWin, "wed", 10 * 60)).toBe(false);
	});

	it("shows a project only during its Show windows and hides outside them", () => {
		const settings = makeSettings({
			prioritiesProjectSchedules: {
				Work: {
					mode: "auto",
					windows: [
						{
							id: "w1",
							action: "show",
							days: ["mon", "tue", "wed", "thu", "fri"],
							startTime: "09:00",
							endTime: "17:00",
						},
					],
				},
			},
		});

		// 2026-12-14 is Monday
		const mon10am = Date.UTC(2026, 11, 14, 10, 0);
		const mon19pm = Date.UTC(2026, 11, 14, 19, 0);
		const sat10am = Date.UTC(2026, 11, 19, 10, 0);

		expect(evaluateProjectPriorityVisibility("Work", settings, mon10am)).toEqual({
			visible: true,
			reason: "window-show",
		});
		expect(evaluateProjectPriorityVisibility("Work", settings, mon19pm)).toEqual({
			visible: false,
			reason: "outside-show-window",
		});
		expect(evaluateProjectPriorityVisibility("Work", settings, sat10am)).toEqual({
			visible: false,
			reason: "outside-show-window",
		});
	});

	it("hides a project during Hide windows and shows it otherwise", () => {
		const settings = makeSettings({
			prioritiesProjectSchedules: {
				Personal: {
					mode: "auto",
					windows: [
						{
							id: "w1",
							action: "hide",
							days: ["mon", "tue", "wed", "thu", "fri"],
							startTime: "09:00",
							endTime: "17:00",
						},
					],
				},
			},
		});

		const mon10am = Date.UTC(2026, 11, 14, 10, 0);
		const mon18pm = Date.UTC(2026, 11, 14, 18, 0);

		expect(evaluateProjectPriorityVisibility("Personal", settings, mon10am).visible).toBe(false);
		expect(evaluateProjectPriorityVisibility("Personal", settings, mon18pm).visible).toBe(true);
	});

	it("respects manual focus list over schedules when active", () => {
		const settings = makeSettings({
			prioritiesFocusProjects: ["Work"],
			prioritiesProjectSchedules: {
				Work: { mode: "hide", windows: [] },
			},
		});

		const now = Date.UTC(2026, 11, 14, 10, 0);
		expect(evaluateProjectPriorityVisibility("Work", settings, now).visible).toBe(true);
		expect(evaluateProjectPriorityVisibility("Personal", settings, now).visible).toBe(false);
	});

	it("normalises persisted schedules and formats readable summaries", () => {
		const normalised = normaliseProjectSchedules({
			Work: {
				mode: "auto",
				windows: [
					{
						id: "w1",
						action: "show",
						days: ["mon", "tue", "wed", "thu", "fri"],
						startTime: "09:00",
						endTime: "17:00",
					},
				],
			},
			Empty: { mode: "auto", windows: [] },
		});
		expect(Object.keys(normalised)).toEqual(["Work"]);
		expect(formatScheduleSummary(normalised["Work"])).toBe("Show Mon-Fri 09:00-17:00");
	});
});
