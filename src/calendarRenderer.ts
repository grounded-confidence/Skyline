import { setIcon } from "obsidian";
import {
	CalendarTaskEntry,
	getMonthCalendarDates,
	getMonthStartIso,
	getRollingMonthCalendarDates,
	getWeekCalendarDates,
	getYearMonthStarts,
	getYearOverviewDates,
	groupTasksForCalendar,
	shiftCalendarAnchor,
	shiftIsoMonth,
} from "./calendarRanges";
import { applySkylineColourStyle, skylineColourClass } from "./colours";
import { buildMonthWeekLayout, MonthWeekSpan } from "./monthLayout";
import { buildCalendarSegments } from "./timeboxEngine";
import {
	formatMinutesToHHMM,
	formatShortTimezoneLabel,
	getZonedParts,
	resolveEffectiveTimezone,
	shiftIsoDate,
	todayIsoInTimezone,
} from "./timezone";
import {
	CalendarAnchorMode,
	CalendarSegment,
	CalendarSubView,
	ResolvedTask,
	SkylineIdea,
	SkylineProject,
	SkylineSettings,
	SkylineTask,
	SkylineTimebox,
	SkylineWorkspaceModel,
	TaskStatus,
	TimeboxOccurrence,
	UNASSIGNED_LABEL,
	UNASSIGNED_ROW_KEY,
} from "./types";

export const CALENDAR_HOUR_HEIGHT_PX = 52;

const SHORT_MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

const LONG_MONTHS = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONDAY_FIRST_WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SUB_VIEW_LABELS: Record<CalendarSubView, string> = {
	day: "Day",
	week: "Week",
	month: "Month",
	year: "Year",
};

export interface CalendarRenderCallbacks {
	onChangeSubView: (subView: CalendarSubView) => void;
	onNavigateAnchorDate: (nextDateIso: string) => void;
	onSelectAnchorMode: (mode: CalendarAnchorMode, nextDateIso: string) => void;
	onOpenDay: (dateIso: string) => void;
	onOpenMonth: (dateIso: string) => void;
	onOpenCreateModal: (prefill: {
		date: string;
		startTime: string;
		endTime: string;
	}) => void;
	onOpenEditModal: (timebox: SkylineTimebox, occurrenceDateIso: string) => void;
	onOpenPlayPicker: (occurrence: TimeboxOccurrence) => void;
	onStartTimeboxFocus: (occurrence: TimeboxOccurrence) => void;
	onOpenIdeaNote: (ideaPath: string) => void;
	onOpenLinkedNote: (notePath: string, sourcePath?: string) => void;
	onOpenTaskModal: (task: SkylineTask) => void;
	onToggleTaskStatus: (task: SkylineTask, nextStatus: TaskStatus) => void;
}

function parseIsoParts(dateIso: string): { year: number; month: number; day: number; dow: number } {
	const [y, m, d] = dateIso.split("-").map((v) => Number.parseInt(v, 10));
	const dt = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
	return {
		year: dt.getUTCFullYear(),
		month: dt.getUTCMonth(),
		day: dt.getUTCDate(),
		dow: dt.getUTCDay(),
	};
}

function formatDayHeaderLabel(dateIso: string): { weekday: string; dayNum: string; month: string } {
	const p = parseIsoParts(dateIso);
	return {
		weekday: SHORT_WEEKDAYS[p.dow] ?? "",
		dayNum: String(p.day),
		month: SHORT_MONTHS[p.month] ?? "",
	};
}

function formatRangeHeading(dates: string[]): string {
	if (dates.length === 0) return "";
	if (dates.length === 1) {
		const p = parseIsoParts(dates[0]!);
		return `${SHORT_WEEKDAYS[p.dow]}, ${p.day} ${SHORT_MONTHS[p.month]} ${p.year}`;
	}
	const first = parseIsoParts(dates[0]!);
	const last = parseIsoParts(dates[dates.length - 1]!);
	if (first.month === last.month && first.year === last.year) {
		return `${first.day} - ${last.day} ${SHORT_MONTHS[first.month]} ${first.year}`;
	}
	if (first.year === last.year) {
		return `${first.day} ${SHORT_MONTHS[first.month]} - ${last.day} ${SHORT_MONTHS[last.month]} ${first.year}`;
	}
	return `${first.day} ${SHORT_MONTHS[first.month]} ${first.year} - ${last.day} ${SHORT_MONTHS[last.month]} ${last.year}`;
}

function formatRollingButtonLabel(
	subView: CalendarSubView,
	dateIso: string,
	todayIso: string
): string {
	if (subView === "day") {
		return dateIso === todayIso ? "Now" : formatRangeHeading([dateIso]);
	}
	if (subView === "week") {
		return formatRangeHeading(getWeekCalendarDates(dateIso, "rolling"));
	}
	if (subView === "month") {
		const endIso = shiftIsoDate(shiftIsoMonth(dateIso, 1), -1);
		return formatRangeHeading([dateIso, endIso]);
	}
	const months = getYearMonthStarts(dateIso, "rolling");
	const first = parseIsoParts(months[0]!);
	const last = parseIsoParts(months[months.length - 1]!);
	return `${SHORT_MONTHS[first.month]} ${first.year} - ${SHORT_MONTHS[last.month]} ${last.year}`;
}

function formatPeriodButtonLabel(subView: CalendarSubView, dateIso: string): string {
	if (subView === "day") {
		return formatRangeHeading([dateIso]);
	}
	if (subView === "week") {
		return formatRangeHeading(getWeekCalendarDates(dateIso, "period"));
	}
	const anchor = parseIsoParts(dateIso);
	if (subView === "month") {
		return `${LONG_MONTHS[anchor.month]} ${anchor.year}`;
	}
	return String(anchor.year);
}

function summariseProjectRules(
	timebox: SkylineTimebox,
	projectById: Map<string, SkylineProject>
): string {
	const labelFor = (key: string): string =>
		key === UNASSIGNED_ROW_KEY
			? UNASSIGNED_LABEL
			: projectById.get(key)?.title ?? key;

	if (timebox.includedProjects.length > 0) {
		const names = timebox.includedProjects.map(labelFor);
		return `Only: ${names.join(", ")}`;
	}
	if (timebox.excludedProjects.length > 0) {
		const names = timebox.excludedProjects.map(labelFor);
		return `Exclude: ${names.join(", ")}`;
	}
	return "Project hours";
}

/**
 * Renders Day/Week hourly grids and Month/Year schedule overviews
 * in the user's configured default timezone.
 */
export function renderCalendarView(params: {
	container: HTMLElement;
	workspace: SkylineWorkspaceModel;
	settings: SkylineSettings;
	subView: CalendarSubView;
	anchorDateIso: string;
	anchorMode: CalendarAnchorMode;
	nowUtcMs: number;
	callbacks: CalendarRenderCallbacks;
}): HTMLElement {
	const {
		container,
		workspace,
		settings,
		subView,
		anchorDateIso,
		anchorMode,
		nowUtcMs,
		callbacks,
	} = params;

	const viewTz = resolveEffectiveTimezone(settings.defaultTimezone);
	const todayIso = todayIsoInTimezone(viewTz, nowUtcMs);
	const nowParts = getZonedParts(nowUtcMs, viewTz);

	const visibleDates: string[] = [];
	if (subView === "day") {
		visibleDates.push(anchorDateIso);
	} else if (subView === "week") {
		visibleDates.push(...getWeekCalendarDates(anchorDateIso, anchorMode));
	}

	const surface = container.createDiv({ cls: "skyline-calendar-surface" });

	// Calendar sub-toolbar
	const headerBar = surface.createDiv({ cls: "skyline-cal-header" });
	const navGroup = headerBar.createDiv({ cls: "skyline-cal-nav" });

	const prevBtn = navGroup.createEl("button", {
		cls: "clickable-icon skyline-cal-nav-btn",
		attr: { "aria-label": `Previous ${SUB_VIEW_LABELS[subView].toLowerCase()}` },
	});
	setIcon(prevBtn, "chevron-left");
	prevBtn.addEventListener("click", () => {
		callbacks.onNavigateAnchorDate(shiftCalendarAnchor(subView, anchorDateIso, -1));
	});

	const rollingLabelDate = anchorMode === "rolling" ? anchorDateIso : todayIso;
	const isRollingActive = anchorMode === "rolling";
	const rollingTooltip =
		subView === "day"
			? "Show today starting from now"
			: subView === "week"
				? "Show week starting from today"
				: subView === "month"
					? "Show month starting from today"
					: "Show 12 months starting from this month";
	const todayBtn = navGroup.createEl("button", {
		text: formatRollingButtonLabel(subView, rollingLabelDate, todayIso),
		cls: `skyline-btn-subtle skyline-cal-today-btn ${isRollingActive ? "is-active" : ""}`,
		attr: {
			type: "button",
			title: rollingTooltip,
			"aria-pressed": String(isRollingActive),
		},
	});
	todayBtn.addEventListener("click", () => {
		callbacks.onSelectAnchorMode("rolling", todayIso);
	});

	const nextBtn = navGroup.createEl("button", {
		cls: "clickable-icon skyline-cal-nav-btn",
		attr: { "aria-label": `Next ${SUB_VIEW_LABELS[subView].toLowerCase()}` },
	});
	setIcon(nextBtn, "chevron-right");
	nextBtn.addEventListener("click", () => {
		callbacks.onNavigateAnchorDate(shiftCalendarAnchor(subView, anchorDateIso, 1));
	});

	const periodTooltip =
		subView === "day"
			? "Show full day from 00:00"
			: subView === "week"
				? "Show full week starting Monday"
				: subView === "month"
					? "Show full month starting the 1st"
					: "Show full year starting January";
	const periodBtn = navGroup.createEl("button", {
		text: formatPeriodButtonLabel(subView, anchorDateIso),
		cls: `skyline-btn-subtle skyline-cal-range-btn ${anchorMode === "period" ? "is-active" : ""}`,
		attr: {
			type: "button",
			title: periodTooltip,
			"aria-pressed": String(anchorMode === "period"),
		},
	});
	periodBtn.addEventListener("click", () => {
		callbacks.onSelectAnchorMode("period", anchorDateIso);
	});

	const rightControls = headerBar.createDiv({ cls: "skyline-cal-controls" });

	const tzLabel = formatShortTimezoneLabel(viewTz, nowUtcMs);
	rightControls.createSpan({
		text: `${viewTz} (${tzLabel})`,
		cls: "skyline-cal-tz-badge",
		attr: { title: "Default view timezone (configurable in Skyline settings)" },
	});

	const modeSeg = rightControls.createDiv({ cls: "skyline-segmented" });
	for (const view of ["day", "week", "month", "year"] as const) {
		const tab = modeSeg.createEl("button", {
			text: SUB_VIEW_LABELS[view],
			cls: `skyline-segment-btn ${subView === view ? "is-active" : ""}`,
			attr: { "aria-pressed": subView === view ? "true" : "false" },
		});
		tab.addEventListener("click", () => {
			if (subView !== view) callbacks.onChangeSubView(view);
		});
	}

	const ideaById = new Map<string, SkylineIdea>(workspace.allIdeas.map((idea) => [idea.id, idea]));
	const projectById = new Map<string, SkylineProject>(workspace.projects.map((project) => [project.id, project]));
	const taskById = new Map(workspace.allTasks.map((resolved) => [resolved.task.id, resolved]));

	if (subView === "month" || subView === "year") {
		const overviewDates =
			subView === "month"
				? anchorMode === "rolling"
					? getRollingMonthCalendarDates(anchorDateIso)
					: getMonthCalendarDates(anchorDateIso)
				: getYearOverviewDates(anchorDateIso, anchorMode);
		const segmentsByDay = buildCalendarSegments(workspace.timeboxes, overviewDates, viewTz);
		const tasksByDay = groupTasksForCalendar(workspace.tasks, overviewDates);
		return subView === "month"
			? renderMonthOverview({
					surface,
					anchorDateIso,
					anchorMode,
					todayIso,
					dates: overviewDates,
					segmentsByDay,
					tasksByDay,
					ideaById,
					taskById,
					callbacks,
				})
			: renderYearOverview({
					surface,
					anchorDateIso,
					anchorMode,
					todayIso,
					segmentsByDay,
					tasksByDay,
					callbacks,
				});
	}

	// Scrollable container holding sticky day headers, all-day Tasks row, and 24-hour grid
	// so every vertical column border stays pixel-aligned regardless of scrollbar width.
	const scrollEl = surface.createDiv({ cls: "skyline-cal-scroll" });
	const stickyHead = scrollEl.createDiv({ cls: "skyline-cal-sticky-head" });

	// Sticky Day column header row
	const daysHeader = stickyHead.createDiv({
		cls: `skyline-cal-days-header is-${subView}`,
	});
	daysHeader.createDiv({ cls: "skyline-cal-gutter-header" });
	for (const iso of visibleDates) {
		const info = formatDayHeaderLabel(iso);
		const isToday = iso === todayIso;
		const dayHead = daysHeader.createDiv({
			cls: `skyline-cal-day-head ${isToday ? "is-today" : ""}`,
		});
		dayHead.createSpan({ text: info.weekday, cls: "skyline-cal-day-weekday" });
		dayHead.createSpan({ text: info.dayNum, cls: "skyline-cal-day-num" });
	}

	// All-day strip for tasks starting or due on visible dates
	const tasksByDay = groupTasksForCalendar(workspace.tasks, visibleDates);
	if (tasksByDay.size > 0) {
		const tasksStrip = stickyHead.createDiv({
			cls: `skyline-cal-allday-row is-${subView}`,
		});
		tasksStrip.createDiv({ text: "Tasks", cls: "skyline-cal-allday-gutter" });
		for (const iso of visibleDates) {
			const isToday = iso === todayIso;
			const cell = tasksStrip.createDiv({
				cls: `skyline-cal-allday-cell ${isToday ? "is-today" : ""}`,
			});
			const dayTasks = tasksByDay.get(iso) ?? [];
			for (const entry of dayTasks) {
				renderCalendarTaskPill({
					parent: cell,
					entry,
					todayIso,
					callbacks,
					compact: false,
				});
			}
		}
	}

	// 24-hour grid
	const gridBody = scrollEl.createDiv({ cls: `skyline-cal-grid is-${subView}` });
	gridBody.style.height = `${24 * CALENDAR_HOUR_HEIGHT_PX}px`;

	// Time gutter
	const gutter = gridBody.createDiv({ cls: "skyline-cal-gutter" });
	for (let hour = 0; hour < 24; hour++) {
		const label = gutter.createDiv({ cls: "skyline-cal-hour-label" });
		label.style.height = `${CALENDAR_HOUR_HEIGHT_PX}px`;
		if (hour > 0) {
			label.setText(`${String(hour).padStart(2, "0")}:00`);
		}
	}

	// Build segments for visible dates
	const segmentsByDay = buildCalendarSegments(workspace.timeboxes, visibleDates, viewTz);

	for (const iso of visibleDates) {
		const isToday = iso === todayIso;
		const col = gridBody.createDiv({
			cls: `skyline-cal-day-col ${isToday ? "is-today" : ""}`,
		});

		// Interactive hour slots (click to create)
		for (let hour = 0; hour < 24; hour++) {
			const slot = col.createDiv({ cls: "skyline-cal-hour-slot" });
			slot.style.height = `${CALENDAR_HOUR_HEIGHT_PX}px`;
			slot.addEventListener("click", (evt) => {
				if (evt.target !== slot) return;
				const startMins = hour * 60;
				const endMins = Math.min(1440, startMins + 60);
				callbacks.onOpenCreateModal({
					date: iso,
					startTime: formatMinutesToHHMM(startMins),
					endTime: formatMinutesToHHMM(endMins),
				});
			});
		}

		// Current time indicator line
		if (isToday) {
			const nowLine = col.createDiv({ cls: "skyline-cal-now-line" });
			const topPx = (nowParts.minutesOfDay / 60) * CALENDAR_HOUR_HEIGHT_PX;
			nowLine.style.top = `${topPx}px`;
		}

		// Event segments
		const segments = segmentsByDay.get(iso) ?? [];
		for (const seg of segments) {
			renderCalendarSegment({
				parent: col,
				segment: seg,
				ideaById,
				projectById,
				taskById,
				callbacks,
			});
		}
	}

	return scrollEl;
}

function noteDisplayName(notePath: string): string {
	const cleaned = notePath.replace(/\.md$/i, "");
	const slashIdx = cleaned.lastIndexOf("/");
	return slashIdx >= 0 ? cleaned.slice(slashIdx + 1) : cleaned;
}

interface ResolvedTimeboxAttachment {
	kind: "idea" | "note";
	label: string;
	open: (callbacks: CalendarRenderCallbacks) => void;
}

function resolveTimeboxAttachments(
	timebox: SkylineTimebox,
	ideaById: Map<string, SkylineIdea>
): ResolvedTimeboxAttachment[] {
	const items: ResolvedTimeboxAttachment[] = [];
	if (timebox.ideaId) {
		const idea = ideaById.get(timebox.ideaId);
		if (idea) {
			items.push({
				kind: "idea",
				label: idea.title,
				open: (callbacks) => callbacks.onOpenIdeaNote(idea.path),
			});
		}
	}
	if (timebox.notePath) {
		const target = timebox.notePath;
		items.push({
			kind: "note",
			label: noteDisplayName(target),
			open: (callbacks) => callbacks.onOpenLinkedNote(target, timebox.path),
		});
	}
	return items;
}

function segmentDisplayTitle(
	segment: CalendarSegment,
	ideaById: Map<string, SkylineIdea>,
	taskById: Map<string, ResolvedTask>
): string {
	const timebox = segment.occurrence.timebox;
	if (timebox.mode === "idea" && timebox.taskId) {
		const selected = taskById.get(timebox.taskId);
		if (
			selected &&
			selected.task.status !== "done" &&
			selected.task.ideaId === timebox.ideaId
		) {
			return selected.task.title;
		}
	}
	if (timebox.mode === "idea" && timebox.ideaId) {
		return ideaById.get(timebox.ideaId)?.title ?? timebox.title;
	}
	return timebox.title;
}

function formatCompactSpanTimes(span: MonthWeekSpan): {
	startLabel: string | null;
	endLabel: string | null;
} {
	if (span.continuesFromPreviousWeek && span.continuesToNextWeek) {
		return { startLabel: "All day", endLabel: null };
	}
	if (span.continuesFromPreviousWeek) {
		const endText = `-> ${formatMinutesToHHMM(span.lastSegment.endMinutes)}`;
		return span.colSpan === 1
			? { startLabel: endText, endLabel: null }
			: { startLabel: null, endLabel: endText };
	}
	if (span.isMultiDay && !span.continuesToNextWeek) {
		if (span.firstSegment.startMinutes === 0 && span.lastSegment.endMinutes === 1440) {
			return { startLabel: "All day", endLabel: null };
		}
		return {
			startLabel: formatMinutesToHHMM(span.firstSegment.startMinutes),
			endLabel: `-> ${formatMinutesToHHMM(span.lastSegment.endMinutes)}`,
		};
	}
	return {
		startLabel: formatMinutesToHHMM(span.firstSegment.startMinutes),
		endLabel: null,
	};
}

function renderCompactCalendarSpan(params: {
	parent: HTMLElement;
	span: MonthWeekSpan;
	ideaById: Map<string, SkylineIdea>;
	taskById: Map<string, ResolvedTask>;
	callbacks: CalendarRenderCallbacks;
}): void {
	const { parent, span, ideaById, taskById, callbacks } = params;
	const timebox = span.occurrence.timebox;
	const title = segmentDisplayTitle(span.firstSegment, ideaById, taskById);
	const attachments = resolveTimeboxAttachments(timebox, ideaById);
	const primaryAttachment = attachments[0] ?? null;
	const { startLabel, endLabel } = formatCompactSpanTimes(span);
	const tooltipPrefix = [startLabel, endLabel].filter(Boolean).join(" ");
	const baseTooltip = tooltipPrefix ? `${tooltipPrefix} ${title}` : title;
	const tooltip =
		attachments.length > 0
			? `${baseTooltip} (Open: ${attachments.map((a) => a.label).join(", ")})`
			: baseTooltip;

	const eventEl = parent.createDiv({
		cls: `skyline-cal-compact-event is-mode-${timebox.mode} ${skylineColourClass(timebox.colour)} ${
			span.isMultiDay ? "is-multiday" : ""
		} ${span.continuesFromPreviousWeek ? "is-continues-prev" : ""} ${
			span.continuesToNextWeek ? "is-continues-next" : ""
		}`,
		attr: { title: tooltip, role: "button", tabindex: "0" },
	});
	applySkylineColourStyle(eventEl, timebox.colour);
	eventEl.style.gridColumn = `${span.startCol + 1} / span ${span.colSpan}`;
	eventEl.style.gridRow = String(span.lane + 2);

	if (startLabel) {
		eventEl.createSpan({ text: startLabel, cls: "skyline-cal-compact-event-time" });
	}
	eventEl.createSpan({ text: title, cls: "skyline-cal-compact-event-title" });
	if (timebox.mode === "idea") {
		const focusBtn = eventEl.createEl("button", {
			cls: "skyline-cal-compact-event-link",
			attr: {
				type: "button",
				title: "Start single-action Focus",
				"aria-label": `Start Focus for ${title}`,
			},
		});
		setIcon(focusBtn, "play");
		focusBtn.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			callbacks.onStartTimeboxFocus(span.occurrence);
		});
	}
	for (const att of attachments) {
		const showLabel = span.colSpan >= 2 && att.label !== title;
		const linkBtn = eventEl.createEl("button", {
			cls: `skyline-cal-compact-event-link ${showLabel ? "has-label" : ""}`,
			attr: {
				type: "button",
				title: `Open ${att.label}`,
				"aria-label": `Open ${att.label}`,
			},
		});
		const iconSpan = linkBtn.createSpan({ cls: "skyline-cal-compact-event-link-icon" });
		setIcon(iconSpan, "external-link");
		if (showLabel) {
			linkBtn.createSpan({ text: att.label, cls: "skyline-cal-compact-event-link-label" });
		}
		linkBtn.addEventListener("click", (event) => {
			event.preventDefault();
			event.stopPropagation();
			att.open(callbacks);
		});
	}
	if (endLabel) {
		eventEl.createSpan({ text: endLabel, cls: "skyline-cal-compact-event-time is-end" });
	}
	eventEl.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		if ((event.ctrlKey || event.metaKey) && primaryAttachment) {
			primaryAttachment.open(callbacks);
			return;
		}
		callbacks.onOpenEditModal(timebox, span.occurrence.sourceDateIso);
	});
	eventEl.addEventListener("keydown", (event) => {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			event.stopPropagation();
			callbacks.onOpenEditModal(timebox, span.occurrence.sourceDateIso);
		}
	});
}

const MAX_MONTH_VISIBLE_TASKS = 3;

function renderCalendarTaskPill(params: {
	parent: HTMLElement;
	entry: CalendarTaskEntry;
	todayIso: string;
	callbacks: CalendarRenderCallbacks;
	compact: boolean;
}): void {
	const { parent, entry, todayIso, callbacks, compact } = params;
	const { resolved, kind } = entry;
	const { task, project, idea } = resolved;
	const isDone = task.status === "done";
	const isDue = kind === "due";
	const isOverdue = !isDone && isDue && Boolean(task.due) && task.due! < todayIso;

	const tooltipParts = [`Task: ${task.title}`];
	if (task.start) tooltipParts.push(`Start: ${task.start}`);
	if (task.due) tooltipParts.push(`Due: ${task.due}`);
	if (isDone) tooltipParts.push("Done");
	else if (isOverdue) tooltipParts.push("Overdue");
	if (task.priority) tooltipParts.push(`Priority: ${task.priority}`);
	if (project) tooltipParts.push(`Project: ${project.title}`);
	else if (idea) tooltipParts.push(`Note: ${idea.title}`);

	const colourClass = isDue ? "" : skylineColourClass(task.colour);
	const pill = parent.createDiv({
		cls: `skyline-cal-task-pill ${compact ? "is-compact" : ""} ${
			isDone ? "is-done" : ""
		} ${isDue ? "is-due-date" : "is-start-date"} ${
			isOverdue ? "is-overdue" : ""
		} ${colourClass}`,
		attr: {
			title: tooltipParts.join(" | "),
			role: "button",
			tabindex: "0",
		},
	});
	if (!isDue) {
		applySkylineColourStyle(pill, task.colour);
	}

	const checkBtn = pill.createEl("button", {
		cls: `skyline-cal-task-check ${isDone ? "is-done" : ""}`,
		attr: {
			type: "button",
			"aria-label": isDone ? `Mark "${task.title}" to do` : `Mark "${task.title}" done`,
			title: isDone ? "Mark to do" : "Mark done",
		},
	});
	setIcon(checkBtn, isDone ? "check-circle-2" : "circle");
	checkBtn.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		callbacks.onToggleTaskStatus(task, isDone ? "todo" : "done");
	});

	pill.createSpan({ text: task.title, cls: "skyline-cal-task-title" });

	pill.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		callbacks.onOpenTaskModal(task);
	});
	pill.addEventListener("keydown", (event) => {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			event.stopPropagation();
			callbacks.onOpenTaskModal(task);
		}
	});
}

function renderMonthOverview(params: {
	surface: HTMLElement;
	anchorDateIso: string;
	anchorMode: CalendarAnchorMode;
	todayIso: string;
	dates: string[];
	segmentsByDay: Map<string, CalendarSegment[]>;
	tasksByDay: Map<string, CalendarTaskEntry[]>;
	ideaById: Map<string, SkylineIdea>;
	taskById: Map<string, ResolvedTask>;
	callbacks: CalendarRenderCallbacks;
}): HTMLElement {
	const {
		surface,
		anchorDateIso,
		anchorMode,
		todayIso,
		dates,
		segmentsByDay,
		tasksByDay,
		ideaById,
		taskById,
		callbacks,
	} = params;
	const scrollEl = surface.createDiv({
		cls: "skyline-cal-scroll skyline-cal-overview-scroll is-month-overview",
	});
	const weekdaysEl = scrollEl.createDiv({ cls: "skyline-cal-month-weekdays" });
	const headerWeekdays =
		anchorMode === "rolling" && dates.length >= 7
			? dates.slice(0, 7).map((iso) => SHORT_WEEKDAYS[parseIsoParts(iso).dow] ?? "")
			: MONDAY_FIRST_WEEKDAYS;
	for (const weekday of headerWeekdays) {
		weekdaysEl.createDiv({ text: weekday, cls: "skyline-cal-month-weekday" });
	}

	const monthStart = getMonthStartIso(anchorDateIso);
	const rollingEndExclusive = shiftIsoMonth(anchorDateIso, 1);
	const grid = scrollEl.createDiv({ cls: "skyline-cal-month-grid" });

	for (let weekOffset = 0; weekOffset < dates.length; weekOffset += 7) {
		const weekDates = dates.slice(weekOffset, weekOffset + 7);
		const weekEl = grid.createDiv({ cls: "skyline-cal-month-week" });
		const bgEl = weekEl.createDiv({ cls: "skyline-cal-month-week-bg" });
		const contentEl = weekEl.createDiv({ cls: "skyline-cal-month-week-content" });

		for (let col = 0; col < weekDates.length; col++) {
			const dateIso = weekDates[col]!;
			const day = parseIsoParts(dateIso);
			const isOutside =
				anchorMode === "rolling"
					? dateIso >= rollingEndExclusive
					: getMonthStartIso(dateIso) !== monthStart;
			const isToday = dateIso === todayIso;

			const dayEl = bgEl.createDiv({
				cls: `skyline-cal-month-day ${isOutside ? "is-outside" : ""} ${
					isToday ? "is-today" : ""
				}`,
			});
			dayEl.addEventListener("click", () => callbacks.onOpenDay(dateIso));

			const dayHeader = contentEl.createDiv({
				cls: `skyline-cal-month-day-header ${isOutside ? "is-outside" : ""} ${
					isToday ? "is-today" : ""
				}`,
			});
			dayHeader.style.gridColumn = String(col + 1);

			const showMonthTag = anchorMode === "rolling" && (day.day === 1 || (weekOffset === 0 && col === 0));
			const dayText = showMonthTag
				? `${SHORT_MONTHS[day.month]} ${day.day}`
				: String(day.day);
			const dayNumber = dayHeader.createEl("button", {
				text: dayText,
				cls: `skyline-cal-month-day-number ${showMonthTag ? "has-month-tag" : ""}`,
				attr: { "aria-label": `Open ${dateIso} in Day view` },
			});
			dayNumber.addEventListener("click", (event) => {
				event.stopPropagation();
				callbacks.onOpenDay(dateIso);
			});
		}

		const layout = buildMonthWeekLayout(weekDates, segmentsByDay);
		for (const span of layout.visibleSpans) {
			renderCompactCalendarSpan({ parent: contentEl, span, ideaById, taskById, callbacks });
		}

		const tasksRow = layout.usedLaneCount + 2;
		let weekHasTasks = false;
		const hiddenTasksByDay = new Array<number>(weekDates.length).fill(0);
		for (let col = 0; col < weekDates.length; col++) {
			const dateIso = weekDates[col]!;
			const dayTasks = tasksByDay.get(dateIso) ?? [];
			if (dayTasks.length === 0) continue;
			weekHasTasks = true;
			const visibleTasks = dayTasks.slice(0, MAX_MONTH_VISIBLE_TASKS);
			hiddenTasksByDay[col] = Math.max(0, dayTasks.length - visibleTasks.length);

			const tasksWrap = contentEl.createDiv({ cls: "skyline-cal-month-tasks" });
			tasksWrap.style.gridColumn = String(col + 1);
			tasksWrap.style.gridRow = String(tasksRow);
			for (const entry of visibleTasks) {
				renderCalendarTaskPill({
					parent: tasksWrap,
					entry,
					todayIso,
					callbacks,
					compact: true,
				});
			}
		}

		const overflowRow = layout.usedLaneCount + (weekHasTasks ? 3 : 2);
		for (let col = 0; col < weekDates.length; col++) {
			const hiddenCount = (layout.overflowByDay[col] ?? 0) + (hiddenTasksByDay[col] ?? 0);
			if (hiddenCount <= 0) continue;
			const dateIso = weekDates[col]!;
			const moreBtn = contentEl.createEl("button", {
				text: `+${hiddenCount} more`,
				cls: "skyline-cal-month-more",
			});
			moreBtn.style.gridColumn = String(col + 1);
			moreBtn.style.gridRow = String(overflowRow);
			moreBtn.addEventListener("click", (event) => {
				event.stopPropagation();
				callbacks.onOpenDay(dateIso);
			});
		}
	}
	return scrollEl;
}

function renderYearOverview(params: {
	surface: HTMLElement;
	anchorDateIso: string;
	anchorMode: CalendarAnchorMode;
	todayIso: string;
	segmentsByDay: Map<string, CalendarSegment[]>;
	tasksByDay: Map<string, CalendarTaskEntry[]>;
	callbacks: CalendarRenderCallbacks;
}): HTMLElement {
	const { surface, anchorDateIso, anchorMode, todayIso, segmentsByDay, tasksByDay, callbacks } =
		params;
	const scrollEl = surface.createDiv({ cls: "skyline-cal-scroll skyline-cal-overview-scroll" });
	const yearGrid = scrollEl.createDiv({ cls: "skyline-cal-year-grid" });
	const monthStarts = getYearMonthStarts(anchorDateIso, anchorMode);
	const spansMultipleYears =
		monthStarts.length > 0 &&
		monthStarts[0]!.slice(0, 4) !== monthStarts[monthStarts.length - 1]!.slice(0, 4);

	for (const monthIso of monthStarts) {
		const monthParts = parseIsoParts(monthIso);
		const monthName = LONG_MONTHS[monthParts.month] ?? "";
		const displayLabel = spansMultipleYears ? `${monthName} ${monthParts.year}` : monthName;
		const monthCard = yearGrid.createDiv({ cls: "skyline-cal-year-month" });
		const header = monthCard.createDiv({ cls: "skyline-cal-year-month-header" });
		const monthBtn = header.createEl("button", {
			text: displayLabel,
			cls: "skyline-cal-year-month-title",
			attr: { "aria-label": `Open ${monthName} ${monthParts.year} in Month view` },
		});
		monthBtn.addEventListener("click", () => callbacks.onOpenMonth(monthIso));

		const monthDates = getMonthCalendarDates(monthIso);
		const eventCount = monthDates
			.filter((dateIso) => getMonthStartIso(dateIso) === monthIso)
			.reduce(
				(count, dateIso) =>
					count +
					(segmentsByDay.get(dateIso)?.length ?? 0) +
					(tasksByDay.get(dateIso)?.length ?? 0),
				0
			);
		if (eventCount > 0) {
			header.createSpan({ text: String(eventCount), cls: "skyline-count-pill" });
		}

		const miniWeekdays = monthCard.createDiv({ cls: "skyline-cal-year-mini-grid" });
		for (const weekday of MONDAY_FIRST_WEEKDAYS) {
			miniWeekdays.createSpan({ text: weekday.slice(0, 1), cls: "skyline-cal-year-weekday" });
		}
		const daysGrid = monthCard.createDiv({ cls: "skyline-cal-year-mini-grid" });
		for (const dateIso of monthDates) {
			const date = parseIsoParts(dateIso);
			const isOutside = getMonthStartIso(dateIso) !== monthIso;
			const segCount = segmentsByDay.get(dateIso)?.length ?? 0;
			const taskCount = tasksByDay.get(dateIso)?.length ?? 0;
			const totalCount = segCount + taskCount;
			const details: string[] = [];
			if (segCount > 0) details.push(`${segCount} scheduled`);
			if (taskCount > 0) {
				details.push(`${taskCount} ${taskCount === 1 ? "task" : "tasks"} due`);
			}
			const summary = details.join(", ");
			const dayBtn = daysGrid.createEl("button", {
				text: String(date.day),
				cls: `skyline-cal-year-day ${isOutside ? "is-outside" : ""} ${
					dateIso === todayIso ? "is-today" : ""
				} ${totalCount > 0 ? "has-events" : ""} ${taskCount > 0 ? "has-tasks" : ""}`,
				attr: {
					"aria-label": `Open ${dateIso} in Day view${summary ? `, ${summary}` : ""}`,
					title: summary ? `${dateIso}: ${summary}` : dateIso,
				},
			});
			dayBtn.addEventListener("click", () => callbacks.onOpenDay(dateIso));
		}
	}
	return scrollEl;
}

function renderCalendarSegment(params: {
	parent: HTMLElement;
	segment: CalendarSegment;
	ideaById: Map<string, SkylineIdea>;
	projectById: Map<string, SkylineProject>;
	taskById: Map<string, ResolvedTask>;
	callbacks: CalendarRenderCallbacks;
}): void {
	const { parent, segment, ideaById, projectById, taskById, callbacks } = params;
	const { occurrence } = segment;
	const tb = occurrence.timebox;

	const topPx = (segment.startMinutes / 60) * CALENDAR_HOUR_HEIGHT_PX;
	const durationMins = Math.max(15, segment.endMinutes - segment.startMinutes);
	const heightPx = Math.max(22, (durationMins / 60) * CALENDAR_HOUR_HEIGHT_PX - 2);
	const widthPct = 100 / Math.max(1, segment.columnCount);
	const leftPct = segment.columnIndex * widthPct;

	const block = parent.createDiv({
		cls: `skyline-cal-event is-mode-${tb.mode} ${skylineColourClass(tb.colour)} ${
			segment.isConvertedTimezone ? "is-converted-tz" : ""
		} ${segment.continuesFromPreviousDay ? "is-continues-prev" : ""} ${
			segment.continuesToNextDay ? "is-continues-next" : ""
		}`,
	});
	applySkylineColourStyle(block, tb.colour);
	block.style.top = `${topPx}px`;
	block.style.height = `${heightPx}px`;
	block.style.left = `calc(${leftPct}% + 2px)`;
	block.style.width = `calc(${widthPct}% - 4px)`;

	block.addEventListener("click", (evt) => {
		evt.stopPropagation();
		callbacks.onOpenEditModal(tb, occurrence.sourceDateIso);
	});

	const timeStr =
		segment.continuesFromPreviousDay && segment.continuesToNextDay
			? "All day (multiday)"
			: segment.continuesFromPreviousDay
				? `-> ${formatMinutesToHHMM(segment.endMinutes)}`
				: segment.continuesToNextDay
					? `${formatMinutesToHHMM(segment.startMinutes)} ->`
					: `${formatMinutesToHHMM(segment.startMinutes)} - ${formatMinutesToHHMM(
							segment.endMinutes
						)}`;

	const attachments = resolveTimeboxAttachments(tb, ideaById);
	const primaryAttachment = attachments[0] ?? null;

	const topRow = block.createDiv({ cls: "skyline-cal-event-top" });
	topRow.createSpan({ text: timeStr, cls: "skyline-cal-event-time" });
	const topActions = topRow.createDiv({ cls: "skyline-cal-event-top-actions" });
	if (tb.mode === "idea") {
		const focusBtn = topActions.createEl("button", {
			cls: "skyline-cal-event-open-btn",
			attr: {
				type: "button",
				title: "Start a single-action Focus session",
				"aria-label": `Start Focus for ${tb.title}`,
			},
		});
		setIcon(focusBtn, "play");
		focusBtn.addEventListener("click", (evt) => {
			evt.stopPropagation();
			callbacks.onStartTimeboxFocus(occurrence);
		});
	}
	if (primaryAttachment) {
		const openBtn = topActions.createEl("button", {
			cls: "skyline-cal-event-open-btn",
			attr: {
				type: "button",
				title: `Open ${primaryAttachment.label}`,
				"aria-label": `Open ${primaryAttachment.label}`,
			},
		});
		setIcon(openBtn, "external-link");
		openBtn.addEventListener("click", (evt) => {
			evt.stopPropagation();
			primaryAttachment.open(callbacks);
		});
	}
	if (tb.repeatDays.length > 0) {
		const repIcon = topActions.createSpan({
			cls: "skyline-cal-event-repeat",
			attr: { title: `Repeats: ${tb.repeatDays.join(", ")}` },
		});
		setIcon(repIcon, "repeat");
	}

	if (tb.mode === "idea") {
		const idea = tb.ideaId ? ideaById.get(tb.ideaId) : null;
		const project = idea?.projectId ? projectById.get(idea.projectId) : null;
		const titleEl = block.createDiv({
			text: segmentDisplayTitle(segment, ideaById, taskById),
			cls: "skyline-cal-event-title",
		});
		if (idea) {
			titleEl.addEventListener("click", (evt) => {
				if (evt.ctrlKey || evt.metaKey) {
					evt.stopPropagation();
					callbacks.onOpenIdeaNote(idea.path);
				}
			});
		}

		if (heightPx >= 44) {
			const meta = block.createDiv({ cls: "skyline-cal-event-meta" });
			if (project) {
				meta.createSpan({ text: project.title, cls: "skyline-cal-event-pill" });
			}
			if (idea && idea.linkedTaskCount > 0) {
				meta.createSpan({
					text: `${idea.linkedTaskDoneCount}/${idea.linkedTaskCount} tasks`,
					cls: "skyline-cal-event-tasks",
				});
			}
		}
	} else if (tb.mode === "projects") {
		const titleEl = block.createDiv({ text: tb.title, cls: "skyline-cal-event-title" });
		if (primaryAttachment) {
			titleEl.addEventListener("click", (evt) => {
				if (evt.ctrlKey || evt.metaKey) {
					evt.stopPropagation();
					primaryAttachment.open(callbacks);
				}
			});
		}
		if (heightPx >= 42) {
			block.createDiv({
				text: summariseProjectRules(tb, projectById),
				cls: "skyline-cal-event-meta",
			});
		}
	} else if (tb.mode === "event") {
		const titleEl = block.createDiv({ text: tb.title, cls: "skyline-cal-event-title" });
		if (primaryAttachment) {
			titleEl.addEventListener("click", (evt) => {
				if (evt.ctrlKey || evt.metaKey) {
					evt.stopPropagation();
					primaryAttachment.open(callbacks);
				}
			});
		}
	} else {
		// Play mode
		const titleEl = block.createDiv({ text: tb.title, cls: "skyline-cal-event-title" });
		if (primaryAttachment) {
			titleEl.addEventListener("click", (evt) => {
				if (evt.ctrlKey || evt.metaKey) {
					evt.stopPropagation();
					primaryAttachment.open(callbacks);
				}
			});
		}
		if (heightPx >= 44) {
			const playBtn = block.createEl("button", {
				text: "Pick note",
				cls: "skyline-cal-play-btn",
				attr: { type: "button" },
			});
			playBtn.addEventListener("click", (evt) => {
				evt.stopPropagation();
				callbacks.onOpenPlayPicker(occurrence);
			});
		}
	}

	const chipAttachments =
		tb.mode === "idea"
			? attachments.filter((a) => a.kind === "note")
			: attachments;
	if (chipAttachments.length > 0 && heightPx >= 42) {
		const linksRow = block.createDiv({ cls: "skyline-cal-event-links" });
		for (const att of chipAttachments) {
			const linkBtn = linksRow.createEl("button", {
				cls: "skyline-cal-event-link",
				attr: { type: "button", title: `Open ${att.label}` },
			});
			const iconEl = linkBtn.createSpan({ cls: "skyline-cal-event-link-icon" });
			setIcon(iconEl, "file-text");
			linkBtn.createSpan({ text: att.label, cls: "skyline-cal-event-link-label" });
			linkBtn.addEventListener("click", (evt) => {
				evt.stopPropagation();
				att.open(callbacks);
			});
		}
	}

	if (segment.isConvertedTimezone && heightPx >= 56) {
		const origTzShort = formatShortTimezoneLabel(
			occurrence.sourceTimezone,
			occurrence.startUtcMs
		);
		block.createDiv({
			text: `${tb.startTime}-${tb.endTime} ${origTzShort}`,
			cls: "skyline-cal-event-tz",
			attr: { title: `Scheduled in ${occurrence.sourceTimezone}` },
		});
	}
}
