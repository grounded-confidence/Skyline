import { WeekdayKey } from "./types";

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const HHMM_PATTERN = /^(\d{1,2}):(\d{2})$/;

const WEEKDAY_FROM_INDEX: readonly WeekdayKey[] = [
	"sun",
	"mon",
	"tue",
	"wed",
	"thu",
	"fri",
	"sat",
];

export interface ZonedDateParts {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	second: number;
	dateIso: string;
	minutesOfDay: number;
	weekday: WeekdayKey;
}

/** Curated common IANA timezones for quick selection in Settings and TimeBox modals. */
export const COMMON_TIMEZONES: readonly string[] = [
	"UTC",
	"America/New_York",
	"America/Chicago",
	"America/Denver",
	"America/Los_Angeles",
	"America/Toronto",
	"America/Vancouver",
	"America/Sao_Paulo",
	"Europe/London",
	"Europe/Dublin",
	"Europe/Paris",
	"Europe/Berlin",
	"Europe/Amsterdam",
	"Europe/Madrid",
	"Europe/Rome",
	"Europe/Zurich",
	"Europe/Stockholm",
	"Europe/Athens",
	"Africa/Johannesburg",
	"Asia/Dubai",
	"Asia/Kolkata",
	"Asia/Bangkok",
	"Asia/Singapore",
	"Asia/Hong_Kong",
	"Asia/Shanghai",
	"Asia/Tokyo",
	"Asia/Seoul",
	"Australia/Perth",
	"Australia/Brisbane",
	"Australia/Sydney",
	"Australia/Melbourne",
	"Pacific/Auckland",
];

/** Returns the runtime's local IANA timezone, falling back to UTC if unavailable. */
export function getSystemTimezone(): string {
	try {
		const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
		if (tz && isValidTimezone(tz)) return tz;
	} catch {
		// Fall through to UTC.
	}
	return "UTC";
}

/** Checks whether a string is a valid IANA timezone supported by `Intl.DateTimeFormat`. */
export function isValidTimezone(tz: string): boolean {
	if (!tz || typeof tz !== "string") return false;
	try {
		new Intl.DateTimeFormat("en-GB", { timeZone: tz.trim() }).format(0);
		return true;
	} catch {
		return false;
	}
}

/** Resolves the effective IANA timezone from a configured value, falling back to system timezone. */
export function resolveEffectiveTimezone(configured: string | null | undefined): string {
	const cleaned = typeof configured === "string" ? configured.trim() : "";
	if (cleaned && isValidTimezone(cleaned)) return cleaned;
	return getSystemTimezone();
}

/** Returns all available IANA timezones (using `Intl.supportedValuesOf` when supported). */
export function getAvailableTimezones(extra?: string[]): string[] {
	const intlAny = Intl as unknown as {
		supportedValuesOf?: (key: string) => string[];
	};
	const set = new Set<string>();
	set.add(getSystemTimezone());
	if (extra) {
		for (const tz of extra) {
			if (tz && isValidTimezone(tz)) set.add(tz.trim());
		}
	}
	if (typeof intlAny.supportedValuesOf === "function") {
		try {
			for (const tz of intlAny.supportedValuesOf("timeZone")) {
				set.add(tz);
			}
			return Array.from(set);
		} catch {
			// Fall back to curated list below.
		}
	}
	for (const tz of COMMON_TIMEZONES) {
		set.add(tz);
	}
	return Array.from(set);
}

/** Parses `HH:mm` into total minutes from midnight (`0..1439`), or `1440` for `24:00`. */
export function parseTimeToMinutes(value: string): number | null {
	const match = HHMM_PATTERN.exec(value.trim());
	if (!match) return null;
	const hours = Number.parseInt(match[1]!, 10);
	const minutes = Number.parseInt(match[2]!, 10);
	if (hours === 24 && minutes === 0) return 1440;
	if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
	return hours * 60 + minutes;
}

/** Formats minutes from midnight (`0..1440`) as `HH:mm`. */
export function formatMinutesToHHMM(totalMinutes: number): string {
	const clamped = Math.max(0, Math.min(1440, Math.round(totalMinutes)));
	if (clamped === 1440) return "24:00";
	const hours = Math.floor(clamped / 60);
	const minutes = clamped % 60;
	return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Normalises a `HH:mm` time string, returning null when invalid. */
export function normaliseHHMM(raw: unknown): string | null {
	if (typeof raw !== "string") return null;
	const mins = parseTimeToMinutes(raw);
	if (mins === null) return null;
	return formatMinutesToHHMM(mins);
}

/** Adds whole days to a `YYYY-MM-DD` ISO date string using UTC calendar maths. */
export function shiftIsoDate(dateIso: string, deltaDays: number): string {
	const match = ISO_DATE_PATTERN.exec(dateIso);
	if (!match) return dateIso;
	const ms = Date.UTC(
		Number.parseInt(match[1]!, 10),
		Number.parseInt(match[2]!, 10) - 1,
		Number.parseInt(match[3]!, 10) + deltaDays
	);
	const date = new Date(ms);
	const y = String(date.getUTCFullYear()).padStart(4, "0");
	const m = String(date.getUTCMonth() + 1).padStart(2, "0");
	const d = String(date.getUTCDate()).padStart(2, "0");
	return `${y}-${m}-${d}`;
}

/** Returns the weekday key (`mon`..`sun`) for an ISO date string (`YYYY-MM-DD`). */
export function getIsoWeekday(dateIso: string): WeekdayKey {
	const match = ISO_DATE_PATTERN.exec(dateIso);
	if (!match) return "mon";
	const ms = Date.UTC(
		Number.parseInt(match[1]!, 10),
		Number.parseInt(match[2]!, 10) - 1,
		Number.parseInt(match[3]!, 10)
	);
	const idx = new Date(ms).getUTCDay();
	return WEEKDAY_FROM_INDEX[idx] ?? "mon";
}

/** Returns the Monday ISO date for the week containing `dateIso`. */
export function getWeekStartIso(dateIso: string): string {
	const match = ISO_DATE_PATTERN.exec(dateIso);
	if (!match) return dateIso;
	const ms = Date.UTC(
		Number.parseInt(match[1]!, 10),
		Number.parseInt(match[2]!, 10) - 1,
		Number.parseInt(match[3]!, 10)
	);
	const utcDay = new Date(ms).getUTCDay(); // 0=Sun .. 6=Sat
	const offsetFromMonday = (utcDay + 6) % 7;
	return shiftIsoDate(dateIso, -offsetFromMonday);
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timezone: string): Intl.DateTimeFormat {
	let fmt = formatterCache.get(timezone);
	if (!fmt) {
		fmt = new Intl.DateTimeFormat("en-GB", {
			timeZone: timezone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
			hourCycle: "h23",
		});
		formatterCache.set(timezone, fmt);
	}
	return fmt;
}

/** Extracts wall-clock date and time parts for a UTC epoch millisecond timestamp in `timezone`. */
export function getZonedParts(utcMs: number, timezone: string): ZonedDateParts {
	const tz = resolveEffectiveTimezone(timezone);
	const parts = getPartsFormatter(tz).formatToParts(new Date(utcMs));
	let year = 1970;
	let month = 1;
	let day = 1;
	let hour = 0;
	let minute = 0;
	let second = 0;

	for (const part of parts) {
		if (part.type === "year") year = Number.parseInt(part.value, 10);
		else if (part.type === "month") month = Number.parseInt(part.value, 10);
		else if (part.type === "day") day = Number.parseInt(part.value, 10);
		else if (part.type === "hour") hour = Number.parseInt(part.value, 10) % 24;
		else if (part.type === "minute") minute = Number.parseInt(part.value, 10);
		else if (part.type === "second") second = Number.parseInt(part.value, 10);
	}

	const dateIso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
	return {
		year,
		month,
		day,
		hour,
		minute,
		second,
		dateIso,
		minutesOfDay: hour * 60 + minute,
		weekday: getIsoWeekday(dateIso),
	};
}

/**
 * Converts a wall-clock date (`YYYY-MM-DD`) and `minutesOfDay` (`0..1440`)
 * in an IANA `timezone` to exact UTC epoch milliseconds, accounting for DST shifts.
 */
export function zonedWallTimeToUtcMs(
	dateIso: string,
	minutesOfDay: number,
	timezone: string
): number {
	const match = ISO_DATE_PATTERN.exec(dateIso);
	if (!match) return Date.now();

	const tz = resolveEffectiveTimezone(timezone);
	let targetDateIso = dateIso;
	let clampedMinutes = minutesOfDay;
	if (clampedMinutes >= 1440) {
		const extraDays = Math.floor(clampedMinutes / 1440);
		targetDateIso = shiftIsoDate(dateIso, extraDays);
		clampedMinutes = clampedMinutes % 1440;
	}

	const targetMatch = ISO_DATE_PATTERN.exec(targetDateIso)!;
	const year = Number.parseInt(targetMatch[1]!, 10);
	const month = Number.parseInt(targetMatch[2]!, 10);
	const day = Number.parseInt(targetMatch[3]!, 10);
	const hour = Math.floor(clampedMinutes / 60);
	const minute = clampedMinutes % 60;

	const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

	// Two-pass fixed-point offset resolution handles DST transitions accurately.
	let candidateUtc = desiredAsUtc;
	for (let pass = 0; pass < 3; pass++) {
		const zoned = getZonedParts(candidateUtc, tz);
		const zonedAsUtc = Date.UTC(
			zoned.year,
			zoned.month - 1,
			zoned.day,
			zoned.hour,
			zoned.minute,
			zoned.second,
			0
		);
		const diff = desiredAsUtc - zonedAsUtc;
		if (diff === 0) break;
		candidateUtc += diff;
	}
	return candidateUtc;
}

/** Formats a short timezone abbreviation (such as EST, GMT, BST, UTC+5:30) for a given instant. */
export function formatShortTimezoneLabel(timezone: string, utcMs: number): string {
	const tz = resolveEffectiveTimezone(timezone);
	try {
		const parts = new Intl.DateTimeFormat("en-GB", {
			timeZone: tz,
			timeZoneName: "short",
		}).formatToParts(new Date(utcMs));
		const name = parts.find((p) => p.type === "timeZoneName")?.value;
		if (name && name.trim().length > 0) return name.trim();
	} catch {
		// Fall back to city segment.
	}
	const slash = tz.lastIndexOf("/");
	return slash >= 0 ? tz.slice(slash + 1).replace(/_/g, " ") : tz;
}

/** Returns today's ISO date (`YYYY-MM-DD`) in the specified timezone. */
export function todayIsoInTimezone(timezone: string, nowUtcMs = Date.now()): string {
	return getZonedParts(nowUtcMs, timezone).dateIso;
}
