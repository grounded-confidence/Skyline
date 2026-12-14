import {
	getIsoWeekday,
	getZonedParts,
	normaliseHHMM,
	parseTimeToMinutes,
	resolveEffectiveTimezone,
} from "./timezone";
import {
	ProjectPrioritySchedule,
	ProjectScheduleAction,
	ProjectScheduleMode,
	ProjectScheduleWindow,
	SkylineSettings,
	UNASSIGNED_ROW_KEY,
	WEEKDAY_KEYS,
	WeekdayKey,
} from "./types";

const WEEKDAY_SET = new Set<string>(WEEKDAY_KEYS);

export function normaliseProjectScheduleWindow(
	raw: Partial<ProjectScheduleWindow>,
	fallbackId: string
): ProjectScheduleWindow | null {
	const startTime = normaliseHHMM(raw.startTime) ?? "09:00";
	const endTime = normaliseHHMM(raw.endTime) ?? "17:00";
	const action: ProjectScheduleAction = raw.action === "hide" ? "hide" : "show";
	const days = Array.isArray(raw.days)
		? Array.from(
				new Set(
					raw.days.filter(
						(d): d is WeekdayKey => typeof d === "string" && WEEKDAY_SET.has(d)
					)
				)
			)
		: [];
	const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : fallbackId;
	return { id, action, days, startTime, endTime };
}

export function normaliseProjectSchedules(
	raw: unknown
): Record<string, ProjectPrioritySchedule> {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
	const result: Record<string, ProjectPrioritySchedule> = {};
	for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
		if (!key.trim() || !value || typeof value !== "object" || Array.isArray(value)) continue;
		const obj = value as Partial<ProjectPrioritySchedule>;
		const mode: ProjectScheduleMode =
			obj.mode === "show" || obj.mode === "hide" ? obj.mode : "auto";
		const windows: ProjectScheduleWindow[] = [];
		if (Array.isArray(obj.windows)) {
			for (let i = 0; i < obj.windows.length; i++) {
				const w = normaliseProjectScheduleWindow(obj.windows[i] ?? {}, `win_${i + 1}`);
				if (w) windows.push(w);
			}
		}
		if (mode !== "auto" || windows.length > 0) {
			result[key] = { mode, windows };
		}
	}
	return result;
}

/**
 * Returns true if the given weekly time window is active at `(weekday, minutesOfDay)`.
 * Supports both same-day windows (e.g. `09:00` - `17:00`) and overnight windows
 * (e.g. `22:00` - `06:00`), as well as full-day windows when `start === end`.
 */
export function isScheduleWindowActive(
	window: ProjectScheduleWindow,
	weekday: WeekdayKey,
	minutesOfDay: number
): boolean {
	if (window.days.length > 0 && !window.days.includes(weekday)) {
		return false;
	}
	const startMins = parseTimeToMinutes(window.startTime);
	const endMins = parseTimeToMinutes(window.endTime);
	if (startMins === null || endMins === null) return false;
	if (startMins === endMins) return true;
	if (startMins < endMins) {
		return minutesOfDay >= startMins && minutesOfDay < endMins;
	}
	// Overnight window (e.g. 22:00 to 06:00)
	return minutesOfDay >= startMins || minutesOfDay < endMins;
}

export interface ProjectScheduleEvaluation {
	visible: boolean;
	reason: "manual-focus" | "always-show" | "always-hide" | "window-show" | "window-hide" | "outside-show-window" | "default";
}

/**
 * Evaluates whether a project (keyed by folderName or `UNASSIGNED_ROW_KEY`)
 * should be shown in the Priorities Notes section right now.
 */
export function evaluateProjectPriorityVisibility(
	projectKey: string,
	settings: SkylineSettings,
	nowUtcMs: number
): ProjectScheduleEvaluation {
	const focusList = settings.prioritiesFocusProjects ?? [];
	if (focusList.length > 0) {
		return {
			visible: focusList.includes(projectKey),
			reason: "manual-focus",
		};
	}

	const schedule = settings.prioritiesProjectSchedules?.[projectKey];
	if (!schedule) {
		return { visible: true, reason: "default" };
	}

	if (schedule.mode === "show") {
		return { visible: true, reason: "always-show" };
	}
	if (schedule.mode === "hide") {
		return { visible: false, reason: "always-hide" };
	}

	if (schedule.windows.length === 0) {
		return { visible: true, reason: "default" };
	}

	const tz = resolveEffectiveTimezone(settings.defaultTimezone);
	const zoned = getZonedParts(nowUtcMs, tz);
	const weekday = getIsoWeekday(zoned.dateIso);

	const hideWindows = schedule.windows.filter((w) => w.action === "hide");
	if (hideWindows.some((w) => isScheduleWindowActive(w, weekday, zoned.minutesOfDay))) {
		return { visible: false, reason: "window-hide" };
	}

	const showWindows = schedule.windows.filter((w) => w.action === "show");
	if (showWindows.length > 0) {
		const matched = showWindows.some((w) =>
			isScheduleWindowActive(w, weekday, zoned.minutesOfDay)
		);
		return {
			visible: matched,
			reason: matched ? "window-show" : "outside-show-window",
		};
	}

	return { visible: true, reason: "default" };
}

export function projectScheduleKey(folderName: string | null | undefined): string {
	return folderName && folderName.trim() ? folderName : UNASSIGNED_ROW_KEY;
}

export function formatScheduleSummary(schedule: ProjectPrioritySchedule | undefined): string {
	if (!schedule) return "Always shown";
	if (schedule.mode === "show") return "Always shown";
	if (schedule.mode === "hide") return "Hidden";
	if (schedule.windows.length === 0) return "Always shown";
	const parts = schedule.windows.map((w) => {
		const verb = w.action === "hide" ? "Hide" : "Show";
		const daysLabel =
			w.days.length === 0 || w.days.length === 7
				? "Every day"
				: w.days.length === 5 &&
					  (["mon", "tue", "wed", "thu", "fri"] as WeekdayKey[]).every((d) =>
							w.days.includes(d)
					  )
					? "Mon-Fri"
					: w.days.length === 2 && w.days.includes("sat") && w.days.includes("sun")
						? "Sat-Sun"
						: w.days.map((d) => d.charAt(0).toUpperCase() + d.slice(1)).join(", ");
		return `${verb} ${daysLabel} ${w.startTime}-${w.endTime}`;
	});
	return parts.join("; ");
}
