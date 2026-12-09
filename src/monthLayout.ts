import { CalendarSegment, TimeboxOccurrence } from "./types";

export const DEFAULT_MONTH_VISIBLE_LANES = 3;

export interface MonthWeekSpan {
	occurrence: TimeboxOccurrence;
	firstSegment: CalendarSegment;
	lastSegment: CalendarSegment;
	/** 0-based start column within the 7-day week row (0..6). */
	startCol: number;
	/** 0-based inclusive end column within the 7-day week row (startCol..6). */
	endCol: number;
	/** Number of day columns spanned within this week row (1..7). */
	colSpan: number;
	/** True when the occurrence began before this week row. */
	continuesFromPreviousWeek: boolean;
	/** True when the occurrence continues past this week row. */
	continuesToNextWeek: boolean;
	/** True when the occurrence spans across multiple calendar days in the view timezone. */
	isMultiDay: boolean;
	/** 0-based vertical lane index assigned within this week row. */
	lane: number;
}

export interface MonthWeekLayout {
	/** Visible spans whose assigned lane is below `maxVisibleLanes`. */
	visibleSpans: MonthWeekSpan[];
	/** Count of overflow (hidden) spans per column in this week row. */
	overflowByDay: number[];
	/** Number of vertical lanes occupied by `visibleSpans`. */
	usedLaneCount: number;
}

function occurrenceKey(occurrence: TimeboxOccurrence): string {
	return `${occurrence.timebox.id}::${occurrence.sourceDateIso}::${occurrence.startUtcMs}`;
}

/**
 * Merges day-sliced `CalendarSegment`s for a single 7-day month row into
 * continuous horizontal spans and packs them into non-overlapping lanes.
 */
export function buildMonthWeekLayout(
	weekDates: string[],
	segmentsByDay: Map<string, CalendarSegment[]>,
	maxVisibleLanes: number = DEFAULT_MONTH_VISIBLE_LANES
): MonthWeekLayout {
	const spanByOccurrence = new Map<string, MonthWeekSpan>();

	for (let col = 0; col < weekDates.length; col++) {
		const dateIso = weekDates[col]!;
		const segments = segmentsByDay.get(dateIso) ?? [];
		for (const segment of segments) {
			const key = occurrenceKey(segment.occurrence);
			const existing = spanByOccurrence.get(key);
			if (!existing) {
				spanByOccurrence.set(key, {
					occurrence: segment.occurrence,
					firstSegment: segment,
					lastSegment: segment,
					startCol: col,
					endCol: col,
					colSpan: 1,
					continuesFromPreviousWeek: segment.continuesFromPreviousDay,
					continuesToNextWeek: segment.continuesToNextDay,
					isMultiDay:
						segment.continuesFromPreviousDay || segment.continuesToNextDay,
					lane: 0,
				});
			} else {
				existing.endCol = col;
				existing.colSpan = existing.endCol - existing.startCol + 1;
				existing.lastSegment = segment;
				existing.continuesToNextWeek = segment.continuesToNextDay;
				existing.isMultiDay = true;
			}
		}
	}

	const spans = Array.from(spanByOccurrence.values()).sort((a, b) => {
		if (a.startCol !== b.startCol) return a.startCol - b.startCol;
		if (a.continuesFromPreviousWeek !== b.continuesFromPreviousWeek) {
			return a.continuesFromPreviousWeek ? -1 : 1;
		}
		if (a.colSpan !== b.colSpan) return b.colSpan - a.colSpan;
		if (a.isMultiDay !== b.isMultiDay) return a.isMultiDay ? -1 : 1;
		if (a.firstSegment.startMinutes !== b.firstSegment.startMinutes) {
			return a.firstSegment.startMinutes - b.firstSegment.startMinutes;
		}
		const titleCmp = a.occurrence.timebox.title.localeCompare(
			b.occurrence.timebox.title
		);
		if (titleCmp !== 0) return titleCmp;
		return a.occurrence.timebox.id.localeCompare(b.occurrence.timebox.id);
	});

	const laneEndCols: number[] = [];
	for (const span of spans) {
		let assignedLane = -1;
		for (let lane = 0; lane < laneEndCols.length; lane++) {
			if (laneEndCols[lane]! < span.startCol) {
				assignedLane = lane;
				laneEndCols[lane] = span.endCol;
				break;
			}
		}
		if (assignedLane === -1) {
			assignedLane = laneEndCols.length;
			laneEndCols.push(span.endCol);
		}
		span.lane = assignedLane;
	}

	const overflowByDay = new Array<number>(weekDates.length).fill(0);
	const visibleSpans: MonthWeekSpan[] = [];
	let usedLaneCount = 0;

	for (const span of spans) {
		if (span.lane < maxVisibleLanes) {
			visibleSpans.push(span);
			usedLaneCount = Math.max(usedLaneCount, span.lane + 1);
		} else {
			for (let col = span.startCol; col <= span.endCol; col++) {
				overflowByDay[col] = (overflowByDay[col] ?? 0) + 1;
			}
		}
	}

	return { visibleSpans, overflowByDay, usedLaneCount };
}
