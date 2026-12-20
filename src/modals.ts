import { App, DropdownComponent, Modal, Notice, Setting } from "obsidian";
import { renderColourPickerControl } from "./colourPicker";
import { normalizeTags } from "./parser";
import { getProjectWorkflowColumns } from "./projectColumns";
import { applyActiveSkylineTheme } from "./themes";
import {
	Priority,
	ProjectStatus,
	SkylineColour,
	SkylineIdea,
	SkylineProject,
	SkylineSettings,
	TaskBucket,
	TaskStatus,
	UNASSIGNED_LABEL,
} from "./types";
import { VaultService } from "./vaultService";

const UNASSIGNED_VALUE = "__unassigned__";
const STANDALONE_IDEA_VALUE = "__standalone__";
const NEW_PROJECT_VALUE = "__new_project__";

export function formatIdeaOptionLabel(
	idea: SkylineIdea,
	projectById: Map<string, SkylineProject>
): string {
	const proj = idea.projectId ? projectById.get(idea.projectId) : null;
	const base = proj ? `${proj.title} / ${idea.title}` : `${UNASSIGNED_LABEL} / ${idea.title}`;
	return idea.status ? `${base} (${idea.status})` : base;
}

export interface LinkableNoteOption {
	id: string;
	label: string;
}

/** Builds a sorted list of both project notes and regular notes for note-linking dropdowns. */
export function buildLinkableNoteOptions(
	ideas: SkylineIdea[],
	projects: SkylineProject[]
): LinkableNoteOption[] {
	const projectById = new Map(projects.map((p) => [p.id, p]));
	const options: LinkableNoteOption[] = [];

	for (const project of projects) {
		if (!project.path) continue;
		options.push({
			id: project.id,
			label: `${project.title} (Project)`,
		});
	}

	for (const idea of ideas) {
		options.push({
			id: idea.id,
			label: formatIdeaOptionLabel(idea, projectById),
		});
	}

	options.sort((a, b) =>
		a.label.localeCompare(b.label, undefined, { sensitivity: "base", numeric: true })
	);
	return options;
}

export interface QuickAddIdeaDefaults {
	projectId?: string | null;
	groupPath?: string;
	status?: string;
	inPriorities?: boolean;
	colour?: SkylineColour;
}

export class QuickAddIdeaModal extends Modal {
	private titleText = "";
	private selectedProjectId: string | null;
	private groupPath: string;
	private selectedStatus: string;
	private selectedColour: SkylineColour;
	private inPriorities: boolean;
	private startDate = "";
	private dueDate = "";
	private estimate = "";
	private tagsInput = "";
	private notesText = "";

	constructor(
		app: App,
		private readonly vaultService: VaultService,
		private readonly settings: SkylineSettings,
		private readonly projects: SkylineProject[],
		private readonly projectGroups: Map<string, string[]>,
		defaults: QuickAddIdeaDefaults = {},
		private readonly onCreated?: () => void
	) {
		super(app);
		this.selectedProjectId =
			defaults.projectId !== undefined
				? defaults.projectId
				: projects[0]?.id ?? null;
		this.groupPath = defaults.groupPath ?? "";
		const availableColumns = getProjectWorkflowColumns(
			settings,
			this.getSelectedProject()?.folderName ?? null
		);
		this.selectedStatus =
			defaults.status && availableColumns.includes(defaults.status)
				? defaults.status
				: availableColumns[0] ?? settings.columns[0] ?? "Current";
		this.selectedColour = defaults.colour ?? "";
		this.inPriorities = defaults.inPriorities ?? false;
	}

	private getSelectedProject(): SkylineProject | null {
		if (!this.selectedProjectId) return null;
		return this.projects.find((p) => p.id === this.selectedProjectId) ?? null;
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		new Setting(contentEl).setName("New note").setHeading();

		let groupInputEl: HTMLInputElement | null = null;
		let datalistEl: HTMLDataListElement | null = null;
		let groupSettingEl: HTMLElement | null = null;
		let statusDropdown: DropdownComponent | null = null;

		const updateGroupSuggestions = (): void => {
			if (!datalistEl || !groupSettingEl || !groupInputEl) return;
			datalistEl.empty();
			const proj = this.getSelectedProject();
			if (!proj) {
				groupSettingEl.addClass("skyline-is-hidden");
				groupInputEl.value = "";
				this.groupPath = "";
				return;
			}
			groupSettingEl.removeClass("skyline-is-hidden");
			const groups = this.projectGroups.get(proj.folderName) ?? [];
			for (const g of groups) {
				datalistEl.createEl("option", { value: g });
			}
		};

		const updateStatusOptions = (): void => {
			if (!statusDropdown) return;
			const availableColumns = getProjectWorkflowColumns(
				this.settings,
				this.getSelectedProject()?.folderName ?? null
			);
			if (!availableColumns.includes(this.selectedStatus)) {
				this.selectedStatus = availableColumns[0] ?? this.settings.columns[0] ?? "Current";
			}
			statusDropdown.selectEl.empty();
			for (const column of availableColumns) {
				statusDropdown.addOption(column, column);
			}
			statusDropdown.setValue(this.selectedStatus);
		};

		new Setting(contentEl).setName("Title").addText((text) => {
			text.setPlaceholder("Note title");
			text.onChange((val) => {
				this.titleText = val;
			});
			text.inputEl.addClass("skyline-input-full");
			text.inputEl.addEventListener("keydown", (e: KeyboardEvent) => {
				if (e.key === "Enter" && !e.shiftKey) {
					e.preventDefault();
					void this.submit(false);
				}
			});
			window.setTimeout(() => text.inputEl.focus(), 20);
		});

		new Setting(contentEl).setName("Project").addDropdown((dropdown) => {
			dropdown.addOption(UNASSIGNED_VALUE, UNASSIGNED_LABEL);
			for (const proj of this.projects) {
				dropdown.addOption(proj.id, proj.title);
			}
			dropdown.setValue(this.selectedProjectId ?? UNASSIGNED_VALUE);
			dropdown.onChange((val) => {
				this.selectedProjectId = val === UNASSIGNED_VALUE ? null : val;
				updateGroupSuggestions();
				updateStatusOptions();
			});
		});

		const groupSetting = new Setting(contentEl)
			.setName("Group folder")
			.setDesc("Optional subfolder path inside the project (for example, YouTube/Shorts).");
		groupSettingEl = groupSetting.settingEl;
		groupSetting.addText((text) => {
			text.setPlaceholder("Root of project (ungrouped)");
			text.setValue(this.groupPath);
			text.onChange((val) => {
				this.groupPath = val;
			});
			groupInputEl = text.inputEl;
			groupInputEl.addClass("skyline-input-full");
			const listId = "skyline-group-suggestions";
			datalistEl = contentEl.createEl("datalist", { attr: { id: listId } });
			groupInputEl.setAttribute("list", listId);
		});
		updateGroupSuggestions();

		new Setting(contentEl).setName("Status").addDropdown((dropdown) => {
			statusDropdown = dropdown;
			updateStatusOptions();
			dropdown.onChange((val) => {
				this.selectedStatus = val;
			});
		});

		new Setting(contentEl)
			.setName("Tags")
			.setDesc("Comma or space separated (for example, design, v1). Each tag is shown as a coloured pill.")
			.addText((text) => {
				text.setPlaceholder("e.g. writing, v1");
				text.inputEl.addClass("skyline-input-full");
				text.onChange((val) => {
					this.tagsInput = val;
				});
			});

		const colourSetting = new Setting(contentEl).setName("Colour");
		renderColourPickerControl(colourSetting.controlEl, this.selectedColour, (val) => {
			this.selectedColour = val;
		});

		new Setting(contentEl)
			.setName("Show in Priorities")
			.setDesc("Pin this note to Priorities.")
			.addToggle((toggle) => {
				toggle.setValue(this.inPriorities).onChange((val) => {
					this.inPriorities = val;
				});
			});

		new Setting(contentEl).setName("Start date").addText((text) => {
			text.inputEl.type = "date";
			text.onChange((val) => {
				this.startDate = val;
			});
		});

		new Setting(contentEl).setName("Due date").addText((text) => {
			text.inputEl.type = "date";
			text.onChange((val) => {
				this.dueDate = val;
			});
		});

		new Setting(contentEl)
			.setName("Estimate")
			.setDesc("Optional effort estimate (for example, 30m or 3h).")
			.addText((text) => {
				text.setPlaceholder("e.g. 2h");
				text.onChange((val) => {
					this.estimate = val;
				});
			});

		new Setting(contentEl)
			.setName("Content")
			.setDesc("Optional Markdown body.")
			.addTextArea((area) => {
				area.setPlaceholder("Write content for this note...");
				area.inputEl.rows = 3;
				area.inputEl.addClass("skyline-textarea-full");
				area.onChange((val) => {
					this.notesText = val;
				});
			});

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		footer
			.createEl("button", { text: "Add and open" })
			.addEventListener("click", () => void this.submit(true));
		footer
			.createEl("button", { text: "Add note", cls: "mod-cta" })
			.addEventListener("click", () => void this.submit(false));
	}

	private async submit(openAfter: boolean): Promise<void> {
		if (!this.titleText.trim()) {
			new Notice("Please enter a note title.");
			return;
		}
		try {
			const proj = this.getSelectedProject();
			const file = await this.vaultService.createIdea({
				title: this.titleText,
				project: proj,
				groupPath: proj ? this.groupPath : "",
				status: this.selectedStatus,
				colour: this.selectedColour,
				inPriorities: this.inPriorities,
				start: this.startDate,
				due: this.dueDate,
				estimate: this.estimate,
				tags: normalizeTags(this.tagsInput),
				notes: this.notesText,
			});
			this.close();
			this.onCreated?.();
			if (openAfter) {
				await this.vaultService.openItem(file.path, false);
			} else {
				new Notice(`Added note "${file.basename}".`);
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(msg);
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export class EditTagsModal extends Modal {
	private tagsInput: string;

	constructor(
		app: App,
		private readonly heading: string,
		private readonly description: string,
		initialTags: string[],
		private readonly onSave: (tags: string[]) => void
	) {
		super(app);
		this.tagsInput = initialTags.join(", ");
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		new Setting(contentEl).setName(this.heading).setHeading();
		new Setting(contentEl)
			.setName("Tags")
			.setDesc(this.description)
			.addText((text) => {
				text.setPlaceholder("e.g. writing, v1");
				text.setValue(this.tagsInput);
				text.inputEl.addClass("skyline-input-full");
				text.onChange((val) => {
					this.tagsInput = val;
				});
				text.inputEl.addEventListener("keydown", (e: KeyboardEvent) => {
					if (e.key === "Enter" && !e.shiftKey) {
						e.preventDefault();
						this.submit();
					}
				});
				window.setTimeout(() => text.inputEl.focus(), 20);
			});

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		footer
			.createEl("button", { text: "Save tags", cls: "mod-cta" })
			.addEventListener("click", () => this.submit());
	}

	private submit(): void {
		const tags = normalizeTags(this.tagsInput);
		this.close();
		this.onSave(tags);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export interface QuickAddTaskDefaults {
	ideaId?: string | null;
	status?: TaskStatus;
	bucket?: TaskBucket;
	colour?: SkylineColour;
}

export class QuickAddTaskModal extends Modal {
	private titleText = "";
	private selectedIdeaId: string | null;
	private selectedStatus: TaskStatus;
	private selectedBucket: TaskBucket;
	private selectedPriority: Priority;
	private selectedColour: SkylineColour;
	private startDate = "";
	private dueDate = "";

	constructor(
		app: App,
		private readonly vaultService: VaultService,
		settings: SkylineSettings,
		private readonly ideas: SkylineIdea[],
		private readonly projects: SkylineProject[],
		defaults: QuickAddTaskDefaults = {},
		private readonly onCreated?: () => void
	) {
		super(app);
		this.selectedIdeaId = defaults.ideaId ?? null;
		this.selectedStatus = defaults.status ?? "todo";
		this.selectedBucket = defaults.bucket ?? "next";
		this.selectedPriority = settings.defaultPriority;
		this.selectedColour = defaults.colour ?? "";
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		new Setting(contentEl).setName("New task").setHeading();

		new Setting(contentEl).setName("Title").addText((text) => {
			text.setPlaceholder("Action item to complete");
			text.inputEl.addClass("skyline-input-full");
			text.onChange((val) => {
				this.titleText = val;
			});
			text.inputEl.addEventListener("keydown", (e: KeyboardEvent) => {
				if (e.key === "Enter" && !e.shiftKey) {
					e.preventDefault();
					void this.submit(false);
				}
			});
			window.setTimeout(() => text.inputEl.focus(), 20);
		});

		let linkedDropdown: HTMLSelectElement | null = null;
		let clearLinkedBtnEl: HTMLElement | null = null;
		const syncClearLinkedBtn = (): void => {
			if (!clearLinkedBtnEl) return;
			const isNone = this.selectedIdeaId === null;
			clearLinkedBtnEl.toggleClass("is-disabled", isNone);
			clearLinkedBtnEl.setAttribute("aria-disabled", isNone ? "true" : "false");
		};

		new Setting(contentEl)
			.setName("Linked note")
			.setDesc("Project is derived automatically from the linked note.")
			.addDropdown((dropdown) => {
				linkedDropdown = dropdown.selectEl;
				dropdown.addOption(STANDALONE_IDEA_VALUE, "None (standalone task)");
				for (const option of buildLinkableNoteOptions(this.ideas, this.projects)) {
					dropdown.addOption(option.id, option.label);
				}
				dropdown.setValue(this.selectedIdeaId ?? STANDALONE_IDEA_VALUE);
				dropdown.onChange((val) => {
					this.selectedIdeaId = val === STANDALONE_IDEA_VALUE ? null : val;
					syncClearLinkedBtn();
				});
			})
			.addExtraButton((btn) => {
				clearLinkedBtnEl = btn.extraSettingsEl;
				btn.setIcon("x")
					.setTooltip("Reset linked note to none")
					.onClick(() => {
						if (this.selectedIdeaId === null) return;
						this.selectedIdeaId = null;
						if (linkedDropdown) linkedDropdown.value = STANDALONE_IDEA_VALUE;
						syncClearLinkedBtn();
					});
				syncClearLinkedBtn();
			});

		new Setting(contentEl).setName("Bucket").addDropdown((dropdown) => {
			dropdown.addOption("current", "Current");
			dropdown.addOption("next", "Next");
			dropdown.setValue(this.selectedBucket);
			dropdown.onChange((val) => {
				this.selectedBucket = val as TaskBucket;
			});
		});

		new Setting(contentEl).setName("Status").addDropdown((dropdown) => {
			dropdown.addOption("todo", "Todo");
			dropdown.addOption("in-progress", "In progress");
			dropdown.addOption("done", "Done");
			dropdown.setValue(this.selectedStatus);
			dropdown.onChange((val) => {
				this.selectedStatus = val as TaskStatus;
			});
		});

		new Setting(contentEl).setName("Priority").addDropdown((dropdown) => {
			dropdown.addOption("", "None");
			dropdown.addOption("low", "Low");
			dropdown.addOption("medium", "Medium");
			dropdown.addOption("high", "High");
			dropdown.setValue(this.selectedPriority);
			dropdown.onChange((val) => {
				this.selectedPriority = val as Priority;
			});
		});

		const colourSetting = new Setting(contentEl).setName("Colour");
		renderColourPickerControl(colourSetting.controlEl, this.selectedColour, (val) => {
			this.selectedColour = val;
		});

		new Setting(contentEl)
			.setName("Start date")
			.setDesc(
				"Shown on Calendar in the task colour. Appears in Next when far away and in Current when approaching or on the start day."
			)
			.addText((text) => {
				text.inputEl.type = "date";
				text.onChange((val) => {
					this.startDate = val;
				});
			});

		new Setting(contentEl).setName("Due date").addText((text) => {
			text.inputEl.type = "date";
			text.onChange((val) => {
				this.dueDate = val;
			});
		});

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		footer
			.createEl("button", { text: "Add and open" })
			.addEventListener("click", () => void this.submit(true));
		footer
			.createEl("button", { text: "Add task", cls: "mod-cta" })
			.addEventListener("click", () => void this.submit(false));
	}

	private async submit(openAfter: boolean): Promise<void> {
		if (!this.titleText.trim()) {
			new Notice("Please enter a task title.");
			return;
		}
		try {
			const file = await this.vaultService.createTask({
				title: this.titleText,
				status: this.selectedStatus,
				bucket: this.selectedBucket,
				ideaId: this.selectedIdeaId,
				priority: this.selectedPriority,
				colour: this.selectedColour,
				start: this.startDate,
				due: this.dueDate,
			});
			this.close();
			this.onCreated?.();
			if (openAfter) {
				await this.vaultService.openItem(file.path, false);
			} else {
				new Notice(`Added task "${file.basename}".`);
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(msg);
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export class ProjectModal extends Modal {
	private nameText: string;
	private outcomeText: string;
	private statusValue: ProjectStatus;
	private colourValue: SkylineColour;

	constructor(
		app: App,
		private readonly vaultService: VaultService,
		private readonly existingProject: SkylineProject | null = null,
		private readonly onSaved?: (
			projectName: string,
			renamedFromFolder?: string,
			isNewProject?: boolean,
			project?: SkylineProject
		) => void,
		private readonly onRequestDelete?: (project: SkylineProject) => void
	) {
		super(app);
		this.nameText = existingProject ? existingProject.title : "";
		this.outcomeText = existingProject ? existingProject.outcome : "";
		this.statusValue = existingProject ? existingProject.status : "active";
		this.colourValue = existingProject?.colour ?? "";
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		const existing = this.existingProject;
		const isEditing = existing !== null;
		new Setting(contentEl)
			.setName(existing ? `Edit project "${existing.title}"` : "New project")
			.setHeading();

		new Setting(contentEl)
			.setName("Title")
			.setDesc(
				isEditing
					? "Renames the project folder and project note inside your Skyline root folder."
					: "Creates a project folder and project note inside your Skyline root folder."
			)
			.addText((text) => {
				text.setPlaceholder("e.g. Content, Product Launch, Roadmap");
				text.setValue(this.nameText);
				text.inputEl.addClass("skyline-input-full");
				text.onChange((val) => {
					this.nameText = val;
				});
				text.inputEl.addEventListener("keydown", (e: KeyboardEvent) => {
					if (e.key === "Enter") {
						e.preventDefault();
						void this.submit();
					}
				});
				window.setTimeout(() => text.inputEl.focus(), 20);
			});

		new Setting(contentEl)
			.setName("Outcome")
			.setDesc("Optional clear goal or desired outcome for this project.")
			.addText((text) => {
				text.setPlaceholder("e.g. Weekly video series live");
				text.setValue(this.outcomeText);
				text.inputEl.addClass("skyline-input-full");
				text.onChange((val) => {
					this.outcomeText = val;
				});
			});

		new Setting(contentEl).setName("Status").addDropdown((dropdown) => {
			dropdown.addOption("active", "Active");
			dropdown.addOption("archived", "Archived");
			dropdown.setValue(this.statusValue);
			dropdown.onChange((val) => {
				this.statusValue = val as ProjectStatus;
			});
		});

		const projColourSetting = new Setting(contentEl).setName("Colour");
		renderColourPickerControl(projColourSetting.controlEl, this.colourValue, (val) => {
			this.colourValue = val;
		});

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer skyline-tb-footer" });
		const leftActions = footer.createDiv({ cls: "skyline-tb-footer-left" });
		if (isEditing && this.existingProject && this.onRequestDelete) {
			const projectToDelete = this.existingProject;
			const deleteBtn = leftActions.createEl("button", {
				text: "Delete project",
				cls: "mod-warning",
				attr: { type: "button" },
			});
			deleteBtn.addEventListener("click", () => {
				this.close();
				this.onRequestDelete?.(projectToDelete);
			});
		}

		const rightActions = footer.createDiv({ cls: "skyline-tb-footer-right" });
		rightActions.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		const submitBtn = rightActions.createEl("button", {
			text: isEditing ? "Save project" : "Create project",
			cls: "mod-cta",
		});
		submitBtn.addEventListener("click", () => void this.submit());
	}

	private async submit(): Promise<void> {
		try {
			if (this.existingProject) {
				const updated = await this.vaultService.updateProject(this.existingProject, {
					title: this.nameText,
					outcome: this.outcomeText,
					status: this.statusValue,
					colour: this.colourValue,
				});
				this.close();
				new Notice(`Updated project "${updated.title}".`);
				this.onSaved?.(updated.folderName, updated.renamedFromFolder);
			} else {
				const created = await this.vaultService.createProject({
					title: this.nameText,
					outcome: this.outcomeText,
					status: this.statusValue,
					colour: this.colourValue,
				});
				this.close();
				new Notice(`Created project "${created.title}".`);
				this.onSaved?.(created.title, undefined, true, created);
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(msg);
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export class DeleteProjectModal extends Modal {
	constructor(
		app: App,
		private readonly project: SkylineProject,
		private readonly onConfirm: () => Promise<void>
	) {
		super(app);
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		new Setting(contentEl).setName(`Delete project "${this.project.title}"?`).setHeading();
		contentEl.createEl("p", {
			text: `This will move the folder "${this.project.folderPath}" and all notes inside it to the system trash. Linked tasks in your Tasks folder will remain untouched as standalone tasks.`,
		});

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer
			.createEl("button", { text: "Cancel", attr: { type: "button" } })
			.addEventListener("click", () => this.close());

		const confirmBtn = footer.createEl("button", {
			text: "Delete project",
			cls: "mod-warning",
			attr: { type: "button" },
		});
		confirmBtn.addEventListener("click", () => {
			void (async () => {
				try {
					await this.onConfirm();
					this.close();
				} catch (err) {
					new Notice(err instanceof Error ? err.message : String(err));
				}
			})();
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export class TextPromptModal extends Modal {
	private value: string;

	constructor(
		app: App,
		private readonly options: {
			heading: string;
			fieldLabel: string;
			description?: string;
			placeholder?: string;
			initialValue?: string;
			submitLabel: string;
			onSubmit: (value: string) => Promise<void>;
		}
	) {
		super(app);
		this.value = options.initialValue ?? "";
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		new Setting(contentEl).setName(this.options.heading).setHeading();

		const field = new Setting(contentEl).setName(this.options.fieldLabel);
		if (this.options.description) {
			field.setDesc(this.options.description);
		}
		field.addText((text) => {
			if (this.options.placeholder) {
				text.setPlaceholder(this.options.placeholder);
			}
			text.setValue(this.value);
			text.inputEl.addClass("skyline-input-full");
			text.onChange((val) => {
				this.value = val;
			});
			text.inputEl.addEventListener("keydown", (e: KeyboardEvent) => {
				if (e.key === "Enter") {
					e.preventDefault();
					void this.submit();
				}
			});
			window.setTimeout(() => {
				text.inputEl.focus();
				text.inputEl.select();
			}, 20);
		});

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		footer
			.createEl("button", { text: this.options.submitLabel, cls: "mod-cta" })
			.addEventListener("click", () => void this.submit());
	}

	private async submit(): Promise<void> {
		try {
			await this.options.onSubmit(this.value);
			this.close();
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(msg);
		}
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export class MoveIdeaModal extends Modal {
	private targetStatus: string;
	private targetProjectId: string | null;
	private targetGroup: string;
	private projects: SkylineProject[];

	constructor(
		app: App,
		private readonly idea: SkylineIdea,
		private readonly vaultService: VaultService,
		private readonly settings: SkylineSettings,
		projects: SkylineProject[],
		private readonly projectGroups: Map<string, string[]>
	) {
		super(app);
		this.projects = [...projects];
		this.targetProjectId = idea.projectId;
		const availableColumns = getProjectWorkflowColumns(
			settings,
			this.getTargetProject()?.folderName ?? null
		);
		this.targetStatus = availableColumns.includes(idea.status)
			? idea.status
			: availableColumns[0] ?? idea.status;
		this.targetGroup = idea.groupPath;
	}

	private getTargetProject(): SkylineProject | null {
		if (!this.targetProjectId) return null;
		return this.projects.find((p) => p.id === this.targetProjectId) ?? null;
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		new Setting(contentEl).setName(`Move "${this.idea.title}"`).setHeading();

		let groupInputEl: HTMLInputElement | null = null;
		let datalistEl: HTMLDataListElement | null = null;
		let groupSettingEl: HTMLElement | null = null;
		let statusDropdown: DropdownComponent | null = null;
		let projectDropdown: DropdownComponent | null = null;

		const refreshGroups = (): void => {
			if (!datalistEl || !groupSettingEl || !groupInputEl) return;
			datalistEl.empty();
			const proj = this.getTargetProject();
			if (!proj) {
				groupSettingEl.addClass("skyline-is-hidden");
				groupInputEl.value = "";
				this.targetGroup = "";
				return;
			}
			groupSettingEl.removeClass("skyline-is-hidden");
			const groups = this.projectGroups.get(proj.folderName) ?? [];
			for (const g of groups) {
				datalistEl.createEl("option", { value: g });
			}
		};

		const refreshStatuses = (): void => {
			if (!statusDropdown) return;
			const availableColumns = getProjectWorkflowColumns(
				this.settings,
				this.getTargetProject()?.folderName ?? null
			);
			if (!availableColumns.includes(this.targetStatus)) {
				this.targetStatus = availableColumns[0] ?? this.targetStatus;
			}
			statusDropdown.selectEl.empty();
			for (const column of availableColumns) {
				statusDropdown.addOption(column, column);
			}
			statusDropdown.setValue(this.targetStatus);
		};

		const refreshProjectOptions = (): void => {
			if (!projectDropdown) return;
			projectDropdown.selectEl.empty();
			projectDropdown.addOption(UNASSIGNED_VALUE, UNASSIGNED_LABEL);
			projectDropdown.addOption(NEW_PROJECT_VALUE, "+ New project...");
			for (const proj of this.projects) {
				projectDropdown.addOption(proj.id, proj.title);
			}
			const selectedValue =
				this.targetProjectId &&
				this.projects.some((project) => project.id === this.targetProjectId)
					? this.targetProjectId
					: UNASSIGNED_VALUE;
			projectDropdown.setValue(selectedValue);
		};

		new Setting(contentEl).setName("Project").addDropdown((dropdown) => {
			projectDropdown = dropdown;
			refreshProjectOptions();
			dropdown.onChange((val) => {
				if (val === NEW_PROJECT_VALUE) {
					dropdown.setValue(this.targetProjectId ?? UNASSIGNED_VALUE);
					new ProjectModal(
						this.app,
						this.vaultService,
						null,
						(_folderName, _renamedFrom, _isNewProject, created) => {
							if (!created) return;
							this.projects = [...this.projects, created];
							this.targetProjectId = created.id;
							this.targetGroup = "";
							if (groupInputEl) groupInputEl.value = "";
							refreshProjectOptions();
							refreshGroups();
							refreshStatuses();
						}
					).open();
					return;
				}
				const nextProjId = val === UNASSIGNED_VALUE ? null : val;
				const nextProj = nextProjId
					? this.projects.find((p) => p.id === nextProjId) ?? null
					: null;
				if (nextProjId !== this.targetProjectId && nextProj !== null) {
					const nextGroups = this.projectGroups.get(nextProj.folderName) ?? [];
					if (!nextGroups.includes(this.targetGroup)) {
						this.targetGroup = "";
						if (groupInputEl) groupInputEl.value = "";
					}
				}
				this.targetProjectId = nextProjId;
				refreshGroups();
				refreshStatuses();
			});
		});

		const groupSetting = new Setting(contentEl)
			.setName("Group folder")
			.setDesc("Leave blank to place directly in the project root.");
		groupSettingEl = groupSetting.settingEl;
		groupSetting.addText((text) => {
			text.setPlaceholder("Root of project (ungrouped)");
			text.setValue(this.targetGroup);
			text.onChange((val) => {
				this.targetGroup = val;
			});
			groupInputEl = text.inputEl;
			groupInputEl.addClass("skyline-input-full");
			const listId = "skyline-move-group-suggestions";
			datalistEl = contentEl.createEl("datalist", { attr: { id: listId } });
			groupInputEl.setAttribute("list", listId);
		});
		refreshGroups();

		new Setting(contentEl).setName("Status").addDropdown((dropdown) => {
			statusDropdown = dropdown;
			refreshStatuses();
			dropdown.onChange((val) => {
				this.targetStatus = val;
			});
		});

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		footer
			.createEl("button", { text: "Move note", cls: "mod-cta" })
			.addEventListener("click", () => {
				void (async () => {
					const proj = this.getTargetProject();
					await this.vaultService.moveIdea({
						idea: this.idea,
						targetStatus: this.targetStatus,
						targetProject: proj,
						explicitGroupPath: proj ? this.targetGroup : "",
					});
					this.close();
				})();
			});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

const KEEP_STATUS_VALUE = "__skyline_keep_status__";

export class BulkMoveNotesModal extends Modal {
	private targetProjectId: string | null;
	private targetGroup = "";
	private targetStatus = KEEP_STATUS_VALUE;

	constructor(
		app: App,
		private readonly ideas: SkylineIdea[],
		private readonly vaultService: VaultService,
		private readonly settings: SkylineSettings,
		private readonly projects: SkylineProject[],
		private readonly projectGroups: Map<string, string[]>,
		private readonly onMoved?: () => void
	) {
		super(app);
		this.targetProjectId = ideas[0]?.projectId ?? null;
	}

	private getTargetProject(): SkylineProject | null {
		if (!this.targetProjectId) return null;
		return this.projects.find((p) => p.id === this.targetProjectId) ?? null;
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		const count = this.ideas.length;
		const label = count === 1 ? "1 note" : `${count} notes`;
		new Setting(contentEl).setName(`Move ${label}`).setHeading();

		let groupInputEl: HTMLInputElement | null = null;
		let datalistEl: HTMLDataListElement | null = null;
		let groupSettingEl: HTMLElement | null = null;
		let statusDropdown: DropdownComponent | null = null;

		const refreshGroups = (): void => {
			if (!datalistEl || !groupSettingEl || !groupInputEl) return;
			datalistEl.empty();
			const proj = this.getTargetProject();
			if (!proj) {
				groupSettingEl.addClass("skyline-is-hidden");
				groupInputEl.value = "";
				this.targetGroup = "";
				return;
			}
			groupSettingEl.removeClass("skyline-is-hidden");
			const groups = this.projectGroups.get(proj.folderName) ?? [];
			for (const g of groups) {
				datalistEl.createEl("option", { value: g });
			}
		};

		const refreshStatuses = (): void => {
			if (!statusDropdown) return;
			const availableColumns = getProjectWorkflowColumns(
				this.settings,
				this.getTargetProject()?.folderName ?? null
			);
			if (
				this.targetStatus !== KEEP_STATUS_VALUE &&
				!availableColumns.includes(this.targetStatus)
			) {
				this.targetStatus = KEEP_STATUS_VALUE;
			}
			statusDropdown.selectEl.empty();
			statusDropdown.addOption(KEEP_STATUS_VALUE, "Keep current status");
			for (const column of availableColumns) {
				statusDropdown.addOption(column, column);
			}
			statusDropdown.setValue(this.targetStatus);
		};

		new Setting(contentEl).setName("Project").addDropdown((dropdown) => {
			dropdown.addOption(UNASSIGNED_VALUE, UNASSIGNED_LABEL);
			for (const proj of this.projects) {
				dropdown.addOption(proj.id, proj.title);
			}
			dropdown.setValue(this.targetProjectId ?? UNASSIGNED_VALUE);
			dropdown.onChange((val) => {
				this.targetProjectId = val === UNASSIGNED_VALUE ? null : val;
				this.targetGroup = "";
				if (groupInputEl) groupInputEl.value = "";
				refreshGroups();
				refreshStatuses();
			});
		});

		const groupSetting = new Setting(contentEl)
			.setName("Group folder")
			.setDesc("Leave blank to place directly in the project root.");
		groupSettingEl = groupSetting.settingEl;
		groupSetting.addText((text) => {
			text.setPlaceholder("Root of project (ungrouped)");
			text.setValue(this.targetGroup);
			text.onChange((val) => {
				this.targetGroup = val;
			});
			groupInputEl = text.inputEl;
			groupInputEl.addClass("skyline-input-full");
			const listId = "skyline-bulk-move-group-suggestions";
			datalistEl = contentEl.createEl("datalist", { attr: { id: listId } });
			groupInputEl.setAttribute("list", listId);
		});
		refreshGroups();

		new Setting(contentEl).setName("Status").addDropdown((dropdown) => {
			statusDropdown = dropdown;
			refreshStatuses();
			dropdown.onChange((val) => {
				this.targetStatus = val;
			});
		});

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		footer
			.createEl("button", { text: `Move ${label}`, cls: "mod-cta" })
			.addEventListener("click", () => {
				void (async () => {
					const proj = this.getTargetProject();
					await this.vaultService.moveIdeas({
						ideas: this.ideas,
						targetStatus:
							this.targetStatus === KEEP_STATUS_VALUE
								? undefined
								: this.targetStatus,
						targetProject: proj,
						explicitGroupPath: proj ? this.targetGroup : "",
					});
					this.close();
					this.onMoved?.();
				})();
			});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
