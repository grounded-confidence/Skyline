import { CalendarSubView, Priority, ResolvedTask } from "./types";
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

/** Returns a fixed Monday-first 6-week grid for the month containing `dateIso`. */
export function getMonthCalendarDates(dateIso: string): string[] {
	const gridStart = getWeekStartIso(getMonthStartIso(dateIso));
	return Array.from({ length: 42 }, (_, index) => shiftIsoDate(gridStart, index));
}

/** Returns every unique mini-month grid date needed by a 12-month year overview. */
export function getYearOverviewDates(dateIso: string): string[] {
	const year = getMonthStartIso(dateIso).slice(0, 4);
	const dates = new Set<string>();
	for (let month = 0; month < 12; month++) {
		for (const iso of getMonthCalendarDates(`${year}-${String(month + 1).padStart(2, "0")}-01`)) {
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
