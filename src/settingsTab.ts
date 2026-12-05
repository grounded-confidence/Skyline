import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type SkylinePlugin from "./main";
import { normalizeFolderPath } from "./parser";
import { NEEDS_ATTENTION_COLUMN, Priority } from "./types";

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
			.setName("Root folder")
			.setDesc(
				"Folder containing your project and list folders (for example, Skyline). Leave empty to use the vault root."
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
			.setName("Include notes outside root folder")
			.setDesc(
				"Show notes with a status property outside the root folder in the Unassigned row."
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.includeOutsideRootInUnassigned)
					.onChange(async (value) => {
						this.plugin.settings.includeOutsideRootInUnassigned = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("Show note content on cards")
			.setDesc(
				"Display the Markdown body of each note on board cards (can also be toggled directly from the Skyline toolbar)."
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
			.setDesc("Priority pre-selected when adding new items.")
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
				"Global stages shown across all projects. Notes whose status does not match any column appear safely in Needs attention."
			)
			.setHeading();

		const columns = this.plugin.settings.columns;

		columns.forEach((colName, index) => {
			const isComplete = this.plugin.settings.completeColumn === colName;
			const row = new Setting(containerEl).setName(`Stage ${index + 1}`);

			if (isComplete) {
				row.setDesc("Marks items complete and stamps the completed date.");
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
						await this.plugin.saveSettings();
						this.display();
					})();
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
						this.display();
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
						await this.plugin.saveSettings();
						this.display();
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
						await this.plugin.saveSettings();
						this.display();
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
						await this.plugin.saveSettings();
						this.display();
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
						this.display();
					})
			);
	}
}
