import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import { NOTE_SORT_OPTIONS } from "./boardBuilder";
import { normaliseHexColour } from "./colours";
import type SkylinePlugin from "./main";
import { DeleteProjectModal } from "./modals";
import { normalizeFolderPath } from "./parser";
import {
	getCompleteWorkflowColumn,
	getProjectWorkflowColumns,
	getVisibleWorkflowColumns,
	normaliseProjectColumnOrder,
	normaliseProjectColumnOverrides,
	normaliseProjectsColumnLimit,
} from "./projectColumns";
import {
	applyActiveSkylineTheme,
	hasCustomThemeOverrides,
	SKYLINE_THEME_PALETTES,
} from "./themes";
import { getAvailableTimezones, getSystemTimezone } from "./timezone";
import {
	ActiveViewMode,
	DEFAULT_CUSTOM_THEME_COLOURS,
	NEEDS_ATTENTION_COLUMN,
	NoteSortBy,
	Priority,
	PROJECTS_COLUMN_LIMIT_MAX,
	PROJECTS_COLUMN_LIMIT_MIN,
	SkylineCustomThemeColours,
	SkylineThemePreset,
} from "./types";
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
		containerEl.addClass("skyline-settings-root");
		applyActiveSkylineTheme(containerEl, false);

		this.renderThemeSection(containerEl);
		this.renderWorkspaceSection(containerEl);
		this.renderWorkflowSection(containerEl);
		this.renderProjectsLayoutSection(containerEl);
		this.renderProjectsSection(containerEl);
	}

	private renderThemeSection(parent: HTMLElement): void {
		const card = parent.createDiv({ cls: "skyline-settings-card" });
		new Setting(card)
			.setName("Appearance and theme")
			.setDesc("Choose a Material-inspired light or dark palette for Skyline, or match Obsidian.")
			.setHeading();

		const grid = card.createDiv({ cls: "skyline-theme-grid" });

		const makePresetCard = (params: {
			id: SkylineThemePreset;
			name: string;
			badge: string;
			surface: string;
			container: string;
			accent: string;
			text: string;
		}): void => {
			const isSelected = this.plugin.settings.themePreset === params.id;
			const btn = grid.createEl("button", {
				cls: `skyline-theme-card ${isSelected ? "is-selected" : ""}`,
				attr: { type: "button", "aria-pressed": isSelected ? "true" : "false" },
			});

			const preview = btn.createDiv({ cls: "skyline-theme-preview" });
			if (params.surface) preview.style.backgroundColor = params.surface;
			const bar = preview.createDiv({ cls: "skyline-theme-preview-bar" });
			if (params.container) bar.style.backgroundColor = params.container;
			const dot = bar.createSpan({ cls: "skyline-theme-preview-dot" });
			if (params.accent) dot.style.backgroundColor = params.accent;
			const line = preview.createDiv({ cls: "skyline-theme-preview-line" });
			if (params.text) line.style.backgroundColor = params.text;

			const meta = btn.createDiv({ cls: "skyline-theme-card-meta" });
			meta.createSpan({ text: params.name, cls: "skyline-theme-card-name" });
			meta.createSpan({ text: params.badge, cls: "skyline-theme-card-badge" });

			btn.addEventListener("click", () => {
				void (async () => {
					this.plugin.settings.themePreset = params.id;
					await this.plugin.saveSettings();
					this.redisplayPreservingScroll();
				})();
			});
		};

		makePresetCard({
			id: "auto",
			name: "Obsidian",
			badge: "Auto",
			surface: "",
			container: "",
			accent: "",
			text: "",
		});

		for (const palette of SKYLINE_THEME_PALETTES) {
			makePresetCard({
				id: palette.id,
				name: palette.name,
				badge: palette.mode === "light" ? "Light" : "Dark",
				surface: palette.surface,
				container: palette.surfaceContainer,
				accent: palette.accent,
				text: palette.text,
			});
		}

		// Collapsible custom theme colour overrides
		const hasCustom = hasCustomThemeOverrides(this.plugin.settings.customThemeColours);
		const details = card.createEl("details", { cls: "skyline-settings-details" });
		if (hasCustom) details.open = true;
		const summary = details.createEl("summary", { cls: "skyline-settings-summary" });
		summary.setText(
			hasCustom ? "Custom theme colours (active)" : "Custom theme colours (optional)"
		);

		const customBody = details.createDiv({ cls: "skyline-settings-details-body" });
		const fields: Array<{
			key: keyof SkylineCustomThemeColours;
			label: string;
			fallback: string;
		}> = [
			{ key: "surface", label: "Background surface", fallback: "#12151c" },
			{ key: "surfaceContainer", label: "Panel / card surface", fallback: "#1a1f2b" },
			{ key: "accent", label: "Primary accent", fallback: "#2563eb" },
			{ key: "text", label: "Primary text", fallback: "#e6eaf2" },
			{ key: "border", label: "Outline / border", fallback: "#2c3447" },
		];

		for (const field of fields) {
			const currentVal = this.plugin.settings.customThemeColours[field.key];
			const row = new Setting(customBody).setName(field.label);
			row.addColorPicker((picker) => {
				picker.setValue(currentVal || field.fallback).onChange(async (val) => {
					this.plugin.settings.customThemeColours[field.key] = normaliseHexColour(val);
					await this.plugin.saveSettings();
				});
			});
			if (currentVal) {
				row.addExtraButton((btn) => {
					btn.setIcon("rotate-ccw")
						.setTooltip("Use theme default")
						.onClick(async () => {
							this.plugin.settings.customThemeColours[field.key] = "";
							await this.plugin.saveSettings();
							this.redisplayPreservingScroll();
						});
				});
			}
		}

		if (hasCustom) {
			new Setting(customBody).addButton((btn) => {
				btn.setButtonText("Reset all custom colours").onClick(async () => {
					this.plugin.settings.customThemeColours = { ...DEFAULT_CUSTOM_THEME_COLOURS };
					await this.plugin.saveSettings();
					this.redisplayPreservingScroll();
				});
			});
		}
	}

	private renderWorkspaceSection(parent: HTMLElement): void {
		const card = parent.createDiv({ cls: "skyline-settings-card" });
		new Setting(card)
			.setName("Workspace and calendar")
			.setDesc("Core defaults for Priorities, Projects, and Calendar views.")
			.setHeading();

		new Setting(card)
			.setName("Default view")
			.setDesc("View opened by default when launching Skyline.")
			.addDropdown((dropdown) =>
				dropdown
					.addOption("focus", "Focus view")
					.addOption("priorities", "Priorities view")
					.addOption("ideas", "Projects view")
					.addOption("calendar", "Calendar view")
					.addOption("direction", "Direction view")
					.setValue(this.plugin.settings.defaultView)
					.onChange(async (value) => {
						this.plugin.settings.defaultView = value as ActiveViewMode;
						await this.plugin.saveSettings();
					})
			);

		const systemTz = getSystemTimezone();
		const timezones = getAvailableTimezones([this.plugin.settings.defaultTimezone]);
		new Setting(card)
			.setName("Default timezone")
			.setDesc("Calendar view timezone. Events in other timezones convert automatically.")
			.addDropdown((dropdown) => {
				dropdown.addOption("", `System default (${systemTz})`);
				for (const tz of timezones) {
					dropdown.addOption(tz, tz);
				}
				dropdown.setValue(this.plugin.settings.defaultTimezone);
				dropdown.onChange(async (value) => {
					this.plugin.settings.defaultTimezone = value;
					await this.plugin.saveSettings();
				});
			});

		new Setting(card)
			.setName("Default priority")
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

		new Setting(card)
			.setName("Next task limit")
			.setDesc("Show a gentle reminder when Next exceeds this number. Use 0 to disable it.")
			.addText((text) => {
				text.inputEl.type = "number";
				text.inputEl.min = "0";
				text.setValue(String(this.plugin.settings.nextTaskLimit));
				text.onChange(async (value) => {
					const parsed = Number.parseInt(value, 10);
					if (!Number.isNaN(parsed) && parsed >= 0) {
						this.plugin.settings.nextTaskLimit = parsed;
						await this.plugin.saveSettings();
					}
				});
			});

		new Setting(card)
			.setName("Max notes per project column")
			.setDesc("Maximum number of notes shown in each project column. Use 0 to show all.")
			.addText((text) => {
				text.inputEl.type = "number";
				text.inputEl.min = "0";
				text.setValue(String(this.plugin.settings.maxNotesPerCell));
				text.onChange(async (value) => {
					const parsed = Number.parseInt(value, 10);
					if (!Number.isNaN(parsed) && parsed >= 0) {
						this.plugin.settings.maxNotesPerCell = parsed;
						await this.plugin.saveSettings();
					}
				});
			});

		new Setting(card)
			.setName("Sort notes by")
			.setDesc("Order used to rank notes and choose which top notes appear first.")
			.addDropdown((dropdown) => {
				for (const opt of NOTE_SORT_OPTIONS) {
					dropdown.addOption(opt.value, opt.label);
				}
				dropdown.setValue(this.plugin.settings.noteSortBy);
				dropdown.onChange(async (value) => {
					this.plugin.settings.noteSortBy = value as NoteSortBy;
					await this.plugin.saveSettings();
				});
			});

		new Setting(card)
			.setName("Show note content on cards")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showNoteContent)
					.onChange(async (value) => {
						this.plugin.settings.showNoteContent = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(card)
			.setName("Show archived projects")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showArchivedProjects)
					.onChange(async (value) => {
						this.plugin.settings.showArchivedProjects = value;
						await this.plugin.saveSettings();
					})
			);

		// Collapsible advanced vault folders & migration guide
		const folderDetails = card.createEl("details", { cls: "skyline-settings-details" });
		folderDetails
			.createEl("summary", { cls: "skyline-settings-summary" })
			.setText("Vault folders and migration guide");
		const folderBody = folderDetails.createDiv({ cls: "skyline-settings-details-body" });

		new Setting(folderBody)
			.setName("Root folder")
			.setDesc("Folder containing your projects, Tasks, and Timeboxes. Empty uses vault root.")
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

		new Setting(folderBody)
			.setName("Tasks folder")
			.addText((text) =>
				text
					.setPlaceholder("Tasks")
					.setValue(this.plugin.settings.tasksFolder)
					.onChange(async (value) => {
						this.plugin.settings.tasksFolder = sanitizeSegment(value) || "Tasks";
						await this.plugin.saveSettings();
					})
			);

		new Setting(folderBody)
			.setName("Timeboxes folder")
			.addText((text) =>
				text
					.setPlaceholder("Timeboxes")
					.setValue(this.plugin.settings.timeboxesFolder)
					.onChange(async (value) => {
						this.plugin.settings.timeboxesFolder = sanitizeSegment(value) || "Timeboxes";
						await this.plugin.saveSettings();
					})
			);

		new Setting(folderBody)
			.setName("Vault structure and migration guide")
			.addButton((button) => {
				button.setButtonText("Open guide").onClick(() => {
					this.plugin.openVaultStructureGuide();
				});
			});
	}

	private renderWorkflowSection(parent: HTMLElement): void {
		const card = parent.createDiv({ cls: "skyline-settings-card" });
		new Setting(card)
			.setName("Workflow stages")
			.setDesc("Global stages for Notes. Use the eye to hide or show a stage.")
			.setHeading();

		const columns = this.plugin.settings.columns;

		columns.forEach((colName, index) => {
			const isComplete = this.plugin.settings.completeColumn === colName;
			const isHidden = this.plugin.settings.hiddenColumns.includes(colName);
			const row = new Setting(card).setName(`Stage ${index + 1}`);

			const notes: string[] = [];
			if (isHidden) notes.push("Hidden");
			if (isComplete) notes.push("Stamps completed date");
			if (notes.length > 0) row.setDesc(notes.join(" · "));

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
					.setTooltip(isHidden ? "Show stage" : "Hide stage")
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
				btn.setIcon(isComplete ? "check-circle-2" : "circle")
					.setTooltip(
						isComplete ? "Complete stage (click to unset)" : "Mark as complete stage"
					)
					.onClick(async () => {
						this.plugin.settings.completeColumn = isComplete ? "" : colName;
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					});
			});

			row.addExtraButton((btn) => {
				btn.setIcon("arrow-up")
					.setTooltip("Move up")
					.setDisabled(index === 0)
					.onClick(async () => {
						if (index === 0) return;
						const prev = columns[index - 1]!;
						columns[index - 1] = colName;
						columns[index] = prev;
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					});
			});

			row.addExtraButton((btn) => {
				btn.setIcon("arrow-down")
					.setTooltip("Move down")
					.setDisabled(index === columns.length - 1)
					.onClick(async () => {
						if (index >= columns.length - 1) return;
						const next = columns[index + 1]!;
						columns[index + 1] = colName;
						columns[index] = next;
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					});
			});

			row.addExtraButton((btn) => {
				btn.setIcon("trash-2")
					.setTooltip("Remove stage")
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

		new Setting(card)
			.setName("Add stage")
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
	}

	private renderProjectsLayoutSection(parent: HTMLElement): void {
		const card = parent.createDiv({ cls: "skyline-settings-card" });
		new Setting(card)
			.setName("Projects page layout")
			.setDesc("Control the Project columns and stage rows shown on the Projects page.")
			.setHeading();

		new Setting(card)
			.setName("Project columns")
			.setDesc(
				"Show the top 3 to 5 Projects as columns. Drag column headers on the board to reorder them; Projects beyond this limit remain available from the Focus project picker."
			)
			.addDropdown((dropdown) => {
				for (
					let count = PROJECTS_COLUMN_LIMIT_MIN;
					count <= PROJECTS_COLUMN_LIMIT_MAX;
					count++
				) {
					dropdown.addOption(String(count), `${count} projects`);
				}
				dropdown
					.setValue(String(normaliseProjectsColumnLimit(this.plugin.settings.projectsColumnLimit)))
					.onChange(async (value) => {
						this.plugin.settings.projectsColumnLimit = normaliseProjectsColumnLimit(
							Number(value)
						);
						await this.plugin.saveSettings();
					});
			});

		const completeStage = getCompleteWorkflowColumn(this.plugin.settings);
		new Setting(card)
			.setName(`Show ${completeStage} on Projects page`)
			.setDesc(
				`${completeStage} is hidden as a stage row by default on the Projects page. Notes keep their status and still move to ${completeStage} when completed.`
			)
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.projectsShowCompleteStage)
					.onChange(async (value) => {
						this.plugin.settings.projectsShowCompleteStage = value;
						await this.plugin.saveSettings();
					})
			);

		if (normaliseProjectColumnOrder(this.plugin.settings.projectColumnOrder).length > 0) {
			new Setting(card)
				.setName("Project column order")
				.setDesc("Saved automatically when you drag or move Project columns on the Projects page.")
				.addButton((button) =>
					button.setButtonText("Reset order").onClick(async () => {
						this.plugin.settings.projectColumnOrder = [];
						await this.plugin.saveSettings();
						this.redisplayPreservingScroll();
					})
				);
		}
	}

	private renderProjectsSection(parent: HTMLElement): void {
		const card = parent.createDiv({ cls: "skyline-settings-card" });
		new Setting(card)
			.setName("Projects and visibility")
			.setDesc("Toggle project visibility or restrict individual projects to specific stages.")
			.setHeading();

		const columns = this.plugin.settings.columns;
		const snapshot = this.plugin.vaultService.collectSnapshot();
		const projectNames = [...snapshot.folders.projectNames].sort((a, b) =>
			a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })
		);

		if (projectNames.length === 0) {
			new Setting(card)
				.setName("No project folders yet")
				.setDesc("Create a project folder under the Skyline root to configure it here.");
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
				: "All workflow stages";
			const projectSetting = new Setting(card)
				.setName(label)
				.setDesc(isHidden ? `Hidden · ${columnSummary}` : columnSummary);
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
						.setTooltip("Use all stages")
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
						.setTooltip(isHidden ? "Show project" : "Hide project")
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

				projectSetting.addExtraButton((button) => {
					button
						.setIcon("trash-2")
						.setTooltip(`Delete project "${label}"`)
						.onClick(() => {
							const folderPath = this.plugin.vaultService.buildFolderPath(folderName);
							new DeleteProjectModal(
								this.app,
								{
									id: `folder:${folderName}`,
									title: label,
									folderName,
									folderPath,
									path: "",
									outcome: "",
									status: "active",
									colour: "",
									isImplicit: true,
								},
								async () => {
									await this.plugin.vaultService.deleteProject({
										id: `folder:${folderName}`,
										title: label,
										folderName,
										folderPath,
										path: "",
										outcome: "",
										status: "active",
										colour: "",
										isImplicit: true,
									});
									this.plugin.settings.hiddenProjects =
										this.plugin.settings.hiddenProjects.filter((n) => n !== folderName);
									this.plugin.settings.projectColumnOrder =
										this.plugin.settings.projectColumnOrder.filter(
											(n) => n !== folderName
										);
									delete this.plugin.settings.projectColumnOverrides[folderName];
									await this.plugin.saveSettings();
									this.redisplayPreservingScroll();
								}
							).open();
						});
				});
			}
		}
	}

	private redisplayPreservingScroll(): void {
		const scrollContainer = this.containerEl.closest(".vertical-tab-content") ?? this.containerEl;
		const scrollTop = scrollContainer.scrollTop;
		this.display();
		scrollContainer.scrollTop = scrollTop;
	}
}
