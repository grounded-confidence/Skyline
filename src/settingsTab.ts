import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type SkylinePlugin from "./main";
import { normalizeFolderPath } from "./parser";
import {
	getProjectWorkflowColumns,
	getVisibleWorkflowColumns,
	normaliseProjectColumnOverrides,
} from "./projectColumns";
import { ActiveViewMode, NEEDS_ATTENTION_COLUMN, Priority } from "./types";
import { sanitizeSegment } from "./vaultService";

export class SkylineSettingTab extends PluginSettingTab {
	private newColumnDraft = "";

	constructor(
		app: App,
		private readonly plugin: SkylinePlugin
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Vault structure and migration guide")
			.setDesc("Open the offline guide or copy its agent-ready instructions for migrating an existing vault.")
			.addButton((button) => {
				button.setButtonText("Open guide").onClick(() => {
					this.plugin.openVaultStructureGuide();
				});
			});

		new Setting(containerEl)
			.setName("Root folder")
			.setDesc(
				"Folder containing your project folders and Tasks folder (for example, Skyline). Leave empty to use the vault root."
			)
			.addText((text) =>
				text
					.setPlaceholder("Skyline")
					.setValue(this.plugin.settings.rootFolder)
					.onChange(async (value) => {
						this.plugin.settings.rootFolder = normalizeFolderPath(value);
						this.plugin.settings.hasCompletedSetup = true;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Tasks folder")
			.setDesc(
				"Subfolder inside the root folder that stores Task notes (never shown as a project row)."
			)
			.addText((text) =>
				text
					.setPlaceholder("Tasks")
					.setValue(this.plugin.settings.tasksFolder)
					.onChange(async (value) => {
						this.plugin.settings.tasksFolder = sanitizeSegment(value) || "Tasks";
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Default view")
			.setDesc("View opened by default when launching Skyline.")
			.addDropdown((dropdown) =>
				dropdown
					.addOption("priorities", "Priorities view (Page 1)")
					.addOption("ideas", "Ideas view (Page 2)")
					.setValue(this.plugin.settings.defaultView)
					.onChange(async (value) => {
						this.plugin.settings.defaultView = value as ActiveViewMode;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Due soon window (days)")
			.setDesc(
				"Tasks due within this many days (plus overdue, high priority, and in-progress tasks) appear under Due Soon in the Priorities view."
			)
			.addText((text) => {
				text.inputEl.type = "number";
				text.inputEl.min = "0";
				text.setValue(String(this.plugin.settings.dueSoonDays));
				text.onChange(async (value) => {
					const parsed = Number.parseInt(value, 10);
					if (!Number.isNaN(parsed) && parsed >= 0) {
						this.plugin.settings.dueSoonDays = parsed;
						await this.plugin.saveSettings();
					}
				});
			});

		new Setting(containerEl)
			.setName("Show archived projects")
			.setDesc("Display projects marked as archived on the Ideas matrix.")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showArchivedProjects)
					.onChange(async (value) => {
						this.plugin.settings.showArchivedProjects = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Show note content on cards")
			.setDesc(
				"Display the Markdown body of each idea note on cards (can also be toggled directly from the Skyline toolbar)."
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showNoteContent)
					.onChange(async (value) => {
						this.plugin.settings.showNoteContent = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Default priority")
			.setDesc("Priority pre-selected when adding new ideas or tasks.")
			.addDropdown((dropdown) =>
				dropdown
					.addOption("", "None")
					.addOption("low", "Low")
					.addOption("medium", "Medium")
					.addOption("high", "High")
					.setValue(this.plugin.settings.defaultPriority)
					.onChange(async (value) => {
						this.plugin.settings.defaultPriority = value as Priority;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Workflow columns")
			.setDesc(
				"Global stages used by projects. Use the eye to hide or show a stage in both views, and the lightbulb to include it in the Priorities view."
			)
			.setHeading();

		const columns = this.plugin.settings.columns;

		columns.forEach((colName, index) => {
			const isComplete = this.plugin.settings.completeColumn === colName;
			const isInPriorities = this.plugin.settings.prioritiesColumns.includes(colName);
			const isHidden = this.plugin.settings.hiddenColumns.includes(colName);
			const row = new Setting(containerEl).setName(`Stage ${index + 1}`);

			const notes: string[] = [];
			if (isHidden) notes.push("Hidden from views");
			if (isInPriorities) notes.push(isHidden ? "Selected for Priorities" : "Shown in Priorities view");
			if (isComplete) notes.push("Stamps completed date");
			if (notes.length > 0) {
				row.setDesc(notes.join(" · "));
			}

			row.addText((text) => {
				text.setValue(colName);
				text.inputEl.addEventListener("change", () => {
					void (async () => {
						const nextName = text.getValue().trim();
						if (!nextName) {
							text.setValue(colName);
							new Notice("Column name cannot be empty.");
							return;
						}
						if (nextName === NEEDS_ATTENTION_COLUMN) {
							text.setValue(colName);
							new Notice(`"${NEEDS_ATTENTION_COLUMN}" is reserved.`);
							return;
						}
						if (
							nextName !== colName &&
							this.plugin.settings.columns.includes(nextName)
						) {
							text.setValue(colName);
							new Notice(`Column "${nextName}" already exists.`);
							return;
						}
						this.plugin.settings.columns[index] = nextName;
						if (this.plugin.settings.completeColumn === colName) {
							this.plugin.settings.completeColumn = nextName;
						}
						const prioIdx =
							this.plugin.settings.prioritiesColumns.indexOf(colName);
						if (prioIdx >= 0) {
							this.plugin.settings.prioritiesColumns[prioIdx] = nextName;
						}
						const unassignedIdx = this.plugin.settings.unassignedColumns.indexOf(colName);
						if (unassignedIdx >= 0) {
							this.plugin.settings.unassignedColumns[unassignedIdx] = nextName;
						}
						const hiddenIdx = this.plugin.settings.hiddenColumns.indexOf(colName);
						if (hiddenIdx >= 0) {
							this.plugin.settings.hiddenColumns[hiddenIdx] = nextName;
						}
						const renamedOverrides = Object.fromEntries(
							Object.entries(this.plugin.settings.projectColumnOverrides).map(
								([folderName, allowed]) => [
									folderName,
									allowed.map((column) => (column === colName ? nextName : column)),
								]
							)
						);
						this.plugin.settings.projectColumnOverrides = normaliseProjectColumnOverrides(
							renamedOverrides,
							this.plugin.settings.columns
						);
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					})();
				});
			});

			row.addExtraButton((btn) => {
				btn.setIcon(isHidden ? "eye-off" : "eye")
					.setTooltip(isHidden ? "Show column in both views" : "Hide column from both views")
					.onClick(async () => {
						if (isHidden) {
							this.plugin.settings.hiddenColumns =
								this.plugin.settings.hiddenColumns.filter((column) => column !== colName);
						} else {
							if (getVisibleWorkflowColumns(this.plugin.settings).length <= 1) {
								new Notice("Keep at least one workflow column visible.");
								return;
							}
							this.plugin.settings.hiddenColumns.push(colName);
						}
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					});
			});

			row.addExtraButton((btn) => {
				btn.setIcon("lightbulb")
					.setTooltip(
						isInPriorities
							? "Shown in Priorities view (click to hide)"
							: "Show in Priorities view"
					)
					.onClick(async () => {
						const list = this.plugin.settings.prioritiesColumns;
						const idx = list.indexOf(colName);
						if (idx >= 0) {
							if (list.length <= 1) {
								new Notice("Keep at least one column in Priorities view.");
								return;
							}
							list.splice(idx, 1);
						} else {
							// Keep Priorities columns ordered consistently with global columns
							const updated = new Set([...list, colName]);
							this.plugin.settings.prioritiesColumns =
								this.plugin.settings.columns.filter((c) => updated.has(c));
						}
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					});
			});

			row.addExtraButton((btn) => {
				btn.setIcon(isComplete ? "check-circle-2" : "circle")
					.setTooltip(
						isComplete
							? "Complete column (click to unset)"
							: "Mark as complete column"
					)
					.onClick(async () => {
						this.plugin.settings.completeColumn = isComplete ? "" : colName;
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					});
			});

			row.addExtraButton((btn) => {
				btn.setIcon("arrow-up")
					.setTooltip("Move left")
					.setDisabled(index === 0)
					.onClick(async () => {
						if (index === 0) return;
						const prev = columns[index - 1]!;
						columns[index - 1] = colName;
						columns[index] = prev;
						const prioSet = new Set(this.plugin.settings.prioritiesColumns);
						this.plugin.settings.prioritiesColumns = columns.filter((c) =>
							prioSet.has(c)
						);
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					});
			});

			row.addExtraButton((btn) => {
				btn.setIcon("arrow-down")
					.setTooltip("Move right")
					.setDisabled(index === columns.length - 1)
					.onClick(async () => {
						if (index >= columns.length - 1) return;
						const next = columns[index + 1]!;
						columns[index + 1] = colName;
						columns[index] = next;
						const prioSet = new Set(this.plugin.settings.prioritiesColumns);
						this.plugin.settings.prioritiesColumns = columns.filter((c) =>
							prioSet.has(c)
						);
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					});
			});

			row.addExtraButton((btn) => {
				btn.setIcon("trash-2")
					.setTooltip("Remove column")
					.setDisabled(columns.length <= 1)
					.onClick(async () => {
						if (columns.length <= 1) {
							new Notice("At least one workflow column is required.");
							return;
						}
						columns.splice(index, 1);
						if (this.plugin.settings.completeColumn === colName) {
							this.plugin.settings.completeColumn = "";
						}
						this.plugin.settings.prioritiesColumns =
							this.plugin.settings.prioritiesColumns.filter((c) => c !== colName);
						if (this.plugin.settings.prioritiesColumns.length === 0) {
							this.plugin.settings.prioritiesColumns = columns.slice(0, 2);
						}
						this.plugin.settings.unassignedColumns =
							this.plugin.settings.unassignedColumns.filter((column) => column !== colName);
						this.plugin.settings.hiddenColumns = this.plugin.settings.hiddenColumns.filter(
							(column) => column !== colName
						);
						if (getVisibleWorkflowColumns(this.plugin.settings).length === 0) {
							this.plugin.settings.hiddenColumns = [];
						}
						const remainingOverrides = Object.fromEntries(
							Object.entries(this.plugin.settings.projectColumnOverrides).map(
								([folderName, allowed]) => [
									folderName,
									allowed.filter((column) => column !== colName),
								]
							)
						);
						this.plugin.settings.projectColumnOverrides = normaliseProjectColumnOverrides(
							remainingOverrides,
							columns
						);
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					});
			});
		});

		new Setting(containerEl)
			.setName("Add column")
			.addText((text) => {
				text.setPlaceholder("New stage name");
				text.setValue(this.newColumnDraft);
				text.onChange((val) => {
					this.newColumnDraft = val;
				});
			})
			.addButton((btn) =>
				btn
					.setButtonText("Add")
					.setCta()
					.onClick(async () => {
						const name = this.newColumnDraft.trim();
						if (!name) {
							new Notice("Enter a column name first.");
							return;
						}
						if (name === NEEDS_ATTENTION_COLUMN) {
							new Notice(`"${NEEDS_ATTENTION_COLUMN}" is reserved.`);
							return;
						}
						if (this.plugin.settings.columns.includes(name)) {
							new Notice(`Column "${name}" already exists.`);
							return;
						}
						this.plugin.settings.columns.push(name);
						this.newColumnDraft = "";
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					})
			);

		new Setting(containerEl)
			.setName("Project visibility & workflow columns")
			.setDesc(
				"Use the eye to hide or show a project in both views. Optionally restrict projects and Unassigned files to column subsets; enabled columns are highlighted and every row keeps at least one."
			)
			.setHeading();

		const snapshot = this.plugin.vaultService.collectSnapshot();
		const projectNames = [...snapshot.folders.projectNames].sort((a, b) =>
			a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })
		);
		if (projectNames.length === 0) {
			new Setting(containerEl)
				.setName("No project folders yet")
				.setDesc("Create a project folder under the Skyline root to configure its columns here.");
		}

		const columnTargets: { label: string; folderName: string | null }[] = [
			{ label: "Unassigned files", folderName: null },
			...projectNames.map((projectName) => ({ label: projectName, folderName: projectName })),
		];
		for (const target of columnTargets) {
			const { label, folderName } = target;
			const allowedColumns = getProjectWorkflowColumns(this.plugin.settings, folderName);
			const hasOverride =
				folderName === null
					? this.plugin.settings.unassignedColumns.length > 0
					: Object.prototype.hasOwnProperty.call(
							this.plugin.settings.projectColumnOverrides,
							folderName
						);
			const isHidden =
				folderName !== null && this.plugin.settings.hiddenProjects.includes(folderName);
			const columnSummary = hasOverride
				? `Allowed: ${allowedColumns.join(", ")}`
				: "All workflow columns";
			const projectSetting = new Setting(containerEl)
				.setName(label)
				.setDesc(isHidden ? `Hidden from views · ${columnSummary}` : columnSummary);
			projectSetting.settingEl.addClass("skyline-project-columns-setting");

			for (const column of columns) {
				const isAllowed = allowedColumns.includes(column);
				projectSetting.addButton((button) => {
					button
						.setButtonText(column)
						.setTooltip(`${isAllowed ? "Disable" : "Enable"} ${column} for ${label}`)
						.onClick(async () => {
							const current = getProjectWorkflowColumns(this.plugin.settings, folderName);
							const next = new Set(current);
							if (next.has(column)) {
								if (next.size === 1) {
									new Notice(`${label} must keep at least one workflow column.`);
									return;
								}
								next.delete(column);
							} else {
								next.add(column);
							}
							const ordered = columns.filter((candidate) => next.has(candidate));
							if (folderName === null) {
								this.plugin.settings.unassignedColumns =
									ordered.length === columns.length ? [] : ordered;
							} else if (ordered.length === columns.length) {
								delete this.plugin.settings.projectColumnOverrides[folderName];
							} else {
								this.plugin.settings.projectColumnOverrides[folderName] = ordered;
							}
							await this.plugin.saveSettings();
							this.redisplayPreservingScroll();
						});
					if (isAllowed) button.setCta();
				});
			}

			if (hasOverride) {
				projectSetting.addExtraButton((button) => {
					button
						.setIcon("rotate-ccw")
						.setTooltip("Use all workflow columns")
						.onClick(async () => {
							if (folderName === null) {
								this.plugin.settings.unassignedColumns = [];
							} else {
								delete this.plugin.settings.projectColumnOverrides[folderName];
							}
							await this.plugin.saveSettings();
							this.redisplayPreservingScroll();
						});
				});
			}

			if (folderName !== null) {
				projectSetting.addExtraButton((button) => {
					button
						.setIcon(isHidden ? "eye-off" : "eye")
						.setTooltip(isHidden ? "Show project in both views" : "Hide project from both views")
						.onClick(async () => {
							if (isHidden) {
								this.plugin.settings.hiddenProjects =
									this.plugin.settings.hiddenProjects.filter((name) => name !== folderName);
							} else {
								this.plugin.settings.hiddenProjects.push(folderName);
							}
							await this.plugin.saveSettings();
							this.redisplayPreservingScroll();
						});
				});
			}
		}
	}

	private redisplayPreservingScroll(): void {
		const scrollPositions: { element: HTMLElement; top: number; left: number }[] = [];
		let element: HTMLElement | null = this.containerEl;
		while (element) {
			if (element.scrollTop !== 0 || element.scrollLeft !== 0) {
				scrollPositions.push({
					element,
					top: element.scrollTop,
					left: element.scrollLeft,
				});
			}
			element = element.parentElement;
		}

		this.display();
		for (const position of scrollPositions) {
			position.element.scrollTop = position.top;
			position.element.scrollLeft = position.left;
		}
	}
}
