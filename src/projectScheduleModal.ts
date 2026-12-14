import { App, Modal, Notice, setIcon } from "obsidian";
import { applySkylineColourStyle, skylineColourClass } from "./colours";
import type SkylinePlugin from "./main";
import {
	evaluateProjectPriorityVisibility,
	formatScheduleSummary,
	normaliseProjectSchedules,
} from "./projectSchedule";
import { applySkylineTheme } from "./themes";
import { resolveEffectiveTimezone } from "./timezone";
import {
	ProjectPrioritySchedule,
	ProjectScheduleAction,
	ProjectScheduleMode,
	ProjectScheduleWindow,
	SkylineProject,
	UNASSIGNED_LABEL,
	UNASSIGNED_ROW_KEY,
	WEEKDAY_KEYS,
	WeekdayKey,
} from "./types";

const DAY_SHORT_LABELS: Record<WeekdayKey, string> = {
	mon: "Mon",
	tue: "Tue",
	wed: "Wed",
	thu: "Thu",
	fri: "Fri",
	sat: "Sat",
	sun: "Sun",
};

const WEEKDAYS_PRESET: WeekdayKey[] = ["mon", "tue", "wed", "thu", "fri"];
const WEEKEND_PRESET: WeekdayKey[] = ["sat", "sun"];

interface ScheduleEntryTarget {
	key: string;
	label: string;
	colour: SkylineProject["colour"];
}

export class ProjectScheduleModal extends Modal {
	private draftSchedules: Record<string, ProjectPrioritySchedule>;
	private listEl: HTMLElement | null = null;
	private windowCounter = 0;
	private collapsedBuckets = new Set<string>();

	constructor(
		app: App,
		private readonly plugin: SkylinePlugin,
		private readonly projects: SkylineProject[],
		private readonly onSaved?: () => void
	) {
		super(app);
		this.draftSchedules = {};
		const existing = plugin.settings.prioritiesProjectSchedules ?? {};
		for (const [key, sched] of Object.entries(existing)) {
			this.draftSchedules[key] = {
				mode: sched.mode,
				windows: sched.windows.map((w) => ({
					...w,
					days: [...w.days],
				})),
			};
		}
	}

	onOpen(): void {
		this.modalEl.addClass("skyline-themed-modal", "skyline-schedule-modal");
		applySkylineTheme(this.modalEl, this.plugin.settings);
		this.setTitle("Priorities project schedule");

		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		const tz = resolveEffectiveTimezone(this.plugin.settings.defaultTimezone);
		contentEl.createEl("p", {
			text: `Control when each project appears in the Priorities Notes section (evaluated in ${tz}). Add weekly windows to show or hide projects automatically.`,
			cls: "skyline-schedule-intro",
		});

		if (this.plugin.settings.prioritiesFocusProjects.length > 0) {
			const banner = contentEl.createDiv({ cls: "skyline-schedule-focus-notice" });
			banner.createSpan({
				text: "Manual project focus is currently active in Priorities Notes and overrides schedules.",
			});
			const clearBtn = banner.createEl("button", {
				text: "Use schedules instead",
				cls: "skyline-btn-subtle",
				attr: { type: "button" },
			});
			clearBtn.addEventListener("click", () => {
				void (async () => {
					this.plugin.settings.prioritiesFocusProjects = [];
					await this.plugin.saveSettings();
					banner.remove();
					this.renderList();
				})();
			});
		}

		this.listEl = contentEl.createDiv({ cls: "skyline-schedule-list" });
		this.renderList();

		const footer = contentEl.createDiv({ cls: "skyline-schedule-footer" });
		const cancelBtn = footer.createEl("button", {
			text: "Cancel",
			attr: { type: "button" },
		});
		cancelBtn.addEventListener("click", () => this.close());

		const saveBtn = footer.createEl("button", {
			text: "Save schedule",
			cls: "mod-cta",
			attr: { type: "button" },
		});
		saveBtn.addEventListener("click", () => {
			void this.handleSave();
		});
	}

	onClose(): void {
		this.contentEl.empty();
		this.listEl = null;
	}

	private getTargets(): ScheduleEntryTarget[] {
		const targets: ScheduleEntryTarget[] = this.projects.map((p) => ({
			key: p.folderName,
			label: p.title,
			colour: p.colour,
		}));
		targets.push({
			key: UNASSIGNED_ROW_KEY,
			label: UNASSIGNED_LABEL,
			colour: "",
		});
		return targets;
	}

	private getOrCreateSchedule(key: string): ProjectPrioritySchedule {
		let sched = this.draftSchedules[key];
		if (!sched) {
			sched = { mode: "auto", windows: [] };
			this.draftSchedules[key] = sched;
		}
		return sched;
	}

	private nextWindowId(): string {
		this.windowCounter += 1;
		return `win_${Date.now().toString(36)}_${this.windowCounter}`;
	}

	private renderList(): void {
		const list = this.listEl;
		if (!list) return;
		const prevScrollTop = list.scrollTop;
		list.empty();

		const previewSettings = {
			...this.plugin.settings,
			prioritiesFocusProjects: [],
			prioritiesProjectSchedules: this.draftSchedules,
		};
		const nowMs = Date.now();

		const scheduledTargets: ScheduleEntryTarget[] = [];
		const alwaysShownTargets: ScheduleEntryTarget[] = [];
		const alwaysHideTargets: ScheduleEntryTarget[] = [];

		for (const target of this.getTargets()) {
			const schedule = this.draftSchedules[target.key];
			if (schedule?.mode === "hide") {
				alwaysHideTargets.push(target);
			} else if (
				schedule &&
				schedule.mode === "auto" &&
				schedule.windows.length > 0
			) {
				scheduledTargets.push(target);
			} else {
				alwaysShownTargets.push(target);
			}
		}

		const buckets: {
			id: string;
			title: string;
			emptyText: string;
			targets: ScheduleEntryTarget[];
		}[] = [
			{
				id: "scheduled",
				title: "Scheduled",
				emptyText: "No projects with weekly windows yet. Click + Window on any project below.",
				targets: scheduledTargets,
			},
			{
				id: "always-shown",
				title: "Always shown",
				emptyText: "No projects in Always shown.",
				targets: alwaysShownTargets,
			},
			{
				id: "always-hide",
				title: "Always hide",
				emptyText: "No projects hidden.",
				targets: alwaysHideTargets,
			},
		];

		for (const bucket of buckets) {
			const section = list.createDiv({
				cls: `skyline-schedule-bucket is-${bucket.id}`,
			});
			const isCollapsed = this.collapsedBuckets.has(bucket.id);

			const headerBtn = section.createEl("button", {
				cls: "skyline-schedule-bucket-header",
				attr: {
					type: "button",
					"aria-expanded": isCollapsed ? "false" : "true",
				},
			});
			const chevron = headerBtn.createSpan({ cls: "skyline-schedule-bucket-chevron" });
			setIcon(chevron, isCollapsed ? "chevron-right" : "chevron-down");
			headerBtn.createSpan({ text: bucket.title, cls: "skyline-schedule-bucket-title" });
			headerBtn.createSpan({
				text: String(bucket.targets.length),
				cls: "skyline-count-pill",
			});
			headerBtn.addEventListener("click", () => {
				if (this.collapsedBuckets.has(bucket.id)) {
					this.collapsedBuckets.delete(bucket.id);
				} else {
					this.collapsedBuckets.add(bucket.id);
				}
				this.renderList();
			});

			if (isCollapsed) continue;

			const body = section.createDiv({ cls: "skyline-schedule-bucket-body" });
			if (bucket.targets.length === 0) {
				body.createDiv({
					text: bucket.emptyText,
					cls: "skyline-schedule-bucket-empty",
				});
				continue;
			}

			for (const target of bucket.targets) {
				this.renderProjectCard(body, target, previewSettings, nowMs);
			}
		}

		list.scrollTop = prevScrollTop;
	}

	private renderProjectCard(
		parent: HTMLElement,
		target: ScheduleEntryTarget,
		previewSettings: SkylinePlugin["settings"],
		nowMs: number
	): void {
		const schedule = this.draftSchedules[target.key] ?? { mode: "auto", windows: [] };
		const evalResult = evaluateProjectPriorityVisibility(target.key, previewSettings, nowMs);

		const card = parent.createDiv({
			cls: `skyline-schedule-card ${skylineColourClass(target.colour)}`,
		});
		applySkylineColourStyle(card, target.colour);

		const top = card.createDiv({ cls: "skyline-schedule-card-top" });
		const titleWrap = top.createDiv({ cls: "skyline-schedule-title-wrap" });
		titleWrap.createSpan({ text: target.label, cls: "skyline-schedule-project-name" });
		titleWrap.createSpan({
			text: evalResult.visible ? "Shown now" : "Hidden now",
			cls: `skyline-schedule-status-pill ${evalResult.visible ? "is-shown" : "is-hidden"}`,
		});

		const actions = top.createDiv({ cls: "skyline-schedule-card-actions" });
		const modeSelect = actions.createEl("select", {
			cls: "dropdown skyline-schedule-mode-select",
			attr: { "aria-label": `${target.label} visibility mode` },
		});
		const modeOptions: { value: ProjectScheduleMode; label: string }[] = [
			{
				value: "auto",
				label: schedule.windows.length > 0 ? "Scheduled" : "Always shown",
			},
			{ value: "show", label: "Always shown (override)" },
			{ value: "hide", label: "Always hide" },
		];
		for (const opt of modeOptions) {
			const optEl = modeSelect.createEl("option", { value: opt.value, text: opt.label });
			if (schedule.mode === opt.value) optEl.selected = true;
		}
		modeSelect.addEventListener("change", () => {
			const entry = this.getOrCreateSchedule(target.key);
			entry.mode = modeSelect.value as ProjectScheduleMode;
			this.renderList();
		});

		const addWinBtn = actions.createEl("button", {
			cls: "skyline-btn-subtle",
			attr: { type: "button" },
		});
		const plusIcon = addWinBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(plusIcon, "plus");
		addWinBtn.createSpan({ text: "Window" });
		addWinBtn.addEventListener("click", () => {
			const entry = this.getOrCreateSchedule(target.key);
			entry.mode = "auto";
			entry.windows.push({
				id: this.nextWindowId(),
				action: "show",
				days: [...WEEKDAYS_PRESET],
				startTime: "09:00",
				endTime: "17:00",
			});
			this.collapsedBuckets.delete("scheduled");
			this.renderList();
		});

		card.createDiv({
			text: formatScheduleSummary(this.draftSchedules[target.key]),
			cls: "skyline-schedule-summary",
		});

		if (schedule.windows.length > 0) {
			const windowsWrap = card.createDiv({ cls: "skyline-schedule-windows" });
			for (const win of schedule.windows) {
				this.renderWindowRow(windowsWrap, target.key, win);
			}
		}
	}

	private renderWindowRow(
		parent: HTMLElement,
		projectKey: string,
		win: ProjectScheduleWindow
	): void {
		const row = parent.createDiv({ cls: "skyline-schedule-window-row" });

		const topLine = row.createDiv({ cls: "skyline-schedule-window-top" });
		const actionSelect = topLine.createEl("select", {
			cls: "dropdown skyline-schedule-action-select",
			attr: { "aria-label": "Schedule action" },
		});
		const showOpt = actionSelect.createEl("option", { value: "show", text: "Show during" });
		const hideOpt = actionSelect.createEl("option", { value: "hide", text: "Hide during" });
		if (win.action === "hide") hideOpt.selected = true;
		else showOpt.selected = true;
		actionSelect.addEventListener("change", () => {
			win.action = actionSelect.value as ProjectScheduleAction;
			this.renderList();
		});

		const timeGroup = topLine.createDiv({ cls: "skyline-schedule-time-group" });
		const startInput = timeGroup.createEl("input", {
			cls: "skyline-schedule-time-input",
			attr: { type: "time", value: win.startTime, "aria-label": "Start time" },
		});
		startInput.addEventListener("change", () => {
			if (startInput.value) {
				win.startTime = startInput.value;
				this.renderList();
			}
		});

		timeGroup.createSpan({ text: "to", cls: "skyline-schedule-time-sep" });

		const endInput = timeGroup.createEl("input", {
			cls: "skyline-schedule-time-input",
			attr: { type: "time", value: win.endTime, "aria-label": "End time" },
		});
		endInput.addEventListener("change", () => {
			if (endInput.value) {
				win.endTime = endInput.value;
				this.renderList();
			}
		});

		const delBtn = topLine.createEl("button", {
			cls: "clickable-icon skyline-schedule-remove-win",
			attr: { type: "button", "aria-label": "Remove window", title: "Remove window" },
		});
		setIcon(delBtn, "x");
		delBtn.addEventListener("click", () => {
			const entry = this.draftSchedules[projectKey];
			if (!entry) return;
			entry.windows = entry.windows.filter((w) => w.id !== win.id);
			this.renderList();
		});

		const daysLine = row.createDiv({ cls: "skyline-schedule-days-line" });
		const dayBtnsWrap = daysLine.createDiv({ cls: "skyline-schedule-day-pills" });
		for (const day of WEEKDAY_KEYS) {
			const active = win.days.includes(day);
			const btn = dayBtnsWrap.createEl("button", {
				text: DAY_SHORT_LABELS[day],
				cls: `skyline-schedule-day-btn ${active ? "is-active" : ""}`,
				attr: { type: "button", "aria-pressed": active ? "true" : "false" },
			});
			btn.addEventListener("click", () => {
				if (win.days.includes(day)) {
					win.days = win.days.filter((d) => d !== day);
				} else {
					win.days = WEEKDAY_KEYS.filter((k) => k === day || win.days.includes(k));
				}
				this.renderList();
			});
		}

		const presets = daysLine.createDiv({ cls: "skyline-schedule-day-presets" });
		const addPreset = (label: string, days: WeekdayKey[]): void => {
			const pBtn = presets.createEl("button", {
				text: label,
				cls: "skyline-schedule-preset-btn",
				attr: { type: "button" },
			});
			pBtn.addEventListener("click", () => {
				win.days = [...days];
				this.renderList();
			});
		};
		addPreset("Mon-Fri", WEEKDAYS_PRESET);
		addPreset("Sat-Sun", WEEKEND_PRESET);
		addPreset("All", [...WEEKDAY_KEYS]);
	}

	private async handleSave(): Promise<void> {
		this.plugin.settings.prioritiesProjectSchedules = normaliseProjectSchedules(
			this.draftSchedules
		);
		await this.plugin.saveSettings();
		new Notice("Updated Priorities project schedule.");
		this.onSaved?.();
		this.close();
	}
}
