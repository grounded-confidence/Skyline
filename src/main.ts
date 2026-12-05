import { addIcon, Plugin, removeIcon, WorkspaceLeaf } from "obsidian";
import { SKYLINE_ICON_ID, SKYLINE_ICON_SVG } from "./icon";
import { NewProjectModal, QuickAddModal } from "./modals";
import { SkylineSettingTab } from "./settingsTab";
import { SkylineView, VIEW_TYPE_SKYLINE } from "./skylineView";
import { DEFAULT_SETTINGS, SkylineSettings } from "./types";
import { VaultService } from "./vaultService";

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

		this.addRibbonIcon(SKYLINE_ICON_ID, "Open Skyline board", () => {
			void this.activateBoardView();
		});

		this.addCommand({
			id: "open-skyline-board",
			name: "Open board",
			callback: () => {
				void this.activateBoardView();
			},
		});

		this.addCommand({
			id: "quick-add-item",
			name: "Quick add item",
			callback: () => {
				const snapshot = this.vaultService.collectSnapshot();
				new QuickAddModal(
					this.app,
					this.vaultService,
					this.settings,
					snapshot.folders.projectNames,
					snapshot.folders.projectGroups,
					{},
					() => this.refreshAllViews()
				).open();
			},
		});

		this.addCommand({
			id: "create-new-project",
			name: "New project or list",
			callback: () => {
				new NewProjectModal(this.app, this.vaultService, () => {
					this.refreshAllViews();
				}).open();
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

		this.addSettingTab(new SkylineSettingTab(this.app, this));
	}

	onunload(): void {
		// Obsidian automatically cleans up registered views, events, commands, and ribbon icons.
	}

	async activateBoardView(): Promise<void> {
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

		await workspace.revealLeaf(leaf);
	}

	async loadSettings(): Promise<void> {
		const loaded = (await this.loadData()) as Partial<SkylineSettings> | null;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loaded ?? {});

		// Ensure array copies and valid non-empty column list
		if (!Array.isArray(this.settings.columns) || this.settings.columns.length === 0) {
			this.settings.columns = [...DEFAULT_SETTINGS.columns];
		} else {
			this.settings.columns = [...this.settings.columns];
		}
		this.settings.collapsedRows = Array.isArray(this.settings.collapsedRows)
			? [...this.settings.collapsedRows]
			: [];
		this.settings.collapsedGroups = Array.isArray(this.settings.collapsedGroups)
			? [...this.settings.collapsedGroups]
			: [];
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.refreshAllViews();
	}

	async saveSettingsWithoutRefresh(): Promise<void> {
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
