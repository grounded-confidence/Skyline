import { App, Modal, Notice, Setting } from "obsidian";
import { normalizeTags } from "./parser";
import { Priority, SkylineItem, SkylineSettings, UNASSIGNED_LABEL } from "./types";
import { VaultService } from "./vaultService";

const UNASSIGNED_VALUE = "__unassigned__";

export interface QuickAddDefaults {
	project?: string | null;
	groupPath?: string;
	status?: string;
}

export class QuickAddModal extends Modal {
	private titleText = "";
	private selectedProject: string | null;
	private groupPath: string;
	private selectedStatus: string;
	private selectedPriority: Priority;
	private startDate = "";
	private dueDate = "";
	private estimate = "";
	private tagsInput = "";
	private bodyText = "";

	constructor(
		app: App,
		private readonly vaultService: VaultService,
		private readonly settings: SkylineSettings,
		private readonly projectNames: string[],
		private readonly projectGroups: Map<string, string[]>,
		defaults: QuickAddDefaults = {},
		private readonly onCreated?: () => void
	) {
		super(app);
		this.selectedProject =
			defaults.project !== undefined
				? defaults.project
				: projectNames[0] ?? null;
		this.groupPath = defaults.groupPath ?? "";
		this.selectedStatus = defaults.status ?? settings.columns[0] ?? "Inbox";
		this.selectedPriority = settings.defaultPriority;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		new Setting(contentEl).setName("New item").setHeading();

		let groupInputEl: HTMLInputElement | null = null;
		let datalistEl: HTMLDataListElement | null = null;
		let groupSettingEl: HTMLElement | null = null;

		const updateGroupSuggestions = (): void => {
			if (!datalistEl || !groupSettingEl || !groupInputEl) return;
			datalistEl.empty();
			if (this.selectedProject === null) {
				groupSettingEl.addClass("skyline-is-hidden");
				groupInputEl.value = "";
				this.groupPath = "";
				return;
			}
			groupSettingEl.removeClass("skyline-is-hidden");
			const groups = this.projectGroups.get(this.selectedProject) ?? [];
			for (const g of groups) {
				datalistEl.createEl("option", { value: g });
			}
		};

		// Title
		const titleSetting = new Setting(contentEl).setName("Title");
		titleSetting.addText((text) => {
			text.setPlaceholder("What needs to be done or captured?");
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

		// Project / List
		new Setting(contentEl).setName("Project or list").addDropdown((dropdown) => {
			dropdown.addOption(UNASSIGNED_VALUE, UNASSIGNED_LABEL);
			for (const proj of this.projectNames) {
				dropdown.addOption(proj, proj);
			}
			dropdown.setValue(this.selectedProject ?? UNASSIGNED_VALUE);
			dropdown.onChange((val) => {
				this.selectedProject = val === UNASSIGNED_VALUE ? null : val;
				updateGroupSuggestions();
			});
		});

		// Nested group path (optional)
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

		// Status column
		new Setting(contentEl).setName("Status").addDropdown((dropdown) => {
			for (const col of this.settings.columns) {
				dropdown.addOption(col, col);
			}
			if (!this.settings.columns.includes(this.selectedStatus)) {
				dropdown.addOption(this.selectedStatus, this.selectedStatus);
			}
			dropdown.setValue(this.selectedStatus);
			dropdown.onChange((val) => {
				this.selectedStatus = val;
			});
		});

		// Priority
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

		// Start & Due dates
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
			.setName("Tags")
			.setDesc("Comma or space separated (for example, design, summer).")
			.addText((text) => {
				text.setPlaceholder("e.g. clothing, v1");
				text.inputEl.addClass("skyline-input-full");
				text.onChange((val) => {
					this.tagsInput = val;
				});
			});

		new Setting(contentEl)
			.setName("Estimate")
			.setDesc("Optional free-text effort estimate (for example, 30m or 3h).")
			.addText((text) => {
				text.setPlaceholder("e.g. 2h");
				text.onChange((val) => {
					this.estimate = val;
				});
			});

		new Setting(contentEl)
			.setName("Note content")
			.setDesc("Optional Markdown body or subtasks (- [ ] item).")
			.addTextArea((area) => {
				area.setPlaceholder("Write notes, ideas, or - [ ] checklist items…");
				area.inputEl.rows = 3;
				area.inputEl.addClass("skyline-textarea-full");
				area.onChange((val) => {
					this.bodyText = val;
				});
			});

		// Footer buttons
		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		const cancelBtn = footer.createEl("button", { text: "Cancel" });
		cancelBtn.addEventListener("click", () => this.close());

		const createOpenBtn = footer.createEl("button", { text: "Add and open" });
		createOpenBtn.addEventListener("click", () => void this.submit(true));

		const createBtn = footer.createEl("button", {
			text: "Add item",
			cls: "mod-cta",
		});
		createBtn.addEventListener("click", () => void this.submit(false));
	}

	private async submit(openAfter: boolean): Promise<void> {
		if (!this.titleText.trim()) {
			new Notice("Please enter a title.");
			return;
		}
		try {
			const file = await this.vaultService.createItem({
				title: this.titleText,
				project: this.selectedProject,
				groupPath: this.selectedProject ? this.groupPath : "",
				status: this.selectedStatus,
				priority: this.selectedPriority,
				start: this.startDate,
				due: this.dueDate,
				estimate: this.estimate,
				tags: normalizeTags(this.tagsInput),
				body: this.bodyText,
			});
			this.close();
			this.onCreated?.();
			if (openAfter) {
				await this.vaultService.openItem(file.path, false);
			} else {
				new Notice(`Added "${file.basename}".`);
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

export class NewProjectModal extends Modal {
	private nameText = "";

	constructor(
		app: App,
		private readonly vaultService: VaultService,
		private readonly onCreated?: (projectName: string) => void
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		new Setting(contentEl).setName("New project or list").setHeading();

		new Setting(contentEl)
			.setName("Name")
			.setDesc("Creates a top-level folder inside your Skyline root folder.")
			.addText((text) => {
				text.setPlaceholder("e.g. Content, Roadmap, Personal");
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

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		const submitBtn = footer.createEl("button", { text: "Create project", cls: "mod-cta" });
		submitBtn.addEventListener("click", () => void this.submit());
	}

	private async submit(): Promise<void> {
		try {
			const created = await this.vaultService.createProject(this.nameText);
			this.close();
			new Notice(`Created project "${created}".`);
			this.onCreated?.(created);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(msg);
		}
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

export class MoveItemModal extends Modal {
	private targetStatus: string;
	private targetProject: string | null;
	private targetGroup: string;

	constructor(
		app: App,
		private readonly item: SkylineItem,
		private readonly vaultService: VaultService,
		private readonly columns: string[],
		private readonly projectNames: string[],
		private readonly projectGroups: Map<string, string[]>
	) {
		super(app);
		this.targetStatus = columns.includes(item.status)
			? item.status
			: columns[0] ?? item.status;
		this.targetProject = item.project;
		this.targetGroup = item.groupPath;
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");

		new Setting(contentEl).setName(`Move "${this.item.title}"`).setHeading();

		let groupInputEl: HTMLInputElement | null = null;
		let datalistEl: HTMLDataListElement | null = null;
		let groupSettingEl: HTMLElement | null = null;

		const refreshGroups = (): void => {
			if (!datalistEl || !groupSettingEl || !groupInputEl) return;
			datalistEl.empty();
			if (this.targetProject === null) {
				groupSettingEl.addClass("skyline-is-hidden");
				groupInputEl.value = "";
				this.targetGroup = "";
				return;
			}
			groupSettingEl.removeClass("skyline-is-hidden");
			const groups = this.projectGroups.get(this.targetProject) ?? [];
			for (const g of groups) {
				datalistEl.createEl("option", { value: g });
			}
		};

		new Setting(contentEl).setName("Status").addDropdown((dropdown) => {
			for (const col of this.columns) {
				dropdown.addOption(col, col);
			}
			if (!this.columns.includes(this.targetStatus)) {
				dropdown.addOption(this.targetStatus, this.targetStatus);
			}
			dropdown.setValue(this.targetStatus);
			dropdown.onChange((val) => {
				this.targetStatus = val;
			});
		});

		new Setting(contentEl).setName("Project or list").addDropdown((dropdown) => {
			dropdown.addOption(UNASSIGNED_VALUE, UNASSIGNED_LABEL);
			for (const proj of this.projectNames) {
				dropdown.addOption(proj, proj);
			}
			dropdown.setValue(this.targetProject ?? UNASSIGNED_VALUE);
			dropdown.onChange((val) => {
				const nextProj = val === UNASSIGNED_VALUE ? null : val;
				if (nextProj !== this.targetProject && nextProj !== null) {
					const nextGroups = this.projectGroups.get(nextProj) ?? [];
					if (!nextGroups.includes(this.targetGroup)) {
						this.targetGroup = "";
						if (groupInputEl) groupInputEl.value = "";
					}
				}
				this.targetProject = nextProj;
				refreshGroups();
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

		const footer = contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		footer
			.createEl("button", { text: "Move item", cls: "mod-cta" })
			.addEventListener("click", () => {
				void (async () => {
					await this.vaultService.moveItem({
						item: this.item,
						targetStatus: this.targetStatus,
						targetProject: this.targetProject,
						explicitGroupPath: this.targetProject ? this.targetGroup : "",
					});
					this.close();
				})();
			});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
