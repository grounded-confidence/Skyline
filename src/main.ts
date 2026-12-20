import { addIcon, Plugin, removeIcon, TFile, WorkspaceLeaf } from "obsidian";
import { buildWorkspaceModel } from "./boardBuilder";
import { isDirectionNotePath } from "./direction";
import { CaptureThoughtModal } from "./focusModals";
import { normaliseFocusSession } from "./focusSession";
import { VaultStructureGuideModal } from "./guideModal";
import { SKYLINE_ICON_ID, SKYLINE_ICON_SVG } from "./icon";
import { ProjectModal, QuickAddIdeaModal, QuickAddTaskModal } from "./modals";
import { resolvePathHierarchy } from "./parser";
import {
	addProjectColumnFirst,
	normaliseProjectColumnOrder,
	normaliseProjectColumnOverrides,
	normaliseProjectsColumnLimit,
} from "./projectColumns";
import { normaliseProjectSchedules } from "./projectSchedule";
import { SkylineSettingTab } from "./settingsTab";
import { SkylineView, VIEW_TYPE_SKYLINE } from "./skylineView";
import {
	normaliseCustomThemeColours,
	normaliseThemePreset,
	setActiveSkylineTheme,
} from "./themes";
import { TimeboxModal } from "./timeboxModal";
import { isValidTimezone } from "./timezone";
import {
	ActiveViewMode,
	DEFAULT_SETTINGS,
	NoteSortBy,
	PROJECT_LANES,
	SkylineSettings,
} from "./types";
import { todayIsoDate, VaultService } from "./vaultService";

export default class SkylinePlugin extends Plugin {
	settings: SkylineSettings = { ...DEFAULT_SETTINGS };
	vaultService!: VaultService;

	async onload(): Promise<void> {
		await this.loadSettings();

		addIcon(SKYLINE_ICON_ID, SKYLINE_ICON_SVG);
		this.register(() => removeIcon(SKYLINE_ICON_ID));

		this.vaultService = new VaultService(this.app, () => this.settings);

		this.registerView(
			VIEW_TYPE_SKYLINE,
			(leaf: WorkspaceLeaf) => new SkylineView(leaf, this)
		);

		this.addRibbonIcon(SKYLINE_ICON_ID, "Open Skyline", () => {
			void this.activateBoardView();
		});

		this.addCommand({
			id: "open-board",
			name: "Open board",
			callback: () => {
				void this.activateBoardView();
			},
		});

		this.addCommand({
			id: "open-focus",
			name: "Open Focus",
			callback: () => {
				void this.activateBoardView("focus");
			},
		});

		this.addCommand({
			id: "open-priorities",
			name: "Open Priorities",
			callback: () => {
				void this.activateBoardView("priorities");
			},
		});

		this.addCommand({
			id: "open-notes",
			name: "Open Projects",
			callback: () => {
				void this.activateBoardView("ideas");
			},
		});

		this.addCommand({
			id: "open-calendar",
			name: "Open Calendar view",
			callback: () => {
				void this.activateBoardView("calendar");
			},
		});

		this.addCommand({
			id: "open-direction",
			name: "Open Direction",
			callback: () => {
				void this.activateBoardView("direction");
			},
		});

		this.addCommand({
			id: "new-timebox",
			name: "New time-box",
			callback: () => {
				const snapshot = this.vaultService.collectSnapshot();
				const ws = buildWorkspaceModel(
					snapshot.entries,
					snapshot.folders,
					this.settings,
					{ todayIso: todayIsoDate() }
				);
				new TimeboxModal(
					this.app,
					this.vaultService,
					this.settings,
					ws.projects,
					ws.allIdeas,
					ws.allTasks,
					{},
					() => this.refreshAllViews()
				).open();
			},
		});

		this.addCommand({
			id: "quick-add-idea",
			name: "New note",
			callback: () => {
				const snapshot = this.vaultService.collectSnapshot();
				const ws = buildWorkspaceModel(
					snapshot.entries,
					snapshot.folders,
					this.settings,
					{ todayIso: todayIsoDate() }
				);
				new QuickAddIdeaModal(
					this.app,
					this.vaultService,
					this.settings,
					ws.activeProjects,
					ws.projectGroups,
					{},
					() => this.refreshAllViews()
				).open();
			},
		});

		this.addCommand({
			id: "quick-add-task",
			name: "New task",
			callback: () => {
				const snapshot = this.vaultService.collectSnapshot();
				const ws = buildWorkspaceModel(
					snapshot.entries,
					snapshot.folders,
					this.settings,
					{ todayIso: todayIsoDate() }
				);
				new QuickAddTaskModal(
					this.app,
					this.vaultService,
					this.settings,
					ws.ideas,
					ws.projects,
					{},
					() => this.refreshAllViews()
				).open();
			},
		});

		this.addCommand({
			id: "capture-thought",
			name: "Capture thought and return",
			callback: () => {
				const returnLeaf = this.app.workspace.getMostRecentLeaf();
				new CaptureThoughtModal(this.app, this.vaultService, this.settings, () => {
					if (returnLeaf) this.app.workspace.setActiveLeaf(returnLeaf, { focus: true });
					this.refreshAllViews();
				}).open();
			},
		});

		this.addCommand({
			id: "return-to-focus",
			name: "Return to current Focus session",
			checkCallback: (checking) => {
				if (!this.settings.focusSession) return false;
				if (!checking) {
					void (async () => {
						await this.activateBoardView("priorities");
						for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_SKYLINE)) {
							if (leaf.view instanceof SkylineView) leaf.view.returnToFocus();
						}
					})();
				}
				return true;
			},
		});

		this.addCommand({
			id: "create-new-project",
			name: "New project",
			callback: () => {
				new ProjectModal(
					this.app,
					this.vaultService,
					null,
					(projectName, _renamedFrom, isNewProject) => {
						if (isNewProject) {
							this.settings.projectColumnOrder = addProjectColumnFirst(
								this.settings.projectColumnOrder,
								projectName
							);
						}
						void this.saveSettings();
					}
				).open();
			},
		});

		this.addCommand({
			id: "open-vault-structure-guide",
			name: "Open vault structure and migration guide",
			callback: () => {
				this.openVaultStructureGuide();
			},
		});

		this.addCommand({
			id: "toggle-note-content",
			name: "Toggle note content on cards",
			callback: () => {
				void (async () => {
					this.settings.showNoteContent = !this.settings.showNoteContent;
					await this.saveSettings();
				})();
			},
		});

		this.addCommand({
			id: "toggle-active-note-priorities",
			name: "Toggle active note in Priorities",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!file || !this.isIdeaNoteFile(file)) return false;
				if (!checking) {
					const inPriorities = this.isFileInPriorities(file);
					void this.vaultService.setFileInPriorities(file, !inPriorities);
				}
				return true;
			},
		});

		this.registerEvent(
			this.app.workspace.on("file-menu", (menu, abstractFile) => {
				if (!(abstractFile instanceof TFile) || !this.isIdeaNoteFile(abstractFile)) return;
				const inPriorities = this.isFileInPriorities(abstractFile);
				menu.addItem((item) => {
					item
						.setTitle(
							inPriorities
								? "Remove from Skyline Priorities"
								: "Send to Skyline Priorities"
						)
						.setIcon(inPriorities ? "pin-off" : "pin")
						.onClick(() => {
							void this.vaultService.setFileInPriorities(abstractFile, !inPriorities);
						});
				});
			})
		);

		this.addSettingTab(new SkylineSettingTab(this.app, this));
	}

	private isIdeaNoteFile(file: TFile): boolean {
		if (file.extension !== "md") return false;
		const hierarchy = resolvePathHierarchy(
			file.path,
			this.settings.rootFolder,
			this.settings.tasksFolder,
			this.settings.timeboxesFolder
		);
		if (!hierarchy || hierarchy.isInTasksFolder || hierarchy.isInTimeboxesFolder) return false;
		if (isDirectionNotePath(file.path, this.settings.rootFolder)) return false;
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const rawType = typeof fm?.["type"] === "string" ? fm["type"].trim().toLowerCase() : "";
		if (
			rawType === "project" ||
			rawType === "task" ||
			rawType === "timebox" ||
			rawType === "direction" ||
			rawType === "direction-log"
		) {
			return false;
		}
		if (fm?.["archived"] === true) return false;
		return true;
	}

	private isFileInPriorities(file: TFile): boolean {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		return fm?.["in_priorities"] === true;
	}

	onunload(): void {
		// Obsidian automatically cleans up registered views, events, commands, and ribbon icons.
	}

	openVaultStructureGuide(): void {
		new VaultStructureGuideModal(this.app).open();
	}

	async activateBoardView(mode?: ActiveViewMode): Promise<void> {
		const { workspace } = this.app;

		let leaf: WorkspaceLeaf | null = null;
		const existingLeaves = workspace.getLeavesOfType(VIEW_TYPE_SKYLINE);

		if (existingLeaves.length > 0) {
			leaf = existingLeaves[0]!;
		} else {
			leaf = workspace.getLeaf("tab");
			await leaf.setViewState({
				type: VIEW_TYPE_SKYLINE,
				active: true,
			});
		}

		if (mode && leaf.view instanceof SkylineView) {
			leaf.view.setActiveView(mode);
		}

		await workspace.revealLeaf(leaf);
	}

	async loadSettings(): Promise<void> {
		const loaded = (await this.loadData()) as Partial<SkylineSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded ?? {});

		const legacyDefaultColumns = ["Inbox", "Draft", "Organised", "Archive"];
		const interimDefaultColumns = ["Current", "Next", "Done"];
		const matchesColumns = (expected: string[]): boolean =>
			Array.isArray(this.settings.columns) &&
			this.settings.columns.length === expected.length &&
			expected.every((column, index) => this.settings.columns[index] === column);
		if (matchesColumns(legacyDefaultColumns)) {
			this.settings.columns = [...DEFAULT_SETTINGS.columns];
			this.settings.completeColumn = DEFAULT_SETTINGS.completeColumn;
			this.settings.projectColumnOverrides = {};
			this.settings.unassignedColumns = [];
			this.settings.hiddenColumns = [];
			this.settings.projectsShowCompleteStage = true;
		} else if (matchesColumns(interimDefaultColumns)) {
			const renameDone = (column: string): string =>
				column === "Done" ? "Archive" : column;
			this.settings.columns = this.settings.columns.map(renameDone);
			this.settings.completeColumn = renameDone(this.settings.completeColumn);
			this.settings.unassignedColumns = this.settings.unassignedColumns.map(renameDone);
			this.settings.hiddenColumns = this.settings.hiddenColumns.map(renameDone);
			this.settings.projectColumnOverrides = Object.fromEntries(
				Object.entries(this.settings.projectColumnOverrides).map(([folder, allowed]) => [
					folder,
					allowed.map(renameDone),
				])
			);
		}

		if (!Array.isArray(this.settings.columns) || this.settings.columns.length === 0) {
			this.settings.columns = [...DEFAULT_SETTINGS.columns];
		} else {
			this.settings.columns = [...this.settings.columns];
		}

		this.settings.projectColumnOverrides = normaliseProjectColumnOverrides(
			this.settings.projectColumnOverrides,
			this.settings.columns
		);
		this.settings.unassignedColumns = Array.isArray(this.settings.unassignedColumns)
			? this.settings.columns.filter((column) => this.settings.unassignedColumns.includes(column))
			: [];
		if (this.settings.unassignedColumns.length === this.settings.columns.length) {
			this.settings.unassignedColumns = [];
		}
		this.settings.hiddenColumns = Array.isArray(this.settings.hiddenColumns)
			? this.settings.columns.filter((column) => this.settings.hiddenColumns.includes(column))
			: [];
		if (this.settings.hiddenColumns.length === this.settings.columns.length) {
			this.settings.hiddenColumns = [];
		}
		this.settings.projectsColumnLimit = normaliseProjectsColumnLimit(
			this.settings.projectsColumnLimit
		);
		this.settings.projectColumnOrder = normaliseProjectColumnOrder(
			this.settings.projectColumnOrder
		);
		this.settings.projectsShowCompleteStage =
			typeof this.settings.projectsShowCompleteStage === "boolean"
				? this.settings.projectsShowCompleteStage
				: DEFAULT_SETTINGS.projectsShowCompleteStage;
		this.settings.hiddenProjects = Array.isArray(this.settings.hiddenProjects)
			? [
					...new Set(
						this.settings.hiddenProjects.filter(
							(name): name is string => typeof name === "string" && name.trim().length > 0
						)
					),
				]
			: [];
		this.settings.prioritiesFocusProjects = Array.isArray(this.settings.prioritiesFocusProjects)
			? [
					...new Set(
						this.settings.prioritiesFocusProjects.filter(
							(name): name is string => typeof name === "string" && name.trim().length > 0
						)
					),
				]
			: [];
		this.settings.prioritiesProjectSchedules = normaliseProjectSchedules(
			this.settings.prioritiesProjectSchedules
		);

		if (
			this.settings.defaultView !== "focus" &&
			this.settings.defaultView !== "priorities" &&
			this.settings.defaultView !== "ideas" &&
			this.settings.defaultView !== "calendar" &&
			this.settings.defaultView !== "direction"
		) {
			this.settings.defaultView = DEFAULT_SETTINGS.defaultView;
		}

		if (
			typeof this.settings.timeboxesFolder !== "string" ||
			!this.settings.timeboxesFolder.trim()
		) {
			this.settings.timeboxesFolder = DEFAULT_SETTINGS.timeboxesFolder;
		}

		if (
			typeof this.settings.defaultTimezone !== "string" ||
			(this.settings.defaultTimezone.trim() !== "" &&
				!isValidTimezone(this.settings.defaultTimezone))
		) {
			this.settings.defaultTimezone = "";
		}

		if (
			this.settings.calendarSubView !== "day" &&
			this.settings.calendarSubView !== "week" &&
			this.settings.calendarSubView !== "month" &&
			this.settings.calendarSubView !== "year"
		) {
			this.settings.calendarSubView = DEFAULT_SETTINGS.calendarSubView;
		}

		this.settings.themePreset = normaliseThemePreset(this.settings.themePreset);
		this.settings.customThemeColours = normaliseCustomThemeColours(
			this.settings.customThemeColours
		);

		if (
			this.settings.prioritiesTimeframe !== "day" &&
			this.settings.prioritiesTimeframe !== "week" &&
			this.settings.prioritiesTimeframe !== "month"
		) {
			this.settings.prioritiesTimeframe = DEFAULT_SETTINGS.prioritiesTimeframe;
		}

		if (
			typeof this.settings.nextTaskLimit !== "number" ||
			!Number.isFinite(this.settings.nextTaskLimit) ||
			this.settings.nextTaskLimit < 0
		) {
			this.settings.nextTaskLimit = DEFAULT_SETTINGS.nextTaskLimit;
		} else {
			this.settings.nextTaskLimit = Math.floor(this.settings.nextTaskLimit);
		}
		if (
			typeof this.settings.maxNotesPerCell !== "number" ||
			!Number.isFinite(this.settings.maxNotesPerCell) ||
			this.settings.maxNotesPerCell < 0
		) {
			this.settings.maxNotesPerCell = DEFAULT_SETTINGS.maxNotesPerCell;
		} else {
			this.settings.maxNotesPerCell = Math.floor(this.settings.maxNotesPerCell);
		}
		const validSortOptions: readonly NoteSortBy[] = [
			"tags",
			"date-added-desc",
			"date-added-asc",
			"date-modified-desc",
			"due-asc",
			"name-asc",
			"name-desc",
		];
		if (!validSortOptions.includes(this.settings.noteSortBy)) {
			this.settings.noteSortBy = DEFAULT_SETTINGS.noteSortBy;
		}
		this.settings.focusSession = normaliseFocusSession(this.settings.focusSession);

		if (typeof this.settings.tasksFolder !== "string" || !this.settings.tasksFolder.trim()) {
			this.settings.tasksFolder = DEFAULT_SETTINGS.tasksFolder;
		}

		this.settings.collapsedRows = Array.isArray(this.settings.collapsedRows)
			? [...this.settings.collapsedRows]
			: [];
		this.settings.collapsedProjectLanes = Array.isArray(
			this.settings.collapsedProjectLanes
		)
			? PROJECT_LANES.filter((lane) =>
					this.settings.collapsedProjectLanes.includes(lane)
				)
			: [...DEFAULT_SETTINGS.collapsedProjectLanes];
		this.settings.collapsedGroups = Array.isArray(this.settings.collapsedGroups)
			? [...this.settings.collapsedGroups]
			: [];
		setActiveSkylineTheme(this.settings);
	}

	async saveSettings(): Promise<void> {
		setActiveSkylineTheme(this.settings);
		await this.saveData(this.settings);
		this.refreshAllViews();
	}

	async saveSettingsWithoutRefresh(): Promise<void> {
		setActiveSkylineTheme(this.settings);
		await this.saveData(this.settings);
	}

	refreshAllViews(): void {
		const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_SKYLINE);
		for (const leaf of leaves) {
			if (leaf.view instanceof SkylineView) {
				leaf.view.render();
			}
		}
	}
}
