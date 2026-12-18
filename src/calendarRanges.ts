import { CalendarAnchorMode, CalendarSubView, Priority, ResolvedTask } from "./types";
import { getWeekStartIso, shiftIsoDate } from "./timezone";

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function formatUtcDate(year: number, monthIndex: number, day: number): string {
	const date = new Date(Date.UTC(year, monthIndex, day));
	return `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(
		date.getUTCMonth() + 1
	).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function getMonthStartIso(dateIso: string): string {
	const match = ISO_DATE_PATTERN.exec(dateIso);
	if (!match) return dateIso;
	return formatUtcDate(Number(match[1]), Number(match[2]) - 1, 1);
}

/** Shifts by whole months, clamping the day to the destination month's final day. */
export function shiftIsoMonth(dateIso: string, deltaMonths: number): string {
	const match = ISO_DATE_PATTERN.exec(dateIso);
	if (!match) return dateIso;
	const sourceYear = Number(match[1]);
	const sourceMonth = Number(match[2]) - 1;
	const sourceDay = Number(match[3]);
	const target = new Date(Date.UTC(sourceYear, sourceMonth + deltaMonths, 1));
	const finalDay = new Date(
		Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
	).getUTCDate();
	return formatUtcDate(
		target.getUTCFullYear(),
		target.getUTCMonth(),
		Math.min(sourceDay, finalDay)
	);
}

export function shiftIsoYear(dateIso: string, deltaYears: number): string {
	return shiftIsoMonth(dateIso, deltaYears * 12);
}

/** Returns 7 dates for the Week view: Monday-first in `"period"` mode, or starting on `dateIso` in `"rolling"` mode. */
export function getWeekCalendarDates(
	dateIso: string,
	anchorMode: CalendarAnchorMode = "period"
): string[] {
	const startIso = anchorMode === "rolling" ? dateIso : getWeekStartIso(dateIso);
	return Array.from({ length: 7 }, (_, index) => shiftIsoDate(startIso, index));
}

/** Returns a fixed Monday-first 6-week grid for the month containing `dateIso`. */
export function getMonthCalendarDates(dateIso: string): string[] {
	const gridStart = getWeekStartIso(getMonthStartIso(dateIso));
	return Array.from({ length: 42 }, (_, index) => shiftIsoDate(gridStart, index));
}

/** Returns a rolling 5-week (35-day) grid starting on `dateIso`. */
export function getRollingMonthCalendarDates(dateIso: string): string[] {
	return Array.from({ length: 35 }, (_, index) => shiftIsoDate(dateIso, index));
}

/** Returns the 12 month-start ISO dates (`YYYY-MM-01`) for the Year view. */
export function getYearMonthStarts(
	dateIso: string,
	anchorMode: CalendarAnchorMode = "period"
): string[] {
	if (anchorMode === "rolling") {
		const startMonth = getMonthStartIso(dateIso);
		return Array.from({ length: 12 }, (_, index) => shiftIsoMonth(startMonth, index));
	}
	const year = getMonthStartIso(dateIso).slice(0, 4);
	return Array.from({ length: 12 }, (_, month) => `${year}-${String(month + 1).padStart(2, "0")}-01`);
}

/** Returns every unique mini-month grid date needed by a 12-month year overview. */
export function getYearOverviewDates(
	dateIso: string,
	anchorMode: CalendarAnchorMode = "period"
): string[] {
	const dates = new Set<string>();
	for (const monthStart of getYearMonthStarts(dateIso, anchorMode)) {
		for (const iso of getMonthCalendarDates(monthStart)) {
			dates.add(iso);
		}
	}
	return Array.from(dates).sort();
}

export function shiftCalendarAnchor(
	subView: CalendarSubView,
	anchorDateIso: string,
	direction: -1 | 1
): string {
	switch (subView) {
		case "day":
			return shiftIsoDate(anchorDateIso, direction);
		case "week":
			return shiftIsoDate(anchorDateIso, direction * 7);
		case "month":
			return shiftIsoMonth(anchorDateIso, direction);
		case "year":
			return shiftIsoYear(anchorDateIso, direction);
	}
}

const PRIORITY_RANK: Record<Priority, number> = {
	high: 0,
	medium: 1,
	low: 2,
	"": 3,
};

export interface CalendarTaskEntry {
	resolved: ResolvedTask;
	kind: "start" | "due";
}

function sortCalendarTasks(entries: CalendarTaskEntry[]): void {
	entries.sort((a, b) => {
		const aDone = a.resolved.task.status === "done" ? 1 : 0;
		const bDone = b.resolved.task.status === "done" ? 1 : 0;
		if (aDone !== bDone) return aDone - bDone;

		if (a.kind !== b.kind) return a.kind === "due" ? -1 : 1;

		const pDiff =
			PRIORITY_RANK[a.resolved.task.priority] - PRIORITY_RANK[b.resolved.task.priority];
		if (pDiff !== 0) return pDiff;

		return a.resolved.task.title.localeCompare(b.resolved.task.title, undefined, {
			numeric: true,
			sensitivity: "base",
		});
	});
}

/**
 * Groups resolved tasks onto Calendar dates for both their `start` date (shown in the task's
 * colour) and their `due` date (shown in red). When a task starts and is due on the same day,
 * it is listed once as `"due"`.
 */
export function groupTasksForCalendar(
	tasks: ResolvedTask[],
	visibleDates?: readonly string[]
): Map<string, CalendarTaskEntry[]> {
	const allowedDates = visibleDates ? new Set(visibleDates) : null;
	const grouped = new Map<string, CalendarTaskEntry[]>();

	const addEntry = (dateIso: string, entry: CalendarTaskEntry): void => {
		if (!dateIso || !ISO_DATE_PATTERN.test(dateIso)) return;
		if (allowedDates && !allowedDates.has(dateIso)) return;
		const list = grouped.get(dateIso);
		if (list) list.push(entry);
		else grouped.set(dateIso, [entry]);
	};

	for (const resolved of tasks) {
		const start = resolved.task.start?.trim() ?? "";
		const due = resolved.task.due?.trim() ?? "";
		const hasStart = Boolean(start && ISO_DATE_PATTERN.test(start));
		const hasDue = Boolean(due && ISO_DATE_PATTERN.test(due));

		if (hasDue) {
			addEntry(due, { resolved, kind: "due" });
		}
		if (hasStart && (!hasDue || start !== due)) {
			addEntry(start, { resolved, kind: "start" });
		}
	}

	for (const list of grouped.values()) {
		sortCalendarTasks(list);
	}

	return grouped;
}

/**
 * Groups resolved tasks with valid ISO due dates (`YYYY-MM-DD`) by date,
 * optionally restricted to `visibleDates`. Within each date, active tasks
 * appear before completed tasks, ordered by priority then title.
 */
export function groupTasksByDueDate(
	tasks: ResolvedTask[],
	visibleDates?: readonly string[]
): Map<string, ResolvedTask[]> {
	const allowedDates = visibleDates ? new Set(visibleDates) : null;
	const grouped = new Map<string, ResolvedTask[]>();

	for (const resolved of tasks) {
		const due = resolved.task.due?.trim() ?? "";
		if (!due || !ISO_DATE_PATTERN.test(due)) continue;
		if (allowedDates && !allowedDates.has(due)) continue;

		const list = grouped.get(due);
		if (list) {
			list.push(resolved);
		} else {
			grouped.set(due, [resolved]);
		}
	}

	for (const list of grouped.values()) {
		list.sort((a, b) => {
			const aDone = a.task.status === "done" ? 1 : 0;
			const bDone = b.task.status === "done" ? 1 : 0;
			if (aDone !== bDone) return aDone - bDone;

			const pDiff = PRIORITY_RANK[a.task.priority] - PRIORITY_RANK[b.task.priority];
			if (pDiff !== 0) return pDiff;

			return a.task.title.localeCompare(b.task.title, undefined, {
				numeric: true,
				sensitivity: "base",
			});
		});
	}

	return grouped;
}
