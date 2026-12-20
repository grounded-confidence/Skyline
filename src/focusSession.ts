import {
	FocusTargetType,
	ResolvedTask,
	SkylineFocusSession,
	SkylineTimebox,
	TimeboxOccurrence,
} from "./types";

export const FOCUS_EXTENSION_MS = 15 * 60_000;

export function getFocusTargetType(session: SkylineFocusSession): FocusTargetType {
	return session.focusType ?? "task";
}

export function getFocusTargetId(session: SkylineFocusSession): string {
	return session.targetId?.trim() || session.taskId;
}

export function createFocusSession(
	targetId: string,
	nowUtcMs: number,
	occurrence?: TimeboxOccurrence,
	focusType: FocusTargetType = "task"
): SkylineFocusSession {
	return {
		focusType,
		targetId,
		taskId: targetId,
		timeboxId: occurrence?.timebox.id ?? null,
		occurrenceDateIso: occurrence?.sourceDateIso ?? null,
		startedAtMs: nowUtcMs,
		endAtMs:
			occurrence && occurrence.startUtcMs <= nowUtcMs && nowUtcMs < occurrence.endUtcMs
				? occurrence.endUtcMs
				: null,
		paused: false,
		pausedRemainingMs: null,
		elapsedMs: 0,
		resumedAtMs: nowUtcMs,
	};
}

function optionalFiniteNumber(value: unknown): number | null {
	return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function normaliseFocusSession(value: unknown): SkylineFocusSession | null {
	if (!value || typeof value !== "object") return null;
	const raw = value as Record<string, unknown>;
	const rawFocusType = raw["focusType"];
	const focusType: FocusTargetType =
		rawFocusType === "note" || rawFocusType === "project" ? rawFocusType : "task";
	const taskId = typeof raw["taskId"] === "string" ? raw["taskId"].trim() : "";
	const targetId = typeof raw["targetId"] === "string" ? raw["targetId"].trim() : "";
	const resolvedId =
		focusType === "task"
			? taskId
			: targetId;
	if (!resolvedId) return null;
	const startedAtMs = optionalFiniteNumber(raw["startedAtMs"]);
	if (startedAtMs === null) return null;

	const endAtMs = raw["endAtMs"] === null ? null : optionalFiniteNumber(raw["endAtMs"]);
	if (raw["endAtMs"] !== null && raw["endAtMs"] !== undefined && endAtMs === null) return null;
	const pausedRemainingMs =
		raw["pausedRemainingMs"] === null
			? null
			: optionalFiniteNumber(raw["pausedRemainingMs"]);
	if (
		raw["pausedRemainingMs"] !== null &&
		raw["pausedRemainingMs"] !== undefined &&
		pausedRemainingMs === null
	) {
		return null;
	}

	const elapsedMs =
		raw["elapsedMs"] === undefined ? undefined : optionalFiniteNumber(raw["elapsedMs"]);
	const resumedAtMs =
		raw["resumedAtMs"] === undefined ? undefined : optionalFiniteNumber(raw["resumedAtMs"]);

	return {
		focusType,
		targetId: resolvedId,
		taskId: taskId || resolvedId,
		timeboxId: typeof raw["timeboxId"] === "string" ? raw["timeboxId"] : null,
		occurrenceDateIso:
			typeof raw["occurrenceDateIso"] === "string" ? raw["occurrenceDateIso"] : null,
		startedAtMs,
		endAtMs,
		paused: raw["paused"] === true,
		pausedRemainingMs,
		...(elapsedMs !== null && elapsedMs !== undefined ? { elapsedMs } : {}),
		...(resumedAtMs !== null && resumedAtMs !== undefined ? { resumedAtMs } : {}),
	};
}

export function getFocusElapsedMs(session: SkylineFocusSession, nowUtcMs: number): number {
	const accumulated = session.elapsedMs ?? 0;
	if (session.paused) return accumulated;
	const segmentStart = session.resumedAtMs ?? session.startedAtMs;
	return accumulated + Math.max(0, nowUtcMs - segmentStart);
}

export function formatFocusDuration(durationMs: number): string {
	const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	if (hours > 0) {
		return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
	}
	return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatFocusElapsed(session: SkylineFocusSession, nowUtcMs: number): string {
	return formatFocusDuration(getFocusElapsedMs(session, nowUtcMs));
}

export function getFocusRemainingMs(
	session: SkylineFocusSession,
	nowUtcMs: number
): number | null {
	if (session.paused) return session.pausedRemainingMs;
	if (session.endAtMs === null) return null;
	return Math.max(0, session.endAtMs - nowUtcMs);
}

function formatRemainingMs(remainingMs: number): string {
	if (remainingMs <= 0) return "Time is up";
	const totalSeconds = Math.ceil(remainingMs / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	if (hours > 0) {
		return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
	}
	return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatFocusTimer(session: SkylineFocusSession, nowUtcMs: number): string {
	const remainingMs = getFocusRemainingMs(session, nowUtcMs);
	if (session.paused) {
		return remainingMs === null
			? `Paused · ${formatFocusElapsed(session, nowUtcMs)}`
			: `Paused · ${formatRemainingMs(remainingMs)}`;
	}
	return remainingMs === null
		? formatFocusElapsed(session, nowUtcMs)
		: formatRemainingMs(remainingMs);
}

export function toggleFocusPause(
	session: SkylineFocusSession,
	nowUtcMs: number
): SkylineFocusSession {
	if (session.paused) {
		return {
			...session,
			endAtMs:
				session.pausedRemainingMs === null ? null : nowUtcMs + session.pausedRemainingMs,
			paused: false,
			pausedRemainingMs: null,
			resumedAtMs: nowUtcMs,
		};
	}
	return {
		...session,
		paused: true,
		pausedRemainingMs: getFocusRemainingMs(session, nowUtcMs),
		elapsedMs: getFocusElapsedMs(session, nowUtcMs),
	};
}

export function extendFocusSession(
	session: SkylineFocusSession,
	nowUtcMs: number,
	extensionMs = FOCUS_EXTENSION_MS
): SkylineFocusSession {
	const remainingMs = getFocusRemainingMs(session, nowUtcMs) ?? 0;
	return {
		...session,
		endAtMs: nowUtcMs + remainingMs + extensionMs,
		paused: false,
		pausedRemainingMs: null,
		resumedAtMs: session.paused ? nowUtcMs : session.resumedAtMs ?? session.startedAtMs,
	};
}

/** Returns the first unchecked Markdown checklist item, without rendering its markup. */
export function getNextChecklistItem(markdown: string): string | null {
	let fence: "```" | "~~~" | null = null;
	for (const sourceLine of markdown.replace(/\r\n/g, "\n").split("\n")) {
		const fenceMatch = /^\s*(```|~~~)/.exec(sourceLine);
		if (fenceMatch) {
			const marker = fenceMatch[1] as "```" | "~~~";
			if (fence === null) fence = marker;
			else if (fence === marker) fence = null;
			continue;
		}
		if (fence) continue;
		const line = sourceLine.replace(/^\s*(?:>\s*)+/, "");
		const match = /^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+(.+?)\s*$/.exec(line);
		if (!match?.[1]) continue;
		const cleaned = match[1]
			.replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, "$2")
			.replace(
				/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
				(_all, target: string, alias?: string) => alias ?? target
			)
			.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
			.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
			.replace(/(\*\*|__|~~|`)/g, "")
			.trim();
		if (cleaned) return cleaned;
	}
	return null;
}

export interface WorkInProgressSummary {
	inProgress: ResolvedTask[];
	next: ResolvedTask[];
	nextLimit: number;
	hasTooManyInProgress: boolean;
	hasTooManyNext: boolean;
}

export function getWorkInProgressSummary(
	tasks: ResolvedTask[],
	nextLimit: number
): WorkInProgressSummary {
	const inProgress = tasks.filter((resolved) => resolved.task.status === "in-progress");
	const next = tasks.filter(
		(resolved) => resolved.task.status !== "done" && resolved.task.bucket === "next"
	);
	return {
		inProgress,
		next,
		nextLimit,
		hasTooManyInProgress: inProgress.length > 1,
		hasTooManyNext: nextLimit > 0 && next.length > nextLimit,
	};
}

export function resolveTimeboxTask(
	timebox: SkylineTimebox,
	tasks: ResolvedTask[]
): ResolvedTask | null {
	if (timebox.mode !== "idea" || !timebox.taskId) return null;
	const resolved = tasks.find((candidate) => candidate.task.id === timebox.taskId) ?? null;
	if (!resolved || resolved.task.status === "done") return null;
	if (timebox.ideaId && resolved.task.ideaId !== timebox.ideaId) return null;
	return resolved;
}
