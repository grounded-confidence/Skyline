import {
	ActiveTimeboxState,
	CalendarSegment,
	Priority,
	ProjectHoursFilter,
	SkylineIdea,
	SkylineProject,
	SkylineTimebox,
	TimeboxFilterOverride,
	TimeboxOccurrence,
	UNASSIGNED_ROW_KEY,
} from "./types";
import {
	getIsoWeekday,
	getZonedParts,
	parseTimeToMinutes,
	resolveEffectiveTimezone,
	shiftIsoDate,
	zonedWallTimeToUtcMs,
} from "./timezone";

export type PlayFilterMode = "recommended" | "neglected" | "priority" | "fits";

export interface PlayCandidate {
	idea: SkylineIdea;
	project: SkylineProject | null;
	estimateMinutes: number | null;
	fitsDuration: boolean;
	lastActivityMs: number;
	score: number;
	reason: string;
}

const PRIORITY_SCORE: Record<Priority, number> = {
	high: 30,
	medium: 18,
	low: 8,
	"": 4,
};

/**
 * Parses a human-readable effort estimate string into minutes.
 * Examples: `"30m"` -> 30, `"1.5h"` -> 90, `"2 hrs"` -> 120, `"1h 30m"` -> 90, `"45"` -> 45.
 */
export function parseEstimateToMinutes(estimate: string | null | undefined): number | null {
	if (!estimate) return null;
	const cleaned = estimate.trim().toLowerCase();
	if (!cleaned) return null;

	let total = 0;
	let matched = false;

	const hoursMatch = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/.exec(cleaned);
	if (hoursMatch) {
		total += Number.parseFloat(hoursMatch[1]!) * 60;
		matched = true;
	}

	const minsMatch = /(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m)\b/.exec(cleaned);
	if (minsMatch) {
		total += Number.parseFloat(minsMatch[1]!);
		matched = true;
	}

	const daysMatch = /(\d+(?:\.\d+)?)\s*(?:days?|d)\b/.exec(cleaned);
	if (daysMatch) {
		total += Number.parseFloat(daysMatch[1]!) * 480;
		matched = true;
	}

	if (matched && total > 0) {
		return Math.round(total);
	}

	const bareNumber = /^(\d+(?:\.\d+)?)$/.exec(cleaned);
	if (bareNumber) {
		const n = Number.parseFloat(bareNumber[1]!);
		return n > 0 ? Math.round(n) : null;
	}

	return null;
}

function diffIsoDays(startIso: string, endIso: string): number {
	const parse = (iso: string): number | null => {
		const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
		if (!m) return null;
		return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	};
	const a = parse(startIso);
	const b = parse(endIso);
	if (a === null || b === null) return 0;
	return Math.max(0, Math.round((b - a) / 86_400_000));
}

/**
 * Expands a single `SkylineTimebox` into concrete UTC occurrences overlapping `[windowStartUtcMs, windowEndUtcMs]`.
 * Supports single-day, overnight, and multiday (`endDate > date`) spans.
 */
export function expandTimeboxOccurrences(
	timebox: SkylineTimebox,
	windowStartUtcMs: number,
	windowEndUtcMs: number,
	defaultTimezone: string
): TimeboxOccurrence[] {
	const startMins = parseTimeToMinutes(timebox.startTime);
	const endMins = parseTimeToMinutes(timebox.endTime);
	if (startMins === null || endMins === null) return [];

	const explicitSpanDays =
		timebox.date && timebox.endDate && timebox.endDate > timebox.date
			? diffIsoDays(timebox.date, timebox.endDate)
			: 0;
	const spanDays = explicitSpanDays > 0 ? explicitSpanDays : endMins > startMins ? 0 : 1;
	if (spanDays === 0 && endMins <= startMins) return [];

	const sourceTz = resolveEffectiveTimezone(timebox.timezone || defaultTimezone);
	const skipped = new Set(timebox.skippedDates);
	const results: TimeboxOccurrence[] = [];

	const emitIfOverlaps = (sourceDateIso: string): void => {
		if (skipped.has(sourceDateIso)) return;
		const startUtcMs = zonedWallTimeToUtcMs(sourceDateIso, startMins, sourceTz);
		const endDateIso = spanDays > 0 ? shiftIsoDate(sourceDateIso, spanDays) : sourceDateIso;
		const endUtcMs = zonedWallTimeToUtcMs(endDateIso, endMins, sourceTz);

		if (endUtcMs <= startUtcMs) return;
		if (endUtcMs > windowStartUtcMs && startUtcMs < windowEndUtcMs) {
			results.push({
				timebox,
				sourceDateIso,
				startUtcMs,
				endUtcMs,
				durationMinutes: Math.round((endUtcMs - startUtcMs) / 60000),
				sourceTimezone: sourceTz,
			});
		}
	};

	if (timebox.repeatDays.length === 0) {
		if (timebox.date) {
			emitIfOverlaps(timebox.date);
		}
		return results;
	}

	const lookbackDays = spanDays + 2;
	const startSourceDate = shiftIsoDate(
		getZonedParts(windowStartUtcMs, sourceTz).dateIso,
		-lookbackDays
	);
	const endSourceDate = shiftIsoDate(getZonedParts(windowEndUtcMs, sourceTz).dateIso, 2);
	const repeatSet = new Set(timebox.repeatDays);

	const rangeStartUtcMs = zonedWallTimeToUtcMs(startSourceDate, 0, sourceTz);
	const rangeEndUtcMs = zonedWallTimeToUtcMs(endSourceDate, 0, sourceTz);
	const maxDays = Math.max(1, Math.ceil((rangeEndUtcMs - rangeStartUtcMs) / 86400000) + 1);
	let cursor = startSourceDate;
	for (let guard = 0; guard < maxDays && cursor <= endSourceDate; guard++) {
		if ((!timebox.date || cursor >= timebox.date) && repeatSet.has(getIsoWeekday(cursor))) {
			emitIfOverlaps(cursor);
		}
		cursor = shiftIsoDate(cursor, 1);
	}

	return results;
}

/**
 * Expands all time-boxes and projects them into day-sliced `CalendarSegment`s
 * in `viewTimezone`, packing overlapping segments into side-by-side columns per day.
 */
export function buildCalendarSegments(
	timeboxes: SkylineTimebox[],
	viewDatesIso: string[],
	defaultTimezone: string
): Map<string, CalendarSegment[]> {
	const viewTz = resolveEffectiveTimezone(defaultTimezone);
	const byDay = new Map<string, CalendarSegment[]>();
	for (const iso of viewDatesIso) {
		byDay.set(iso, []);
	}
	if (viewDatesIso.length === 0) return byDay;

	const sortedDates = [...viewDatesIso].sort();
	const windowStartUtcMs = zonedWallTimeToUtcMs(sortedDates[0]!, 0, viewTz);
	const windowEndUtcMs = zonedWallTimeToUtcMs(
		shiftIsoDate(sortedDates[sortedDates.length - 1]!, 1),
		0,
		viewTz
	);

	const occurrences: TimeboxOccurrence[] = [];
	for (const tb of timeboxes) {
		occurrences.push(...expandTimeboxOccurrences(tb, windowStartUtcMs, windowEndUtcMs, viewTz));
	}

	for (const occ of occurrences) {
		const isConverted = occ.sourceTimezone !== viewTz;
		for (const viewDateIso of sortedDates) {
			const dayStartUtc = zonedWallTimeToUtcMs(viewDateIso, 0, viewTz);
			const dayEndUtc = zonedWallTimeToUtcMs(shiftIsoDate(viewDateIso, 1), 0, viewTz);
			const segStartUtc = Math.max(occ.startUtcMs, dayStartUtc);
			const segEndUtc = Math.min(occ.endUtcMs, dayEndUtc);
			if (segEndUtc <= segStartUtc) continue;

			const startMinutes = Math.max(
				0,
				Math.min(1440, Math.round((segStartUtc - dayStartUtc) / 60000))
			);
			const endMinutes = Math.max(
				startMinutes + 1,
				Math.min(1440, Math.round((segEndUtc - dayStartUtc) / 60000))
			);

			byDay.get(viewDateIso)?.push({
				occurrence: occ,
				viewDateIso,
				startMinutes,
				endMinutes,
				continuesFromPreviousDay: occ.startUtcMs < dayStartUtc,
				continuesToNextDay: occ.endUtcMs > dayEndUtc,
				isConvertedTimezone: isConverted,
				columnIndex: 0,
				columnCount: 1,
			});
		}
	}

	for (const [iso, segments] of byDay.entries()) {
		byDay.set(iso, layoutOverlappingSegments(segments));
	}

	return byDay;
}

/** Assigns non-overlapping side-by-side column slots for segments within a single day. */
export function layoutOverlappingSegments(segments: CalendarSegment[]): CalendarSegment[] {
	if (segments.length === 0) return [];

	const sorted = [...segments].sort((a, b) => {
		if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
		if (a.endMinutes !== b.endMinutes) return b.endMinutes - a.endMinutes;
		return a.occurrence.timebox.title.localeCompare(b.occurrence.timebox.title);
	});

	const clusters: CalendarSegment[][] = [];
	let currentCluster: CalendarSegment[] = [];
	let clusterEnd = -1;

	for (const seg of sorted) {
		if (currentCluster.length === 0 || seg.startMinutes < clusterEnd) {
			currentCluster.push(seg);
			clusterEnd = Math.max(clusterEnd, seg.endMinutes);
		} else {
			clusters.push(currentCluster);
			currentCluster = [seg];
			clusterEnd = seg.endMinutes;
		}
	}
	if (currentCluster.length > 0) {
		clusters.push(currentCluster);
	}

	for (const cluster of clusters) {
		const columnEndTimes: number[] = [];
		for (const seg of cluster) {
			let placed = -1;
			for (let col = 0; col < columnEndTimes.length; col++) {
				if (columnEndTimes[col]! <= seg.startMinutes) {
					placed = col;
					columnEndTimes[col] = seg.endMinutes;
					break;
				}
			}
			if (placed === -1) {
				placed = columnEndTimes.length;
				columnEndTimes.push(seg.endMinutes);
			}
			seg.columnIndex = placed;
		}
		const totalCols = Math.max(1, columnEndTimes.length);
		for (const seg of cluster) {
			seg.columnCount = totalCols;
		}
	}

	return sorted;
}

/** Evaluates active Project Hours rules at a specific UTC timestamp. */
export function evaluateProjectHoursAt(
	timeboxes: SkylineTimebox[],
	atUtcMs: number,
	defaultTimezone: string
): ProjectHoursFilter {
	const viewTz = resolveEffectiveTimezone(defaultTimezone);
	const activeOccurrences: TimeboxOccurrence[] = [];
	const includedSet = new Set<string>();
	const excludedSet = new Set<string>();

	for (const tb of timeboxes) {
		if (tb.mode !== "projects") continue;
		const occs = expandTimeboxOccurrences(tb, atUtcMs, atUtcMs + 1, viewTz);
		const matching = occs.find((o) => o.startUtcMs <= atUtcMs && atUtcMs < o.endUtcMs);
		if (!matching) continue;
		activeOccurrences.push(matching);
		for (const key of tb.includedProjects) includedSet.add(key);
		for (const key of tb.excludedProjects) excludedSet.add(key);
	}

	const includedKeys = Array.from(includedSet);
	const excludedKeys = Array.from(excludedSet);
	const hasInclusions = includedKeys.length > 0;
	const isActive = hasInclusions || excludedKeys.length > 0;

	return {
		isActive,
		hasInclusions,
		includedKeys,
		excludedKeys,
		activeOccurrences,
	};
}

/**
 * Checks whether a project ID (or `null` for Unassigned) is allowed under a `ProjectHoursFilter`.
 * Rule: if any project is Included, ONLY Included items are allowed;
 * otherwise if any project is Excluded, everything EXCEPT Excluded items is allowed.
 */
export function isProjectKeyAllowedByFilter(
	projectId: string | null,
	filter: ProjectHoursFilter
): boolean {
	if (!filter.isActive) return true;
	const key = projectId ?? UNASSIGNED_ROW_KEY;
	if (filter.hasInclusions) {
		return filter.includedKeys.includes(key);
	}
	return !filter.excludedKeys.includes(key);
}

/** Evaluates all active time-boxes (Idea Focus, Project Hours, and Play) at `nowUtcMs`. */
export function evaluateActiveTimeboxState(
	timeboxes: SkylineTimebox[],
	nowUtcMs: number,
	defaultTimezone: string,
	override: TimeboxFilterOverride = "auto"
): ActiveTimeboxState {
	const viewTz = resolveEffectiveTimezone(defaultTimezone);
	const activeIdeaOccurrences: TimeboxOccurrence[] = [];
	const activePlayOccurrences: TimeboxOccurrence[] = [];

	for (const tb of timeboxes) {
		if (tb.mode === "projects") continue;
		const occs = expandTimeboxOccurrences(tb, nowUtcMs, nowUtcMs + 1, viewTz);
		const matching = occs.find((o) => o.startUtcMs <= nowUtcMs && nowUtcMs < o.endUtcMs);
		if (!matching) continue;
		if (tb.mode === "idea" && tb.ideaId) {
			activeIdeaOccurrences.push(matching);
		} else if (tb.mode === "play") {
			activePlayOccurrences.push(matching);
		}
	}

	const activeIdeaIds = Array.from(
		new Set(
			activeIdeaOccurrences
				.map((o) => o.timebox.ideaId)
				.filter((id): id is string => Boolean(id))
		)
	);
	const activeTaskIds = Array.from(
		new Set(
			activeIdeaOccurrences
				.map((o) => o.timebox.taskId)
				.filter((id): id is string => Boolean(id))
		)
	);

	const projectHours = evaluateProjectHoursAt(timeboxes, nowUtcMs, viewTz);

	return {
		viewTimezone: viewTz,
		activeIdeaOccurrences,
		activeIdeaIds,
		activeTaskIds,
		projectHours,
		activePlayOccurrences,
		appliedOverride: override,
	};
}

/**
 * Ranks eligible Ideas for a Play block at `occurrence.startUtcMs`,
 * respecting Project Hours exclusions/inclusions active during that Play slot.
 */
export function buildPlayCandidates(params: {
	ideas: SkylineIdea[];
	projects: SkylineProject[];
	timeboxes: SkylineTimebox[];
	occurrence: TimeboxOccurrence;
	completeColumn: string;
	defaultTimezone: string;
	filterMode: PlayFilterMode;
	nowUtcMs: number;
}): PlayCandidate[] {
	const {
		ideas,
		projects,
		timeboxes,
		occurrence,
		completeColumn,
		defaultTimezone,
		filterMode,
		nowUtcMs,
	} = params;

	const projectById = new Map(projects.map((p) => [p.id, p]));
	const slotFilter = evaluateProjectHoursAt(timeboxes, occurrence.startUtcMs, defaultTimezone);

	// Track the most recent scheduled session timestamp per idea for neglected scoring.
	const lastScheduledByIdea = new Map<string, number>();
	for (const tb of timeboxes) {
		if (tb.mode !== "idea" || !tb.ideaId || !tb.date) continue;
		const startMins = parseTimeToMinutes(tb.startTime) ?? 0;
		const ts = zonedWallTimeToUtcMs(
			tb.date,
			startMins,
			resolveEffectiveTimezone(tb.timezone || defaultTimezone)
		);
		const prev = lastScheduledByIdea.get(tb.ideaId) ?? 0;
		if (ts > prev) lastScheduledByIdea.set(tb.ideaId, ts);
	}

	const candidates: PlayCandidate[] = [];
	const dayMs = 86_400_000;

	for (const idea of ideas) {
		if (completeColumn && idea.status === completeColumn) continue;
		const project = idea.projectId ? projectById.get(idea.projectId) ?? null : null;
		if (project && project.status === "archived") continue;
		if (!isProjectKeyAllowedByFilter(idea.projectId, slotFilter)) continue;

		const estimateMinutes = parseEstimateToMinutes(idea.estimate);
		const fitsDuration =
			estimateMinutes !== null && estimateMinutes <= occurrence.durationMinutes;

		if (filterMode === "fits" && !fitsDuration) continue;

		const lastActivityMs = Math.max(idea.mtime || 0, lastScheduledByIdea.get(idea.id) ?? 0);
		const daysSinceTouched =
			lastActivityMs > 0 ? Math.max(0, (nowUtcMs - lastActivityMs) / dayMs) : 30;
		const neglectedScore = Math.min(45, Math.round(daysSinceTouched * 2));
		const priorityScore = PRIORITY_SCORE[idea.priority];
		const fitBonus = fitsDuration ? 18 : 0;

		let score = priorityScore + neglectedScore + fitBonus;
		let reason = "Eligible idea";

		if (filterMode === "neglected") {
			score = neglectedScore * 3 + priorityScore;
			reason =
				daysSinceTouched >= 1
					? `Untouched for ${Math.round(daysSinceTouched)}d`
					: "Recently updated";
		} else if (filterMode === "priority") {
			score = priorityScore * 3 + fitBonus;
			reason = idea.priority ? `${idea.priority} priority` : "No priority set";
		} else if (filterMode === "fits") {
			score = 100 - Math.abs(occurrence.durationMinutes - (estimateMinutes ?? 0)) + priorityScore;
			reason = `Fits ${occurrence.durationMinutes}m (${idea.estimate ?? ""})`;
		} else {
			if (fitsDuration) {
				reason = `Fits block (${idea.estimate})`;
			} else if (daysSinceTouched >= 7) {
				reason = `Neglected (${Math.round(daysSinceTouched)}d)`;
			} else if (idea.priority === "high") {
				reason = "High priority";
			} else if (project) {
				reason = project.title;
			}
		}

		candidates.push({
			idea,
			project,
			estimateMinutes,
			fitsDuration,
			lastActivityMs,
			score,
			reason,
		});
	}

	candidates.sort((a, b) => {
		if (b.score !== a.score) return b.score - a.score;
		if (filterMode === "neglected" && a.lastActivityMs !== b.lastActivityMs) {
			return a.lastActivityMs - b.lastActivityMs;
		}
		return a.idea.title.localeCompare(b.idea.title);
	});

	return candidates;
}
