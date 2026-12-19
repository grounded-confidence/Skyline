import { App, FuzzySuggestModal, Modal, Notice, setIcon, Setting, TFile } from "obsidian";
import { renderColourPickerControl } from "./colourPicker";
import { buildLinkableNoteOptions } from "./modals";
import { applyActiveSkylineTheme, applySkylineTheme } from "./themes";
import {
	ProjectHourRuleState,
	ResolvedTask,
	SkylineColour,
	SkylineIdea,
	SkylineProject,
	SkylineSettings,
	SkylineTimebox,
	TimeboxMode,
	UNASSIGNED_LABEL,
	UNASSIGNED_ROW_KEY,
	WEEKDAY_KEYS,
	WeekdayKey,
} from "./types";
import {
	formatMinutesToHHMM,
	getAvailableTimezones,
	parseTimeToMinutes,
	resolveEffectiveTimezone,
	shiftIsoDate,
	todayIsoInTimezone,
} from "./timezone";
import { VaultService } from "./vaultService";

const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
	mon: "Mon",
	tue: "Tue",
	wed: "Wed",
	thu: "Thu",
	fri: "Fri",
	sat: "Sat",
	sun: "Sun",
};

export interface TimeboxModalDefaults {
	existing?: SkylineTimebox;
	/** Source date of the clicked occurrence (used for "Skip this date" on recurring blocks). */
	occurrenceDateIso?: string;
	mode?: TimeboxMode;
	date?: string;
	endDate?: string;
	startTime?: string;
	endTime?: string;
	timezone?: string;
	ideaId?: string | null;
	taskId?: string | null;
	notePath?: string | null;
}

type AttachmentChoice =
	| { kind: "idea"; idea: SkylineIdea; label: string }
	| { kind: "note"; file: TFile; label: string };

class AttachmentSuggestModal extends FuzzySuggestModal<AttachmentChoice> {
	private readonly items: AttachmentChoice[];

	constructor(
		app: App,
		ideas: SkylineIdea[],
		projects: SkylineProject[],
		private readonly onSelect: (choice: AttachmentChoice) => void
	) {
		super(app);
		applyActiveSkylineTheme(this.modalEl);
		this.setPlaceholder("Search notes...");

		const projectById = new Map(projects.map((p) => [p.id, p]));
		const ideaPaths = new Set<string>();
		const ideaChoices: AttachmentChoice[] = [...ideas]
			.sort((a, b) => a.title.localeCompare(b.title))
			.map((idea) => {
				ideaPaths.add(idea.path);
				const proj = idea.projectId ? projectById.get(idea.projectId) : null;
				const label = proj ? `${proj.title} / ${idea.title}` : idea.title;
				return { kind: "idea", idea, label };
			});

		const noteChoices: AttachmentChoice[] = app.vault
			.getMarkdownFiles()
			.filter((file) => !ideaPaths.has(file.path))
			.sort((a, b) => a.path.localeCompare(b.path))
			.map((file) => ({ kind: "note", file, label: file.path }));

		this.items = [...ideaChoices, ...noteChoices];
	}

	getItems(): AttachmentChoice[] {
		return this.items;
	}

	getItemText(item: AttachmentChoice): string {
		return item.label;
	}

	onChooseItem(item: AttachmentChoice): void {
		this.onSelect(item);
	}
}

export class TimeboxModal extends Modal {
	private mode: TimeboxMode;
	private colour: SkylineColour;
	private title: string;
	private userEditedTitle: boolean;
	private date: string;
	private endDate: string;
	private startTime: string;
	private endTime: string;
	private timezone: string;
	private repeatDays: Set<WeekdayKey>;
	private ideaId: string;
	private taskId: string;
	private notePath: string;
	private projectRules: Map<string, ProjectHourRuleState>;
	private notes = "";

	private titleInputEl: HTMLInputElement | null = null;
	private modeSectionEl: HTMLElement | null = null;
	private saveButtonEl: HTMLButtonElement | null = null;
	private submitting = false;

	constructor(
		app: App,
		private readonly vaultService: VaultService,
		private readonly settings: SkylineSettings,
		private readonly projects: SkylineProject[],
		private readonly ideas: SkylineIdea[],
		private readonly tasks: ResolvedTask[],
		private readonly defaults: TimeboxModalDefaults,
		private readonly onSuccess: () => void
	) {
		super(app);

		const existing = defaults.existing;
		const defaultTz = resolveEffectiveTimezone(settings.defaultTimezone);

		const rawMode = existing?.mode ?? defaults.mode ?? "idea";
		this.mode = rawMode === "play" ? "idea" : rawMode;
		this.colour = existing?.colour ?? "";
		this.timezone = existing?.timezone || defaults.timezone || defaultTz;
		this.date =
			existing?.date ??
			defaults.date ??
			todayIsoInTimezone(this.timezone);
		this.endDate = existing?.endDate ?? defaults.endDate ?? this.date;
		this.startTime = existing?.startTime ?? defaults.startTime ?? "09:00";
		this.endTime = existing?.endTime ?? defaults.endTime ?? "10:00";
		this.repeatDays = new Set<WeekdayKey>(existing?.repeatDays ?? []);
		this.ideaId = existing?.ideaId ?? defaults.ideaId ?? "";
		this.taskId = existing?.taskId ?? defaults.taskId ?? "";
		this.notePath = existing?.notePath ?? defaults.notePath ?? "";

		this.projectRules = new Map<string, ProjectHourRuleState>();
		if (existing) {
			for (const id of existing.includedProjects) {
				this.projectRules.set(id, "include");
			}
			for (const id of existing.excludedProjects) {
				if (!this.projectRules.has(id)) {
					this.projectRules.set(id, "exclude");
				}
			}
		}

		this.title = existing?.title ?? this.computeDefaultTitle();
		this.userEditedTitle = Boolean(existing);
	}

	private computeDefaultTitle(): string {
		if (this.mode === "idea") {
			const task = this.tasks.find((resolved) => resolved.task.id === this.taskId);
			if (task) return task.task.title;
			const idea = this.ideas.find((i) => i.id === this.ideaId);
			return idea ? idea.title : "Focus session";
		}
		if (this.mode === "event") {
			return "Event";
		}
		if (this.mode === "projects") {
			return "Project session";
		}
		return "Focus session";
	}

	private syncAutoTitle(): void {
		if (this.userEditedTitle) return;
		this.title = this.computeDefaultTitle();
		if (this.titleInputEl) {
			this.titleInputEl.value = this.title;
		}
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");
		this.modalEl.addClass("skyline-timebox-modal", "skyline-themed-modal");
		applySkylineTheme(this.modalEl, this.settings);

		const isEdit = Boolean(this.defaults.existing);
		contentEl.createEl("h2", {
			text: isEdit ? "Edit time-box" : "New time-box",
		});

		if (isEdit && this.defaults.existing) {
			const existing = this.defaults.existing;
			const linkedIdea = existing.ideaId
				? this.ideas.find((i) => i.id === existing.ideaId) ?? null
				: null;
			const linkedNote = existing.notePath?.trim() ?? "";
			if (linkedIdea || linkedNote) {
				const quickBar = contentEl.createDiv({ cls: "skyline-tb-quick-links" });
				if (linkedIdea) {
					const ideaBtn = quickBar.createEl("button", {
						cls: "skyline-btn-subtle skyline-tb-quick-link-btn",
						attr: { type: "button", title: `Open ${linkedIdea.path}` },
					});
					const iconEl = ideaBtn.createSpan({ cls: "skyline-btn-icon" });
					setIcon(iconEl, "external-link");
					ideaBtn.createSpan({ text: `Open note: ${linkedIdea.title}` });
					ideaBtn.addEventListener("click", () => {
						this.close();
						void this.vaultService.openItem(linkedIdea.path);
					});
				}
				if (linkedNote) {
					const noteName = linkedNote
						.replace(/\.md$/i, "")
						.split("/")
						.pop() ?? linkedNote;
					const noteBtn = quickBar.createEl("button", {
						cls: "skyline-btn-subtle skyline-tb-quick-link-btn",
						attr: { type: "button", title: `Open ${linkedNote}` },
					});
					const iconEl = noteBtn.createSpan({ cls: "skyline-btn-icon" });
					setIcon(iconEl, "file-text");
					noteBtn.createSpan({ text: `Open note: ${noteName}` });
					noteBtn.addEventListener("click", () => {
						this.close();
						void this.vaultService.openLinkedNote(linkedNote, existing.path);
					});
				}
			}
		}

		// Mode switcher (Focus | Project | Event)
		const modeWrap = contentEl.createDiv({ cls: "skyline-tb-mode-bar" });
		const modes: Array<{ key: TimeboxMode; label: string }> = [
			{ key: "idea", label: "Focus" },
			{ key: "projects", label: "Project" },
			{ key: "event", label: "Event" },
		];
		const modeButtons: HTMLButtonElement[] = [];
		for (const item of modes) {
			const btn = modeWrap.createEl("button", {
				text: item.label,
				cls: `skyline-tb-mode-btn ${this.mode === item.key ? "is-active" : ""}`,
				attr: { type: "button" },
			});
			btn.addEventListener("click", () => {
				this.mode = item.key;
				if (this.mode !== "idea") this.taskId = "";
				for (const b of modeButtons) b.removeClass("is-active");
				btn.addClass("is-active");
				this.syncAutoTitle();
				this.renderModeSection();
			});
			modeButtons.push(btn);
		}

		// Title
		new Setting(contentEl).setName("Title").addText((text) => {
			this.titleInputEl = text.inputEl;
			text
				.setPlaceholder("Session or schedule name...")
				.setValue(this.title)
				.onChange((val) => {
					this.title = val;
					this.userEditedTitle = val.trim().length > 0;
				});
		});

		const colourSetting = new Setting(contentEl).setName("Colour");
		renderColourPickerControl(colourSetting.controlEl, this.colour, (val) => {
			this.colour = val;
		});

		// Date & Time card (supports single-day and multiday time-boxes)
		const timingWrap = contentEl.createDiv({ cls: "skyline-tb-timing-card" });
		const timingGrid = timingWrap.createDiv({ cls: "skyline-tb-timing-grid is-multiday" });

		const dateField = timingGrid.createDiv({ cls: "skyline-tb-field" });
		dateField.createEl("label", { text: "Start date" });
		const dateInput = dateField.createEl("input", {
			type: "date",
			cls: "skyline-tb-datetime-input",
			value: this.date,
		});

		const endDateField = timingGrid.createDiv({ cls: "skyline-tb-field" });
		endDateField.createEl("label", { text: "End date" });
		const endDateInput = endDateField.createEl("input", {
			type: "date",
			cls: "skyline-tb-datetime-input",
			value: this.endDate || this.date,
		});

		const startField = timingGrid.createDiv({ cls: "skyline-tb-field" });
		startField.createEl("label", { text: "Start time" });
		const startInput = startField.createEl("input", {
			type: "time",
			cls: "skyline-tb-datetime-input",
			value: this.startTime,
		});

		const endField = timingGrid.createDiv({ cls: "skyline-tb-field" });
		endField.createEl("label", { text: "End time" });
		const endInput = endField.createEl("input", {
			type: "time",
			cls: "skyline-tb-datetime-input",
			value: this.endTime,
		});

		const durationBar = timingWrap.createDiv({ cls: "skyline-tb-duration-bar" });
		const durationLabelEl = durationBar.createSpan({ cls: "skyline-tb-duration-label" });
		const quickDurations = durationBar.createDiv({ cls: "skyline-tb-duration-chips" });

		const computeDurationMinutes = (): number | null => {
			const sMins = parseTimeToMinutes(this.startTime);
			const eMins = parseTimeToMinutes(this.endTime);
			if (sMins === null || eMins === null) return null;
			const effEndDate = this.endDate && this.endDate > this.date ? this.endDate : this.date;
			let dayDiff = 0;
			if (effEndDate > this.date) {
				const sUtc = Date.parse(`${this.date}T00:00:00Z`);
				const eUtc = Date.parse(`${effEndDate}T00:00:00Z`);
				if (!Number.isNaN(sUtc) && !Number.isNaN(eUtc)) {
					dayDiff = Math.max(0, Math.round((eUtc - sUtc) / 86_400_000));
				}
			}
			const total = dayDiff * 1440 + (eMins - sMins);
			return total > 0 ? total : dayDiff === 0 && eMins <= sMins ? total + 1440 : null;
		};

		const syncDurationLabel = (): void => {
			const mins = computeDurationMinutes();
			if (mins === null || mins <= 0) {
				durationLabelEl.setText("");
				return;
			}
			const days = Math.floor(mins / 1440);
			const remAfterDays = mins % 1440;
			const hours = Math.floor(remAfterDays / 60);
			const remMins = remAfterDays % 60;
			const parts: string[] = [];
			if (days > 0) parts.push(`${days}d`);
			if (hours > 0) parts.push(`${hours}h`);
			if (remMins > 0) parts.push(`${remMins}m`);
			durationLabelEl.setText(`Duration: ${parts.join(" ") || "0m"}`);
		};

		const applyQuickDuration = (deltaMinutes: number): void => {
			const sMins = parseTimeToMinutes(this.startTime) ?? 9 * 60;
			const totalEnd = sMins + deltaMinutes;
			const extraDays = Math.floor(totalEnd / 1440);
			const endMinsOfDay = totalEnd % 1440;
			this.endTime = formatMinutesToHHMM(endMinsOfDay);
			endInput.value = this.endTime;
			this.endDate = extraDays > 0 ? shiftIsoDate(this.date, extraDays) : this.date;
			endDateInput.value = this.endDate;
			syncDurationLabel();
		};

		const durationPresets: ReadonlyArray<{ label: string; minutes?: number; allDay?: boolean }> = [
			{ label: "30m", minutes: 30 },
			{ label: "1h", minutes: 60 },
			{ label: "2h", minutes: 120 },
			{ label: "All day", allDay: true },
		];
		for (const preset of durationPresets) {
			const chip = quickDurations.createEl("button", {
				text: preset.label,
				cls: "skyline-tb-duration-chip",
				attr: { type: "button" },
			});
			chip.addEventListener("click", () => {
				if (preset.allDay) {
					this.startTime = "00:00";
					this.endTime = "00:00";
					this.endDate = shiftIsoDate(this.date, 1);
					startInput.value = this.startTime;
					endInput.value = this.endTime;
					endDateInput.value = this.endDate;
					syncDurationLabel();
				} else if (preset.minutes) {
					applyQuickDuration(preset.minutes);
				}
			});
		}

		dateInput.addEventListener("change", () => {
			const prevDate = this.date;
			this.date = dateInput.value;
			if (!this.endDate || this.endDate === prevDate || this.endDate < this.date) {
				this.endDate = this.date;
				endDateInput.value = this.endDate;
			}
			syncDurationLabel();
		});
		endDateInput.addEventListener("change", () => {
			this.endDate = endDateInput.value;
			syncDurationLabel();
		});
		startInput.addEventListener("change", () => {
			if (!startInput.value) return;
			const prevDuration = computeDurationMinutes();
			this.startTime = startInput.value;
			const sMins = parseTimeToMinutes(this.startTime);
			const eMins = parseTimeToMinutes(this.endTime);
			if (
				sMins !== null &&
				eMins !== null &&
				(!this.endDate || this.endDate === this.date) &&
				eMins <= sMins
			) {
				applyQuickDuration(prevDuration && prevDuration > 0 && prevDuration < 1440 ? prevDuration : 60);
				return;
			}
			syncDurationLabel();
		});
		endInput.addEventListener("change", () => {
			if (endInput.value) this.endTime = endInput.value;
			syncDurationLabel();
		});
		syncDurationLabel();

		// Timezone selector
		const defaultTz = resolveEffectiveTimezone(this.settings.defaultTimezone);
		const allZones = getAvailableTimezones([defaultTz, this.timezone]);

		new Setting(contentEl)
			.setName("Timezone")
			.setDesc(
				`Converted automatically to your default view timezone (${defaultTz}) on the Calendar.`
			)
			.addDropdown((dd) => {
				dd.addOption(defaultTz, `${defaultTz} (Default)`);
				for (const tz of allZones) {
					if (tz === defaultTz) continue;
					dd.addOption(tz, tz);
				}
				dd.setValue(this.timezone);
				dd.onChange((val) => {
					this.timezone = val;
				});
			});

		// Repeat weekdays
		const repeatWrap = contentEl.createDiv({ cls: "skyline-tb-repeat-wrap" });
		const repeatHeader = repeatWrap.createDiv({ cls: "skyline-tb-repeat-header" });
		repeatHeader.createSpan({
			text: "Repeat weekly (optional)",
			cls: "skyline-tb-repeat-label",
		});
		const presets = repeatHeader.createDiv({ cls: "skyline-tb-repeat-presets" });

		const dayBtns = new Map<WeekdayKey, HTMLButtonElement>();
		const syncDayButtons = (): void => {
			for (const [day, btn] of dayBtns.entries()) {
				btn.toggleClass("is-active", this.repeatDays.has(day));
			}
		};

		const makePreset = (label: string, days: WeekdayKey[]): void => {
			const b = presets.createEl("button", {
				text: label,
				cls: "skyline-btn-ghost skyline-tb-preset-btn",
				attr: { type: "button" },
			});
			b.addEventListener("click", () => {
				this.repeatDays = new Set(days);
				syncDayButtons();
			});
		};
		makePreset("Mon-Fri", ["mon", "tue", "wed", "thu", "fri"]);
		makePreset("Sat-Sun", ["sat", "sun"]);
		makePreset("Once", []);

		const dayRow = repeatWrap.createDiv({ cls: "skyline-tb-days-row" });
		for (const day of WEEKDAY_KEYS) {
			const btn = dayRow.createEl("button", {
				text: WEEKDAY_LABELS[day],
				cls: `skyline-tb-day-pill ${this.repeatDays.has(day) ? "is-active" : ""}`,
				attr: { type: "button" },
			});
			btn.addEventListener("click", () => {
				if (this.repeatDays.has(day)) {
					this.repeatDays.delete(day);
				} else {
					this.repeatDays.add(day);
				}
				syncDayButtons();
			});
			dayBtns.set(day, btn);
		}

		// Mode-specific configuration container
		this.modeSectionEl = contentEl.createDiv({ cls: "skyline-tb-mode-section" });
		this.renderModeSection();

		if (!isEdit) {
			new Setting(contentEl).setName("Session notes").addTextArea((area) => {
				area.inputEl.rows = 2;
				area
					.setPlaceholder("Optional notes...")
					.setValue(this.notes)
					.onChange((val) => {
						this.notes = val;
					});
			});
		}

		// Footer buttons
		const footer = contentEl.createDiv({ cls: "skyline-modal-actions skyline-tb-footer" });
		const leftActions = footer.createDiv({ cls: "skyline-tb-footer-left" });
		const rightActions = footer.createDiv({ cls: "skyline-tb-footer-right" });

		if (isEdit && this.defaults.existing) {
			const existing = this.defaults.existing;
			if (existing.repeatDays.length > 0 && this.defaults.occurrenceDateIso) {
				const skipBtn = leftActions.createEl("button", {
					text: `Skip ${this.defaults.occurrenceDateIso}`,
					attr: { type: "button" },
				});
				skipBtn.addEventListener("click", () => {
					void this.handleSkipOccurrence(existing, this.defaults.occurrenceDateIso!);
				});
			}

			const delBtn = leftActions.createEl("button", {
				text: existing.repeatDays.length > 0 ? "Delete series" : "Delete",
				cls: "mod-warning",
				attr: { type: "button" },
			});
			delBtn.addEventListener("click", () => {
				void this.handleDelete(existing);
			});
		}

		const cancelBtn = rightActions.createEl("button", {
			text: "Cancel",
			attr: { type: "button" },
		});
		cancelBtn.addEventListener("click", () => this.close());

		const saveBtn = rightActions.createEl("button", {
			text: isEdit ? "Save changes" : "Create time-box",
			cls: "mod-cta",
			attr: { type: "button" },
		});
		this.saveButtonEl = saveBtn;
		saveBtn.addEventListener("click", () => {
			void this.handleSubmit();
		});
	}

	private renderIdeaFocusSetting(container: HTMLElement): void {
		const selectedIdea = this.ideaId
			? this.ideas.find((i) => i.id === this.ideaId) ?? null
			: null;

		const setting = new Setting(container)
			.setName("Note")
			.setDesc("While active, Priorities shows this note and its linked tasks.")
			.addDropdown((dd) => {
				dd.addOption("", "Select a note...");
				for (const option of buildLinkableNoteOptions(this.ideas, this.projects)) {
					dd.addOption(option.id, option.label);
				}
				dd.setValue(this.ideaId);
				dd.onChange((val) => {
					this.ideaId = val;
					this.taskId = "";
					this.syncAutoTitle();
					this.renderModeSection();
				});
			});

		if (selectedIdea) {
			setting.addButton((btn) => {
				btn.setButtonText("Open").onClick(() => {
					this.close();
					void this.vaultService.openItem(selectedIdea.path);
				});
			});

			const linkedTasks = this.tasks
				.filter(
					(resolved) =>
						resolved.task.ideaId === selectedIdea.id && resolved.task.status !== "done"
				)
				.sort((a, b) => a.task.title.localeCompare(b.task.title));
			if (this.taskId && !linkedTasks.some((resolved) => resolved.task.id === this.taskId)) {
				this.taskId = "";
			}
			if (linkedTasks.length > 0) {
				new Setting(container)
					.setName("Task (optional)")
					.setDesc("Choose one task for a single-action Focus session.")
					.addDropdown((dd) => {
						dd.addOption("", "Whole note, choose when starting");
						for (const resolved of linkedTasks) {
							dd.addOption(resolved.task.id, resolved.task.title);
						}
						dd.setValue(this.taskId);
						dd.onChange((value) => {
							this.taskId = value;
							this.syncAutoTitle();
						});
					});
			}
		}
	}

	private renderUnifiedAttachmentSetting(container: HTMLElement): void {
		const projectById = new Map(this.projects.map((p) => [p.id, p]));
		const selectedIdea = this.ideaId
			? this.ideas.find((i) => i.id === this.ideaId) ?? null
			: null;
		const cleanNote = this.notePath.trim();
		const hasAttachment = Boolean(selectedIdea || cleanNote);

		let desc = "Attach any Markdown note from your vault.";
		if (selectedIdea) {
			const proj = selectedIdea.projectId ? projectById.get(selectedIdea.projectId) : null;
			desc = proj
				? `${proj.title} / ${selectedIdea.title}`
				: selectedIdea.title;
		} else if (cleanNote) {
			desc = cleanNote;
		}

		const setting = new Setting(container)
			.setName("Attached note (optional)")
			.setDesc(desc)
			.addButton((btn) => {
				btn.setButtonText(hasAttachment ? "Change" : "Choose").onClick(() => {
					new AttachmentSuggestModal(
						this.app,
						this.ideas,
						this.projects,
						(choice) => {
							if (choice.kind === "idea") {
								this.ideaId = choice.idea.id;
								this.notePath = "";
							} else {
								this.notePath = choice.file.path;
								this.ideaId = "";
							}
							this.renderModeSection();
						}
					).open();
				});
			});

		if (hasAttachment) {
			setting.addButton((btn) => {
				btn.setButtonText("Open").onClick(() => {
					const sourcePath = this.defaults.existing?.path ?? "";
					this.close();
					if (selectedIdea) {
						void this.vaultService.openItem(selectedIdea.path);
					} else {
						void this.vaultService.openLinkedNote(cleanNote, sourcePath);
					}
				});
			});
			setting.addButton((btn) => {
				btn.setButtonText("Clear").onClick(() => {
					this.ideaId = "";
					this.notePath = "";
					this.renderModeSection();
				});
			});
		}
	}

	private renderModeSection(): void {
		const container = this.modeSectionEl;
		if (!container) return;
		container.empty();

		if (this.mode === "idea") {
			this.renderIdeaFocusSetting(container);
			return;
		}

		if (this.mode === "projects") {
			container.createDiv({
				text: "Project filter rules",
				cls: "skyline-tb-rules-heading",
			});
			container.createEl("p", {
				text: "Set each project to Neither (default), Include, or Exclude. If any project is Included, only Included projects appear in Priorities and Projects during these hours. If only Exclusions are set, everything except Excluded projects appears.",
				cls: "skyline-tb-rules-desc",
			});

			const list = container.createDiv({ cls: "skyline-tb-rules-list" });
			const entries: Array<{ key: string; label: string }> = [
				...this.projects
					.filter((p) => p.status === "active")
					.map((p) => ({ key: p.id, label: p.title })),
				{ key: UNASSIGNED_ROW_KEY, label: `${UNASSIGNED_LABEL} & standalone tasks` },
			];

			for (const entry of entries) {
				const row = list.createDiv({ cls: "skyline-tb-rule-row" });
				row.createSpan({ text: entry.label, cls: "skyline-tb-rule-name" });
				const seg = row.createDiv({ cls: "skyline-tb-rule-seg" });

				const states: Array<{ value: ProjectHourRuleState; label: string }> = [
					{ value: "neither", label: "Neither" },
					{ value: "include", label: "Include" },
					{ value: "exclude", label: "Exclude" },
				];
				const current = this.projectRules.get(entry.key) ?? "neither";
				const segBtns: HTMLButtonElement[] = [];

				for (const st of states) {
					const btn = seg.createEl("button", {
						text: st.label,
						cls: `skyline-tb-rule-btn is-${st.value} ${current === st.value ? "is-active" : ""}`,
						attr: { type: "button" },
					});
					btn.addEventListener("click", () => {
						if (st.value === "neither") {
							this.projectRules.delete(entry.key);
						} else {
							this.projectRules.set(entry.key, st.value);
						}
						for (const b of segBtns) b.removeClass("is-active");
						btn.addClass("is-active");
					});
					segBtns.push(btn);
				}
			}
			this.renderUnifiedAttachmentSetting(container);
			return;
		}

		if (this.mode === "event") {
			container.createEl("p", {
				text: "A general calendar event. Optionally attach a vault note for quick reference.",
				cls: "skyline-tb-rules-desc",
			});
			this.renderUnifiedAttachmentSetting(container);
			return;
		}

		// Play mode
		container.createEl("p", {
			text: "Leave this free-time slot open now. Click Pick note on the Calendar when you are ready, and Skyline will help you choose an eligible note. For recurring Play blocks, picking a note assigns it only to that single day.",
			cls: "skyline-tb-rules-desc",
		});
		this.renderUnifiedAttachmentSetting(container);
	}

	private async handleSkipOccurrence(
		existing: SkylineTimebox,
		sourceDateIso: string
	): Promise<void> {
		try {
			await this.vaultService.skipTimeboxDate(existing, sourceDateIso);
			new Notice(`Skipped ${sourceDateIso} for "${existing.title}".`);
			this.close();
			this.onSuccess();
		} catch (err) {
			new Notice(err instanceof Error ? err.message : String(err));
		}
	}

	private async handleDelete(existing: SkylineTimebox): Promise<void> {
		try {
			await this.vaultService.deleteTimebox(existing);
			this.close();
			this.onSuccess();
		} catch (err) {
			new Notice(err instanceof Error ? err.message : String(err));
		}
	}

	private async handleSubmit(): Promise<void> {
		if (this.submitting) return;
		const startMins = parseTimeToMinutes(this.startTime);
		const endMins = parseTimeToMinutes(this.endTime);
		if (startMins === null || endMins === null) {
			new Notice("Please enter valid start and end times (HH:mm).");
			return;
		}
		const cleanDate = this.date.trim();
		const cleanEndDate = this.endDate.trim();
		const isMultiday = Boolean(cleanDate && cleanEndDate && cleanEndDate > cleanDate);

		if (cleanDate && cleanEndDate && cleanEndDate < cleanDate) {
			new Notice("End date cannot be earlier than start date.");
			return;
		}
		if (!isMultiday && startMins === endMins) {
			new Notice("Start and end times cannot be the same on a single day.");
			return;
		}
		if (this.repeatDays.size === 0 && !cleanDate) {
			new Notice("Please choose a date or select recurring weekdays.");
			return;
		}
		const effectiveMode: TimeboxMode =
			this.mode === "idea" && !this.ideaId && !this.taskId ? "play" : this.mode;

		const includedProjects: string[] = [];
		const excludedProjects: string[] = [];
		if (effectiveMode === "projects") {
			for (const [key, state] of this.projectRules.entries()) {
				if (state === "include") includedProjects.push(key);
				else if (state === "exclude") excludedProjects.push(key);
			}
			if (includedProjects.length === 0 && excludedProjects.length === 0) {
				new Notice("Include or exclude at least one project for a Project time-box.");
				return;
			}
		}

		const repeatDays = WEEKDAY_KEYS.filter((d) => this.repeatDays.has(d));
		const cleanTitle = this.title.trim() || this.computeDefaultTitle();
		this.submitting = true;
		if (this.saveButtonEl) this.saveButtonEl.disabled = true;

		try {
			if (this.defaults.existing) {
				await this.vaultService.updateTimebox(this.defaults.existing, {
					title: cleanTitle,
					mode: effectiveMode,
					colour: this.colour,
					date: cleanDate || null,
					endDate: isMultiday ? cleanEndDate : null,
					startTime: this.startTime,
					endTime: this.endTime,
					timezone: this.timezone,
					repeatDays,
					ideaId: this.ideaId || null,
					taskId: effectiveMode === "idea" ? this.taskId || null : null,
					notePath: this.notePath.trim() || null,
					includedProjects,
					excludedProjects,
				});
				new Notice(`Updated time-box "${cleanTitle}".`);
			} else {
				await this.vaultService.createTimebox({
					title: cleanTitle,
					mode: effectiveMode,
					colour: this.colour,
					date: cleanDate || null,
					endDate: isMultiday ? cleanEndDate : null,
					startTime: this.startTime,
					endTime: this.endTime,
					timezone: this.timezone,
					repeatDays,
					ideaId: this.ideaId || null,
					taskId: effectiveMode === "idea" ? this.taskId || null : null,
					notePath: this.notePath.trim() || null,
					includedProjects,
					excludedProjects,
					notes: this.notes,
				});
				new Notice(`Created time-box "${cleanTitle}".`);
			}
			this.close();
			this.onSuccess();
		} catch (err) {
			new Notice(err instanceof Error ? err.message : String(err));
		} finally {
			this.submitting = false;
			if (this.saveButtonEl) this.saveButtonEl.disabled = false;
		}
	}
}
