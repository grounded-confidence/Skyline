import { setIcon } from "obsidian";
import {
	getMonthCalendarDates,
	getMonthStartIso,
	getYearOverviewDates,
	shiftCalendarAnchor,
} from "./calendarRanges";
import { applySkylineColourStyle, skylineColourClass } from "./colours";
import { buildCalendarSegments } from "./timeboxEngine";
import {
	formatMinutesToHHMM,
	formatShortTimezoneLabel,
	getWeekStartIso,
	getZonedParts,
	resolveEffectiveTimezone,
	shiftIsoDate,
	todayIsoInTimezone,
} from "./timezone";
import {
	CalendarSegment,
	CalendarSubView,
	SkylineIdea,
	SkylineProject,
	SkylineSettings,
	SkylineTimebox,
	SkylineWorkspaceModel,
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
	onOpenDay: (dateIso: string) => void;
	onOpenMonth: (dateIso: string) => void;
	onOpenCreateModal: (prefill: {
		date: string;
		startTime: string;
		endTime: string;
	}) => void;
	onOpenEditModal: (timebox: SkylineTimebox, occurrenceDateIso: string) => void;
	onOpenPlayPicker: (occurrence: TimeboxOccurrence) => void;
	onOpenIdeaNote: (ideaPath: string) => void;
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

function formatCalendarHeading(
	subView: CalendarSubView,
	anchorDateIso: string,
	visibleDates: string[]
): string {
	if (subView === "month" || subView === "year") {
		const anchor = parseIsoParts(anchorDateIso);
		return subView === "month"
			? `${LONG_MONTHS[anchor.month]} ${anchor.year}`
			: String(anchor.year);
	}
	return formatRangeHeading(visibleDates);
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
	nowUtcMs: number;
	callbacks: CalendarRenderCallbacks;
}): HTMLElement {
	const { container, workspace, settings, subView, anchorDateIso, nowUtcMs, callbacks } = params;

	const viewTz = resolveEffectiveTimezone(settings.defaultTimezone);
	const todayIso = todayIsoInTimezone(viewTz, nowUtcMs);
	const nowParts = getZonedParts(nowUtcMs, viewTz);

	const visibleDates: string[] = [];
	if (subView === "day") {
		visibleDates.push(anchorDateIso);
	} else if (subView === "week") {
		const weekStart = getWeekStartIso(anchorDateIso);
		for (let i = 0; i < 7; i++) {
			visibleDates.push(shiftIsoDate(weekStart, i));
		}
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

	const todayBtn = navGroup.createEl("button", {
		text: "Today",
		cls: "skyline-btn-subtle",
	});
	todayBtn.addEventListener("click", () => {
		callbacks.onNavigateAnchorDate(todayIso);
	});

	const nextBtn = navGroup.createEl("button", {
		cls: "clickable-icon skyline-cal-nav-btn",
		attr: { "aria-label": `Next ${SUB_VIEW_LABELS[subView].toLowerCase()}` },
	});
	setIcon(nextBtn, "chevron-right");
	nextBtn.addEventListener("click", () => {
		callbacks.onNavigateAnchorDate(shiftCalendarAnchor(subView, anchorDateIso, 1));
	});

	navGroup.createSpan({
		text: formatCalendarHeading(subView, anchorDateIso, visibleDates),
		cls: "skyline-cal-range-title",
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

	const addBtn = rightControls.createEl("button", {
		cls: "skyline-btn-primary skyline-cal-add-btn",
	});
	const addIcon = addBtn.createSpan({ cls: "skyline-btn-icon" });
	setIcon(addIcon, "plus");
	addBtn.createSpan({ text: "New time-box" });
	addBtn.addEventListener("click", () => {
		const startHour = Math.min(22, Math.max(8, nowParts.hour));
		callbacks.onOpenCreateModal({
			date: anchorDateIso,
			startTime: formatMinutesToHHMM(startHour * 60),
			endTime: formatMinutesToHHMM((startHour + 1) * 60),
		});
	});

	const ideaById = new Map<string, SkylineIdea>(workspace.allIdeas.map((idea) => [idea.id, idea]));
	const projectById = new Map<string, SkylineProject>(workspace.projects.map((project) => [project.id, project]));

	if (subView === "month" || subView === "year") {
		const overviewDates =
			subView === "month"
				? getMonthCalendarDates(anchorDateIso)
				: getYearOverviewDates(anchorDateIso);
		const segmentsByDay = buildCalendarSegments(workspace.timeboxes, overviewDates, viewTz);
		return subView === "month"
			? renderMonthOverview({
					surface,
					anchorDateIso,
					todayIso,
					dates: overviewDates,
					segmentsByDay,
					ideaById,
					callbacks,
				})
			: renderYearOverview({
					surface,
					anchorDateIso,
					todayIso,
					segmentsByDay,
					callbacks,
				});
	}

	// Sticky Day column header row
	const daysHeader = surface.createDiv({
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

	// Scrollable 24-hour grid
	const scrollEl = surface.createDiv({ cls: "skyline-cal-scroll" });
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
				callbacks,
			});
		}
	}

	return scrollEl;
}

function segmentDisplayTitle(
	segment: CalendarSegment,
	ideaById: Map<string, SkylineIdea>
): string {
	const timebox = segment.occurrence.timebox;
	if (timebox.mode === "idea" && timebox.ideaId) {
		return ideaById.get(timebox.ideaId)?.title ?? timebox.title;
	}
	return timebox.title;
}

function renderCompactCalendarEvent(params: {
	parent: HTMLElement;
	segment: CalendarSegment;
	ideaById: Map<string, SkylineIdea>;
	callbacks: CalendarRenderCallbacks;
}): void {
	const { parent, segment, ideaById, callbacks } = params;
	const timebox = segment.occurrence.timebox;
	const title = segmentDisplayTitle(segment, ideaById);
	const time = segment.continuesFromPreviousDay
		? segment.continuesToNextDay
			? "All day"
			: `-> ${formatMinutesToHHMM(segment.endMinutes)}`
		: formatMinutesToHHMM(segment.startMinutes);
	const eventEl = parent.createEl("button", {
		cls: `skyline-cal-compact-event is-mode-${timebox.mode} ${skylineColourClass(timebox.colour)} ${
			segment.continuesFromPreviousDay ? "is-continues-prev" : ""
		} ${segment.continuesToNextDay ? "is-continues-next" : ""}`,
		attr: { title: `${time} ${title}` },
	});
	applySkylineColourStyle(eventEl, timebox.colour);
	eventEl.createSpan({ text: time, cls: "skyline-cal-compact-event-time" });
	eventEl.createSpan({ text: title, cls: "skyline-cal-compact-event-title" });
	eventEl.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		callbacks.onOpenEditModal(timebox, segment.occurrence.sourceDateIso);
	});
}

function renderMonthOverview(params: {
	surface: HTMLElement;
	anchorDateIso: string;
	todayIso: string;
	dates: string[];
	segmentsByDay: Map<string, CalendarSegment[]>;
	ideaById: Map<string, SkylineIdea>;
	callbacks: CalendarRenderCallbacks;
}): HTMLElement {
	const { surface, anchorDateIso, todayIso, dates, segmentsByDay, ideaById, callbacks } = params;
	const scrollEl = surface.createDiv({ cls: "skyline-cal-scroll skyline-cal-overview-scroll" });
	const weekdaysEl = scrollEl.createDiv({ cls: "skyline-cal-month-weekdays" });
	for (const weekday of MONDAY_FIRST_WEEKDAYS) {
		weekdaysEl.createDiv({ text: weekday, cls: "skyline-cal-month-weekday" });
	}

	const monthStart = getMonthStartIso(anchorDateIso);
	const grid = scrollEl.createDiv({ cls: "skyline-cal-month-grid" });
	for (const dateIso of dates) {
		const day = parseIsoParts(dateIso);
		const isOutside = getMonthStartIso(dateIso) !== monthStart;
		const dayEl = grid.createDiv({
			cls: `skyline-cal-month-day ${isOutside ? "is-outside" : ""} ${
				dateIso === todayIso ? "is-today" : ""
			}`,
		});
		const dayNumber = dayEl.createEl("button", {
			text: String(day.day),
			cls: "skyline-cal-month-day-number",
			attr: { "aria-label": `Open ${dateIso} in Day view` },
		});
		dayNumber.addEventListener("click", (event) => {
			event.stopPropagation();
			callbacks.onOpenDay(dateIso);
		});
		dayEl.addEventListener("click", () => callbacks.onOpenDay(dateIso));

		const eventsEl = dayEl.createDiv({ cls: "skyline-cal-month-day-events" });
		const segments = segmentsByDay.get(dateIso) ?? [];
		for (const segment of segments.slice(0, 3)) {
			renderCompactCalendarEvent({ parent: eventsEl, segment, ideaById, callbacks });
		}
		if (segments.length > 3) {
			const moreBtn = eventsEl.createEl("button", {
				text: `+${segments.length - 3} more`,
				cls: "skyline-cal-month-more",
			});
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
	todayIso: string;
	segmentsByDay: Map<string, CalendarSegment[]>;
	callbacks: CalendarRenderCallbacks;
}): HTMLElement {
	const { surface, anchorDateIso, todayIso, segmentsByDay, callbacks } = params;
	const scrollEl = surface.createDiv({ cls: "skyline-cal-scroll skyline-cal-overview-scroll" });
	const yearGrid = scrollEl.createDiv({ cls: "skyline-cal-year-grid" });
	const year = parseIsoParts(anchorDateIso).year;

	for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
		const monthIso = `${year}-${String(monthIndex + 1).padStart(2, "0")}-01`;
		const monthCard = yearGrid.createDiv({ cls: "skyline-cal-year-month" });
		const header = monthCard.createDiv({ cls: "skyline-cal-year-month-header" });
		const monthBtn = header.createEl("button", {
			text: LONG_MONTHS[monthIndex],
			cls: "skyline-cal-year-month-title",
			attr: { "aria-label": `Open ${LONG_MONTHS[monthIndex]} ${year} in Month view` },
		});
		monthBtn.addEventListener("click", () => callbacks.onOpenMonth(monthIso));

		const monthDates = getMonthCalendarDates(monthIso);
		const eventCount = monthDates
			.filter((dateIso) => getMonthStartIso(dateIso) === monthIso)
			.reduce((count, dateIso) => count + (segmentsByDay.get(dateIso)?.length ?? 0), 0);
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
			const count = segmentsByDay.get(dateIso)?.length ?? 0;
			const dayBtn = daysGrid.createEl("button", {
				text: String(date.day),
				cls: `skyline-cal-year-day ${isOutside ? "is-outside" : ""} ${
					dateIso === todayIso ? "is-today" : ""
				} ${count > 0 ? "has-events" : ""}`,
				attr: {
					"aria-label": `Open ${dateIso} in Day view${count > 0 ? `, ${count} scheduled` : ""}`,
					title: count > 0 ? `${dateIso}: ${count} scheduled` : dateIso,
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
	callbacks: CalendarRenderCallbacks;
}): void {
	const { parent, segment, ideaById, projectById, callbacks } = params;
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

	const topRow = block.createDiv({ cls: "skyline-cal-event-top" });
	topRow.createSpan({ text: timeStr, cls: "skyline-cal-event-time" });
	if (tb.repeatDays.length > 0) {
		const repIcon = topRow.createSpan({
			cls: "skyline-cal-event-repeat",
			attr: { title: `Repeats: ${tb.repeatDays.join(", ")}` },
		});
		setIcon(repIcon, "repeat");
	}

	if (tb.mode === "idea") {
		const idea = tb.ideaId ? ideaById.get(tb.ideaId) : null;
		const project = idea?.projectId ? projectById.get(idea.projectId) : null;
		const titleEl = block.createDiv({
			text: idea ? idea.title : tb.title,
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
		block.createDiv({ text: tb.title, cls: "skyline-cal-event-title" });
		if (heightPx >= 42) {
			block.createDiv({
				text: summariseProjectRules(tb, projectById),
				cls: "skyline-cal-event-meta",
			});
		}
	} else if (tb.mode === "event") {
		block.createDiv({ text: tb.title, cls: "skyline-cal-event-title" });
	} else {
		// Play mode
		block.createDiv({ text: tb.title, cls: "skyline-cal-event-title" });
		if (heightPx >= 44) {
			const playBtn = block.createEl("button", {
				text: "Pick idea",
				cls: "skyline-cal-play-btn",
				attr: { type: "button" },
			});
			playBtn.addEventListener("click", (evt) => {
				evt.stopPropagation();
				callbacks.onOpenPlayPicker(occurrence);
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
