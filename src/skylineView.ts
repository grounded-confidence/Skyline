import {
	Component,
	ItemView,
	MarkdownRenderer,
	Menu,
	Notice,
	Platform,
	WorkspaceLeaf,
	setIcon,
} from "obsidian";
import { SKYLINE_ICON_ID } from "./icon";
import {
	BoardCell,
	BoardModel,
	BoardRow,
	GroupTreeNode,
	NEEDS_ATTENTION_COLUMN,
	Priority,
	SkylineItem,
} from "./types";
import { buildBoardModel, groupCollapseKey } from "./boardBuilder";
import { normalizeFolderPath } from "./parser";
import { MoveItemModal, NewProjectModal, QuickAddModal, TextPromptModal } from "./modals";
import { todayIsoDate } from "./vaultService";
import type SkylinePlugin from "./main";

export const VIEW_TYPE_SKYLINE = "skyline-board-view";

type MobileSurface = "projects" | "swimlane";

export class SkylineView extends ItemView {
	private searchQuery = "";
	/** Focused row key (e.g. "project:Content" or "unassigned"), or null for full overview */
	private focusedRowKey: string | null = null;
	/** On mobile, a project list leads into Focus by default, with a toggle for the full swimlane */
	private mobileSurface: MobileSurface = "projects";
	/** Cell/group target currently showing an inline quick-add input */
	private activeInlineAddKey: string | null = null;
	/** Per-card content preview overrides when global `showNoteContent` is off */
	private expandedCardPaths = new Set<string>();
	private draggedItem: SkylineItem | null = null;
	private refreshTimer: number | null = null;
	private renderComponent: Component | null = null;
	private renderGeneration = 0;

	private rootContainerEl: HTMLElement | null = null;
	private boardScrollEl: HTMLElement | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: SkylinePlugin
	) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE_SKYLINE;
	}

	getDisplayText(): string {
		return "Skyline";
	}

	getIcon(): string {
		return SKYLINE_ICON_ID;
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass("skyline-view-content");

		this.rootContainerEl = this.contentEl.createDiv({ cls: "skyline-root" });

		// Reactive vault and metadata listeners
		this.registerEvent(
			this.app.metadataCache.on("changed", () => this.scheduleRefresh())
		);
		this.registerEvent(
			this.app.vault.on("create", () => this.scheduleRefresh())
		);
		this.registerEvent(
			this.app.vault.on("delete", () => this.scheduleRefresh())
		);
		this.registerEvent(
			this.app.vault.on("rename", () => this.scheduleRefresh())
		);

		this.render();
	}

	async onClose(): Promise<void> {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
		if (this.renderComponent) {
			this.renderComponent.unload();
			this.renderComponent = null;
		}
		this.draggedItem = null;
	}

	scheduleRefresh(): void {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
		}
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			this.render();
		}, 90);
	}

	render(): void {
		const container = this.rootContainerEl;
		if (!container) return;

		this.renderGeneration++;
		const currentGen = this.renderGeneration;
		if (this.renderComponent) {
			this.renderComponent.unload();
		}
		this.renderComponent = new Component();
		this.renderComponent.load();

		// Preserve scroll positions and active search input state across re-renders
		const prevScrollTop = this.boardScrollEl?.scrollTop ?? 0;
		const prevScrollLeft = this.boardScrollEl?.scrollLeft ?? 0;
		const activeEl = document.activeElement;
		const wasSearchFocused =
			activeEl instanceof HTMLInputElement &&
			activeEl.classList.contains("skyline-search-input");
		const selectionStart = wasSearchFocused ? activeEl.selectionStart : null;
		const selectionEnd = wasSearchFocused ? activeEl.selectionEnd : null;

		const snapshot = this.plugin.vaultService.collectSnapshot();
		const model = buildBoardModel(
			snapshot.entries,
			snapshot.folders,
			this.plugin.settings,
			this.searchQuery
		);

		// Clear stale focus if that project was deleted/renamed
		if (
			this.focusedRowKey &&
			!model.rows.some((r) => r.key === this.focusedRowKey)
		) {
			this.focusedRowKey = null;
		}

		container.empty();

		// First-run setup screen when root folder does not exist yet and setup hasn't been completed
		if (
			!model.rootExists &&
			!this.plugin.settings.hasCompletedSetup &&
			model.totalItems === 0
		) {
			this.renderFirstRunSetup(container);
			return;
		}

		this.renderToolbar(container, model, snapshot.folders.projectNames, snapshot.folders.projectGroups);

		const isMobileProjectList =
			Platform.isMobile &&
			this.focusedRowKey === null &&
			this.mobileSurface === "projects";

		if (isMobileProjectList) {
			this.renderMobileProjectList(container, model);
		} else if (this.focusedRowKey !== null) {
			const row = model.rows.find((r) => r.key === this.focusedRowKey);
			if (row) {
				this.renderFocusedRowBoard(
					container,
					model,
					row,
					snapshot.folders.projectNames,
					snapshot.folders.projectGroups,
					currentGen
				);
			}
		} else {
			this.renderSwimlaneBoard(
				container,
				model,
				snapshot.folders.projectNames,
				snapshot.folders.projectGroups,
				currentGen
			);
		}

		// Restore scroll and search focus
		if (this.boardScrollEl) {
			this.boardScrollEl.scrollTop = prevScrollTop;
			this.boardScrollEl.scrollLeft = prevScrollLeft;
		}
		if (wasSearchFocused) {
			const nextInput = container.querySelector<HTMLInputElement>(".skyline-search-input");
			if (nextInput) {
				nextInput.focus();
				if (selectionStart !== null && selectionEnd !== null) {
					nextInput.setSelectionRange(selectionStart, selectionEnd);
				}
			}
		}
	}

	private renderFirstRunSetup(container: HTMLElement): void {
		const wrap = container.createDiv({ cls: "skyline-onboarding" });
		const card = wrap.createDiv({ cls: "skyline-onboarding-card" });

		const iconBox = card.createDiv({ cls: "skyline-onboarding-icon" });
		setIcon(iconBox, SKYLINE_ICON_ID);

		card.createEl("h2", { text: "Welcome to Skyline", cls: "skyline-onboarding-title" });
		card.createEl("p", {
			text: "Organise ideas, projects, and todo lists on one board. Columns are workflow stages, rows are project folders, and every card is a plain Markdown note.",
			cls: "skyline-onboarding-desc",
		});

		const form = card.createDiv({ cls: "skyline-onboarding-form" });
		form.createEl("label", {
			text: "Root folder for projects",
			cls: "skyline-onboarding-label",
		});

		let draftRoot = this.plugin.settings.rootFolder || "Skyline";
		const input = form.createEl("input", {
			type: "text",
			value: draftRoot,
			placeholder: "Skyline",
			cls: "skyline-onboarding-input",
		});
		input.addEventListener("input", () => {
			draftRoot = input.value;
		});

		form.createEl("div", {
			text: "Each subfolder inside this folder becomes a row on your board.",
			cls: "skyline-onboarding-hint",
		});

		const actions = card.createDiv({ cls: "skyline-onboarding-actions" });
		const startBtn = actions.createEl("button", {
			text: "Set up Skyline",
			cls: "mod-cta",
		});

		startBtn.addEventListener("click", () => {
			void (async () => {
				try {
					this.plugin.settings.rootFolder = normalizeFolderPath(draftRoot);
					this.plugin.settings.hasCompletedSetup = true;
					await this.plugin.saveSettings();
					await this.plugin.vaultService.ensureRootFolder();
					this.render();
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					new Notice(msg);
				}
			})();
		});
	}

	private renderToolbar(
		container: HTMLElement,
		model: BoardModel,
		projectNames: string[],
		projectGroups: Map<string, string[]>
	): void {
		const toolbar = container.createDiv({ cls: "skyline-toolbar" });
		const left = toolbar.createDiv({ cls: "skyline-toolbar-left" });

		if (this.focusedRowKey !== null) {
			const focusedRow = model.rows.find((r) => r.key === this.focusedRowKey);
			const backBtn = left.createEl("button", {
				cls: "skyline-btn-ghost skyline-back-btn",
				attr: { "aria-label": "Back to all projects" },
			});
			const backIcon = backBtn.createSpan({ cls: "skyline-btn-icon" });
			setIcon(backIcon, "arrow-left");
			backBtn.createSpan({
				text: Platform.isMobile && this.mobileSurface === "projects" ? "Projects" : "All projects",
			});
			backBtn.addEventListener("click", () => {
				this.focusedRowKey = null;
				this.render();
			});

			left.createSpan({ text: "/", cls: "skyline-breadcrumb-sep" });
			left.createSpan({
				text: focusedRow?.name ?? "",
				cls: "skyline-toolbar-title",
			});
			left.createSpan({
				text: String(focusedRow?.totalItems ?? 0),
				cls: "skyline-count-pill",
			});
		} else {
			left.createSpan({ text: "Skyline", cls: "skyline-toolbar-title" });
			left.createSpan({
				text: String(model.totalItems),
				cls: "skyline-count-pill",
				attr: { title: `${model.totalItems} total items` },
			});

			if (Platform.isMobile) {
				const seg = left.createDiv({ cls: "skyline-segmented" });
				const projTab = seg.createEl("button", {
					text: "Projects",
					cls: `skyline-segment-btn ${this.mobileSurface === "projects" ? "is-active" : ""}`,
				});
				projTab.addEventListener("click", () => {
					this.mobileSurface = "projects";
					this.render();
				});

				const boardTab = seg.createEl("button", {
					text: "Board",
					cls: `skyline-segment-btn ${this.mobileSurface === "swimlane" ? "is-active" : ""}`,
				});
				boardTab.addEventListener("click", () => {
					this.mobileSurface = "swimlane";
					this.render();
				});
			} else if (model.rows.length > 1) {
				// Quick focus selector on desktop
				const focusSelect = left.createEl("select", {
					cls: "dropdown skyline-focus-select",
					attr: { "aria-label": "Focus on a project" },
				});
				focusSelect.createEl("option", { value: "", text: "All projects" });
				for (const r of model.rows) {
					focusSelect.createEl("option", { value: r.key, text: r.name });
				}
				focusSelect.value = this.focusedRowKey ?? "";
				focusSelect.addEventListener("change", () => {
					this.focusedRowKey = focusSelect.value || null;
					this.render();
				});
			}
		}

		const right = toolbar.createDiv({ cls: "skyline-toolbar-right" });

		// Search input
		const searchWrap = right.createDiv({ cls: "skyline-search-wrap" });
		const searchIcon = searchWrap.createSpan({ cls: "skyline-search-icon" });
		setIcon(searchIcon, "search");
		const searchInput = searchWrap.createEl("input", {
			type: "text",
			placeholder: "Filter…",
			value: this.searchQuery,
			cls: "skyline-search-input",
		});
		searchInput.addEventListener("input", () => {
			this.searchQuery = searchInput.value;
			this.render();
		});
		if (this.searchQuery.length > 0) {
			searchWrap.createEl("button", {
				cls: "clickable-icon skyline-search-clear",
				attr: { "aria-label": "Clear filter" },
			}).addEventListener("click", () => {
				this.searchQuery = "";
				this.render();
			});
			const clearBtn = searchWrap.lastElementChild as HTMLElement | null;
			if (clearBtn) setIcon(clearBtn, "x");
		}

		// Toggle: Note content vs Title & properties only
		const showContent = this.plugin.settings.showNoteContent;
		const contentToggleBtn = right.createEl("button", {
			cls: `skyline-btn-subtle skyline-content-toggle ${showContent ? "is-active" : ""}`,
			attr: {
				"aria-pressed": showContent ? "true" : "false",
				title: showContent
					? "Showing note content on cards — click to show only title and properties"
					: "Showing title and properties — click to also show note content",
			},
		});
		const contentIcon = contentToggleBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(contentIcon, showContent ? "book-open" : "file-text");
		contentToggleBtn.createSpan({
			text: showContent ? "Content: On" : "Content: Off",
			cls: "skyline-btn-label",
		});
		contentToggleBtn.addEventListener("click", () => {
			void (async () => {
				this.plugin.settings.showNoteContent = !this.plugin.settings.showNoteContent;
				await this.plugin.saveSettingsWithoutRefresh();
				this.render();
			})();
		});

		// Collapse / Expand all rows toggle (when viewing multi-row swimlane)
		if (
			this.focusedRowKey === null &&
			!(Platform.isMobile && this.mobileSurface === "projects") &&
			model.rows.length > 1
		) {
			const collapsedSet = new Set(this.plugin.settings.collapsedRows);
			const allCollapsed = model.rows.every((r) => collapsedSet.has(r.key));
			const toggleRowsBtn = right.createEl("button", {
				cls: "clickable-icon skyline-icon-btn",
				attr: {
					"aria-label": allCollapsed ? "Expand all rows" : "Collapse all rows",
					title: allCollapsed ? "Expand all rows" : "Collapse all rows",
				},
			});
			setIcon(toggleRowsBtn, allCollapsed ? "chevrons-up-down" : "chevrons-down-up");
			toggleRowsBtn.addEventListener("click", () => {
				void (async () => {
					if (allCollapsed) {
						this.plugin.settings.collapsedRows = [];
					} else {
						this.plugin.settings.collapsedRows = model.rows.map((r) => r.key);
					}
					await this.plugin.saveSettingsWithoutRefresh();
					this.render();
				})();
			});
		}

		// New Project button
		const newProjBtn = right.createEl("button", {
			cls: "skyline-btn-subtle",
			attr: { "aria-label": "New project" },
		});
		const folderPlus = newProjBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(folderPlus, "folder-plus");
		newProjBtn.createSpan({ text: "New project", cls: "skyline-btn-label" });
		newProjBtn.addEventListener("click", () => {
			new NewProjectModal(this.app, this.plugin.vaultService, () => {
				this.render();
			}).open();
		});

		// Quick Add button
		const focusedProject =
			this.focusedRowKey !== null
				? model.rows.find((r) => r.key === this.focusedRowKey)?.project
				: undefined;
		const quickAddBtn = right.createEl("button", {
			cls: "mod-cta skyline-btn-primary",
		});
		const plusSpan = quickAddBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(plusSpan, "plus");
		quickAddBtn.createSpan({ text: "New item" });
		quickAddBtn.addEventListener("click", () => {
			new QuickAddModal(
				this.app,
				this.plugin.vaultService,
				this.plugin.settings,
				projectNames,
				projectGroups,
				{ project: focusedProject },
				() => this.render()
			).open();
		});
	}

	private renderMobileProjectList(container: HTMLElement, model: BoardModel): void {
		const scroll = container.createDiv({ cls: "skyline-mobile-projects" });
		this.boardScrollEl = scroll;

		if (model.rows.length === 0 || (model.rows.length === 1 && model.rows[0]?.isUnassigned && model.totalItems === 0)) {
			this.renderEmptyProjectsCallout(scroll);
			return;
		}

		for (const row of model.rows) {
			const rowCard = scroll.createDiv({ cls: "skyline-mobile-project-card" });
			const top = rowCard.createDiv({ cls: "skyline-mobile-project-top" });
			const titleWrap = top.createDiv({ cls: "skyline-mobile-project-title-wrap" });
			const iconSpan = titleWrap.createSpan({ cls: "skyline-row-icon" });
			setIcon(iconSpan, row.isUnassigned ? "inbox" : "folder");
			titleWrap.createSpan({ text: row.name, cls: "skyline-mobile-project-name" });

			const rightWrap = top.createDiv({ cls: "skyline-mobile-project-right" });
			rightWrap.createSpan({ text: String(row.totalItems), cls: "skyline-count-pill" });
			const chevron = rightWrap.createSpan({ cls: "skyline-btn-icon" });
			setIcon(chevron, "chevron-right");

			// Subtle column counts breakdown
			const breakdown = rowCard.createDiv({ cls: "skyline-mobile-project-breakdown" });
			for (const col of model.columns) {
				const count = row.cells.get(col)?.totalCount ?? 0;
				const chip = breakdown.createSpan({
					cls: `skyline-stage-chip ${count > 0 ? "has-items" : ""}`,
				});
				chip.createSpan({ text: col });
				chip.createSpan({ text: String(count), cls: "skyline-stage-chip-num" });
			}

			rowCard.addEventListener("click", () => {
				this.focusedRowKey = row.key;
				this.render();
			});
		}
	}

	private renderFocusedRowBoard(
		container: HTMLElement,
		model: BoardModel,
		row: BoardRow,
		projectNames: string[],
		projectGroups: Map<string, string[]>,
		renderGen: number
	): void {
		const scroll = container.createDiv({ cls: "skyline-board-scroll is-focused" });
		this.boardScrollEl = scroll;

		const grid = scroll.createDiv({ cls: "skyline-grid" });
		grid.style.setProperty("--skyline-col-count", String(model.columns.length));

		this.renderColumnHeaders(grid, model, [row]);

		const cellsRow = grid.createDiv({ cls: "skyline-row-cells" });
		for (const col of model.columns) {
			const cell = row.cells.get(col)!;
			this.renderCell(
				cellsRow,
				row,
				cell,
				model.columns,
				projectNames,
				projectGroups,
				renderGen
			);
		}
	}

	private renderSwimlaneBoard(
		container: HTMLElement,
		model: BoardModel,
		projectNames: string[],
		projectGroups: Map<string, string[]>,
		renderGen: number
	): void {
		const scroll = container.createDiv({ cls: "skyline-board-scroll" });
		this.boardScrollEl = scroll;

		if (
			projectNames.length === 0 &&
			model.totalItems === 0 &&
			this.searchQuery.trim().length === 0
		) {
			this.renderEmptyProjectsCallout(scroll);
			return;
		}

		const grid = scroll.createDiv({ cls: "skyline-grid" });
		grid.style.setProperty("--skyline-col-count", String(model.columns.length));

		this.renderColumnHeaders(grid, model, model.rows);

		const collapsedSet = new Set(this.plugin.settings.collapsedRows);

		for (const row of model.rows) {
			const isCollapsed = collapsedSet.has(row.key);
			const section = grid.createDiv({
				cls: `skyline-swimlane ${isCollapsed ? "is-collapsed" : ""}`,
			});

			this.renderRowHeader(section, row, isCollapsed, projectNames, projectGroups);

			if (!isCollapsed) {
				const cellsRow = section.createDiv({ cls: "skyline-row-cells" });
				for (const col of model.columns) {
					const cell = row.cells.get(col)!;
					this.renderCell(
						cellsRow,
						row,
						cell,
						model.columns,
						projectNames,
						projectGroups,
						renderGen
					);
				}
			}
		}
	}

	private renderEmptyProjectsCallout(parent: HTMLElement): void {
		const empty = parent.createDiv({ cls: "skyline-empty-board" });
		const iconEl = empty.createDiv({ cls: "skyline-empty-icon" });
		setIcon(iconEl, "sparkles");
		empty.createEl("h3", { text: "Your Skyline board is ready" });
		empty.createEl("p", {
			text: `Create your first project folder under "${this.plugin.settings.rootFolder || "/"}", or capture an unassigned idea right away.`,
		});
		const btns = empty.createDiv({ cls: "skyline-empty-actions" });
		const projBtn = btns.createEl("button", { text: "Create first project", cls: "mod-cta" });
		projBtn.addEventListener("click", () => {
			new NewProjectModal(this.app, this.plugin.vaultService, () => this.render()).open();
		});
		const itemBtn = btns.createEl("button", { text: "Quick add item" });
		itemBtn.addEventListener("click", () => {
			new QuickAddModal(
				this.app,
				this.plugin.vaultService,
				this.plugin.settings,
				[],
				new Map(),
				{},
				() => this.render()
			).open();
		});
	}

	private renderColumnHeaders(
		grid: HTMLElement,
		model: BoardModel,
		visibleRows: BoardRow[]
	): void {
		const headerRow = grid.createDiv({ cls: "skyline-col-headers" });

		for (const col of model.columns) {
			const isNeedsAttention = col === NEEDS_ATTENTION_COLUMN;
			const isComplete = col === this.plugin.settings.completeColumn;

			let colCount = 0;
			for (const r of visibleRows) {
				colCount += r.cells.get(col)?.totalCount ?? 0;
			}

			const colHeader = headerRow.createDiv({
				cls: `skyline-col-header ${isNeedsAttention ? "is-attention" : ""} ${isComplete ? "is-complete" : ""}`,
			});

			const titleGroup = colHeader.createDiv({ cls: "skyline-col-header-title" });
			if (isNeedsAttention) {
				const warnIcon = titleGroup.createSpan({ cls: "skyline-col-status-icon is-attention" });
				setIcon(warnIcon, "alert-circle");
				colHeader.setAttr(
					"title",
					"Notes whose frontmatter status is not in your configured workflow columns."
				);
			} else if (isComplete) {
				const doneIcon = titleGroup.createSpan({ cls: "skyline-col-status-icon is-complete" });
				setIcon(doneIcon, "check-circle-2");
				colHeader.setAttr("title", "Complete column — sets completed date when cards arrive here.");
			}

			titleGroup.createSpan({ text: col, cls: "skyline-col-name" });
			colHeader.createSpan({ text: String(colCount), cls: "skyline-col-count" });
		}
	}

	private renderRowHeader(
		section: HTMLElement,
		row: BoardRow,
		isCollapsed: boolean,
		projectNames: string[],
		projectGroups: Map<string, string[]>
	): void {
		const bar = section.createDiv({ cls: "skyline-row-header" });

		const left = bar.createDiv({ cls: "skyline-row-header-left" });
		const chevron = left.createSpan({ cls: "skyline-row-chevron" });
		setIcon(chevron, isCollapsed ? "chevron-right" : "chevron-down");

		const icon = left.createSpan({ cls: "skyline-row-icon" });
		setIcon(icon, row.isUnassigned ? "inbox" : "folder");

		left.createSpan({ text: row.name, cls: "skyline-row-title" });
		left.createSpan({ text: String(row.totalItems), cls: "skyline-count-pill" });

		left.addEventListener("click", () => {
			void this.toggleRowCollapse(row.key);
		});

		const actions = bar.createDiv({ cls: "skyline-row-actions" });

		if (row.project !== null) {
			const newGroupBtn = actions.createEl("button", {
				cls: "clickable-icon skyline-row-action-btn",
				attr: {
					"aria-label": `New group in ${row.name}`,
					title: "New group folder",
				},
			});
			setIcon(newGroupBtn, "folder-plus");
			newGroupBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.promptCreateGroup(row.project!, "");
			});
		}

		const quickAddRowBtn = actions.createEl("button", {
			cls: "clickable-icon skyline-row-action-btn",
			attr: {
				"aria-label": `Add item to ${row.name}`,
				title: "Add item to this row",
			},
		});
		setIcon(quickAddRowBtn, "plus");
		quickAddRowBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			new QuickAddModal(
				this.app,
				this.plugin.vaultService,
				this.plugin.settings,
				projectNames,
				projectGroups,
				{ project: row.project },
				() => this.render()
			).open();
		});

		const focusBtn = actions.createEl("button", {
			cls: "clickable-icon skyline-row-action-btn",
			attr: {
				"aria-label": `Focus on ${row.name}`,
				title: "Focus view",
			},
		});
		setIcon(focusBtn, "maximize-2");
		focusBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			this.focusedRowKey = row.key;
			this.render();
		});
	}

	private renderCell(
		parent: HTMLElement,
		row: BoardRow,
		cell: BoardCell,
		effectiveColumns: string[],
		projectNames: string[],
		projectGroups: Map<string, string[]>,
		renderGen: number
	): void {
		const cellEl = parent.createDiv({
			cls: `skyline-cell ${cell.isNeedsAttentionColumn ? "is-attention" : ""}`,
		});

		// Mobile/compact column sub-label (shown via CSS on narrow screens)
		const mobileColLabel = cellEl.createDiv({ cls: "skyline-cell-mobile-header" });
		mobileColLabel.createSpan({ text: cell.column, cls: "skyline-cell-mobile-col" });
		mobileColLabel.createSpan({ text: String(cell.totalCount), cls: "skyline-col-count" });

		// Drag & drop onto cell (not allowed into synthetic "Needs attention" column)
		if (!cell.isNeedsAttentionColumn) {
			this.attachDropTarget(cellEl, {
				targetStatus: cell.column,
				targetProject: row.project,
				explicitGroupPath: undefined,
			});
		}

		const bodyEl = cellEl.createDiv({ cls: "skyline-cell-body" });

		if (cell.groups.length === 0) {
			// Flat card list when cell has no groups
			for (const item of cell.ungroupedItems) {
				this.renderCard(
					bodyEl,
					item,
					effectiveColumns,
					projectNames,
					projectGroups,
					renderGen
				);
			}
		} else {
			// Collapsible nested group tree
			for (const groupNode of cell.groups) {
				this.renderGroupBranch(
					bodyEl,
					row,
					cell,
					groupNode,
					effectiveColumns,
					projectNames,
					projectGroups,
					renderGen
				);
			}

			// Ungrouped sits last when groups exist in the cell
			if (cell.ungroupedItems.length > 0) {
				const ungroupedBox = bodyEl.createDiv({ cls: "skyline-ungrouped-section" });
				if (!cell.isNeedsAttentionColumn) {
					this.attachDropTarget(ungroupedBox, {
						targetStatus: cell.column,
						targetProject: row.project,
						explicitGroupPath: "",
					});
				}
				const ungroupedHeader = ungroupedBox.createDiv({ cls: "skyline-ungrouped-header" });
				ungroupedHeader.createSpan({ text: "Ungrouped", cls: "skyline-ungrouped-label" });
				ungroupedHeader.createSpan({
					text: String(cell.ungroupedItems.length),
					cls: "skyline-group-count",
				});

				const ungroupedCards = ungroupedBox.createDiv({ cls: "skyline-ungrouped-cards" });
				for (const item of cell.ungroupedItems) {
					this.renderCard(
						ungroupedCards,
						item,
						effectiveColumns,
						projectNames,
						projectGroups,
						renderGen
					);
				}
			}
		}

		// Inline add inside cell (disabled for synthetic "Needs attention" column)
		if (!cell.isNeedsAttentionColumn) {
			const inlineKey = `${row.key}::${cell.column}::`;
			this.renderInlineAddControl(cellEl, inlineKey, row.project, "", cell.column);
		}
	}

	private renderGroupBranch(
		parent: HTMLElement,
		row: BoardRow,
		cell: BoardCell,
		node: GroupTreeNode,
		effectiveColumns: string[],
		projectNames: string[],
		projectGroups: Map<string, string[]>,
		renderGen: number
	): void {
		const collapseKey = groupCollapseKey(row.key, cell.column, node.fullPath);
		const isCollapsed = this.plugin.settings.collapsedGroups.includes(collapseKey);

		const branchEl = parent.createDiv({
			cls: `skyline-group-branch ${isCollapsed ? "is-collapsed" : ""}`,
		});
		branchEl.style.setProperty("--skyline-group-depth", String(node.depth));

		if (!cell.isNeedsAttentionColumn && row.project !== null) {
			this.attachDropTarget(branchEl, {
				targetStatus: cell.column,
				targetProject: row.project,
				explicitGroupPath: node.fullPath,
			});
		}

		const headerEl = branchEl.createDiv({ cls: "skyline-group-header" });

		const togglePart = headerEl.createDiv({
			cls: "skyline-group-toggle",
			attr: { title: node.fullPath },
		});
		const chevron = togglePart.createSpan({ cls: "skyline-group-chevron" });
		setIcon(chevron, isCollapsed ? "chevron-right" : "chevron-down");

		const folderIcon = togglePart.createSpan({ cls: "skyline-group-icon" });
		setIcon(folderIcon, "folder");

		togglePart.createSpan({ text: node.name, cls: "skyline-group-name" });
		togglePart.createSpan({ text: String(node.subtreeCount), cls: "skyline-group-count" });

		togglePart.addEventListener("click", (e) => {
			e.stopPropagation();
			void this.toggleGroupCollapse(collapseKey);
		});

		const groupActions = headerEl.createDiv({ cls: "skyline-group-actions" });
		if (!cell.isNeedsAttentionColumn && row.project !== null) {
			const inlineKey = `${row.key}::${cell.column}::${node.fullPath}`;
			const addBtn = groupActions.createEl("button", {
				cls: "clickable-icon skyline-group-btn",
				attr: {
					"aria-label": `Add item in ${node.name}`,
					title: `Add item in ${node.fullPath}`,
				},
			});
			setIcon(addBtn, "plus");
			addBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.activeInlineAddKey = inlineKey;
				if (isCollapsed) {
					void this.toggleGroupCollapse(collapseKey);
				} else {
					this.render();
				}
			});
		}

		if (row.project !== null) {
			const menuBtn = groupActions.createEl("button", {
				cls: "clickable-icon skyline-group-btn",
				attr: {
					"aria-label": `Group options for ${node.name}`,
					title: "Group actions",
				},
			});
			setIcon(menuBtn, "more-horizontal");
			menuBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.openGroupContextMenu(e, row.project!, cell.column, node);
			});

			headerEl.addEventListener("contextmenu", (e) => {
				e.preventDefault();
				e.stopPropagation();
				this.openGroupContextMenu(e, row.project!, cell.column, node);
			});
		}

		if (!isCollapsed) {
			const contentEl = branchEl.createDiv({ cls: "skyline-group-content" });

			for (const item of node.directItems) {
				this.renderCard(
					contentEl,
					item,
					effectiveColumns,
					projectNames,
					projectGroups,
					renderGen
				);
			}

			const inlineKey = `${row.key}::${cell.column}::${node.fullPath}`;
			if (this.activeInlineAddKey === inlineKey && !cell.isNeedsAttentionColumn) {
				this.renderInlineAddForm(contentEl, row.project, node.fullPath, cell.column);
			}

			for (const child of node.children) {
				this.renderGroupBranch(
					contentEl,
					row,
					cell,
					child,
					effectiveColumns,
					projectNames,
					projectGroups,
					renderGen
				);
			}
		}
	}

	private renderInlineAddControl(
		cellEl: HTMLElement,
		inlineKey: string,
		project: string | null,
		groupPath: string,
		status: string
	): void {
		if (this.activeInlineAddKey === inlineKey) {
			this.renderInlineAddForm(cellEl, project, groupPath, status);
			return;
		}

		const addTrigger = cellEl.createEl("button", {
			cls: "skyline-inline-add-trigger",
		});
		const icon = addTrigger.createSpan({ cls: "skyline-btn-icon" });
		setIcon(icon, "plus");
		addTrigger.createSpan({ text: "Add item" });
		addTrigger.addEventListener("click", (e) => {
			e.stopPropagation();
			this.activeInlineAddKey = inlineKey;
			this.render();
		});
	}

	private renderInlineAddForm(
		parent: HTMLElement,
		project: string | null,
		groupPath: string,
		status: string
	): void {
		const box = parent.createDiv({ cls: "skyline-inline-add-form" });
		const input = box.createEl("input", {
			type: "text",
			placeholder: groupPath ? `New item in ${groupPath}…` : "Item title…",
			cls: "skyline-inline-add-input",
		});

		const actions = box.createDiv({ cls: "skyline-inline-add-actions" });
		const saveBtn = actions.createEl("button", {
			text: "Add",
			cls: "mod-cta skyline-inline-save-btn",
		});
		const cancelBtn = actions.createEl("button", {
			text: "Cancel",
			cls: "skyline-inline-cancel-btn",
		});

		let submitting = false;
		const submitInline = async (): Promise<void> => {
			const val = input.value.trim();
			if (!val || submitting) return;
			submitting = true;
			try {
				await this.plugin.vaultService.createItem({
					title: val,
					project,
					groupPath,
					status,
					priority: this.plugin.settings.defaultPriority,
				});
				input.value = "";
				submitting = false;
				this.render();
			} catch (err) {
				submitting = false;
				const msg = err instanceof Error ? err.message : String(err);
				new Notice(msg);
			}
		};

		input.addEventListener("keydown", (e: KeyboardEvent) => {
			if (e.key === "Enter") {
				e.preventDefault();
				void submitInline();
			} else if (e.key === "Escape") {
				e.preventDefault();
				this.activeInlineAddKey = null;
				this.render();
			}
		});

		saveBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			void submitInline();
		});

		cancelBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			this.activeInlineAddKey = null;
			this.render();
		});

		window.setTimeout(() => input.focus(), 10);
	}

	private renderCard(
		parent: HTMLElement,
		item: SkylineItem,
		effectiveColumns: string[],
		projectNames: string[],
		projectGroups: Map<string, string[]>,
		renderGen: number
	): void {
		const shouldShowContent =
			this.plugin.settings.showNoteContent || this.expandedCardPaths.has(item.path);

		const cardEl = parent.createDiv({
			cls: `skyline-card ${item.priority ? `priority-${item.priority}` : ""}`,
			attr: { draggable: Platform.isMobile ? "false" : "true" },
		});

		if (!Platform.isMobile) {
			cardEl.addEventListener("dragstart", (e: DragEvent) => {
				e.stopPropagation();
				this.draggedItem = item;
				cardEl.addClass("is-dragging");
				if (e.dataTransfer) {
					e.dataTransfer.effectAllowed = "move";
					e.dataTransfer.setData("text/plain", item.path);
				}
			});
			cardEl.addEventListener("dragend", () => {
				this.draggedItem = null;
				cardEl.removeClass("is-dragging");
				this.contentEl
					.querySelectorAll(".is-drop-target")
					.forEach((el) => el.removeClass("is-drop-target"));
			});
		}

		// Top row: title + quick actions
		const topRow = cardEl.createDiv({ cls: "skyline-card-top" });
		const titleWrap = topRow.createDiv({ cls: "skyline-card-title-wrap" });

		const titleEl = titleWrap.createSpan({
			text: item.title,
			cls: "skyline-card-title",
		});

		const cardActions = topRow.createDiv({ cls: "skyline-card-actions" });

		if (!this.plugin.settings.showNoteContent) {
			const isExpanded = this.expandedCardPaths.has(item.path);
			const peekBtn = cardActions.createEl("button", {
				cls: `clickable-icon skyline-card-menu-btn ${isExpanded ? "is-active" : ""}`,
				attr: {
					"aria-label": isExpanded ? "Hide note content" : "Preview note content",
					title: isExpanded ? "Hide note content" : "Show note content",
				},
			});
			setIcon(peekBtn, isExpanded ? "chevron-up" : "file-text");
			peekBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				if (this.expandedCardPaths.has(item.path)) {
					this.expandedCardPaths.delete(item.path);
				} else {
					this.expandedCardPaths.add(item.path);
				}
				this.render();
			});
		}

		const moreBtn = cardActions.createEl("button", {
			cls: "clickable-icon skyline-card-menu-btn",
			attr: {
				"aria-label": "Move or edit item",
				title: "Move or actions",
			},
		});
		setIcon(moreBtn, "more-horizontal");
		moreBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			this.openCardMenu(e, item, effectiveColumns, projectNames, projectGroups);
		});

		// Click card to open note; hover for Obsidian Page Preview
		cardEl.addEventListener("click", (e: MouseEvent) => {
			const openInNewTab = e.metaKey || e.ctrlKey || e.button === 1;
			void this.plugin.vaultService.openItem(item.path, openInNewTab);
		});

		cardEl.addEventListener("contextmenu", (e: MouseEvent) => {
			e.preventDefault();
			e.stopPropagation();
			this.openCardMenu(e, item, effectiveColumns, projectNames, projectGroups);
		});

		titleEl.addEventListener("mouseover", (event: MouseEvent) => {
			this.app.workspace.trigger("hover-link", {
				event,
				source: VIEW_TYPE_SKYLINE,
				hoverParent: this,
				targetEl: titleEl,
				linktext: item.path,
			});
		});

		// Comprehensive properties & tags section
		const hasProperties =
			item.isNeedsAttention ||
			Boolean(item.priority) ||
			Boolean(item.start) ||
			Boolean(item.due) ||
			Boolean(item.estimate) ||
			item.subtasksTotal > 0 ||
			Boolean(item.completed) ||
			item.customProperties.length > 0 ||
			item.tags.length > 0;

		if (hasProperties) {
			const metaRow = cardEl.createDiv({ cls: "skyline-card-meta" });

			// Unmapped status alert badge
			if (item.isNeedsAttention) {
				metaRow.createSpan({
					text: item.status,
					cls: "skyline-badge is-attention",
					attr: { title: `Unrecognised status "${item.status}"` },
				});
			}

			// Explicit priority pill (High / Medium / Low)
			if (item.priority) {
				const prioLabel =
					item.priority.charAt(0).toUpperCase() + item.priority.slice(1);
				const prioBadge = metaRow.createSpan({
					cls: `skyline-badge skyline-priority-badge is-${item.priority}`,
					attr: { title: `Priority: ${prioLabel}` },
				});
				prioBadge.createSpan({ cls: `skyline-priority-dot is-${item.priority}` });
				prioBadge.createSpan({ text: prioLabel });
			}

			// Start & Due dates
			if (item.start || item.due) {
				const today = todayIsoDate();
				const isCompletedStage = item.status === this.plugin.settings.completeColumn;
				const isOverdue = Boolean(item.due && item.due < today && !isCompletedStage);
				const isToday = Boolean(item.due && item.due === today && !isCompletedStage);

				let dateLabel = "";
				let dateTooltip = "";
				if (item.start && item.due) {
					dateLabel = `${formatShortDate(item.start)} → ${formatShortDate(item.due)}`;
					dateTooltip = `Start: ${item.start} · Due: ${item.due}`;
				} else if (item.due) {
					dateLabel = isToday
						? "Due today"
						: `Due ${formatShortDate(item.due)}`;
					dateTooltip = `Due ${item.due}`;
				} else if (item.start) {
					dateLabel = `Start ${formatShortDate(item.start)}`;
					dateTooltip = `Starts ${item.start}`;
				}

				const dateBadge = metaRow.createSpan({
					cls: `skyline-badge skyline-due ${isOverdue ? "is-overdue" : ""} ${isToday ? "is-today" : ""}`,
					attr: { title: dateTooltip },
				});
				const calIcon = dateBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(calIcon, "calendar");
				dateBadge.createSpan({ text: dateLabel });
			}

			// Effort estimate
			if (item.estimate) {
				const estBadge = metaRow.createSpan({
					cls: "skyline-badge",
					attr: { title: `Estimate: ${item.estimate}` },
				});
				const clockIcon = estBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(clockIcon, "clock");
				estBadge.createSpan({ text: item.estimate });
			}

			// Checklist subtasks progress
			if (item.subtasksTotal > 0) {
				const allDone = item.subtasksDone === item.subtasksTotal;
				const pct = Math.round((item.subtasksDone / item.subtasksTotal) * 100);
				const taskBadge = metaRow.createSpan({
					cls: `skyline-badge skyline-subtasks-badge ${allDone ? "is-done" : ""}`,
					attr: {
						title: `${item.subtasksDone} of ${item.subtasksTotal} subtasks completed (${pct}%)`,
					},
				});
				const checkIcon = taskBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(checkIcon, "check-square");
				taskBadge.createSpan({ text: `${item.subtasksDone}/${item.subtasksTotal}` });
			}

			// Completed date stamp
			if (item.completed) {
				const doneBadge = metaRow.createSpan({
					cls: "skyline-badge is-done",
					attr: { title: `Completed ${item.completed}` },
				});
				const doneIcon = doneBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(doneIcon, "check-circle-2");
				doneBadge.createSpan({ text: formatShortDate(item.completed) });
			}

			// Any custom user-defined frontmatter properties
			for (const prop of item.customProperties) {
				const propBadge = metaRow.createSpan({
					cls: "skyline-badge skyline-custom-prop",
					attr: { title: `${prop.key}: ${prop.value}` },
				});
				propBadge.createSpan({ text: `${prop.key}:`, cls: "skyline-prop-key" });
				propBadge.createSpan({ text: prop.value, cls: "skyline-prop-val" });
			}

			// Tags (frontmatter + inline #tags)
			for (const tag of item.tags.slice(0, 6)) {
				metaRow.createSpan({
					text: `#${tag}`,
					cls: "skyline-badge skyline-tag",
					attr: { title: `#${tag}` },
				});
			}
			if (item.tags.length > 6) {
				metaRow.createSpan({
					text: `+${item.tags.length - 6}`,
					cls: "skyline-badge skyline-tag",
					attr: { title: item.tags.map((t) => `#${t}`).join(" ") },
				});
			}
		}

		// Rendered Markdown note content (when global toggle or per-card preview is enabled)
		if (shouldShowContent) {
			const contentPreviewEl = cardEl.createDiv({
				cls: "skyline-card-content is-empty",
			});
			contentPreviewEl.addEventListener("click", (e: MouseEvent) => {
				const target = e.target as HTMLElement | null;
				const anchor = target?.closest("a");
				if (anchor) {
					e.stopPropagation();
					if (anchor.classList.contains("internal-link")) {
						e.preventDefault();
						const href = anchor.getAttribute("data-href") ?? anchor.getAttribute("href");
						if (href) {
							void this.app.workspace.openLinkText(
								href,
								item.path,
								e.metaKey || e.ctrlKey
							);
						}
					}
				}
			});

			void this.populateCardMarkdown(item, contentPreviewEl, renderGen);
		}
	}

	private async populateCardMarkdown(
		item: SkylineItem,
		containerEl: HTMLElement,
		renderGen: number
	): Promise<void> {
		const body = await this.plugin.vaultService.readNoteBody(item.path);
		if (this.renderGeneration !== renderGen || !this.renderComponent) {
			return;
		}
		if (!body) {
			if (!this.plugin.settings.showNoteContent && this.expandedCardPaths.has(item.path)) {
				containerEl.removeClass("is-empty");
				containerEl.createDiv({
					text: "No note body content yet.",
					cls: "skyline-card-content-empty-msg",
				});
			}
			return;
		}

		containerEl.removeClass("is-empty");
		await MarkdownRenderer.render(
			this.app,
			body,
			containerEl,
			item.path,
			this.renderComponent
		);
	}

	private attachDropTarget(
		element: HTMLElement,
		target: {
			targetStatus: string;
			targetProject: string | null;
			explicitGroupPath: string | undefined;
		}
	): void {
		element.addEventListener("dragover", (e: DragEvent) => {
			if (!this.draggedItem) return;
			e.preventDefault();
			e.stopPropagation();
			if (e.dataTransfer) {
				e.dataTransfer.dropEffect = "move";
			}
			this.contentEl
				.querySelectorAll(".is-drop-target")
				.forEach((other) => {
					if (other !== element) other.removeClass("is-drop-target");
				});
			element.addClass("is-drop-target");
		});

		element.addEventListener("dragleave", (e: DragEvent) => {
			const related = e.relatedTarget as Node | null;
			if (!related || !element.contains(related)) {
				element.removeClass("is-drop-target");
			}
		});

		element.addEventListener("drop", (e: DragEvent) => {
			e.preventDefault();
			e.stopPropagation();
			element.removeClass("is-drop-target");

			const item = this.draggedItem;
			this.draggedItem = null;
			if (!item) return;

			void this.plugin.vaultService.moveItem({
				item,
				targetStatus: target.targetStatus,
				targetProject: target.targetProject,
				explicitGroupPath: target.explicitGroupPath,
			});
		});
	}

	private openCardMenu(
		event: MouseEvent,
		item: SkylineItem,
		_effectiveColumns: string[],
		projectNames: string[],
		projectGroups: Map<string, string[]>
	): void {
		const menu = new Menu();
		const configuredColumns = this.plugin.settings.columns;

		// Primary tap-to-move status actions right at top level for fast 1-tap mobile interaction
		for (const col of configuredColumns) {
			menu.addItem((mi) => {
				mi.setTitle(`Move to ${col}`)
					.setIcon(item.status === col ? "check" : "arrow-right")
					.onClick(() => {
						void this.plugin.vaultService.moveItem({
							item,
							targetStatus: col,
							targetProject: item.project,
						});
					});
			});
		}

		menu.addSeparator();

		menu.addItem((mi) => {
			mi.setTitle("Move to project or group…")
				.setIcon("folder-input")
				.onClick(() => {
					new MoveItemModal(
						this.app,
						item,
						this.plugin.vaultService,
						configuredColumns,
						projectNames,
						projectGroups
					).open();
				});
		});

		if (item.groupPath !== "" && item.project !== null) {
			menu.addItem((mi) => {
				mi.setTitle("Move to project root (ungroup)")
					.setIcon("corner-left-up")
					.onClick(() => {
						void this.plugin.vaultService.moveItem({
							item,
							targetStatus: item.status,
							targetProject: item.project,
							explicitGroupPath: "",
						});
					});
			});
		}

		menu.addSeparator();

		const priorities: { label: string; value: Priority }[] = [
			{ label: "Priority: High", value: "high" },
			{ label: "Priority: Medium", value: "medium" },
			{ label: "Priority: Low", value: "low" },
			{ label: "Priority: None", value: "" },
		];
		for (const p of priorities) {
			menu.addItem((mi) => {
				mi.setTitle(p.label)
					.setIcon(item.priority === p.value ? "check" : "flag")
					.onClick(() => {
						void this.plugin.vaultService.setItemPriority(item, p.value);
					});
			});
		}

		menu.addSeparator();

		menu.addItem((mi) => {
			mi.setTitle("Open note")
				.setIcon("file-text")
				.onClick(() => {
					void this.plugin.vaultService.openItem(item.path, false);
				});
		});
		menu.addItem((mi) => {
			mi.setTitle("Open in new tab")
				.setIcon("file-plus")
				.onClick(() => {
					void this.plugin.vaultService.openItem(item.path, true);
				});
		});

		menu.showAtMouseEvent(event);
	}

	private openGroupContextMenu(
		event: MouseEvent,
		project: string,
		column: string,
		node: GroupTreeNode
	): void {
		const menu = new Menu();

		if (column !== NEEDS_ATTENTION_COLUMN) {
			menu.addItem((mi) => {
				mi.setTitle("Add item in group")
					.setIcon("plus")
					.onClick(() => {
						const rKey = `project:${project}`;
						this.activeInlineAddKey = `${rKey}::${column}::${node.fullPath}`;
						this.render();
					});
			});
		}

		menu.addItem((mi) => {
			mi.setTitle("New subgroup…")
				.setIcon("folder-plus")
				.onClick(() => {
					this.promptCreateGroup(project, node.fullPath);
				});
		});

		menu.addItem((mi) => {
			mi.setTitle("Rename group…")
				.setIcon("pencil")
				.onClick(() => {
					new TextPromptModal(this.app, {
						heading: "Rename group",
						fieldLabel: "Group name",
						initialValue: node.name,
						submitLabel: "Rename",
						onSubmit: async (newName) => {
							await this.plugin.vaultService.renameGroup(
								project,
								node.fullPath,
								newName
							);
						},
					}).open();
				});
		});

		menu.showAtMouseEvent(event);
	}

	private promptCreateGroup(project: string, parentGroupPath: string): void {
		new TextPromptModal(this.app, {
			heading: parentGroupPath ? `New subgroup in ${parentGroupPath}` : `New group in ${project}`,
			fieldLabel: "Group folder name",
			description:
				"Groups appear on the board as soon as they contain an item in that stage (and are immediately available in Quick add).",
			placeholder: "e.g. YouTube or Shorts",
			submitLabel: "Create group",
			onSubmit: async (val) => {
				const fullRel = parentGroupPath ? `${parentGroupPath}/${val}` : val;
				const created = await this.plugin.vaultService.createGroup(project, fullRel);
				new Notice(`Created group "${created}" in "${project}".`);
			},
		}).open();
	}

	private async toggleRowCollapse(rowKey: string): Promise<void> {
		const list = this.plugin.settings.collapsedRows;
		const idx = list.indexOf(rowKey);
		if (idx >= 0) {
			list.splice(idx, 1);
		} else {
			list.push(rowKey);
		}
		await this.plugin.saveSettingsWithoutRefresh();
		this.render();
	}

	private async toggleGroupCollapse(collapseKey: string): Promise<void> {
		const list = this.plugin.settings.collapsedGroups;
		const idx = list.indexOf(collapseKey);
		if (idx >= 0) {
			list.splice(idx, 1);
		} else {
			list.push(collapseKey);
		}
		await this.plugin.saveSettingsWithoutRefresh();
		this.render();
	}
}

function formatShortDate(raw: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
	if (!match) return raw;
	const year = Number(match[1]);
	const month = Number(match[2]) - 1;
	const day = Number(match[3]);
	const date = new Date(year, month, day);
	if (isNaN(date.getTime())) return raw;
	const nowYear = new Date().getFullYear();
	return date.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		...(year !== nowYear ? { year: "numeric" } : {}),
	});
}
