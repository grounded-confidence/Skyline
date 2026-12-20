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
import {
	addDaysIso,
	buildCellGroupTree,
	buildWorkspaceModel,
	compareIdeas,
	getPrioritiesTimeframeDates,
	groupCollapseKey,
	limitCellForDisplay,
	NOTE_SORT_OPTIONS,
} from "./boardBuilder";
import { CustomColourModal } from "./colourPicker";
import {
	addDirectionItem,
	cloneDirectionData,
	createEmptyDirectionData,
	DEFAULT_DIRECTION_ADD_KINDS,
	DirectionCellKey,
	DirectionData,
	DirectionItemKind,
	DirectionLogEntry,
	formatDirectionDate,
	removeDirectionItem,
	toggleDirectionItem,
	updateDirectionItemText,
} from "./direction";
import { DirectionSurfaceMode, renderDirectionSurface } from "./directionRenderer";
import {
	FocusTargetChoice,
	FocusTargetPickerModal,
	FocusTaskPickerModal,
	SwitchFocusModal,
} from "./focusModals";
import {
	renderFocusEmptyState,
	renderFocusSession,
	updateFocusCountdown,
} from "./focusRenderer";
import type { FocusRenderTarget } from "./focusRenderer";
import {
	createFocusSession,
	extendFocusSession,
	formatFocusTimer,
	getFocusTargetId,
	getFocusTargetType,
	getWorkInProgressSummary,
	resolveTimeboxTask,
	toggleFocusPause,
} from "./focusSession";
import {
	applySkylineColourStyle,
	isCustomHexColour,
	SKYLINE_COLOUR_OPTIONS,
	skylineColourClass,
} from "./colours";
import { applySkylineTheme } from "./themes";
import { CALENDAR_HOUR_HEIGHT_PX, renderCalendarView } from "./calendarRenderer";
import { SKYLINE_ICON_ID } from "./icon";
import {
	BulkMoveNotesModal,
	DeleteProjectModal,
	EditTagsModal,
	MoveIdeaModal,
	ProjectModal,
	QuickAddIdeaDefaults,
	QuickAddIdeaModal,
	QuickAddTaskModal,
	TextPromptModal,
} from "./modals";
import { normalizeFolderPath } from "./parser";
import { renderTagBadge } from "./tagBadges";
import { PlayPickerModal } from "./playPickerModal";
import {
	addProjectColumnFirst,
	getCompleteWorkflowColumn,
	getProjectWorkflowColumns,
	getProjectsStageColumns,
	getVisibleWorkflowColumns,
	orderProjectRowsForBoard,
	pinProjectColumnFirst,
	projectsStageRowKey,
	reorderProjectColumnOrder,
	selectProjectBoardColumns,
} from "./projectColumns";
import { TaskDetailModal } from "./taskDetailModal";
import { buildCalendarSegments } from "./timeboxEngine";
import { TimeboxModal } from "./timeboxModal";
import { getZonedParts, resolveEffectiveTimezone, todayIsoInTimezone } from "./timezone";
import {
	ActiveViewMode,
	BoardCell,
	BoardRow,
	CalendarAnchorMode,
	CalendarSubView,
	FocusTargetType,
	GroupTreeNode,
	NEEDS_ATTENTION_COLUMN,
	NoteSortBy,
	PrioritiesTimeframe,
	Priority,
	PROJECT_LANE_LABELS,
	PROJECT_LANES,
	ProjectLane,
	ResolvedTask,
	SkylineFocusSession,
	SkylineIdea,
	SkylineProject,
	SkylineTask,
	SkylineWorkspaceModel,
	TaskBucket,
	TaskStatus,
	TimeboxFilterOverride,
	TimeboxOccurrence,
	UNASSIGNED_LABEL,
} from "./types";
import { todayIsoDate } from "./vaultService";
import type SkylinePlugin from "./main";

export const VIEW_TYPE_SKYLINE = "skyline-board-view";

type MobileSurface = "projects" | "swimlane";

export class SkylineView extends ItemView {
	private activeView: ActiveViewMode;
	private calendarSubView: CalendarSubView;
	private calendarAnchorDateIso: string;
	private calendarAnchorMode: CalendarAnchorMode = "rolling";
	private pendingCalendarScroll: "now" | "top" | null = null;
	private hasScrolledCalendarOnce = false;
	private timeboxOverride: TimeboxFilterOverride = "auto";
	private searchQuery = "";
	/** Column currently showing an inline filter input in the Projects matrix */
	private activeColumnSearchCol: string | null = null;
	/** Per-column filter queries in the Projects matrix */
	private columnSearchQueries = new Map<string, string>();
	/** Per-column note sort overrides in the Projects matrix */
	private columnSortBy = new Map<string, NoteSortBy>();
	/** Per-column note content preview overrides in the Projects matrix */
	private columnShowContent = new Map<string, boolean>();
	/** Per-row Preview button state on the Projects page */
	private laneShowContent = new Map<ProjectLane, boolean>();
	/** Focused row key (e.g. "project:proj_123" or "unassigned"), or null for full overview */
	private focusedRowKey: string | null = null;
	/** On mobile Ideas view, a project list leads into Focus by default */
	private mobileSurface: MobileSurface = "projects";
	/** Collapsed Priorities task buckets (Done starts collapsed) */
	private collapsedTaskBuckets = new Set<TaskBucket | "done">(["done"]);
	/** Per-card content preview overrides when global `showNoteContent` is off */
	private expandedCardPaths = new Set<string>();
	/** Matrix cells (`rowKey::column`) temporarily expanded past `maxNotesPerCell` */
	private expandedCells = new Set<string>();
	/** Paths of notes currently selected for bulk actions */
	private selectedIdeaPaths = new Set<string>();
	/** Optional note ID filtering the Priorities Tasks pane */
	private taskFilterIdeaId: string | null = null;
	private draggedIdea: SkylineIdea | null = null;
	private draggedIdeas: SkylineIdea[] = [];
	private draggedTask: SkylineTask | null = null;
	/** Folder name of the Project column currently being reordered */
	private draggedProjectColumn: string | null = null;
	/** Project currently being dragged between Current, Next, and Done lanes */
	private draggedProject: SkylineProject | null = null;
	private activeSubmenu: Menu | null = null;
	private activeSubmenuTrigger: HTMLElement | null = null;
	private boundSubmenuMenus = new WeakSet<HTMLElement>();
	private tempExpandedRows = new Set<string>();
	private springExpandTimer: number | null = null;
	private springExpandRowKey: string | null = null;
	private refreshTimer: number | null = null;
	private renderComponent: Component | null = null;
	private renderGeneration = 0;
	private focusStartPending = false;

	private directionMode: DirectionSurfaceMode = "direction";
	private directionData: DirectionData | null = null;
	private directionLogs: DirectionLogEntry[] = [];
	private directionLoaded = false;
	private directionLoading = false;
	private directionLogging = false;
	private directionStateGeneration = 0;
	private directionAddKinds: Record<DirectionCellKey, DirectionItemKind> = {
		...DEFAULT_DIRECTION_ADD_KINDS,
	};
	private directionFocusKey: string | null = null;
	private directionSaveQueue: Promise<void> = Promise.resolve();

	private rootContainerEl: HTMLElement | null = null;
	private boardScrollEl: HTMLElement | null = null;

	constructor(
		leaf: WorkspaceLeaf,
		private readonly plugin: SkylinePlugin
	) {
		super(leaf);
		this.activeView = this.plugin.settings.defaultView;
		this.calendarSubView = Platform.isMobile ? "day" : this.plugin.settings.calendarSubView;
		this.calendarAnchorDateIso = todayIsoInTimezone(
			resolveEffectiveTimezone(this.plugin.settings.defaultTimezone)
		);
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

	setActiveView(mode: ActiveViewMode): void {
		this.activeView = mode;
		if (mode === "priorities" || mode === "focus") {
			this.focusedRowKey = null;
		}
		if (mode === "direction") {
			this.beginDirectionReload();
		}
		this.render();
	}

	returnToFocus(): void {
		this.activeView = "focus";
		this.focusedRowKey = null;
		this.render();
	}

	private setCalendarSubView(nextSubView: CalendarSubView): void {
		this.calendarSubView = nextSubView;
		if (!Platform.isMobile) {
			this.plugin.settings.calendarSubView = nextSubView;
			void this.plugin.saveSettingsWithoutRefresh();
		}
		this.render();
	}

	async onOpen(): Promise<void> {
		this.activeView = this.plugin.settings.defaultView;
		this.contentEl.empty();
		this.contentEl.addClass("skyline-view-content");

		this.rootContainerEl = this.contentEl.createDiv({ cls: "skyline-root" });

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
		// Avoid rebuilding the Focus UI. Its timer updates independently once per second.
		this.registerInterval(
			window.setInterval(() => {
				if (this.activeView === "direction") return;
				if (this.plugin.settings.focusSession && this.activeView === "focus") {
					this.updateFocusCountdown();
				} else {
					this.render();
				}
			}, 60_000)
		);
		this.registerInterval(window.setInterval(() => this.updateFocusCountdown(), 1_000));
		this.registerDomEvent(activeDocument, "keydown", (e: KeyboardEvent) => {
			if (e.key === "Escape" && this.selectedIdeaPaths.size > 0) {
				this.selectedIdeaPaths.clear();
				this.render();
			}
		});

		if (this.activeView === "direction") {
			this.beginDirectionReload();
		}
		this.render();
	}

	async onClose(): Promise<void> {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
		this.clearSpringExpandTimer();
		if (this.renderComponent) {
			this.renderComponent.unload();
			this.renderComponent = null;
		}
		this.draggedIdea = null;
		this.draggedIdeas = [];
		this.draggedProjectColumn = null;
		this.draggedProject = null;
		this.selectedIdeaPaths.clear();
		this.tempExpandedRows.clear();
	}

	scheduleRefresh(): void {
		if (this.activeView === "direction") return;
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

		applySkylineTheme(container, this.plugin.settings);

		this.renderGeneration++;
		const currentGen = this.renderGeneration;
		if (this.renderComponent) {
			this.renderComponent.unload();
		}
		this.renderComponent = new Component();
		this.renderComponent.load();

		const prevScrollTop = this.boardScrollEl?.scrollTop ?? 0;
		const prevScrollLeft = this.boardScrollEl?.scrollLeft ?? 0;
		const activeEl = activeDocument.activeElement;
		const wasSearchFocused =
			activeEl !== null &&
			activeEl.instanceOf(HTMLInputElement) &&
			activeEl.classList.contains("skyline-search-input");
		const selectionStart = wasSearchFocused ? activeEl.selectionStart : null;
		const selectionEnd = wasSearchFocused ? activeEl.selectionEnd : null;

		const snapshot = this.plugin.vaultService.collectSnapshot();
		const nowUtcMs = Date.now();
		const todayIso = todayIsoDate();
		const workspace = buildWorkspaceModel(
			snapshot.entries,
			snapshot.folders,
			this.plugin.settings,
			{
				searchQuery: this.searchQuery,
				columnSearchQueries: this.columnSearchQueries,
				columnSortBy: this.columnSortBy,
				todayIso,
				nowUtcMs,
				timeboxOverride: this.timeboxOverride,
			}
		);

		if (
			this.focusedRowKey &&
			!workspace.ideasBoard.rows.some((r) => r.key === this.focusedRowKey)
		) {
			this.focusedRowKey = null;
		}

		if (this.selectedIdeaPaths.size > 0) {
			const livePaths = new Set(workspace.allIdeas.map((i) => i.path));
			for (const p of Array.from(this.selectedIdeaPaths)) {
				if (!livePaths.has(p)) {
					this.selectedIdeaPaths.delete(p);
				}
			}
		}

		container.empty();
		container.toggleClass("is-multi-select-active", this.selectedIdeaPaths.size > 0);

		if (
			!workspace.rootExists &&
			!this.plugin.settings.hasCompletedSetup &&
			workspace.ideas.length === 0 &&
			workspace.tasks.length === 0
		) {
			this.renderFirstRunSetup(container);
			return;
		}

		const focusSession = this.plugin.settings.focusSession;
		const focusTarget = focusSession
			? this.resolveFocusTarget(focusSession, workspace)
			: null;
		if (focusSession && !focusTarget) {
			this.plugin.settings.focusSession = null;
			void this.plugin.saveSettingsWithoutRefresh();
		}

		const isFocusActive =
			this.activeView === "focus" && Boolean(focusSession && focusTarget);
		container.toggleClass("is-focus-active", isFocusActive);

		this.renderToolbar(container, workspace);
		if (this.activeView !== "focus" && focusSession && focusTarget) {
			const returnBar = container.createDiv({ cls: "skyline-focus-return-bar" });
			const returnLeft = returnBar.createDiv({ cls: "skyline-focus-return-left" });
			const focusBadge = returnLeft.createSpan({ cls: "skyline-focus-return-badge" });
			const focusBadgeIcon = focusBadge.createSpan({ cls: "skyline-focus-return-badge-icon" });
			setIcon(focusBadgeIcon, "target");
			focusBadge.createSpan({ text: focusSession.paused ? "Paused" : "Focusing" });
			returnLeft.createSpan({
				text: this.focusTargetTitle(focusTarget),
				cls: "skyline-focus-return-label",
			});
			const returnBtn = returnBar.createEl("button", {
				text: "Return to Focus",
				cls: "skyline-focus-return-btn",
				attr: { type: "button" },
			});
			returnBtn.addEventListener("click", () => this.returnToFocus());
		}

		if (this.activeView === "focus") {
			this.boardScrollEl = null;
			if (focusSession && focusTarget && this.renderComponent) {
				const focusedTask =
					focusTarget.focusType === "task" ? focusTarget.task ?? null : null;
				renderFocusSession({
					app: this.app,
					renderComponent: this.renderComponent,
					container,
					target: focusTarget,
					session: focusSession,
					renderGeneration: currentGen,
					isCurrentRender: (generation) => generation === this.renderGeneration,
					callbacks: {
						onShowBoard: () => this.showBoardFromFocus(),
						onComplete: () => {
							if (focusedTask) void this.completeFocusedTask(focusedTask);
						},
						onTogglePause: () => void this.toggleFocusedSessionPause(),
						onStop: () =>
							void this.leaveFocusSession(true, focusedTask ?? undefined, "priorities"),
						onExtend: () => void this.extendFocusedSession(),
						onChooseNext: () => {
							this.openFocusTargetPicker(workspace);
						},
						onOpenNote: (path) => void this.plugin.vaultService.openItem(path, true),
						onOpenLink: (href, sourcePath, newLeaf) =>
							void this.app.workspace.openLinkText(href, sourcePath, newLeaf),
						loadNoteBody: (path) => this.plugin.vaultService.readNoteBody(path),
						saveNoteBody: (path, body) =>
							this.plugin.vaultService.writeNoteBody(path, body),
						onToggleChecklistItem: (path, itemIndex, checked) =>
							this.plugin.vaultService.setChecklistItemStatus(path, itemIndex, checked),
						onPromoteChecklistItem: (itemIndex) => {
							const source = this.focusChecklistSource(focusTarget);
							if (!source) {
								return Promise.reject(
									new Error("No note available to promote a checklist item from.")
								);
							}
							return this.plugin.vaultService.promoteChecklistItemToTask(
								source,
								itemIndex
							);
						},
					},
				});
			} else {
				const prio = workspace.priorities;
				const activeTasks = workspace.allTasks.filter((r) => r.task.status !== "done");
				const topTask =
					prio.currentTasks[0] ??
					prio.nextTasks[0] ??
					activeTasks[0];
				if (topTask) {
					if (!this.focusStartPending) {
						void this.commitStartFocus(topTask, workspace).catch((err) => {
							this.activeView = "priorities";
							new Notice(err instanceof Error ? err.message : String(err));
							this.render();
						});
					}
				} else {
					renderFocusEmptyState({
						container,
						onAddTask: () => {
							new QuickAddTaskModal(
								this.app,
								this.plugin.vaultService,
								this.plugin.settings,
								workspace.ideas,
								workspace.projects,
								{},
								() => this.render()
							).open();
						},
						onOpenPriorities: () => this.setActiveView("priorities"),
						onChooseTarget: () => this.openFocusTargetPicker(workspace),
					});
				}
			}
			return;
		}

		if (this.activeView !== "calendar" && this.activeView !== "direction") {
			this.renderLiveTimeboxBanner(container, workspace);
			this.renderBulkSelectionBar(container, workspace);
		}

		if (this.activeView === "priorities") {
			this.renderPrioritiesView(container, workspace, todayIso, currentGen);
		} else if (this.activeView === "calendar") {
			this.boardScrollEl = renderCalendarView({
				container,
				workspace,
				settings: this.plugin.settings,
				subView: this.calendarSubView,
				anchorDateIso: this.calendarAnchorDateIso,
				anchorMode: this.calendarAnchorMode,
				nowUtcMs,
				callbacks: {
					onChangeSubView: (nextSub) => {
						this.setCalendarSubView(nextSub);
					},
					onNavigateAnchorDate: (nextDate) => {
						this.calendarAnchorDateIso = nextDate;
						this.render();
					},
					onSelectAnchorMode: (mode, nextDate) => {
						this.calendarAnchorMode = mode;
						this.calendarAnchorDateIso = nextDate;
						if (this.calendarSubView === "day" || this.calendarSubView === "week") {
							this.pendingCalendarScroll = mode === "rolling" ? "now" : "top";
						}
						this.render();
					},
					onOpenDay: (nextDate) => {
						this.calendarAnchorDateIso = nextDate;
						this.setCalendarSubView("day");
					},
					onOpenMonth: (nextDate) => {
						this.calendarAnchorDateIso = nextDate;
						this.calendarAnchorMode = "period";
						this.setCalendarSubView("month");
					},
					onOpenCreateModal: (prefill) => {
						new TimeboxModal(
							this.app,
							this.plugin.vaultService,
							this.plugin.settings,
							workspace.projects,
							workspace.allIdeas,
							workspace.allTasks,
							prefill,
							() => this.render()
						).open();
					},
					onOpenEditModal: (timebox, occurrenceDateIso) => {
						new TimeboxModal(
							this.app,
							this.plugin.vaultService,
							this.plugin.settings,
							workspace.projects,
							workspace.allIdeas,
							workspace.allTasks,
							{ existing: timebox, occurrenceDateIso },
							() => this.render()
						).open();
					},
					onOpenPlayPicker: (occurrence) => {
						new PlayPickerModal(
							this.app,
							this.plugin.vaultService,
							this.plugin.settings,
							workspace.allIdeas,
							workspace.projects,
							workspace.timeboxes,
							occurrence,
							() => this.render()
						).open();
					},
					onStartTimeboxFocus: (occurrence) => {
						this.startTimeboxFocus(occurrence, workspace);
					},
					onOpenIdeaNote: (ideaPath) => {
						void this.plugin.vaultService.openItem(ideaPath);
					},
					onOpenLinkedNote: (notePath, sourcePath) => {
						void this.plugin.vaultService.openLinkedNote(notePath, sourcePath);
					},
					onOpenTaskModal: (task) => {
						this.openTaskEditor(task, workspace);
					},
					onToggleTaskStatus: (task, nextStatus) => {
						void this.plugin.vaultService.setTaskStatus(task, nextStatus);
					},
				},
			});

			const pendingScroll = this.pendingCalendarScroll;
			this.pendingCalendarScroll = null;
			if (this.boardScrollEl && (pendingScroll || !this.hasScrolledCalendarOnce)) {
				this.hasScrolledCalendarOnce = true;
				if (this.calendarSubView === "day" || this.calendarSubView === "week") {
					if (pendingScroll === "top") {
						this.boardScrollEl.scrollTop = 0;
					} else {
						const viewTz = resolveEffectiveTimezone(this.plugin.settings.defaultTimezone);
						const nowParts = getZonedParts(nowUtcMs, viewTz);
						const targetHour =
							pendingScroll === "now"
								? Math.max(0, Math.min(20, nowParts.hour))
								: Math.max(0, Math.min(18, nowParts.hour - 1));
						this.boardScrollEl.scrollTop = targetHour * CALENDAR_HOUR_HEIGHT_PX;
					}
				}
			}
			if (pendingScroll) {
				// Prevent the generic prevScrollTop restore below from overwriting our explicit jump.
				this.boardScrollEl = null;
			}
		} else if (this.activeView === "direction") {
			if (!this.directionLoaded && !this.directionLoading) {
				void this.loadDirectionState();
			}
			const directionTodayIso = todayIsoInTimezone(
				resolveEffectiveTimezone(this.plugin.settings.defaultTimezone)
			);
			this.boardScrollEl = renderDirectionSurface({
				container,
				mode: this.directionMode,
				data: this.directionData ?? createEmptyDirectionData(),
				addKinds: this.directionAddKinds,
				logs: this.directionLogs,
				todayIso: directionTodayIso,
				isLoading: !this.directionLoaded,
				isLogging: this.directionLogging,
				callbacks: {
					onSetMode: (mode) => this.handleDirectionSetMode(mode),
					onAddItem: (cell, kind, text) =>
						this.handleDirectionAddItem(cell, kind, text),
					onUpdateItem: (cell, index, text) =>
						this.handleDirectionUpdateItem(cell, index, text),
					onToggleItem: (cell, index, checked) =>
						this.handleDirectionToggleItem(cell, index, checked),
					onRemoveItem: (cell, index) =>
						this.handleDirectionRemoveItem(cell, index),
					onKindChange: (cell, kind) =>
						this.handleDirectionKindChange(cell, kind),
					onLog: () => this.handleDirectionLog(),
				},
			});
		} else {
			this.renderIdeasSurface(container, workspace, currentGen);
		}

		if (this.boardScrollEl && (this.activeView !== "calendar" || prevScrollTop > 0)) {
			this.boardScrollEl.scrollTop = prevScrollTop;
			this.boardScrollEl.scrollLeft = prevScrollLeft;
		}
		if (wasSearchFocused) {
			const nextInput =
				container.querySelector<HTMLInputElement>(".skyline-search-input");
			if (nextInput) {
				nextInput.focus();
				if (selectionStart !== null && selectionEnd !== null) {
					nextInput.setSelectionRange(selectionStart, selectionEnd);
				}
			}
		}
		this.restoreDirectionFocus();
	}

	private updateFocusCountdown(): void {
		const session = this.plugin.settings.focusSession;
		if (!session || !this.rootContainerEl) return;
		updateFocusCountdown(this.rootContainerEl, session, Date.now());
	}

	private buildWorkspaceForFocus(): SkylineWorkspaceModel {
		const snapshot = this.plugin.vaultService.collectSnapshot();
		return buildWorkspaceModel(snapshot.entries, snapshot.folders, this.plugin.settings, {
			todayIso: todayIsoDate(),
			nowUtcMs: Date.now(),
		});
	}

	private focusTargetTitle(target: FocusRenderTarget): string {
		if (target.focusType === "task") return target.task?.task.title ?? "Task";
		if (target.focusType === "note") return target.idea?.title ?? "Note";
		return target.project?.title ?? "Project";
	}

	private resolveFocusTarget(
		session: SkylineFocusSession,
		workspace: SkylineWorkspaceModel
	): FocusRenderTarget | null {
		const focusType = getFocusTargetType(session);
		const targetId = getFocusTargetId(session);
		if (focusType === "task") {
			const resolved = workspace.allTasks.find(
				(task) => task.task.id === targetId && task.task.status !== "done"
			);
			if (!resolved) return null;
			return {
				focusType: "task",
				task: resolved,
				idea: resolved.idea,
				project: resolved.project,
				workingNotePath:
					resolved.idea?.path ?? (resolved.project?.path || resolved.task.path),
				workingNoteTitle:
					resolved.idea?.title ??
					(resolved.project?.path ? resolved.project.title : resolved.task.title),
			};
		}
		if (focusType === "note") {
			const idea = workspace.allIdeas.find((candidate) => candidate.id === targetId);
			if (!idea) return null;
			const project = idea.projectId
				? workspace.projects.find((candidate) => candidate.id === idea.projectId) ?? null
				: null;
			return {
				focusType: "note",
				idea,
				project,
				relatedTasks: workspace.allTasks.filter(
					(resolved) => resolved.task.ideaId === idea.id
				),
				workingNotePath: idea.path,
				workingNoteTitle: idea.title,
			};
		}
		const project =
			workspace.projects.find((candidate) => candidate.id === targetId) ??
			workspace.projects.find((candidate) => candidate.folderName === targetId) ??
			null;
		if (!project) return null;
		const statusRank = new Map(
			this.plugin.settings.columns.map((column, index) => [column, index])
		);
		const relatedNotes = workspace.allIdeas
			.filter((idea) => idea.projectId === project.id)
			.sort((a, b) => {
				const aRank = statusRank.get(a.status) ?? this.plugin.settings.columns.length;
				const bRank = statusRank.get(b.status) ?? this.plugin.settings.columns.length;
				if (aRank !== bRank) return aRank - bRank;
				return compareIdeas(a, b, this.plugin.settings.noteSortBy);
			});
		const relatedTasks = workspace.allTasks.filter(
			(resolved) => resolved.project?.id === project.id
		);
		return {
			focusType: "project",
			project,
			relatedNotes,
			relatedTasks,
			workingNotePath: project.path || null,
			workingNoteTitle: project.title,
		};
	}

	private focusChecklistSource(
		target: FocusRenderTarget
	): { path: string; id?: string | null } | null {
		if (!target.workingNotePath) return null;
		if (target.focusType === "note" && target.idea) {
			return { path: target.idea.path, id: target.idea.id };
		}
		if (target.focusType === "project" && target.project) {
			return { path: target.project.path, id: target.project.id };
		}
		if (target.focusType === "task" && target.task) {
			return target.task.idea
				? target.task.idea
				: target.task.project?.path
					? { path: target.task.project.path, id: target.task.project.id }
					: { path: target.task.task.path, id: target.task.task.ideaId };
		}
		return { path: target.workingNotePath };
	}

	private openFocusTargetPicker(
		workspace: SkylineWorkspaceModel,
		occurrence?: TimeboxOccurrence
	): void {
		const choices: FocusTargetChoice[] = [];
		const projectById = new Map(workspace.projects.map((project) => [project.id, project]));
		for (const resolved of workspace.allTasks) {
			if (resolved.task.status === "done") continue;
			const subtitle = resolved.idea
				? resolved.project
					? `${resolved.project.title} / ${resolved.idea.title}`
					: resolved.idea.title
				: resolved.project?.title ?? "";
			choices.push({
				type: "task",
				id: resolved.task.id,
				title: resolved.task.title,
				subtitle,
				typeLabel: "Task",
			});
		}
		const sortedIdeas = [...workspace.allIdeas].sort((a, b) =>
			compareIdeas(a, b, this.plugin.settings.noteSortBy)
		);
		for (const idea of sortedIdeas) {
			const project = idea.projectId ? projectById.get(idea.projectId) ?? null : null;
			choices.push({
				type: "note",
				id: idea.id,
				title: idea.title,
				subtitle: project ? project.title : UNASSIGNED_LABEL,
				typeLabel: "Note",
			});
		}
		for (const project of workspace.projects) {
			choices.push({
				type: "project",
				id: project.id,
				title: project.title,
				subtitle: project.outcome,
				typeLabel: "Project",
			});
		}
		new FocusTargetPickerModal(this.app, choices, (choice) => {
			if (choice.type === "task") {
				const resolved = workspace.allTasks.find(
					(candidate) => candidate.task.id === choice.id
				);
				if (resolved) this.requestStartFocus(resolved, workspace, occurrence);
				return;
			}
			if (choice.type === "note") {
				const idea = workspace.allIdeas.find((candidate) => candidate.id === choice.id);
				if (idea) {
					this.requestStartTargetFocus(
						"note",
						idea.id,
						idea.title,
						workspace,
						occurrence
					);
				}
				return;
			}
			const project = workspace.projects.find((candidate) => candidate.id === choice.id);
			if (project) {
				this.requestStartTargetFocus(
					"project",
					project.id,
					project.title,
					workspace,
					occurrence
				);
			}
		}).open();
	}

	private requestStartTargetFocus(
		focusType: Exclude<FocusTargetType, "task">,
		targetId: string,
		title: string,
		workspace: SkylineWorkspaceModel,
		occurrence?: TimeboxOccurrence
	): void {
		const currentSession = this.plugin.settings.focusSession;
		if (
			currentSession &&
			getFocusTargetType(currentSession) === focusType &&
			getFocusTargetId(currentSession) === targetId
		) {
			this.activeView = "focus";
			this.render();
			return;
		}

		const currentTarget = currentSession
			? this.resolveFocusTarget(currentSession, workspace)
			: null;
		const currentTitles = workspace.allTasks
			.filter((resolved) => resolved.task.status === "in-progress")
			.map((resolved) => resolved.task.title);
		if (currentTarget) {
			const currentTitle = this.focusTargetTitle(currentTarget);
			if (!currentTitles.includes(currentTitle)) currentTitles.push(currentTitle);
		}
		const start = () =>
			this.commitStartTargetFocus(focusType, targetId, workspace, occurrence);
		if (currentTitles.length > 0) {
			new SwitchFocusModal(this.app, title, currentTitles, start).open();
			return;
		}
		void start().catch((error) => {
			new Notice(error instanceof Error ? error.message : String(error));
		});
	}

	private async commitStartTargetFocus(
		focusType: Exclude<FocusTargetType, "task">,
		targetId: string,
		workspace: SkylineWorkspaceModel,
		occurrence?: TimeboxOccurrence
	): Promise<void> {
		if (this.focusStartPending) return;
		this.focusStartPending = true;
		const previousSession = this.plugin.settings.focusSession;
		const previousView = this.activeView;
		const previousOverride = this.timeboxOverride;
		const changedStatuses: { task: SkylineTask; status: TaskStatus }[] = [];
		try {
			for (const candidate of workspace.allTasks) {
				if (candidate.task.status === "in-progress") {
					changedStatuses.push({
						task: candidate.task,
						status: candidate.task.status,
					});
					await this.plugin.vaultService.updateTask(candidate.task, { status: "todo" });
				}
			}
			this.plugin.settings.focusSession = createFocusSession(
				targetId,
				Date.now(),
				occurrence,
				focusType
			);
			await this.plugin.saveSettingsWithoutRefresh();
			this.activeView = "focus";
			this.timeboxOverride = "auto";
			this.render();
		} catch (error) {
			const recoveryErrors: string[] = [];
			for (const changed of changedStatuses.reverse()) {
				try {
					await this.plugin.vaultService.updateTask(changed.task, {
						status: changed.status,
					});
				} catch (recoveryError) {
					recoveryErrors.push(
						recoveryError instanceof Error ? recoveryError.message : String(recoveryError)
					);
				}
			}
			this.plugin.settings.focusSession = previousSession;
			this.activeView = previousView;
			this.timeboxOverride = previousOverride;
			try {
				await this.plugin.saveSettingsWithoutRefresh();
			} catch (recoveryError) {
				recoveryErrors.push(
					recoveryError instanceof Error ? recoveryError.message : String(recoveryError)
				);
			}
			this.render();
			if (recoveryErrors.length > 0) {
				const original = error instanceof Error ? error.message : String(error);
				throw new Error(`${original} Recovery also failed: ${recoveryErrors.join("; ")}`);
			}
			throw error;
		} finally {
			this.focusStartPending = false;
		}
	}

	private startTimeboxFocus(
		occurrence: TimeboxOccurrence,
		workspace: SkylineWorkspaceModel
	): void {
		const { timebox } = occurrence;
		const selectedTask = resolveTimeboxTask(timebox, workspace.allTasks);
		if (timebox.taskId && !selectedTask) {
			new Notice("The selected task is missing, completed, or linked to a different note.");
			return;
		}
		if (selectedTask) {
			this.requestStartFocus(selectedTask, workspace, occurrence);
			return;
		}

		const candidates = workspace.allTasks.filter(
			(resolved) =>
				resolved.task.status !== "done" && resolved.task.ideaId === timebox.ideaId
		);
		if (candidates.length === 0) {
			const idea = workspace.allIdeas.find((candidate) => candidate.id === timebox.ideaId);
			if (idea) {
				this.requestStartTargetFocus(
					"note",
					idea.id,
					idea.title,
					workspace,
					occurrence
				);
				return;
			}
			new Notice("Add an active task linked to this note before starting Focus.");
			return;
		}
		if (candidates.length === 1) {
			this.requestStartFocus(candidates[0]!, workspace, occurrence);
			return;
		}
		new FocusTaskPickerModal(this.app, candidates, (resolved) => {
			this.requestStartFocus(resolved, workspace, occurrence);
		}).open();
	}

	private requestStartFocus(
		resolved: ResolvedTask,
		workspace: SkylineWorkspaceModel,
		occurrence?: TimeboxOccurrence
	): void {
		if (resolved.task.status === "done") return;
		const currentSession = this.plugin.settings.focusSession;
		const sameTaskFocus = Boolean(
			currentSession &&
				getFocusTargetType(currentSession) === "task" &&
				getFocusTargetId(currentSession) === resolved.task.id
		);
		if (sameTaskFocus) {
			this.activeView = "focus";
			this.render();
			return;
		}

		const otherInProgress = workspace.allTasks.filter(
			(candidate) =>
				candidate.task.status === "in-progress" && candidate.task.id !== resolved.task.id
		);
		const currentTarget = currentSession
			? this.resolveFocusTarget(currentSession, workspace)
			: null;
		const currentTitle = currentTarget ? this.focusTargetTitle(currentTarget) : undefined;
		const currentTitles = otherInProgress.map((candidate) => candidate.task.title);
		if (currentTitle && !currentTitles.includes(currentTitle)) {
			currentTitles.push(currentTitle);
		}

		const start = () => this.commitStartFocus(resolved, workspace, occurrence);
		if (otherInProgress.length > 0 || (currentSession && !sameTaskFocus)) {
			new SwitchFocusModal(this.app, resolved.task.title, currentTitles, start).open();
			return;
		}
		void start().catch((error) => {
			new Notice(error instanceof Error ? error.message : String(error));
		});
	}

	private async commitStartFocus(
		resolved: ResolvedTask,
		workspace: SkylineWorkspaceModel,
		occurrence?: TimeboxOccurrence
	): Promise<void> {
		if (this.focusStartPending) return;
		this.focusStartPending = true;
		const previousSession = this.plugin.settings.focusSession;
		const previousView = this.activeView;
		const previousOverride = this.timeboxOverride;
		const changedStatuses: { task: SkylineTask; status: TaskStatus }[] = [];
		try {
			const stableTaskId = await this.plugin.vaultService.ensureTaskId(resolved.task.id);
			resolved.task.id = stableTaskId;
			for (const candidate of workspace.allTasks) {
				if (candidate.task.status === "in-progress" && candidate.task.id !== stableTaskId) {
					changedStatuses.push({ task: candidate.task, status: candidate.task.status });
					await this.plugin.vaultService.updateTask(candidate.task, { status: "todo" });
				}
			}
			if (resolved.task.status !== "in-progress") {
				changedStatuses.push({ task: resolved.task, status: resolved.task.status });
				await this.plugin.vaultService.updateTask(resolved.task, { status: "in-progress" });
			}
			this.plugin.settings.focusSession = createFocusSession(
				stableTaskId,
				Date.now(),
				occurrence
			);
			await this.plugin.saveSettingsWithoutRefresh();
			this.activeView = "focus";
			this.timeboxOverride = "auto";
			this.render();
		} catch (error) {
			const recoveryErrors: string[] = [];
			for (const changed of changedStatuses.reverse()) {
				try {
					await this.plugin.vaultService.updateTask(changed.task, { status: changed.status });
				} catch (recoveryError) {
					recoveryErrors.push(
						recoveryError instanceof Error ? recoveryError.message : String(recoveryError)
					);
				}
			}
			this.plugin.settings.focusSession = previousSession;
			this.activeView = previousView;
			this.timeboxOverride = previousOverride;
			try {
				await this.plugin.saveSettingsWithoutRefresh();
			} catch (recoveryError) {
				recoveryErrors.push(
					recoveryError instanceof Error ? recoveryError.message : String(recoveryError)
				);
			}
			this.render();
			if (recoveryErrors.length > 0) {
				const original = error instanceof Error ? error.message : String(error);
				throw new Error(`${original} Recovery also failed: ${recoveryErrors.join("; ")}`);
			}
			throw error;
		} finally {
			this.focusStartPending = false;
		}
	}

	private showBoardFromFocus(): void {
		this.activeView = "priorities";
		this.render();
	}

	private async leaveFocusSession(
		moveCurrentToTodo: boolean,
		focusedTask?: ResolvedTask,
		nextView: ActiveViewMode = "priorities"
	): Promise<void> {
		const previousSession = this.plugin.settings.focusSession;
		const previousView = this.activeView;
		let changedTask = false;
		try {
			if (moveCurrentToTodo && focusedTask && focusedTask.task.status === "in-progress") {
				await this.plugin.vaultService.updateTask(focusedTask.task, { status: "todo" });
				changedTask = true;
			}
			this.plugin.settings.focusSession = null;
			this.activeView = nextView;
			await this.plugin.saveSettings();
		} catch (error) {
			const messages = [error instanceof Error ? error.message : String(error)];
			if (changedTask && focusedTask) {
				try {
					await this.plugin.vaultService.updateTask(focusedTask.task, {
						status: "in-progress",
					});
				} catch (recoveryError) {
					messages.push(recoveryError instanceof Error ? recoveryError.message : String(recoveryError));
				}
			}
			this.plugin.settings.focusSession = previousSession;
			this.activeView = previousView;
			try {
				await this.plugin.saveSettingsWithoutRefresh();
			} catch (recoveryError) {
				messages.push(recoveryError instanceof Error ? recoveryError.message : String(recoveryError));
			}
			new Notice(messages.join(" Recovery also failed: "));
			this.render();
		}
	}

	private async completeFocusedTask(resolved: ResolvedTask): Promise<void> {
		const previousSession = this.plugin.settings.focusSession;
		const previousStatus = resolved.task.status;
		let changedTask = false;
		try {
			await this.plugin.vaultService.updateTask(resolved.task, { status: "done" });
			changedTask = true;
			this.plugin.settings.focusSession = null;
			this.activeView = "priorities";
			await this.plugin.saveSettings();
		} catch (error) {
			const messages = [error instanceof Error ? error.message : String(error)];
			if (changedTask) {
				try {
					await this.plugin.vaultService.updateTask(resolved.task, { status: previousStatus });
				} catch (recoveryError) {
					messages.push(recoveryError instanceof Error ? recoveryError.message : String(recoveryError));
				}
			}
			this.plugin.settings.focusSession = previousSession;
			try {
				await this.plugin.saveSettingsWithoutRefresh();
			} catch (recoveryError) {
				messages.push(recoveryError instanceof Error ? recoveryError.message : String(recoveryError));
			}
			new Notice(messages.join(" Recovery also failed: "));
			this.render();
		}
	}

	private async toggleFocusedSessionPause(): Promise<void> {
		const session = this.plugin.settings.focusSession;
		if (!session) return;
		this.plugin.settings.focusSession = toggleFocusPause(session, Date.now());
		try {
			await this.plugin.saveSettingsWithoutRefresh();
		} catch (error) {
			this.plugin.settings.focusSession = session;
			new Notice(error instanceof Error ? error.message : String(error));
		}
		this.render();
	}

	private async extendFocusedSession(): Promise<void> {
		const session = this.plugin.settings.focusSession;
		if (!session) return;
		this.plugin.settings.focusSession = extendFocusSession(session, Date.now());
		try {
			await this.plugin.saveSettingsWithoutRefresh();
		} catch (error) {
			this.plugin.settings.focusSession = session;
			new Notice(error instanceof Error ? error.message : String(error));
		}
		this.render();
	}

	private renderFirstRunSetup(container: HTMLElement): void {
		const wrap = container.createDiv({ cls: "skyline-onboarding" });
		const card = wrap.createDiv({ cls: "skyline-onboarding-card" });

		const iconBox = card.createDiv({ cls: "skyline-onboarding-icon" });
		setIcon(iconBox, SKYLINE_ICON_ID);

		card.createEl("h2", { text: "Welcome to Skyline", cls: "skyline-onboarding-title" });
		card.createEl("p", {
			text: "Focus on current tasks alongside pinned notes in Priorities, and manage every project and work-order row in the Projects matrix. Everything is stored as plain Markdown notes.",
			cls: "skyline-onboarding-desc",
		});

		const form = card.createDiv({ cls: "skyline-onboarding-form" });
		form.createEl("label", {
			text: "Root folder for Skyline",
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

		form.createDiv({
			text: "Project folders and your Tasks folder live neatly inside this folder.",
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

	/* =========================================================================
	   Direction View
	   ========================================================================= */

	private beginDirectionReload(): void {
		this.directionStateGeneration++;
		this.directionLoaded = false;
		this.directionData = null;
		this.directionLogs = [];
		this.directionLoading = false;
		void this.loadDirectionState();
	}

	private async loadDirectionState(): Promise<void> {
		if (this.directionLoading) return;
		this.directionLoading = true;
		const generation = this.directionStateGeneration;
		try {
			// Let any queued edits land on disk before reading the live Direction back.
			await this.directionSaveQueue.catch(() => undefined);
			const [data, logs] = await Promise.all([
				this.plugin.vaultService.loadDirectionData(),
				this.plugin.vaultService.listDirectionLogs(),
			]);
			if (generation !== this.directionStateGeneration) return;
			this.directionData = data;
			this.directionLogs = logs;
			this.directionLoaded = true;
		} catch (error) {
			if (generation !== this.directionStateGeneration) return;
			new Notice(
				`Could not load Direction: ${error instanceof Error ? error.message : String(error)}`
			);
			this.directionData = createEmptyDirectionData();
			this.directionLogs = [];
			this.directionLoaded = true;
		} finally {
			if (generation === this.directionStateGeneration) {
				this.directionLoading = false;
				if (this.activeView === "direction" && this.rootContainerEl) {
					this.render();
				}
			}
		}
	}

	private queueDirectionSave(data: DirectionData): void {
		const snapshot = cloneDirectionData(data);
		this.directionSaveQueue = this.directionSaveQueue
			.catch(() => undefined)
			.then(() => this.plugin.vaultService.saveDirectionData(snapshot))
			.catch((error) => {
				new Notice(
					`Could not save Direction: ${error instanceof Error ? error.message : String(error)}`
				);
			});
	}

	private handleDirectionSetMode(mode: DirectionSurfaceMode): void {
		if (this.directionMode === mode) return;
		this.directionMode = mode;
		this.render();
	}

	private handleDirectionKindChange(cell: DirectionCellKey, kind: DirectionItemKind): void {
		this.directionAddKinds[cell] = kind;
	}

	private handleDirectionAddItem(
		cell: DirectionCellKey,
		kind: DirectionItemKind,
		text: string
	): void {
		if (!this.directionData || this.directionLogging) return;
		const next = addDirectionItem(this.directionData, cell, kind, text);
		if (next === this.directionData) return;
		this.directionData = next;
		this.directionAddKinds[cell] = kind;
		this.directionFocusKey = `add-${cell}`;
		this.queueDirectionSave(next);
		this.render();
	}

	private handleDirectionUpdateItem(
		cell: DirectionCellKey,
		index: number,
		text: string
	): void {
		if (!this.directionData || this.directionLogging) return;
		const next = updateDirectionItemText(this.directionData, cell, index, text);
		if (next === this.directionData) return;
		this.directionData = next;
		this.queueDirectionSave(next);
		this.render();
	}

	private handleDirectionToggleItem(
		cell: DirectionCellKey,
		index: number,
		checked: boolean
	): void {
		if (!this.directionData || this.directionLogging) return;
		const next = toggleDirectionItem(this.directionData, cell, index, checked);
		if (next === this.directionData) return;
		this.directionData = next;
		this.directionFocusKey = `toggle-${cell}-${index}`;
		this.queueDirectionSave(next);
		this.render();
	}

	private handleDirectionRemoveItem(cell: DirectionCellKey, index: number): void {
		if (!this.directionData || this.directionLogging) return;
		const next = removeDirectionItem(this.directionData, cell, index);
		if (next === this.directionData) return;
		this.directionData = next;
		this.directionFocusKey = `add-${cell}`;
		this.queueDirectionSave(next);
		this.render();
	}

	private handleDirectionLog(): void {
		if (this.directionLogging || !this.directionLoaded) return;
		const generation = this.directionStateGeneration;
		void (async () => {
			this.directionLogging = true;
			this.render();
			try {
				await this.directionSaveQueue.catch(() => undefined);
				const todayIso = todayIsoInTimezone(
					resolveEffectiveTimezone(this.plugin.settings.defaultTimezone)
				);
				const result = await this.plugin.vaultService.logDirection(todayIso);
				const logs = await this.plugin.vaultService.listDirectionLogs();
				if (generation === this.directionStateGeneration) {
					this.directionData = result.liveData;
					this.directionLogs = logs;
				}
				const dateLabel = formatDirectionDate(todayIso);
				let message = result.hadExistingLog
					? `Updated today's log for ${dateLabel}.`
					: `Logged ${dateLabel}.`;
				if (result.movedCount > 0) {
					const noun = result.movedCount === 1 ? "habit" : "habits";
					message = `${
						result.hadExistingLog
							? `Updated today's log for ${dateLabel}`
							: `Logged ${dateLabel}`
					} and moved ${result.movedCount} checked ${noun}.`;
				}
				new Notice(message);
			} catch (error) {
				new Notice(
					`Could not log Direction: ${error instanceof Error ? error.message : String(error)}`
				);
				if (generation === this.directionStateGeneration) {
					try {
						const [data, logs] = await Promise.all([
							this.plugin.vaultService.loadDirectionData(),
							this.plugin.vaultService.listDirectionLogs(),
						]);
						if (generation === this.directionStateGeneration) {
							this.directionData = data;
							this.directionLogs = logs;
						}
					} catch {
						// Keep the previous in-memory state if recovery reads also fail.
					}
				}
			} finally {
				this.directionLogging = false;
				if (generation !== this.directionStateGeneration) {
					if (this.activeView === "direction") {
						this.beginDirectionReload();
						this.render();
					}
				} else {
					this.render();
				}
			}
		})();
	}

	private restoreDirectionFocus(): void {
		if (this.activeView !== "direction" || !this.directionFocusKey || !this.rootContainerEl) {
			return;
		}
		const focusKey = this.directionFocusKey;
		this.directionFocusKey = null;
		const escaped = focusKey.replace(/["\\]/g, "\\$&");
		const target = this.rootContainerEl.querySelector<HTMLElement>(
			`[data-focus-key="${escaped}"]`
		);
		if (!target) return;
		target.focus();
		if (target.tagName === "INPUT" && target.getAttribute("type") === "text") {
			const input = target as HTMLInputElement;
			input.setSelectionRange(input.value.length, input.value.length);
		}
	}

	private renderToolbar(
		container: HTMLElement,
		workspace: SkylineWorkspaceModel
	): void {
		const toolbar = container.createDiv({ cls: "skyline-toolbar" });
		const left = toolbar.createDiv({ cls: "skyline-toolbar-left" });

		const model = workspace.ideasBoard;
		const focusedProjectId =
			this.focusedRowKey !== null
				? model.rows.find((r) => r.key === this.focusedRowKey)?.projectId
				: undefined;

		const isMobileFocusedProject =
			Platform.isMobile &&
			this.activeView === "ideas" &&
			this.mobileSurface === "projects" &&
			this.focusedRowKey !== null;

		// "+ New" sits on the left on every platform, matching desktop
		this.renderNewMenuButton(left, workspace, focusedProjectId);

		// Mobile only: breadcrumb or surface switcher on its own sub-row
		const sub = Platform.isMobile
			? toolbar.createDiv({ cls: "skyline-toolbar-sub" })
			: null;

		if (sub && isMobileFocusedProject) {
			sub.addClass("is-mobile-breadcrumb");
			const focusedRow = model.rows.find((r) => r.key === this.focusedRowKey);
			const backBtn = sub.createEl("button", {
				cls: "skyline-btn-ghost skyline-back-btn",
				attr: { "aria-label": "Back to all projects" },
			});
			const backIcon = backBtn.createSpan({ cls: "skyline-btn-icon" });
			setIcon(backIcon, "arrow-left");
			backBtn.createSpan({ text: "Projects" });
			backBtn.addEventListener("click", () => {
				this.focusedRowKey = null;
				this.render();
			});

			sub.createSpan({ text: "/", cls: "skyline-breadcrumb-sep" });
			sub.createSpan({
				text: focusedRow?.name ?? "",
				cls: "skyline-toolbar-title",
			});
			if (focusedRow?.project) {
				const openHubBtn = sub.createEl("button", {
					cls: "clickable-icon skyline-row-action-btn",
					attr: {
						"aria-label": `Open ${focusedRow.name} project note`,
						title: "Open project note",
					},
				});
				setIcon(openHubBtn, "file-text");
				openHubBtn.addEventListener("click", (e) => {
					e.stopPropagation();
					void this.openProjectHubNote(focusedRow.project!, e.ctrlKey || e.metaKey);
				});
			}
		}

		const focusedIdeasRow =
			this.activeView === "ideas" && this.focusedRowKey !== null
				? model.rows.find((r) => r.key === this.focusedRowKey) ?? null
				: null;
		const activeCountVal =
			this.activeView === "focus" || this.activeView === "priorities"
				? workspace.priorities.totalActiveTasks
				: this.activeView === "calendar"
					? workspace.timeboxes.length
					: this.activeView === "direction"
						? this.directionLogs.length
						: focusedIdeasRow
							? focusedIdeasRow.totalItems
							: model.totalItems;
		const activeCountTitle =
			this.activeView === "focus" || this.activeView === "priorities"
				? `${activeCountVal} active tasks`
				: this.activeView === "calendar"
					? `${activeCountVal} time-boxes`
					: this.activeView === "direction"
						? `${activeCountVal} logs`
						: `${activeCountVal} notes`;
		const activeCountBadge = {
			text: activeCountVal > 999 ? "999+" : String(activeCountVal),
			title: activeCountTitle,
		};

		// Centre view switcher: Material 3 navigation bar on PC, dropdown on mobile (and narrow viewports)
		const centre = toolbar.createDiv({ cls: "skyline-toolbar-centre" });
		this.renderViewSwitcher(centre, activeCountBadge);

		// Right spacer keeps the view switcher truly centred
		toolbar.createDiv({ cls: "skyline-toolbar-right" });

		if (sub) {
			toolbar.appendChild(sub);
			if (sub.childElementCount === 0) sub.remove();
		}
	}

	private renderNoteActionButtons(
		parent: HTMLElement,
		popoverHost: HTMLElement,
		filterKey: string,
		options: { column?: string; includeFilter?: boolean; includeSort?: boolean } = {}
	): void {
		const col = options.column;
		const includeFilter = options.includeFilter ?? true;
		const includeSort = options.includeSort ?? true;
		const isFilterOpen = includeFilter && this.activeColumnSearchCol === filterKey;
		const currentFilter = col ? this.columnSearchQueries.get(col) ?? "" : this.searchQuery;
		const hasFilter = currentFilter.trim().length > 0;
		if (includeFilter) {
			const filterBtn = parent.createEl("button", {
				cls: `clickable-icon skyline-col-action-btn ${hasFilter || isFilterOpen ? "is-active" : ""}`,
				attr: {
					type: "button",
					"aria-label": hasFilter
						? `Filter ${col ?? "notes"} (active: ${currentFilter})`
						: `Filter ${col ?? "notes"}`,
					title: hasFilter ? `Filter: "${currentFilter}"` : `Filter ${col ?? "notes"}`,
				},
			});
			setIcon(filterBtn, "search");
			filterBtn.addEventListener("click", (evt) => {
				evt.stopPropagation();
				this.activeColumnSearchCol = isFilterOpen ? null : filterKey;
				this.render();
				if (!isFilterOpen && this.rootContainerEl) {
					const input = this.rootContainerEl.querySelector<HTMLInputElement>(
						".skyline-col-search-input"
					);
					input?.focus();
				}
			});
		}

		if (includeSort) {
			const activeSort = col
				? this.columnSortBy.get(col) ?? this.plugin.settings.noteSortBy
				: this.plugin.settings.noteSortBy;
			const hasCustomSort = Boolean(col && this.columnSortBy.has(col) && activeSort !== this.plugin.settings.noteSortBy);
			const currentSortLabel =
				NOTE_SORT_OPTIONS.find((opt) => opt.value === activeSort)?.label ?? activeSort;
			const sortBtn = parent.createEl("button", {
				cls: `clickable-icon skyline-col-action-btn ${hasCustomSort ? "is-active" : ""}`,
				attr: {
					type: "button",
					"aria-label": `Sort ${col ?? "notes"} (current: ${currentSortLabel})`,
					title: `Sort ${col ?? "notes"}: ${currentSortLabel}`,
				},
			});
			setIcon(sortBtn, "arrow-up-down");
			sortBtn.addEventListener("click", (evt) => {
				evt.stopPropagation();
				const menu = new Menu();
				for (const opt of NOTE_SORT_OPTIONS) {
					menu.addItem((item) => {
						item
							.setTitle(opt.label)
							.setChecked(activeSort === opt.value)
							.onClick(() => {
								if (col) {
									if (opt.value === this.plugin.settings.noteSortBy) {
										this.columnSortBy.delete(col);
									} else {
										this.columnSortBy.set(col, opt.value);
									}
									this.render();
								} else {
									void (async () => {
										this.plugin.settings.noteSortBy = opt.value;
										await this.plugin.saveSettingsWithoutRefresh();
										this.render();
									})();
								}
							});
					});
				}
				menu.showAtMouseEvent(evt);
			});
		}

		const showContent = col
			? this.columnShowContent.get(col) ?? this.plugin.settings.showNoteContent
			: this.plugin.settings.showNoteContent;
		const contentBtn = parent.createEl("button", {
			cls: `clickable-icon skyline-col-action-btn ${showContent ? "is-active" : ""}`,
			attr: {
				type: "button",
				"aria-pressed": showContent ? "true" : "false",
				"aria-label": showContent
					? `Hide ${col ?? "note"} content preview`
					: `Show ${col ?? "note"} content preview`,
				title: showContent
					? `${col ?? "Content"} preview: On`
					: `${col ?? "Content"} preview: Off`,
			},
		});
		setIcon(contentBtn, showContent ? "book-open" : "file-text");
		contentBtn.addEventListener("click", (evt) => {
			evt.stopPropagation();
			if (col) {
				this.columnShowContent.set(col, !showContent);
				this.render();
			} else {
				void (async () => {
					this.plugin.settings.showNoteContent = !this.plugin.settings.showNoteContent;
					await this.plugin.saveSettingsWithoutRefresh();
					this.render();
				})();
			}
		});

		if (isFilterOpen) {
			const searchBar = popoverHost.createDiv({ cls: "skyline-col-search-popover" });
			const input = searchBar.createEl("input", {
				type: "text",
				placeholder: col ? `Filter ${col}...` : "Filter notes...",
				value: currentFilter,
				cls: "skyline-search-input skyline-col-search-input",
			});
			input.addEventListener("click", (evt) => evt.stopPropagation());
			input.addEventListener("input", () => {
				if (col) {
					if (input.value) this.columnSearchQueries.set(col, input.value);
					else this.columnSearchQueries.delete(col);
				} else {
					this.searchQuery = input.value;
				}
				this.render();
			});
			input.addEventListener("keydown", (evt) => {
				if (evt.key === "Escape") {
					evt.preventDefault();
					this.activeColumnSearchCol = null;
					this.render();
				}
			});
			const closeBtn = searchBar.createEl("button", {
				cls: "clickable-icon skyline-col-action-btn",
				attr: {
					type: "button",
					"aria-label": hasFilter ? "Clear filter" : "Close filter",
					title: hasFilter ? "Clear filter" : "Close",
				},
			});
			setIcon(closeBtn, "x");
			closeBtn.addEventListener("click", (evt) => {
				evt.stopPropagation();
				if (currentFilter.length > 0) {
					if (col) this.columnSearchQueries.delete(col);
					else this.searchQuery = "";
				} else {
					this.activeColumnSearchCol = null;
				}
				this.render();
			});
		}
	}

	private renderPrioritiesTimeframeSwitch(parent: HTMLElement): void {
		const seg = parent.createDiv({
			cls: "skyline-segmented skyline-prio-timeframe-switch",
			attr: { role: "tablist", "aria-label": "Priorities timeframe" },
		});
		const timeframes: ReadonlyArray<{ value: PrioritiesTimeframe; label: string }> = [
			{ value: "day", label: "Day" },
			{ value: "week", label: "Week" },
			{ value: "month", label: "Month" },
		];
		for (const tf of timeframes) {
			const isActive = this.plugin.settings.prioritiesTimeframe === tf.value;
			const btn = seg.createEl("button", {
				text: tf.label,
				cls: `skyline-segment-btn ${isActive ? "is-active" : ""}`,
				attr: {
					type: "button",
					role: "tab",
					"aria-selected": String(isActive),
				},
			});
			btn.addEventListener("click", () => {
				if (this.plugin.settings.prioritiesTimeframe === tf.value) return;
				void (async () => {
					this.plugin.settings.prioritiesTimeframe = tf.value;
					await this.plugin.saveSettingsWithoutRefresh();
					this.render();
				})();
			});
		}
	}

	private renderViewSwitcher(
		centre: HTMLElement,
		activeCountBadge: { text: string; title: string }
	): void {
		const viewOptions: ReadonlyArray<{
			value: ActiveViewMode;
			label: string;
			icon: string;
		}> = [
			{ value: "focus", label: "Focus", icon: "target" },
			{ value: "priorities", label: "Priorities", icon: "list-checks" },
			{ value: "ideas", label: "Projects", icon: "folder" },
			{ value: "calendar", label: "Calendar", icon: "calendar" },
			{ value: "direction", label: "Direction", icon: "compass" },
		];

		if (!Platform.isMobile) {
			const navBar = centre.createEl("nav", {
				cls: "skyline-m3-nav-bar",
				attr: { role: "tablist", "aria-label": "Views" },
			});
			const buttons: HTMLButtonElement[] = [];

			for (const opt of viewOptions) {
				const isActive = opt.value === this.activeView;
				const navBtn = navBar.createEl("button", {
					cls: `skyline-m3-nav-item ${isActive ? "is-active" : ""}`,
					attr: {
						type: "button",
						role: "tab",
						"aria-selected": String(isActive),
						tabindex: isActive ? "0" : "-1",
					},
				});
				const iconSpan = navBtn.createSpan({ cls: "skyline-m3-nav-icon" });
				setIcon(iconSpan, opt.icon);
				navBtn.createSpan({ text: opt.label, cls: "skyline-m3-nav-label" });
				if (isActive) {
					navBtn.createSpan({
						text: activeCountBadge.text,
						cls: "skyline-count-pill skyline-m3-nav-count",
						attr: { title: activeCountBadge.title },
					});
				}
				navBtn.addEventListener("click", () => {
					if (opt.value !== this.activeView) {
						this.setActiveView(opt.value);
					}
				});
				buttons.push(navBtn);
			}

			navBar.addEventListener("keydown", (evt: KeyboardEvent) => {
				const currentIdx = buttons.findIndex((b) => b === activeDocument.activeElement);
				if (currentIdx < 0) return;
				let nextIdx = -1;
				if (evt.key === "ArrowRight") {
					nextIdx = (currentIdx + 1) % buttons.length;
				} else if (evt.key === "ArrowLeft") {
					nextIdx = (currentIdx - 1 + buttons.length) % buttons.length;
				} else if (evt.key === "Home") {
					nextIdx = 0;
				} else if (evt.key === "End") {
					nextIdx = buttons.length - 1;
				}
				if (nextIdx >= 0) {
					evt.preventDefault();
					const target = buttons[nextIdx];
					const opt = viewOptions[nextIdx];
					if (target && opt) {
						target.focus();
						this.setActiveView(opt.value);
					}
				}
			});
		}

		this.renderViewDropdown(centre, viewOptions, !Platform.isMobile, activeCountBadge);
	}

	private renderViewDropdown(
		centre: HTMLElement,
		viewOptions: ReadonlyArray<{ value: ActiveViewMode; label: string; icon: string }>,
		responsiveOnly: boolean,
		activeCountBadge: { text: string; title: string }
	): void {
		const activeOpt = viewOptions.find((opt) => opt.value === this.activeView) ?? viewOptions[0]!;
		const menuWrap = centre.createDiv({
			cls: responsiveOnly
				? "skyline-m3-select-wrap skyline-m3-select-responsive"
				: "skyline-m3-select-wrap",
		});
		const triggerBtn = menuWrap.createEl("button", {
			cls: "skyline-m3-select-trigger",
			attr: {
				type: "button",
				"aria-haspopup": "listbox",
				"aria-expanded": "false",
				"aria-label": `Switch view (current: ${activeOpt.label})`,
			},
		});
		const triggerIcon = triggerBtn.createSpan({ cls: "skyline-m3-select-icon" });
		setIcon(triggerIcon, activeOpt.icon);
		triggerBtn.createSpan({ text: activeOpt.label, cls: "skyline-m3-select-label" });
		triggerBtn.createSpan({
			text: activeCountBadge.text,
			cls: "skyline-count-pill skyline-m3-nav-count",
			attr: { title: activeCountBadge.title },
		});
		const triggerChev = triggerBtn.createSpan({ cls: "skyline-m3-select-chevron" });
		setIcon(triggerChev, "chevron-down");

		const popover = menuWrap.createDiv({
			cls: "skyline-m3-menu skyline-is-hidden",
			attr: { role: "listbox", "aria-label": "Views" },
		});

		const closeMenu = (): void => {
			popover.addClass("skyline-is-hidden");
			menuWrap.removeClass("is-open");
			triggerBtn.setAttribute("aria-expanded", "false");
			activeDocument.removeEventListener("pointerdown", onOutsideClick, true);
			activeDocument.removeEventListener("keydown", onKeydown, true);
		};

		const onOutsideClick = (evt: Event): void => {
			if (!menuWrap.isConnected || !menuWrap.contains(evt.target as Node | null)) {
				closeMenu();
			}
		};

		const onKeydown = (evt: KeyboardEvent): void => {
			if (evt.key === "Escape") {
				evt.preventDefault();
				closeMenu();
				triggerBtn.focus();
			}
		};

		for (const opt of viewOptions) {
			if (opt.value === this.activeView) continue;
			const itemBtn = popover.createEl("button", {
				cls: "skyline-m3-menu-item",
				attr: {
					type: "button",
					role: "option",
					"aria-selected": "false",
				},
			});
			const itemIcon = itemBtn.createSpan({ cls: "skyline-m3-menu-item-icon" });
			setIcon(itemIcon, opt.icon);
			itemBtn.createSpan({ text: opt.label, cls: "skyline-m3-menu-item-label" });
			itemBtn.addEventListener("click", (evt) => {
				evt.stopPropagation();
				closeMenu();
				this.setActiveView(opt.value);
			});
		}

		triggerBtn.addEventListener("click", (evt) => {
			evt.stopPropagation();
			const isOpen = menuWrap.hasClass("is-open");
			if (isOpen) {
				closeMenu();
			} else {
				popover.removeClass("skyline-is-hidden");
				menuWrap.addClass("is-open");
				triggerBtn.setAttribute("aria-expanded", "true");
				activeDocument.addEventListener("pointerdown", onOutsideClick, true);
				activeDocument.addEventListener("keydown", onKeydown, true);
			}
		});
	}

	private renderNewMenuButton(
		parent: HTMLElement,
		workspace: SkylineWorkspaceModel,
		focusedProjectId: string | null | undefined
	): void {
		const newMenuBtn = parent.createEl("button", {
			cls: "mod-cta skyline-btn-primary skyline-new-menu-btn",
			attr: {
				type: "button",
				"aria-label": "Create new item",
				"aria-haspopup": "menu",
			},
		});
		const plusIcon = newMenuBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(plusIcon, "plus");
		newMenuBtn.createSpan({ text: "New" });
		const chevronIcon = newMenuBtn.createSpan({
			cls: "skyline-btn-icon skyline-new-menu-chevron",
		});
		setIcon(chevronIcon, "chevron-down");
		newMenuBtn.addEventListener("click", (evt) => {
			evt.stopPropagation();
			this.openNewItemMenu(newMenuBtn, workspace, focusedProjectId);
		});
	}

	private createThemedMenu(): Menu {
		const menu = new Menu();
		const menuEl = (menu as unknown as { dom?: HTMLElement }).dom;
		if (menuEl) {
			menuEl.addClass("skyline-context-menu");
			applySkylineTheme(menuEl, this.plugin.settings);
		}
		return menu;
	}

	private getMenuDom(menu: Menu): HTMLElement | null {
		return (menu as unknown as { dom?: HTMLElement }).dom ?? null;
	}

	private closeActiveSubmenu(): void {
		if (this.activeSubmenu) {
			this.activeSubmenu.hide();
			this.activeSubmenu = null;
		}
		this.activeSubmenuTrigger = null;
	}

	private findMenuItemElement(menu: Menu, title: string): HTMLElement | null {
		const menuEl = this.getMenuDom(menu);
		if (!menuEl) return null;
		const prefix = title.replace(/\.\.\.$/, "");
		const items = Array.from(menuEl.querySelectorAll<HTMLElement>(".menu-item"));
		const titleOf = (itemEl: HTMLElement): string => {
			const titleEl = itemEl.querySelector<HTMLElement>(".menu-item-title");
			return (titleEl?.textContent ?? itemEl.textContent ?? "").trim();
		};
		return (
			items.find((itemEl) => titleOf(itemEl) === title) ??
			items.find((itemEl) => titleOf(itemEl).startsWith(prefix)) ??
			null
		);
	}

	private showSubmenuForTrigger(triggerEl: HTMLElement, build: (submenu: Menu) => void): void {
		const rect = triggerEl.getBoundingClientRect();
		this.closeActiveSubmenu();
		const submenu = this.createThemedMenu();
		build(submenu);
		const doc = triggerEl.ownerDocument;
		const view = doc.defaultView;
		const widthEstimate = 220;
		const viewportWidth = view?.innerWidth ?? window.innerWidth;
		const x =
			rect.right + widthEstimate > viewportWidth
				? Math.max(8, rect.left - widthEstimate)
				: rect.right;
		submenu.showAtPosition({ x, y: Math.max(8, rect.top - 4) }, doc);
		this.activeSubmenu = submenu;
		this.activeSubmenuTrigger = triggerEl;
	}

	private openSubmenuMenu(
		event: MouseEvent | KeyboardEvent,
		build: (submenu: Menu) => void
	): void {
		const target = event.target as HTMLElement | null;
		const itemEl =
			target?.closest<HTMLElement>(".menu-item") ??
			(event.currentTarget as HTMLElement | null)?.closest<HTMLElement>(".menu-item") ??
			null;
		if (itemEl) {
			this.showSubmenuForTrigger(itemEl, build);
			return;
		}
		const submenu = this.createThemedMenu();
		build(submenu);
		submenu.showAtMouseEvent(event as MouseEvent);
	}

	private bindSubmenuHover(
		menu: Menu,
		title: string,
		build: (submenu: Menu) => void
	): void {
		const tryBind = (attempts = 0): void => {
			const menuEl = this.getMenuDom(menu);
			if (!menuEl) {
				if (attempts < 20) {
					window.setTimeout(() => tryBind(attempts + 1), 10);
				}
				return;
			}
			if (!this.boundSubmenuMenus.has(menuEl)) {
				this.boundSubmenuMenus.add(menuEl);
				menuEl.addEventListener("mouseover", (event) => {
					const target = event.target as HTMLElement | null;
					const itemEl = target?.closest<HTMLElement>(".menu-item") ?? null;
					if (!itemEl || !menuEl.contains(itemEl)) return;
					if (this.activeSubmenuTrigger && this.activeSubmenuTrigger !== itemEl) {
						this.closeActiveSubmenu();
					}
				});
			}
			const itemEl = this.findMenuItemElement(menu, title);
			if (!itemEl) return;
			itemEl.addEventListener("mouseenter", () => {
				if (itemEl.classList.contains("is-disabled")) return;
				if (this.activeSubmenuTrigger === itemEl && this.activeSubmenu) return;
				this.showSubmenuForTrigger(itemEl, build);
			});
		};
		window.setTimeout(() => tryBind(), 0);
	}

	private addSubmenuMenuItem(
		menu: Menu,
		title: string,
		iconName: string,
		build: (submenu: Menu) => void
	): void {
		menu.addItem((item) => {
			item.setTitle(title)
				.setIcon(iconName)
				.onClick((event) => {
					const target = event.target as HTMLElement | null;
					const itemEl =
						target?.closest<HTMLElement>(".menu-item") ??
						(event.currentTarget as HTMLElement | null)?.closest<HTMLElement>(
							".menu-item"
						) ??
						null;
					if (itemEl) {
						this.showSubmenuForTrigger(itemEl, build);
					} else {
						this.openSubmenuMenu(event, build);
					}
				});
		});
		this.bindSubmenuHover(menu, title, build);
	}

	private openNewItemMenu(
		anchorEl: HTMLElement,
		workspace: SkylineWorkspaceModel,
		focusedProjectId: string | null | undefined
	): void {
		const menu = this.createThemedMenu();

		menu.addItem((item) => {
			item.setTitle("New task")
				.setIcon("check-square")
				.onClick(() => {
					new QuickAddTaskModal(
						this.app,
						this.plugin.vaultService,
						this.plugin.settings,
						workspace.ideas,
						workspace.projects,
						{},
						() => this.render()
					).open();
				});
		});

		menu.addItem((item) => {
			item.setTitle("New note")
				.setIcon("file-plus")
				.onClick(() => {
					new QuickAddIdeaModal(
						this.app,
						this.plugin.vaultService,
						this.plugin.settings,
						workspace.activeProjects,
						workspace.projectGroups,
						this.activeView === "priorities"
							? { inPriorities: true }
							: { projectId: focusedProjectId },
						() => this.render()
					).open();
				});
		});

		menu.addItem((item) => {
			item.setTitle("New project")
				.setIcon("folder-plus")
				.onClick(() => {
					new ProjectModal(
						this.app,
						this.plugin.vaultService,
						null,
						(folderName, renamedFrom, isNewProject) => {
							void this.handleProjectSaved(folderName, renamedFrom, isNewProject);
						}
					).open();
				});
		});

		menu.addItem((item) => {
			item.setTitle("New time-box")
				.setIcon("calendar-plus")
				.onClick(() => {
					const viewTz = resolveEffectiveTimezone(
						this.plugin.settings.defaultTimezone
					);
					const nowParts = getZonedParts(Date.now(), viewTz);
					const startHour = Math.min(22, Math.max(8, nowParts.hour));
					const date =
						this.activeView === "calendar" && this.calendarAnchorDateIso
							? this.calendarAnchorDateIso
							: nowParts.dateIso;
					new TimeboxModal(
						this.app,
						this.plugin.vaultService,
						this.plugin.settings,
						workspace.projects,
						workspace.allIdeas,
						workspace.allTasks,
						{
							date,
							startTime: `${String(startHour).padStart(2, "0")}:00`,
							endTime: `${String(startHour + 1).padStart(2, "0")}:00`,
						},
						() => this.render()
					).open();
				});
		});

		const rect = anchorEl.getBoundingClientRect();
		menu.showAtPosition({ x: rect.left, y: rect.bottom + 4 });
	}

	private renderBulkSelectionBar(
		container: HTMLElement,
		workspace: SkylineWorkspaceModel
	): void {
		if (this.selectedIdeaPaths.size === 0) return;
		const selectedIdeas = workspace.allIdeas.filter((i) =>
			this.selectedIdeaPaths.has(i.path)
		);
		if (selectedIdeas.length === 0) return;

		const bar = container.createDiv({ cls: "skyline-bulk-bar" });
		const left = bar.createDiv({ cls: "skyline-bulk-bar-left" });
		const countText =
			selectedIdeas.length === 1
				? "1 note selected"
				: `${selectedIdeas.length} notes selected`;
		left.createSpan({ text: countText, cls: "skyline-bulk-bar-count" });

		const actions = bar.createDiv({ cls: "skyline-bulk-bar-actions" });

		const addBtn = (
			label: string,
			iconName: string,
			onClick: (evt: MouseEvent) => void,
			extraCls = ""
		): HTMLButtonElement => {
			const btn = actions.createEl("button", {
				cls: `skyline-btn-subtle skyline-bulk-btn ${extraCls}`.trim(),
				attr: { type: "button", "aria-label": label },
			});
			const iconEl = btn.createSpan({ cls: "skyline-btn-icon" });
			setIcon(iconEl, iconName);
			btn.createSpan({ text: label });
			btn.addEventListener("click", (evt) => {
				evt.stopPropagation();
				onClick(evt);
			});
			return btn;
		};

		addBtn("Move...", "folder-input", () => {
			new BulkMoveNotesModal(
				this.app,
				selectedIdeas,
				this.plugin.vaultService,
				this.plugin.settings,
				workspace.activeProjects,
				workspace.projectGroups,
				() => {
					this.selectedIdeaPaths.clear();
					this.render();
				}
			).open();
		});

		const anyUnpinned = selectedIdeas.some((i) => !i.inPriorities);
		addBtn(
			anyUnpinned ? "Pin to Priorities" : "Unpin",
			anyUnpinned ? "pin" : "pin-off",
			() => {
				void (async () => {
					for (const idea of selectedIdeas) {
						await this.plugin.vaultService.setIdeaInPriorities(idea, anyUnpinned);
					}
					this.selectedIdeaPaths.clear();
					this.render();
				})();
			}
		);

		addBtn("Tags", "tags", () => {
			const sharedTags =
				selectedIdeas[0]?.tags.filter((tag) =>
					selectedIdeas.every((idea) => idea.tags.includes(tag))
				) ?? [];
			new EditTagsModal(
				this.app,
				selectedIdeas.length === 1
					? `Tags for "${selectedIdeas[0]!.title}"`
					: `Tags for ${selectedIdeas.length} notes`,
				"Comma or space separated tags saved on every selected note. This replaces their existing tags.",
				sharedTags,
				(tags) => {
					void (async () => {
						for (const idea of selectedIdeas) {
							await this.plugin.vaultService.setIdeaTags(idea, tags);
						}
						this.selectedIdeaPaths.clear();
						this.render();
					})();
				}
			).open();
		});

		addBtn("Colour", "palette", (evt) => {
			const menu = this.createThemedMenu();
			for (const colour of SKYLINE_COLOUR_OPTIONS) {
				menu.addItem((mi) => {
					mi.setTitle(colour.label)
						.setIcon("palette")
						.onClick(() => {
							void (async () => {
								for (const idea of selectedIdeas) {
									await this.plugin.vaultService.setIdeaColour(idea, colour.value);
								}
								this.selectedIdeaPaths.clear();
								this.render();
							})();
						});
				});
			}
			menu.addItem((mi) => {
				mi.setTitle("Custom...")
					.setIcon("pipette")
					.onClick(() => {
						new CustomColourModal(
							this.app,
							`Colour for ${selectedIdeas.length} notes`,
							"",
							(c) => {
								void (async () => {
									for (const idea of selectedIdeas) {
										await this.plugin.vaultService.setIdeaColour(idea, c);
									}
									this.selectedIdeaPaths.clear();
									this.render();
								})();
							}
						).open();
					});
			});
			menu.showAtMouseEvent(evt);
		});

		addBtn(
			"Delete",
			"trash-2",
			() => {
				void (async () => {
					await this.plugin.vaultService.deleteIdeas(selectedIdeas);
					this.selectedIdeaPaths.clear();
					this.render();
				})();
			},
			"is-danger"
		);

		const clearBtn = actions.createEl("button", {
			cls: "clickable-icon skyline-icon-btn",
			attr: { type: "button", "aria-label": "Clear selection", title: "Clear selection (Esc)" },
		});
		setIcon(clearBtn, "x");
		clearBtn.addEventListener("click", () => {
			this.selectedIdeaPaths.clear();
			this.render();
		});
	}

	private toggleIdeaSelection(ideaPath: string): void {
		if (this.selectedIdeaPaths.has(ideaPath)) {
			this.selectedIdeaPaths.delete(ideaPath);
		} else {
			this.selectedIdeaPaths.add(ideaPath);
		}
		this.render();
	}

	/* =========================================================================
	   Page 1: Priorities View (Split Tasks + Active Ideas)
	   ========================================================================= */

	private renderLiveTimeboxBanner(
		container: HTMLElement,
		workspace: SkylineWorkspaceModel
	): void {
		const state = workspace.activeTimeboxState;
		const ideaById = new Map(workspace.allIdeas.map((i) => [i.id, i]));
		const activeIdeas = state.activeIdeaIds
			.map((id) => ideaById.get(id))
			.filter((i): i is SkylineIdea => Boolean(i));
		const hasActiveIdea = activeIdeas.length > 0;
		const hasProjectHours = state.projectHours.isActive;
		const activePlay = state.activePlayOccurrences[0] ?? null;
		const taskFocusOccurrence = state.activeIdeaOccurrences.find((occurrence) =>
			Boolean(resolveTimeboxTask(occurrence.timebox, workspace.allTasks))
		);
		const startFocusOccurrence =
			taskFocusOccurrence ??
			state.activeIdeaOccurrences.find((occurrence) => {
				if (occurrence.timebox.taskId) return false;
				return workspace.allTasks.some(
					(resolved) =>
						resolved.task.status !== "done" &&
						resolved.task.ideaId === occurrence.timebox.ideaId
				);
			}) ??
			null;

		if (!hasActiveIdea && !hasProjectHours && !activePlay) {
			return;
		}

		const banner = container.createDiv({ cls: "skyline-tb-banner" });
		const left = banner.createDiv({ cls: "skyline-tb-banner-left" });
		const icon = left.createSpan({ cls: "skyline-btn-icon" });
		setIcon(icon, hasActiveIdea ? "target" : activePlay ? "sparkles" : "clock");

		const parts: string[] = [];
		if (taskFocusOccurrence) {
			const selected = resolveTimeboxTask(taskFocusOccurrence.timebox, workspace.allTasks);
			const timer = formatFocusTimer(
				createFocusSession(selected?.task.id ?? "timer", Date.now(), taskFocusOccurrence),
				Date.now()
			);
			parts.push(`Now: ${selected?.task.title ?? taskFocusOccurrence.timebox.title} · ${timer}`);
		} else if (hasActiveIdea) {
			const names = activeIdeas.map((i) => i.title).join(", ");
			parts.push(
				this.timeboxOverride === "auto"
					? `Time-box focus: ${names}`
					: `Active time-box: ${names} (expanded)`
			);
		} else if (hasProjectHours) {
			const ruleNames = state.projectHours.activeOccurrences
				.map((o) => o.timebox.title)
				.join(", ");
			parts.push(
				this.timeboxOverride === "all"
					? `Project hours (${ruleNames}): showing all`
					: `Project hours active: ${ruleNames}`
			);
		}
		if (activePlay) {
			parts.push(`Play time active: ${activePlay.timebox.title}`);
		}
		left.createSpan({ text: parts.join(" | "), cls: "skyline-tb-banner-text" });

		const actions = banner.createDiv({ cls: "skyline-tb-banner-actions" });

		if (startFocusOccurrence) {
			const startFocusBtn = actions.createEl("button", {
				text: "Start focus",
				cls: "skyline-btn-primary skyline-tb-banner-btn",
				attr: { type: "button" },
			});
			startFocusBtn.addEventListener("click", () => {
				this.startTimeboxFocus(startFocusOccurrence, workspace);
			});
		}

		if (activePlay) {
			const pickBtn = actions.createEl("button", {
				text: "Pick a note",
				cls: "skyline-btn-primary skyline-tb-banner-btn",
				attr: { type: "button" },
			});
			pickBtn.addEventListener("click", () => {
				new PlayPickerModal(
					this.app,
					this.plugin.vaultService,
					this.plugin.settings,
					workspace.allIdeas,
					workspace.projects,
					workspace.timeboxes,
					activePlay,
					() => this.render()
				).open();
			});
		}

		if (hasActiveIdea) {
			if (this.timeboxOverride === "auto") {
				const expandBtn = actions.createEl("button", {
					text: hasProjectHours ? "Allowed projects" : "Show all",
					cls: "skyline-btn-subtle skyline-tb-banner-btn",
					attr: { type: "button" },
				});
				expandBtn.addEventListener("click", () => {
					this.timeboxOverride = hasProjectHours ? "allowed" : "all";
					this.render();
				});
			} else {
				const focusBtn = actions.createEl("button", {
					text: "Return to focus",
					cls: "skyline-btn-subtle skyline-tb-banner-btn",
					attr: { type: "button" },
				});
				focusBtn.addEventListener("click", () => {
					this.timeboxOverride = "auto";
					this.render();
				});
			}
		}

		if (hasProjectHours) {
			const isShowingAll = this.timeboxOverride === "all";
			const toggleBtn = actions.createEl("button", {
				text: isShowingAll ? "Apply project hours" : "Show all",
				cls: "skyline-btn-subtle skyline-tb-banner-btn",
				attr: { type: "button" },
			});
			toggleBtn.addEventListener("click", () => {
				this.timeboxOverride = isShowingAll ? "auto" : "all";
				this.render();
			});
		}
	}

	private renderPrioritiesView(
		container: HTMLElement,
		workspace: SkylineWorkspaceModel,
		todayIso: string,
		renderGen: number
	): void {
		const wip = getWorkInProgressSummary(
			workspace.allTasks,
			this.plugin.settings.nextTaskLimit
		);
		if (wip.hasTooManyInProgress || wip.hasTooManyNext) {
			const nudge = container.createDiv({ cls: "skyline-wip-nudge" });
			const messages: string[] = [];
			if (wip.hasTooManyInProgress) {
				messages.push(`${wip.inProgress.length} tasks in progress. Choose one to focus.`);
			}
			if (wip.hasTooManyNext) {
				messages.push(`Next has ${wip.next.length} tasks. Suggested limit: ${wip.nextLimit}.`);
			}
			nudge.createSpan({ text: messages.join(" "), cls: "skyline-wip-nudge-text" });
			if (wip.hasTooManyInProgress) {
				const focusBtn = nudge.createEl("button", {
					text: "Focus one",
					cls: "skyline-btn-ghost",
					attr: { type: "button" },
				});
				focusBtn.addEventListener("click", () => {
					this.requestStartFocus(wip.inProgress[0]!, workspace);
				});
			}
		}

		const split = container.createDiv({ cls: "skyline-priorities-split" });
		this.boardScrollEl = split;

		const scheduleGroup = split.createDiv({ cls: "skyline-prio-schedule-group" });
		const timeframeBar = scheduleGroup.createDiv({ cls: "skyline-prio-timeframe-bar" });
		const tfMeta = timeframeBar.createDiv({ cls: "skyline-prio-timeframe-meta" });
		const tfIcon = tfMeta.createSpan({ cls: "skyline-btn-icon" });
		setIcon(tfIcon, "calendar-clock");
		const tfLabel =
			this.plugin.settings.prioritiesTimeframe === "day"
				? "Today"
				: this.plugin.settings.prioritiesTimeframe === "month"
					? "Next 30 days"
					: "Next 7 days";
		tfMeta.createSpan({ text: tfLabel, cls: "skyline-prio-timeframe-label" });
		this.renderPrioritiesTimeframeSwitch(timeframeBar);

		const scheduleCols = scheduleGroup.createDiv({ cls: "skyline-prio-schedule-cols" });
		this.renderTasksPane(scheduleCols, workspace, todayIso);
		this.renderPrioritiesTimeboxesPane(scheduleCols, workspace, todayIso);

		this.renderPrioritiesIdeasPane(split, workspace, renderGen);
	}

	private renderPrioritiesTimeboxesPane(
		parent: HTMLElement,
		workspace: SkylineWorkspaceModel,
		todayIso: string
	): void {
		const pane = parent.createDiv({ cls: "skyline-prio-timeboxes-pane" });
		const timeframe = this.plugin.settings.prioritiesTimeframe;
		const viewTz = resolveEffectiveTimezone(this.plugin.settings.defaultTimezone);
		const dates = getPrioritiesTimeframeDates(todayIso, timeframe);
		const segmentsByDay = buildCalendarSegments(workspace.timeboxes, dates, viewTz);
		const nowUtcMs = Date.now();
		const tomorrowIso = addDaysIso(todayIso, 1);

		const ideaById = new Map(workspace.allIdeas.map((idea) => [idea.id, idea]));
		const seenOccurrences = new Set<string>();
		const occurrencesByDay = new Map<string, TimeboxOccurrence[]>();
		for (const dateIso of dates) {
			const daySegments = segmentsByDay.get(dateIso) ?? [];
			for (const seg of daySegments) {
				const occ = seg.occurrence;
				const occKey = `${occ.timebox.id}::${occ.sourceDateIso}::${occ.startUtcMs}`;
				if (seenOccurrences.has(occKey)) continue;
				seenOccurrences.add(occKey);
				const list = occurrencesByDay.get(dateIso) ?? [];
				list.push(occ);
				occurrencesByDay.set(dateIso, list);
			}
		}
		const totalOccurrences = seenOccurrences.size;

		const header = pane.createDiv({ cls: "skyline-pane-header" });
		const titleGroup = header.createDiv({ cls: "skyline-pane-title-group" });
		titleGroup.createEl("h3", { text: "Calendar", cls: "skyline-pane-title" });
		titleGroup.createSpan({
			text: String(totalOccurrences),
			cls: "skyline-count-pill",
			attr: { title: `${totalOccurrences} scheduled ${totalOccurrences === 1 ? "time-box" : "time-boxes"}` },
		});

		const listWrap = pane.createDiv({ cls: "skyline-prio-tb-list" });
		const formatDayLabel = (iso: string): string => {
			if (iso === todayIso) return "Today";
			if (iso === tomorrowIso) return "Tomorrow";
			const [y, m, d] = iso.split("-").map((v) => Number.parseInt(v, 10));
			const dt = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
			return new Intl.DateTimeFormat(undefined, {
				weekday: "short",
				month: "short",
				day: "numeric",
				timeZone: "UTC",
			}).format(dt);
		};
		const formatShortDate = (iso: string): string => {
			if (iso === todayIso) return "Today";
			if (iso === tomorrowIso) return "Tomorrow";
			const [y, m, d] = iso.split("-").map((v) => Number.parseInt(v, 10));
			const dt = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
			return new Intl.DateTimeFormat(undefined, {
				month: "short",
				day: "numeric",
				timeZone: "UTC",
			}).format(dt);
		};
		const formatMinutes = (mins: number): string => {
			const clamped = Math.max(0, Math.min(1440, Math.round(mins)));
			const h = Math.floor(clamped / 60);
			const m = clamped % 60;
			return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
		};
		const formatOccurrenceTimeRange = (occ: TimeboxOccurrence): { label: string; isMultiDay: boolean } => {
			const startParts = getZonedParts(occ.startUtcMs, viewTz);
			const endParts = getZonedParts(occ.endUtcMs, viewTz);
			let endDateIso = endParts.dateIso;
			let endMins = endParts.minutesOfDay;
			if (endMins === 0 && endDateIso > startParts.dateIso) {
				endDateIso = addDaysIso(endDateIso, -1);
				endMins = 1440;
			}
			const isMultiDay = endDateIso > startParts.dateIso;
			if (!isMultiDay) {
				if (startParts.minutesOfDay === 0 && endMins >= 1440) {
					return { label: "All day", isMultiDay: false };
				}
				return {
					label: `${formatMinutes(startParts.minutesOfDay)} - ${formatMinutes(endMins)}`,
					isMultiDay: false,
				};
			}
			if (startParts.minutesOfDay === 0 && endMins >= 1440) {
				return {
					label: `${formatShortDate(startParts.dateIso)} - ${formatShortDate(endDateIso)}`,
					isMultiDay: true,
				};
			}
			return {
				label: `${formatShortDate(startParts.dateIso)} ${formatMinutes(startParts.minutesOfDay)} - ${formatShortDate(endDateIso)} ${formatMinutes(endMins)}`,
				isMultiDay: true,
			};
		};

		if (totalOccurrences === 0) {
			const horizonText =
				timeframe === "day"
					? "today"
					: timeframe === "month"
						? "this month"
						: "this week";
			listWrap.createDiv({
				text: `No time-boxes scheduled for ${horizonText}.`,
				cls: "skyline-task-bucket-empty-hint",
			});
		} else {
			for (const dateIso of dates) {
				const dayOccurrences = occurrencesByDay.get(dateIso) ?? [];
				if (dayOccurrences.length === 0) continue;

				const groupEl = listWrap.createDiv({ cls: "skyline-prio-tb-day-group" });
				if (timeframe !== "day") {
					groupEl.createDiv({
						text: formatDayLabel(dateIso),
						cls: "skyline-prio-tb-day-label",
					});
				}

				for (const occ of dayOccurrences) {
					const tb = occ.timebox;
					const isLive = occ.startUtcMs <= nowUtcMs && nowUtcMs < occ.endUtcMs;
					const linkedIdea = tb.ideaId ? ideaById.get(tb.ideaId) ?? null : null;
					const titleText =
						tb.mode === "idea" && linkedIdea ? linkedIdea.title : tb.title;
					const { label: timeText, isMultiDay } = formatOccurrenceTimeRange(occ);

					const card = groupEl.createDiv({
						cls: `skyline-prio-tb-card ${isLive ? "is-live" : ""} ${isMultiDay ? "is-multiday" : ""} ${skylineColourClass(tb.colour)}`,
						attr: { role: "button", tabindex: "0" },
					});
					applySkylineColourStyle(card, tb.colour);

					const top = card.createDiv({ cls: "skyline-prio-tb-top" });
					top.createSpan({ text: timeText, cls: "skyline-prio-tb-time" });
					if (isLive) {
						top.createSpan({ text: "Live", cls: "skyline-prio-tb-live-pill" });
					}

					card.createDiv({ text: titleText, cls: "skyline-prio-tb-title" });

					const modeLabel =
						tb.mode === "idea" || tb.mode === "play"
							? "Focus"
							: tb.mode === "projects"
								? "Project"
								: "Event";
					const meta = card.createDiv({ cls: "skyline-prio-tb-meta" });
					meta.createSpan({ text: modeLabel, cls: "skyline-badge" });

					const openEdit = (): void => {
						new TimeboxModal(
							this.app,
							this.plugin.vaultService,
							this.plugin.settings,
							workspace.projects,
							workspace.allIdeas,
							workspace.allTasks,
							{ existing: tb, occurrenceDateIso: occ.sourceDateIso },
							() => this.render()
						).open();
					};
					card.addEventListener("click", openEdit);
					card.addEventListener("keydown", (evt) => {
						if (evt.key === "Enter" || evt.key === " ") {
							evt.preventDefault();
							openEdit();
						}
					});
				}
			}
		}

		const addTbBtn = pane.createEl("button", {
			cls: "skyline-inline-add-trigger skyline-prio-tb-add-btn",
			attr: { type: "button", "aria-label": "Add time-box" },
		});
		const plusIcon = addTbBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(plusIcon, "plus");
		addTbBtn.createSpan({ text: "Add time-box" });
		addTbBtn.addEventListener("click", () => {
			new TimeboxModal(
				this.app,
				this.plugin.vaultService,
				this.plugin.settings,
				workspace.projects,
				workspace.allIdeas,
				workspace.allTasks,
				{ date: todayIso },
				() => this.render()
			).open();
		});
	}

	private renderTasksPane(
		parent: HTMLElement,
		workspace: SkylineWorkspaceModel,
		todayIso: string
	): void {
		const pane = parent.createDiv({ cls: "skyline-tasks-pane" });
		const prio = workspace.priorities;

		const header = pane.createDiv({ cls: "skyline-pane-header" });
		const titleGroup = header.createDiv({ cls: "skyline-pane-title-group" });
		titleGroup.createEl("h3", { text: "Tasks", cls: "skyline-pane-title" });
		titleGroup.createSpan({
			text: String(prio.totalActiveTasks),
			cls: "skyline-count-pill",
			attr: {
				title: `${prio.totalActiveTasks} active tasks (${prio.totalDoneCount} done, ${prio.doneTodayCount} today)`,
			},
		});

		const filterIdea = this.taskFilterIdeaId
			? workspace.allIdeas.find((i) => i.id === this.taskFilterIdeaId) ?? null
			: null;
		if (this.taskFilterIdeaId && !filterIdea) {
			this.taskFilterIdeaId = null;
		}

		if (filterIdea) {
			const filterBar = pane.createDiv({ cls: "skyline-tasks-filter-bar" });
			const filterLabel = filterBar.createDiv({ cls: "skyline-tasks-filter-label" });
			const noteIcon = filterLabel.createSpan({ cls: "skyline-btn-icon" });
			setIcon(noteIcon, "file-text");
			filterLabel.createSpan({ text: `Tasks for: ${filterIdea.title}` });

			const clearBtn = filterBar.createEl("button", {
				cls: "clickable-icon skyline-icon-btn",
				attr: {
					type: "button",
					"aria-label": "Show all tasks",
					title: "Clear note filter",
				},
			});
			setIcon(clearBtn, "x");
			clearBtn.addEventListener("click", () => {
				this.taskFilterIdeaId = null;
				this.render();
			});

			const linkedTasks = workspace.tasks.filter(
				(resolved) => resolved.task.ideaId === filterIdea.id
			);
			const activeLinked = linkedTasks.filter((r) => r.task.status !== "done");
			const doneLinked = linkedTasks.filter((r) => r.task.status === "done");

			const listEl = pane.createDiv({ cls: "skyline-tasks-list" });
			if (linkedTasks.length === 0) {
				listEl.createDiv({
					text: `No tasks linked to "${filterIdea.title}" yet.`,
					cls: "skyline-task-bucket-empty-hint",
				});
			} else {
				activeLinked.forEach((resolved, idx) => {
					this.renderTaskCard(listEl, resolved, idx + 1, workspace, todayIso);
				});
			}

			this.renderAddTaskTrigger(
				listEl,
				`Add task for ${filterIdea.title}`,
				workspace,
				{ ideaId: filterIdea.id }
			);

			if (doneLinked.length > 0) {
				const doneHeader = pane.createDiv({ cls: "skyline-tasks-section-header" });
				doneHeader.createSpan({
					text: `Completed (${doneLinked.length})`,
					cls: "skyline-tasks-section-title",
				});
				const doneList = pane.createDiv({ cls: "skyline-tasks-list" });
				doneLinked.forEach((resolved, idx) => {
					this.renderTaskCard(
						doneList,
						resolved,
						activeLinked.length + idx + 1,
						workspace,
						todayIso
					);
				});
			}
			return;
		}

		const totalVisibleTasks = prio.currentTasks.length + prio.nextTasks.length;

		this.renderTaskBucket(pane, {
			bucket: "current",
			title: "Current",
			tasks: prio.currentTasks,
			emptyText: "Drag a task here or add one to Current.",
			workspace,
			todayIso,
		});

		this.renderTaskBucket(pane, {
			bucket: "next",
			title: "Next",
			tasks: prio.nextTasks,
			emptyText:
				totalVisibleTasks > 0
					? "No tasks in Next."
					: "No tasks yet. New tasks start in Next so you can organise them.",
			workspace,
			todayIso,
		});

		this.renderTaskBucket(pane, {
			bucket: "done",
			title: "Done",
			tasks: prio.doneTasks,
			emptyText: "No completed tasks yet.",
			workspace,
			todayIso,
		});
	}

	private renderTaskBucket(
		parent: HTMLElement,
		options: {
			bucket: TaskBucket | "done";
			title: string;
			tasks: ResolvedTask[];
			emptyText: string;
			workspace: SkylineWorkspaceModel;
			todayIso: string;
		}
	): void {
		const isDoneBucket = options.bucket === "done";
		const isCollapsed = this.collapsedTaskBuckets.has(options.bucket);
		const section = parent.createDiv({
			cls: `skyline-task-bucket is-${options.bucket} ${isCollapsed ? "is-collapsed" : ""}`,
		});

		section.addEventListener("dragover", (e: DragEvent) => {
			if (!this.draggedTask) return;
			e.preventDefault();
			if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
			section.addClass("is-drag-over");
		});
		section.addEventListener("dragleave", (e: DragEvent) => {
			if (!section.contains(e.relatedTarget as Node | null)) {
				section.removeClass("is-drag-over");
			}
		});
		section.addEventListener("drop", (e: DragEvent) => {
			if (!this.draggedTask) return;
			e.preventDefault();
			section.removeClass("is-drag-over");
			const taskToMove = this.draggedTask;
			this.draggedTask = null;
			if (options.bucket === "done") {
				void this.plugin.vaultService.setTaskStatus(taskToMove, "done");
			} else {
				this.collapsedTaskBuckets.delete(options.bucket);
				if (taskToMove.status === "done") {
					void this.plugin.vaultService.updateTask(taskToMove, {
						status: "todo",
						bucket: options.bucket,
					});
				} else {
					void this.plugin.vaultService.setTaskBucket(taskToMove, options.bucket);
				}
			}
		});

		const header = section.createDiv({ cls: "skyline-task-bucket-header" });
		const toggleBtn = header.createEl("button", {
			cls: "skyline-task-bucket-toggle",
			attr: {
				type: "button",
				"aria-expanded": String(!isCollapsed),
			},
		});
		const chev = toggleBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(chev, isCollapsed ? "chevron-right" : "chevron-down");
		toggleBtn.createSpan({ cls: "skyline-task-bucket-dot" });
		toggleBtn.createSpan({
			text: options.title,
			cls: "skyline-tasks-section-title",
		});
		toggleBtn.createSpan({
			text: String(options.tasks.length),
			cls: "skyline-task-bucket-count",
		});
		toggleBtn.addEventListener("click", () => {
			if (this.collapsedTaskBuckets.has(options.bucket)) {
				this.collapsedTaskBuckets.delete(options.bucket);
			} else {
				this.collapsedTaskBuckets.add(options.bucket);
			}
			this.render();
		});

		if (isCollapsed) return;

		const listEl = section.createDiv({ cls: "skyline-tasks-list" });
		if (options.tasks.length === 0) {
			listEl.createDiv({
				text: options.emptyText,
				cls: "skyline-task-bucket-empty-hint",
			});
		} else {
			options.tasks.forEach((resolved, idx) => {
				this.renderTaskCard(listEl, resolved, idx + 1, options.workspace, options.todayIso);
			});
		}

		if (!isDoneBucket) {
			const targetBucket = options.bucket as TaskBucket;
			this.renderAddTaskTrigger(
				listEl,
				`Add task to ${options.title}`,
				options.workspace,
				{ bucket: targetBucket }
			);
		}
	}

	private renderAddTaskTrigger(
		parent: HTMLElement,
		ariaLabel: string,
		workspace: SkylineWorkspaceModel,
		prefill: { bucket?: TaskBucket; ideaId?: string }
	): void {
		const addBtn = parent.createEl("button", {
			cls: "skyline-inline-add-trigger",
			attr: {
				type: "button",
				"aria-label": ariaLabel,
			},
		});
		const icon = addBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(icon, "plus");
		addBtn.createSpan({ text: "Add task" });
		addBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			new QuickAddTaskModal(
				this.app,
				this.plugin.vaultService,
				this.plugin.settings,
				workspace.ideas,
				workspace.projects,
				prefill,
				() => this.render()
			).open();
		});
	}

	private renderTaskCard(
		parent: HTMLElement,
		resolved: ResolvedTask,
		rankNumber: number,
		workspace: SkylineWorkspaceModel,
		todayIso: string
	): void {
		const { task, idea, project } = resolved;
		const isDone = task.status === "done";
		const isInProgress = task.status === "in-progress";

		const card = parent.createDiv({
			cls: `skyline-task-card ${isDone ? "is-done" : ""} ${isInProgress ? "is-in-progress" : ""} ${skylineColourClass(task.colour)}`,
		});
		applySkylineColourStyle(card, task.colour);
		card.draggable = true;
		card.addEventListener("dragstart", (e: DragEvent) => {
			this.draggedTask = task;
			card.addClass("is-dragging");
			if (e.dataTransfer) {
				e.dataTransfer.effectAllowed = "move";
				e.dataTransfer.setData("text/plain", task.path);
			}
		});
		card.addEventListener("dragend", () => {
			this.draggedTask = null;
			card.removeClass("is-dragging");
		});

		const circleBtn = card.createEl("button", {
			cls: `skyline-task-circle is-${task.status}`,
			attr: {
				"aria-label": isDone ? "Mark task as todo" : "Mark task as done",
				title: isDone ? "Completed (click to reopen)" : "Click to mark done",
			},
		});
		if (isDone) {
			setIcon(circleBtn, "check");
		}
		circleBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			const nextStatus: TaskStatus = isDone ? "todo" : "done";
			void this.plugin.vaultService.setTaskStatus(task, nextStatus);
		});

		const body = card.createDiv({ cls: "skyline-task-body" });
		const topRow = body.createDiv({ cls: "skyline-task-top" });
		const titleEl = topRow.createSpan({
			text: `${rankNumber}. ${task.title}`,
			cls: "skyline-task-title",
		});

		if (!isDone) {
			const focusBtn = topRow.createEl("button", {
				cls: "clickable-icon skyline-task-focus-btn",
				attr: {
					type: "button",
					"aria-label": `Focus on ${task.title}`,
					title: "Start single-action Focus",
				},
			});
			setIcon(focusBtn, "play");
			focusBtn.addEventListener("click", (event) => {
				event.stopPropagation();
				this.requestStartFocus(resolved, workspace);
			});
		}

		const moreBtn = topRow.createEl("button", {
			cls: "clickable-icon skyline-card-menu-btn",
			attr: {
				"aria-label": "Task actions",
				title: "Task actions",
			},
		});
		setIcon(moreBtn, "more-horizontal");
		moreBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			this.openTaskMenu(e, resolved, workspace);
		});

		const hasMeta =
			Boolean(task.due) ||
			Boolean(task.priority) ||
			isInProgress ||
			Boolean(idea) ||
			Boolean(project);

		if (hasMeta) {
			const meta = body.createDiv({ cls: "skyline-card-meta" });

			if (task.due) {
				const tomorrowIso = addDaysIso(todayIso, 1);
				const isOverdue = !isDone && task.due < todayIso;
				const isToday = !isDone && task.due === todayIso;
				let label = formatShortDate(task.due);
				if (task.due === todayIso) label = "Today";
				else if (task.due === tomorrowIso) label = "Tomorrow";
				else if (isOverdue) label = `Overdue (${formatShortDate(task.due)})`;

				const dueBadge = meta.createSpan({
					cls: `skyline-badge skyline-due ${isOverdue ? "is-overdue" : ""} ${isToday ? "is-today" : ""}`,
					attr: { title: `Due ${task.due}` },
				});
				const calIcon = dueBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(calIcon, "calendar");
				dueBadge.createSpan({ text: label });
			}

			if (isInProgress) {
				meta.createSpan({
					text: "In progress",
					cls: "skyline-badge skyline-status-progress",
				});
			}

			if (task.priority) {
				const prioLabel =
					task.priority.charAt(0).toUpperCase() + task.priority.slice(1);
				const prioBadge = meta.createSpan({
					cls: `skyline-badge skyline-priority-badge is-${task.priority}`,
				});
				prioBadge.createSpan({ cls: `skyline-priority-dot is-${task.priority}` });
				prioBadge.createSpan({ text: prioLabel });
			}

			if (idea) {
				const lineageText = project
					? `${project.title} / ${idea.title}`
					: idea.title;
				const ideaBadge = meta.createSpan({
					cls: "skyline-badge skyline-lineage-badge",
					attr: {
						title: project
							? `Project: ${project.title} (derived via note "${idea.title}")`
							: `Linked note: ${idea.title}`,
					},
				});
				const linkIcon = ideaBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(linkIcon, "lightbulb");
				ideaBadge.createSpan({ text: lineageText, cls: "skyline-prop-val" });
				ideaBadge.addEventListener("click", (e) => {
					e.stopPropagation();
					void this.plugin.vaultService.openItem(
						idea.path,
						e.metaKey || e.ctrlKey
					);
				});
			} else if (project) {
				const projBadge = meta.createSpan({
					cls: "skyline-badge skyline-lineage-badge",
					attr: {
						title: `Linked project note: ${project.title}`,
					},
				});
				const folderIcon = projBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(folderIcon, "folder");
				projBadge.createSpan({ text: project.title, cls: "skyline-prop-val" });
				projBadge.addEventListener("click", (e) => {
					e.stopPropagation();
					void this.openProjectHubNote(project, e.metaKey || e.ctrlKey);
				});
			}
		}

		card.addEventListener("click", (e: MouseEvent) => {
			if (e.metaKey || e.ctrlKey || e.button === 1) {
				void this.plugin.vaultService.openItem(task.path, true);
				return;
			}
			this.openTaskEditor(task, workspace);
		});

		card.addEventListener("contextmenu", (e: MouseEvent) => {
			e.preventDefault();
			e.stopPropagation();
			this.openTaskMenu(e, resolved, workspace);
		});

		titleEl.addEventListener("mouseover", (event: MouseEvent) => {
			this.app.workspace.trigger("hover-link", {
				event,
				source: VIEW_TYPE_SKYLINE,
				hoverParent: this,
				targetEl: titleEl,
				linktext: task.path,
			});
		});
	}

	private renderPrioritiesIdeasPane(
		parent: HTMLElement,
		workspace: SkylineWorkspaceModel,
		renderGen: number
	): void {
		const pane = parent.createDiv({
			cls: "skyline-priorities-ideas-pane skyline-dotted-canvas",
		});
		const prio = workspace.priorities;

		const header = pane.createDiv({ cls: "skyline-pane-header skyline-prio-ideas-header" });
		const titleGroup = header.createDiv({ cls: "skyline-pane-title-group" });
		titleGroup.createEl("h3", { text: "Notes", cls: "skyline-pane-title" });
		titleGroup.createSpan({
			text: String(prio.ideas.length),
			cls: "skyline-count-pill",
			attr: { title: `${prio.ideas.length} pinned ${prio.ideas.length === 1 ? "note" : "notes"}` },
		});

		const projectById = new Map(workspace.projects.map((p) => [p.id, p]));
		const controls = header.createDiv({ cls: "skyline-prio-pane-controls" });
		this.renderNoteActionButtons(controls, header, "__priorities_notes__", {
			includeFilter: false,
			includeSort: false,
		});

		const availableIdeas = workspace.ideas.filter((idea) => !idea.inPriorities);

		if (prio.ideas.length === 0) {
			const empty = pane.createDiv({ cls: "skyline-empty-board" });
			const iconEl = empty.createDiv({ cls: "skyline-empty-icon" });
			setIcon(iconEl, "pin");
			empty.createEl("h3", { text: "No notes in Priorities" });
			empty.createEl("p", {
				text: "Pin any note to add it here. Right-click a note in Projects and select Send to Priorities, or choose a note below.",
			});
			const btns = empty.createDiv({ cls: "skyline-empty-actions" });
			const openIdeasBtn = btns.createEl("button", {
				text: "Open Projects",
				cls: "mod-cta",
			});
			openIdeasBtn.addEventListener("click", () => this.setActiveView("ideas"));
			const emptyGrid = pane.createDiv({ cls: "skyline-prio-ideas-grid" });
			this.renderPrioritiesAddNoteCard(emptyGrid, workspace, availableIdeas, projectById);
			return;
		}

		const grid = pane.createDiv({ cls: "skyline-prio-ideas-grid" });
		for (const idea of prio.ideas) {
			this.renderIdeaCard(grid, idea, workspace, renderGen, { isPrioritiesView: true });
		}
		this.renderPrioritiesAddNoteCard(grid, workspace, availableIdeas, projectById);
	}

	private renderPrioritiesAddNoteCard(
		parent: HTMLElement,
		workspace: SkylineWorkspaceModel,
		availableIdeas: SkylineIdea[],
		projectById: Map<string, SkylineProject>
	): void {
		const card = parent.createDiv({ cls: "skyline-prio-add-note-card" });

		const addSelect = card.createEl("select", {
			cls: "dropdown skyline-prio-add-select",
			attr: { "aria-label": "Add note to Priorities" },
		});
		addSelect.createEl("option", {
			value: "",
			text:
				availableIdeas.length > 0
					? "Add note to Priorities..."
					: "All visible notes in Priorities",
		});

		if (availableIdeas.length === 0) {
			addSelect.disabled = true;
		} else {
			const grouped = new Map<string, SkylineIdea[]>();
			for (const idea of availableIdeas) {
				const proj = idea.projectId ? projectById.get(idea.projectId) ?? null : null;
				const groupLabel = proj ? proj.title : UNASSIGNED_LABEL;
				const list = grouped.get(groupLabel) ?? [];
				list.push(idea);
				grouped.set(groupLabel, list);
			}

			const sortedGroupNames = Array.from(grouped.keys()).sort((a, b) => {
				if (a === UNASSIGNED_LABEL) return 1;
				if (b === UNASSIGNED_LABEL) return -1;
				return a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });
			});

			const ideaByPath = new Map(availableIdeas.map((idea) => [idea.path, idea]));
			for (const groupName of sortedGroupNames) {
				const optgroup = addSelect.createEl("optgroup", { attr: { label: groupName } });
				const items = (grouped.get(groupName) ?? []).sort((a, b) =>
					a.title.localeCompare(b.title, undefined, {
						sensitivity: "base",
						numeric: true,
					})
				);
				for (const idea of items) {
					const prefix = idea.groupPath ? `${idea.groupPath} / ` : "";
					optgroup.createEl("option", {
						value: idea.path,
						text: `${prefix}${idea.title} (${idea.status})`,
					});
				}
			}

			addSelect.addEventListener("change", () => {
				const selectedPath = addSelect.value;
				addSelect.value = "";
				if (!selectedPath) return;
				const selectedIdea = ideaByPath.get(selectedPath);
				if (!selectedIdea) return;
				void this.plugin.vaultService.setIdeaInPriorities(selectedIdea, true);
			});
		}

		const newBtn = card.createEl("button", {
			cls: "skyline-inline-add-trigger skyline-prio-add-note-new-btn",
			attr: { type: "button", "aria-label": "New note in Priorities" },
		});
		const plusIcon = newBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(plusIcon, "plus");
		newBtn.createSpan({ text: "New note" });
		newBtn.addEventListener("click", () => {
			new QuickAddIdeaModal(
				this.app,
				this.plugin.vaultService,
				this.plugin.settings,
				workspace.activeProjects,
				workspace.projectGroups,
				{ inPriorities: true },
				() => this.render()
			).open();
		});
	}

	/* =========================================================================
	   Page 2: Ideas View (Left-Column Project Matrix + Focus + Mobile List)
	   ========================================================================= */

	private renderIdeasSurface(
		container: HTMLElement,
		workspace: SkylineWorkspaceModel,
		renderGen: number
	): void {
		this.renderProjectLanes(container, workspace, renderGen);
	}

	private clearProjectDragStyles(): void {
		this.contentEl
			.querySelectorAll(".skyline-project-lane.is-drag-over")
			.forEach((el) => el.removeClass("is-drag-over"));
		this.contentEl
			.querySelectorAll(".skyline-project-card.is-dragging")
			.forEach((el) => el.removeClass("is-dragging"));
		this.contentEl
			.querySelectorAll(".skyline-project-card.is-note-drop-target")
			.forEach((el) => el.removeClass("is-note-drop-target"));
	}

	private handleProjectLaneDrop(lane: ProjectLane, laneEl: HTMLElement): void {
		const project = this.draggedProject;
		this.draggedProject = null;
		laneEl.removeClass("is-drag-over");
		this.clearProjectDragStyles();
		if (!project || project.lane === lane) return;
		void this.plugin.vaultService
			.setProjectLane(project, lane)
			.then(() => this.render());
	}

	private isLanePreviewEnabled(lane: ProjectLane): boolean {
		return this.laneShowContent.get(lane) ?? this.plugin.settings.showNoteContent;
	}

	private renderProjectLanes(
		container: HTMLElement,
		workspace: SkylineWorkspaceModel,
		renderGen: number
	): void {
		const scroll = container.createDiv({ cls: "skyline-board-scroll is-project-lanes" });
		this.boardScrollEl = scroll;
		const model = workspace.ideasBoard;

		if (
			model.rows.length === 0 ||
			(model.rows.length === 1 && model.rows[0]?.isUnassigned && model.totalItems === 0)
		) {
			this.renderEmptyProjectsCallout(scroll, workspace);
			return;
		}

		const orderedRows = orderProjectRowsForBoard(
			model.rows,
			this.plugin.settings.projectColumnOrder
		);
		const settings = this.plugin.settings;
		const lanes = scroll.createDiv({ cls: "skyline-project-lanes" });
		const noteStatuses = getVisibleWorkflowColumns(settings);
		const completeNoteStatus = getCompleteWorkflowColumn(settings);
		const standaloneIdeas = workspace.ideas.filter(
			(idea) => idea.projectId === null && !settings.hiddenColumns.includes(idea.status)
		);
		const noteStatusForLane = (lane: ProjectLane): string => {
			if (lane === "current") {
				return noteStatuses[0] ?? settings.columns[0] ?? "Current";
			}
			if (lane === "next") {
				return noteStatuses[1] ?? noteStatuses[0] ?? settings.columns[0] ?? "Next";
			}
			return noteStatuses.includes(completeNoteStatus)
				? completeNoteStatus
				: noteStatuses[noteStatuses.length - 1] ?? completeNoteStatus;
		};

		for (const lane of PROJECT_LANES) {
			const isCollapsed = settings.collapsedProjectLanes.includes(lane);
			const laneEl = lanes.createDiv({
				cls: `skyline-project-lane is-${lane} ${isCollapsed ? "is-collapsed" : ""}`,
				attr: { "data-lane": lane },
			});
			const laneRows = orderedRows.filter(
				(row) => !row.isUnassigned && row.project?.lane === lane
			);
			const projectCount = laneRows.length;
			const laneNoteStatus = noteStatusForLane(lane);
			const laneIdeas = standaloneIdeas
				.filter(
					(idea) =>
						idea.status === laneNoteStatus ||
						(lane === "done" && !noteStatuses.includes(idea.status))
				)
				.sort((a, b) => compareIdeas(a, b, settings.noteSortBy));
			const laneNoteCount = laneIdeas.length;

			const header = laneEl.createDiv({ cls: "skyline-project-lane-header" });
			const titleWrap = header.createDiv({ cls: "skyline-project-lane-title-wrap" });
			const collapseBtn = titleWrap.createEl("button", {
				cls: "skyline-project-lane-toggle",
				attr: {
					type: "button",
					"aria-expanded": String(!isCollapsed),
					"aria-label": `${isCollapsed ? "Expand" : "Collapse"} ${PROJECT_LANE_LABELS[lane]}`,
					title: `${isCollapsed ? "Expand" : "Collapse"} ${PROJECT_LANE_LABELS[lane]}`,
				},
			});
			setIcon(collapseBtn, isCollapsed ? "chevron-right" : "chevron-down");
			collapseBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.toggleProjectLaneCollapsed(lane);
			});
			titleWrap.createSpan({
				text: PROJECT_LANE_LABELS[lane],
				cls: "skyline-project-lane-title",
			});
			const counts = titleWrap.createDiv({ cls: "skyline-project-lane-counts" });
			const projectCountEl = counts.createSpan({
				cls: "skyline-project-lane-count is-projects",
				attr: {
					title: `${projectCount} project${projectCount === 1 ? "" : "s"} in ${PROJECT_LANE_LABELS[lane]}`,
				},
			});
			const projectCountIcon = projectCountEl.createSpan({ cls: "skyline-count-icon" });
			setIcon(projectCountIcon, "folder");
			projectCountEl.createSpan({
				text: `${projectCount} ${projectCount === 1 ? "project" : "projects"}`,
			});
			const noteCountEl = counts.createSpan({
				cls: "skyline-project-lane-count is-notes",
				attr: {
					title: `${laneNoteCount} note${laneNoteCount === 1 ? "" : "s"} outside projects in ${laneNoteStatus}`,
				},
			});
			const noteCountIcon = noteCountEl.createSpan({ cls: "skyline-count-icon" });
			setIcon(noteCountIcon, "file-text");
			noteCountEl.createSpan({
				text: `${laneNoteCount} ${laneNoteCount === 1 ? "note" : "notes"}`,
			});

			const tools = header.createDiv({ cls: "skyline-project-lane-tools" });
			const actionGroup = tools.createDiv({ cls: "skyline-project-lane-actions" });
			const sortBtn = actionGroup.createEl("button", {
				cls: "skyline-project-lane-nav-btn skyline-project-lane-sort-btn",
				attr: {
					type: "button",
					"aria-label": "Sort notes",
					title: `Sort notes (${NOTE_SORT_OPTIONS.find((opt) => opt.value === settings.noteSortBy)?.label ?? settings.noteSortBy})`,
				},
			});
			const sortIcon = sortBtn.createSpan({ cls: "skyline-btn-icon" });
			setIcon(sortIcon, "arrow-up-down");
			sortBtn.createSpan({ text: "Sort" });
			sortBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.openNoteSortMenu(e);
			});

			const previewActive = this.isLanePreviewEnabled(lane);
			const previewBtn = actionGroup.createEl("button", {
				cls: `skyline-project-lane-nav-btn skyline-project-lane-preview-btn ${
					previewActive ? "is-active" : ""
				}`,
				attr: {
					type: "button",
					"aria-label": previewActive
						? "Hide note content previews"
						: "Show note content previews",
					"aria-pressed": String(previewActive),
					title: previewActive
						? "Hide note content previews"
						: "Show note content previews",
				},
			});
			const previewIcon = previewBtn.createSpan({ cls: "skyline-btn-icon" });
			setIcon(previewIcon, "file-text");
			previewBtn.createSpan({ text: "Preview" });
			previewBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.laneShowContent.set(lane, !this.isLanePreviewEnabled(lane));
				this.render();
			});

			const nav = tools.createDiv({ cls: "skyline-project-lane-nav" });
			const addScrollButton = (
				targetLane: ProjectLane,
				iconName: string,
				label: string
			): void => {
				const direction = iconName === "arrow-up" ? "up" : "down";
				const btn = nav.createEl("button", {
					cls: `skyline-project-lane-nav-btn is-${direction}`,
					attr: {
						type: "button",
						"aria-label": `Scroll to ${label}`,
						title: `Scroll to ${label}`,
					},
				});
				const iconSpan = btn.createSpan({ cls: "skyline-btn-icon" });
				setIcon(iconSpan, iconName);
				btn.createSpan({ text: label });
				btn.addEventListener("click", () => {
					this.scrollToProjectLane(targetLane);
				});
			};
			if (lane === "current") {
				addScrollButton("next", "arrow-down", "Next");
			} else if (lane === "next") {
				addScrollButton("current", "arrow-up", "Current");
				addScrollButton("done", "arrow-down", "Done");
			} else {
				addScrollButton("next", "arrow-up", "Next");
			}

			laneEl.addEventListener("dragover", (e: DragEvent) => {
				if (!this.draggedProject) return;
				e.preventDefault();
				if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
				this.contentEl
					.querySelectorAll(".skyline-project-lane.is-drag-over")
					.forEach((other) => {
						if (other !== laneEl) other.removeClass("is-drag-over");
					});
				laneEl.addClass("is-drag-over");
			});
			laneEl.addEventListener("dragleave", (e: DragEvent) => {
				const related = e.relatedTarget as Node | null;
				if (!related || !laneEl.contains(related)) {
					laneEl.removeClass("is-drag-over");
				}
			});
			laneEl.addEventListener("drop", (e: DragEvent) => {
				if (!this.draggedProject) return;
				e.preventDefault();
				e.stopPropagation();
				this.handleProjectLaneDrop(lane, laneEl);
			});
			if (!isCollapsed) {
				this.attachDropTarget(laneEl, {
					targetStatus: laneNoteStatus,
					targetProject: null,
					explicitGroupPath: undefined,
				});
				const body = laneEl.createDiv({ cls: "skyline-project-lane-body" });
				if (laneRows.length === 0 && laneIdeas.length === 0) {
					body.createDiv({
						text: "Drop a project here",
						cls: "skyline-project-lane-empty",
					});
				}
				for (const row of laneRows) {
					this.renderProjectLaneCard(
						body,
						row,
						workspace,
						renderGen,
						previewActive
					);
				}
				for (const idea of laneIdeas) {
					this.renderIdeaCard(body, idea, workspace, renderGen, {
						showContentOverride: previewActive,
					});
				}
				this.renderAddNoteTrigger(
					laneEl,
					`Add note to ${laneNoteStatus}`,
					workspace,
					{
						projectId: null,
						groupPath: "",
						status: laneNoteStatus,
					}
				);
			}
		}
	}

	private toggleProjectLaneCollapsed(lane: ProjectLane): void {
		const collapsed = this.plugin.settings.collapsedProjectLanes;
		const index = collapsed.indexOf(lane);
		if (index >= 0) {
			collapsed.splice(index, 1);
		} else {
			collapsed.push(lane);
		}
		void this.plugin.saveSettingsWithoutRefresh().then(() => this.render());
	}

	private openNoteSortMenu(event: MouseEvent): void {
		const menu = this.createThemedMenu();
		for (const option of NOTE_SORT_OPTIONS) {
			menu.addItem((item) => {
				item.setTitle(option.label)
					.setIcon(this.plugin.settings.noteSortBy === option.value ? "check" : "arrow-up-down")
					.onClick(() => {
						if (this.plugin.settings.noteSortBy === option.value) return;
						this.plugin.settings.noteSortBy = option.value;
						void this.plugin.saveSettings();
					});
			});
		}
		menu.showAtMouseEvent(event);
	}

	private scrollToProjectLane(lane: ProjectLane): void {
		const target = this.contentEl.querySelector<HTMLElement>(
			`.skyline-project-lane[data-lane="${lane}"]`
		);
		target?.scrollIntoView({ behavior: "smooth", block: "start" });
	}

	private renderProjectLaneCard(
		parent: HTMLElement,
		row: BoardRow,
		workspace: SkylineWorkspaceModel,
		renderGen: number,
		showContentOverride?: boolean
	): void {
		const project = row.project;
		const settings = this.plugin.settings;
		const isUnassigned = row.isUnassigned;
		const defaultStatus =
			getProjectWorkflowColumns(settings, project?.folderName ?? null)[0] ??
			settings.columns[0] ??
			"Current";
		const ideas = workspace.ideas.filter((idea) =>
			project ? idea.projectId === project.id : idea.projectId === null
		);
		const cell = buildCellGroupTree(
			row.key,
			row.projectId,
			row.projectFolderName,
			defaultStatus,
			false,
			ideas,
			settings.noteSortBy
		);

		const card = parent.createDiv({
			cls: `skyline-project-card ${project ? skylineColourClass(project.colour) : "is-unassigned"}`,
		});
		if (project) applySkylineColourStyle(card, project.colour);

		const header = card.createDiv({
			cls: "skyline-project-card-header",
			attr: project ? { draggable: "true" } : {},
		});
		const titleWrap = header.createDiv({ cls: "skyline-project-card-title-wrap" });
		if (project) {
			const grip = titleWrap.createSpan({ cls: "skyline-project-drag-handle" });
			setIcon(grip, "grip-vertical");
		}
		const iconSpan = titleWrap.createSpan({ cls: "skyline-project-card-icon" });
		setIcon(iconSpan, isUnassigned ? "inbox" : "folder");
		titleWrap.createSpan({ text: row.name, cls: "skyline-project-card-name" });
		titleWrap.createSpan({
			text: String(cell.totalCount),
			cls: "skyline-count-pill",
			attr: {
				title: `${cell.totalCount} note${cell.totalCount === 1 ? "" : "s"}`,
			},
		});

		const actions = header.createDiv({ cls: "skyline-project-card-actions" });
		const newNoteBtn = actions.createEl("button", {
			cls: "clickable-icon skyline-project-menu-btn",
			attr: {
				type: "button",
				"aria-label": `New note in ${row.name}`,
				title: "New note",
			},
		});
		setIcon(newNoteBtn, "plus");
		newNoteBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			this.openNewNoteModal(workspace, {
				projectId: project?.id ?? null,
				groupPath: "",
				status: defaultStatus,
			});
		});
		if (project) {
			const openBtn = actions.createEl("button", {
				cls: "clickable-icon skyline-project-menu-btn",
				attr: {
					type: "button",
					"aria-label": `Open ${project.title} project note`,
					title: "Open project note",
				},
			});
			setIcon(openBtn, "file-text");
			openBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				void this.openProjectHubNote(project, e.ctrlKey || e.metaKey);
			});

			const menuBtn = actions.createEl("button", {
				cls: "clickable-icon skyline-project-menu-btn",
				attr: {
					type: "button",
					"aria-label": `${project.title} project actions`,
					title: "Project actions",
				},
			});
			setIcon(menuBtn, "more-horizontal");
			menuBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.openProjectContextMenu(e, project, [], workspace);
			});
		}

		if (project?.outcome) {
			card.createDiv({
				text: project.outcome,
				cls: "skyline-project-card-outcome",
			});
		}

		if (project) {
			header.addEventListener("dragstart", (e: DragEvent) => {
				this.draggedProject = project;
				card.addClass("is-dragging");
				if (e.dataTransfer) {
					e.dataTransfer.effectAllowed = "move";
					e.dataTransfer.setData("text/plain", project.folderName);
				}
			});
			header.addEventListener("dragend", () => {
				this.draggedProject = null;
				card.removeClass("is-dragging");
				this.clearProjectDragStyles();
			});
			header.addEventListener("contextmenu", (e: MouseEvent) => {
				e.preventDefault();
				e.stopPropagation();
				this.openProjectContextMenu(e, project, [], workspace);
			});

			card.addEventListener("dragover", (e: DragEvent) => {
				if (!this.draggedIdea) return;
				e.preventDefault();
				if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
				card.addClass("is-note-drop-target");
			});
			card.addEventListener("dragleave", (e: DragEvent) => {
				const related = e.relatedTarget as Node | null;
				if (!related || !card.contains(related)) {
					card.removeClass("is-note-drop-target");
				}
			});
			card.addEventListener("drop", (e: DragEvent) => {
				if (!this.draggedIdea) return;
				e.preventDefault();
				e.stopPropagation();
				card.removeClass("is-note-drop-target");
				const ideasToMove =
					this.draggedIdeas.length > 0
						? [...this.draggedIdeas]
						: this.draggedIdea
							? [this.draggedIdea]
							: [];
				this.draggedIdea = null;
				this.draggedIdeas = [];
				this.finishDragCleanup(false);
				if (ideasToMove.length === 0) return;
				const allowed = getProjectWorkflowColumns(settings, project.folderName);
				void (async () => {
					for (const idea of ideasToMove) {
						const targetStatus = allowed.includes(idea.status)
							? idea.status
							: allowed[0] ?? settings.columns[0] ?? "Current";
						await this.plugin.vaultService.moveIdea({
							idea,
							targetStatus,
							targetProject: project,
							explicitGroupPath: undefined,
						});
					}
				})();
			});
		}

		const body = card.createDiv({ cls: "skyline-project-card-body" });
		if (cell.totalCount === 0) {
			body.createDiv({
				text: isUnassigned ? "No unassigned notes" : "No notes yet",
				cls: "skyline-project-card-empty",
			});
		} else {
			const previewLimit = settings.maxNotesPerCell;
			const expandKey = `project-notes:${row.key}`;
			const isExpanded = this.expandedCells.has(expandKey);
			const shouldLimit =
				previewLimit > 0 && !isExpanded && cell.totalCount > previewLimit;
			const limited = shouldLimit
				? limitCellForDisplay(cell, previewLimit, settings.noteSortBy)
				: null;
			const displayCell = limited ? limited.visibleCell : cell;
			this.renderCellContents(
				body,
				row,
				displayCell,
				workspace,
				renderGen,
				showContentOverride
			);

			if (limited && limited.hiddenCount > 0) {
				const moreBtn = card.createEl("button", {
					cls: "skyline-cell-expand-btn skyline-project-show-more",
					text: `Show ${limited.hiddenCount} more`,
					attr: {
						type: "button",
						"aria-label": `Show ${limited.hiddenCount} more notes in ${row.name}`,
					},
				});
				moreBtn.addEventListener("click", (e) => {
					e.stopPropagation();
					this.expandedCells.add(expandKey);
					this.render();
				});
			} else if (isExpanded && previewLimit > 0 && cell.totalCount > previewLimit) {
				const lessBtn = card.createEl("button", {
					cls: "skyline-cell-expand-btn skyline-project-show-more",
					text: "Show less",
					attr: {
						type: "button",
						"aria-label": `Show fewer notes in ${row.name}`,
					},
				});
				lessBtn.addEventListener("click", (e) => {
					e.stopPropagation();
					this.expandedCells.delete(expandKey);
					this.render();
				});
			}
		}

		this.renderAddNoteTrigger(
			card,
			isUnassigned ? "Add unassigned note" : `Add note in ${row.name}`,
			workspace,
			{
				projectId: project?.id ?? null,
				groupPath: "",
				status: defaultStatus,
			}
		);
	}

	private renderMobileProjectList(
		container: HTMLElement,
		workspace: SkylineWorkspaceModel
	): void {
		const model = workspace.ideasBoard;
		const scroll = container.createDiv({ cls: "skyline-mobile-projects" });
		this.boardScrollEl = scroll;

		if (
			model.rows.length === 0 ||
			(model.rows.length === 1 && model.rows[0]?.isUnassigned && model.totalItems === 0)
		) {
			this.renderEmptyProjectsCallout(scroll, workspace);
			return;
		}

		const orderedRows = orderProjectRowsForBoard(
			model.rows,
			this.plugin.settings.projectColumnOrder
		);
		const knownFolderNames = orderedRows
			.map((row) => row.projectFolderName)
			.filter((name): name is string => Boolean(name));
		const visibleStages = new Set(getProjectsStageColumns(this.plugin.settings, false));
		const completeStage = getCompleteWorkflowColumn(this.plugin.settings);
		for (const row of orderedRows) {
			const rowCard = scroll.createDiv({
				cls: `skyline-mobile-project-card ${row.project ? skylineColourClass(row.project.colour) : ""}`,
			});
			if (row.project) applySkylineColourStyle(rowCard, row.project.colour);
			const breakdownColumns = row.columns.filter(
				(col) => col === NEEDS_ATTENTION_COLUMN || visibleStages.has(col)
			);
			const visibleCount = breakdownColumns.reduce(
				(sum, col) => sum + (row.cells.get(col)?.totalCount ?? 0),
				0
			);
			const hiddenCompleteCount =
				!this.plugin.settings.projectsShowCompleteStage && !visibleStages.has(completeStage)
					? row.cells.get(completeStage)?.totalCount ?? 0
					: 0;
			const top = rowCard.createDiv({ cls: "skyline-mobile-project-top" });
			const titleWrap = top.createDiv({ cls: "skyline-mobile-project-title-wrap" });
			const iconSpan = titleWrap.createSpan({ cls: "skyline-row-icon" });
			setIcon(iconSpan, row.isUnassigned ? "inbox" : "folder");
			titleWrap.createSpan({ text: row.name, cls: "skyline-mobile-project-name" });

			const rightWrap = top.createDiv({ cls: "skyline-mobile-project-right" });
			if (row.project) {
				const openHubBtn = rightWrap.createEl("button", {
					cls: "clickable-icon skyline-row-action-btn",
					attr: {
						"aria-label": `Open ${row.name} project note`,
						title: "Open project note",
					},
				});
				setIcon(openHubBtn, "file-text");
				openHubBtn.addEventListener("click", (event) => {
					event.stopPropagation();
					void this.openProjectHubNote(row.project!, event.ctrlKey || event.metaKey);
				});
			}
			const countTitle =
				`${visibleCount} note${visibleCount === 1 ? "" : "s"} in visible stages` +
				(hiddenCompleteCount > 0
					? `; ${hiddenCompleteCount} more in ${completeStage}, hidden on this page`
					: "");
			rightWrap.createSpan({
				text: String(visibleCount),
				cls: "skyline-count-pill",
				attr: { title: countTitle },
			});
			const chevron = rightWrap.createSpan({ cls: "skyline-btn-icon" });
			setIcon(chevron, "chevron-right");

			if (row.project?.outcome) {
				rowCard.createDiv({
					text: row.project.outcome,
					cls: "skyline-matrix-project-outcome",
				});
			}

			if (breakdownColumns.length > 0) {
				const breakdown = rowCard.createDiv({ cls: "skyline-mobile-project-breakdown" });
				for (const col of breakdownColumns) {
					const count = row.cells.get(col)?.totalCount ?? 0;
					const chip = breakdown.createSpan({
						cls: `skyline-stage-chip ${count > 0 ? "has-items" : ""}`,
					});
					chip.createSpan({ text: col });
					chip.createSpan({ text: String(count), cls: "skyline-stage-chip-num" });
				}
			}

			if (row.project) {
				rowCard.addEventListener("contextmenu", (event) => {
					event.preventDefault();
					event.stopPropagation();
					this.openProjectContextMenu(event, row.project!, knownFolderNames);
				});
			}

			rowCard.addEventListener("click", () => {
				this.focusedRowKey = row.key;
				this.render();
			});
		}
		this.renderProjectsHiddenCompleteNotice(scroll, orderedRows);
	}

	private renderFocusedRowBoard(
		container: HTMLElement,
		workspace: SkylineWorkspaceModel,
		row: BoardRow,
		renderGen: number
	): void {
		const scroll = container.createDiv({ cls: "skyline-board-scroll is-focused" });
		this.boardScrollEl = scroll;

		const visibleStages = new Set(getProjectsStageColumns(this.plugin.settings, false));
		const columns = row.columns.filter(
			(col) => col === NEEDS_ATTENTION_COLUMN || visibleStages.has(col)
		);
		if (columns.length > 0) {
			const grid = scroll.createDiv({ cls: "skyline-grid" });
			grid.style.setProperty("--skyline-col-count", String(columns.length));

			const headerRow = grid.createDiv({ cls: "skyline-col-headers" });
			for (const col of columns) {
				this.renderStageHeaderCell(headerRow, col, [row]);
			}

			const cellsRow = grid.createDiv({ cls: "skyline-row-cells" });
			for (const col of columns) {
				const cell = row.cells.get(col);
				if (cell) {
					this.renderMatrixDataCell(cellsRow, row, cell, workspace, renderGen);
				} else {
					this.renderRestrictedMatrixCell(cellsRow, col, row);
				}
			}
		}
		this.renderProjectsHiddenCompleteNotice(scroll, [row]);
	}

	private renderMatrixBoard(
		container: HTMLElement,
		workspace: SkylineWorkspaceModel,
		renderGen: number
	): void {
		const model = workspace.ideasBoard;
		const settings = this.plugin.settings;
		const scroll = container.createDiv({ cls: "skyline-board-scroll is-matrix" });
		this.boardScrollEl = scroll;

		if (
			!model.rows.some((row) => !row.isUnassigned) &&
			model.totalItems === 0 &&
			this.searchQuery.trim().length === 0
		) {
			this.renderEmptyProjectsCallout(scroll, workspace);
			return;
		}

		// Projects are columns; workflow stages are rows.
		const selection = selectProjectBoardColumns(model.rows, settings);
		const isFocused = this.focusedRowKey !== null;
		const displayedRows = isFocused
			? model.rows.filter((row) => row.key === this.focusedRowKey)
			: selection.rows;
		if (displayedRows.length === 0) {
			this.renderEmptyProjectsCallout(scroll, workspace);
			return;
		}

		const hasAttention = displayedRows.some((row) =>
			row.cells.has(NEEDS_ATTENTION_COLUMN)
		);
		const stageColumns = getProjectsStageColumns(settings, hasAttention);
		const collapsedSet = new Set(settings.collapsedRows);
		const matrix = scroll.createDiv({ cls: "skyline-matrix skyline-matrix-projects" });
		matrix.style.setProperty("--skyline-col-count", String(displayedRows.length));

		const headerRow = matrix.createDiv({ cls: "skyline-matrix-header" });
		const corner = headerRow.createDiv({ cls: "skyline-matrix-corner" });
		this.renderProjectsMatrixCorner(
			corner,
			model,
			selection.rows,
			selection.hasOverflow,
			stageColumns,
			collapsedSet
		);

		const orderedProjectRows = displayedRows.filter((row) => !row.isUnassigned);
		for (const row of displayedRows) {
			const isOutsideTop =
				isFocused &&
				row.project !== null &&
				!selection.rows.some((selected) => selected.key === row.key);
			this.renderProjectColumnHeader(headerRow, row, workspace, {
				stageColumns,
				orderedProjectRows,
				orderedFolderNames: selection.orderedFolderNames,
				isOutsideTop,
			});
		}

		for (const stage of stageColumns) {
			const stageKey = projectsStageRowKey(stage);
			const isCollapsed =
				collapsedSet.has(stageKey) && !this.tempExpandedRows.has(stageKey);
			const matrixRow = matrix.createDiv({
				cls: `skyline-matrix-row skyline-stage-matrix-row ${isCollapsed ? "is-collapsed" : ""} ${
					this.tempExpandedRows.has(stageKey) ? "is-temp-expanded" : ""
				}`,
				attr: { "data-stage": stage },
			});

			if (isCollapsed) {
				this.renderStageRowHeader(matrixRow, stage, displayedRows, true);
				this.renderCollapsedStageSummary(matrixRow, stage, displayedRows);
				this.attachCollapsedStageRowExpand(
					matrixRow,
					stage,
					displayedRows,
					workspace,
					renderGen
				);
			} else {
				this.populateExpandedMatrixRow(
					matrixRow,
					stage,
					displayedRows,
					workspace,
					renderGen
				);
			}
		}

		this.renderProjectsHiddenCompleteNotice(matrix, displayedRows);
		if (!isFocused && selection.hasOverflow) {
			this.renderProjectsOverflowNotice(
				scroll,
				model.rows,
				displayedRows,
				selection.orderedFolderNames
			);
		}
	}

	private populateExpandedMatrixRow(
		matrixRow: HTMLElement,
		stage: string,
		displayedRows: BoardRow[],
		workspace: SkylineWorkspaceModel,
		renderGen: number
	): void {
		this.renderStageRowHeader(matrixRow, stage, displayedRows, false);
		for (const row of displayedRows) {
			const cell = row.cells.get(stage);
			if (cell) {
				this.renderMatrixDataCell(matrixRow, row, cell, workspace, renderGen);
			} else if (stage === NEEDS_ATTENTION_COLUMN) {
				this.renderMatrixDataCell(
					matrixRow,
					row,
					{
						rowKey: row.key,
						projectId: row.projectId,
						projectFolderName: row.projectFolderName,
						column: stage,
						isNeedsAttentionColumn: true,
						groups: [],
						ungroupedItems: [],
						totalCount: 0,
					},
					workspace,
					renderGen
				);
			} else {
				this.renderRestrictedMatrixCell(matrixRow, stage, row);
			}
		}
	}

	private clearSpringExpandTimer(): void {
		if (this.springExpandTimer !== null) {
			window.clearTimeout(this.springExpandTimer);
			this.springExpandTimer = null;
		}
		this.springExpandRowKey = null;
	}

	private finishDragCleanup(rerenderIfTempExpanded: boolean): boolean {
		this.clearSpringExpandTimer();
		const hadTemp = this.tempExpandedRows.size > 0;
		this.tempExpandedRows.clear();
		this.contentEl
			.querySelectorAll(".is-spring-hover")
			.forEach((el) => el.removeClass("is-spring-hover"));
		if (hadTemp && rerenderIfTempExpanded) {
			this.render();
		}
		return hadTemp;
	}

	private renderStageHeaderCell(
		parent: HTMLElement,
		col: string,
		visibleRows: BoardRow[]
	): void {
		const completeStage = getCompleteWorkflowColumn(this.plugin.settings);
		const isNeedsAttention = col === NEEDS_ATTENTION_COLUMN;
		const isComplete = col === completeStage;

		let colCount = 0;
		for (const r of visibleRows) {
			colCount += r.cells.get(col)?.totalCount ?? 0;
		}

		const colHeader = parent.createDiv({
			cls: `skyline-col-header ${isNeedsAttention ? "is-attention" : ""} ${isComplete ? "is-complete" : ""}`,
		});
		if (!isNeedsAttention) {
			colHeader.addEventListener("contextmenu", (event) => {
				event.preventDefault();
				event.stopPropagation();
				this.openColumnContextMenu(event, col);
			});
		}

		const titleGroup = colHeader.createDiv({ cls: "skyline-col-header-title" });
		const iconSpan = titleGroup.createSpan({
			cls: `skyline-col-status-icon ${isNeedsAttention ? "is-attention" : ""} ${isComplete ? "is-complete" : ""}`,
		});
		setIcon(iconSpan, stageIconForColumn(col, isComplete, isNeedsAttention));

		if (isNeedsAttention) {
			colHeader.setAttr(
				"title",
				"Notes whose status is not configured globally or is disabled for their project."
			);
		} else if (isComplete) {
			colHeader.setAttr(
				"title",
				"Complete column: stamps completed date when notes arrive here."
			);
		}

		titleGroup.createSpan({ text: col, cls: "skyline-col-name" });

		const rightGroup = colHeader.createDiv({ cls: "skyline-col-header-right" });
		this.renderNoteActionButtons(rightGroup, colHeader, col, { column: col });
		rightGroup.createSpan({ text: String(colCount), cls: "skyline-count-pill" });
	}

	private renderProjectsMatrixCorner(
		corner: HTMLElement,
		model: { rows: BoardRow[] },
		selectedRows: BoardRow[],
		hasOverflow: boolean,
		stageColumns: string[],
		collapsedSet: Set<string>
	): void {
		const totalProjects = model.rows.filter((row) => !row.isUnassigned).length;
		const shownProjects = selectedRows.filter((row) => !row.isUnassigned).length;
		if (model.rows.length > 1) {
			const orderedRows = orderProjectRowsForBoard(
				model.rows,
				this.plugin.settings.projectColumnOrder
			);
			const focusSelect = corner.createEl("select", {
				cls: "dropdown skyline-focus-select skyline-matrix-project-select",
				attr: {
					"aria-label": "Focus project",
					title: hasOverflow
						? `Focus a project (showing ${shownProjects} of ${totalProjects} projects). Projects beyond the column limit are listed here.`
						: "Focus a project",
				},
			});
			focusSelect.createEl("option", { value: "", text: "All projects" });
			for (const r of orderedRows) {
				focusSelect.createEl("option", { value: r.key, text: r.name });
			}
			focusSelect.value = this.focusedRowKey ?? "";
			focusSelect.addEventListener("change", () => {
				this.focusedRowKey = focusSelect.value || null;
				this.render();
			});
		} else {
			corner.createSpan({ text: "Stages", cls: "skyline-matrix-corner-label" });
		}

		if (stageColumns.length > 1) {
			const stageKeys = stageColumns.map((stage) => projectsStageRowKey(stage));
			const allCollapsed = stageKeys.every((key) => collapsedSet.has(key));
			const toggleStagesBtn = corner.createEl("button", {
				cls: "clickable-icon skyline-icon-btn skyline-matrix-collapse-all-btn",
				attr: {
					type: "button",
					"aria-label": allCollapsed
						? "Expand all stage rows"
						: "Collapse all stage rows",
					title: allCollapsed
						? "Expand all stage rows"
						: "Collapse all stage rows",
				},
			});
			setIcon(toggleStagesBtn, allCollapsed ? "chevrons-up-down" : "chevrons-down-up");
			toggleStagesBtn.addEventListener("click", () => {
				void (async () => {
					const stageKeySet = new Set(stageKeys);
					const remaining = this.plugin.settings.collapsedRows.filter(
						(key) => !stageKeySet.has(key)
					);
					this.plugin.settings.collapsedRows = allCollapsed
						? remaining
						: [...remaining, ...stageKeys];
					await this.plugin.saveSettingsWithoutRefresh();
					this.render();
				})();
			});
		}
	}

	private renderProjectColumnHeader(
		parent: HTMLElement,
		row: BoardRow,
		workspace: SkylineWorkspaceModel,
		options: {
			stageColumns: string[];
			orderedProjectRows: BoardRow[];
			orderedFolderNames: string[];
			isOutsideTop: boolean;
		}
	): void {
		const isFocused = this.focusedRowKey === row.key;
		const folderName = row.project?.folderName ?? null;
		const canDrag =
			!Platform.isMobile &&
			!isFocused &&
			folderName !== null &&
			options.orderedProjectRows.length > 1;
		const header = parent.createDiv({
			cls: `skyline-col-header skyline-project-column-header ${
				row.project ? skylineColourClass(row.project.colour) : ""
			} ${options.isOutsideTop ? "is-outside-top" : ""}`,
		});
		if (row.project) applySkylineColourStyle(header, row.project.colour);

		const top = header.createDiv({ cls: "skyline-project-column-top" });
		const titleGroup = top.createDiv({ cls: "skyline-project-column-title" });

		let dragHandle: HTMLElement | null = null;
		if (canDrag) {
			dragHandle = titleGroup.createSpan({
				cls: "skyline-project-drag-handle",
				attr: {
					draggable: "true",
					title: "Drag to reorder project column",
				},
			});
			setIcon(dragHandle, "grip-vertical");
		}

		const icon = titleGroup.createSpan({ cls: "skyline-project-column-icon" });
		setIcon(icon, row.isUnassigned ? "inbox" : "folder");
		titleGroup.createSpan({
			text: row.name,
			cls: "skyline-project-column-name",
			attr: { title: row.name },
		});
		const visibleCount = options.stageColumns.reduce(
			(sum, stage) => sum + (row.cells.get(stage)?.totalCount ?? 0),
			0
		);
		const hiddenCount = Math.max(0, row.totalItems - visibleCount);
		top.createSpan({
			text: String(visibleCount),
			cls: "skyline-count-pill",
			attr: {
				title:
					`${visibleCount} note${visibleCount === 1 ? "" : "s"} across ${
						options.stageColumns.length
					} visible stage${options.stageColumns.length === 1 ? "" : "s"}` +
					(hiddenCount > 0 ? ` (${hiddenCount} in hidden stages)` : ""),
			},
		});

		if (row.project?.status === "archived" || options.isOutsideTop) {
			const badges = header.createDiv({ cls: "skyline-project-column-badges" });
			if (row.project?.status === "archived") {
				badges.createSpan({ text: "Archived", cls: "skyline-badge" });
			}
			if (options.isOutsideTop) {
				badges.createSpan({
					text: "Outside top columns",
					cls: "skyline-badge skyline-badge-outside",
					attr: {
						title: "This project is beyond the Projects page column limit. Use the pin button or the project context menu to move it to the first column.",
					},
				});
			}
		}

		if (row.project?.outcome) {
			header.createDiv({
				text: row.project.outcome,
				cls: "skyline-matrix-project-outcome skyline-project-column-outcome",
				attr: { title: row.project.outcome },
			});
		}

		const actions = header.createDiv({
			cls: "skyline-matrix-project-actions skyline-project-column-actions",
		});

		if (row.project !== null) {
			const openHubBtn = actions.createEl("button", {
				cls: "clickable-icon skyline-row-action-btn",
				attr: {
					type: "button",
					"aria-label": `Open ${row.name} project note`,
					title: "Open project note",
				},
			});
			setIcon(openHubBtn, "file-text");
			openHubBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				void this.openProjectHubNote(row.project!, e.ctrlKey || e.metaKey);
			});

			const newGroupBtn = actions.createEl("button", {
				cls: "clickable-icon skyline-row-action-btn",
				attr: {
					type: "button",
					"aria-label": `New group in ${row.name}`,
					title: "New group folder",
				},
			});
			setIcon(newGroupBtn, "folder-plus");
			newGroupBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.promptCreateGroup(row.project!.folderName, "");
			});

			const editProjBtn = actions.createEl("button", {
				cls: "clickable-icon skyline-row-action-btn",
				attr: {
					type: "button",
					"aria-label": `Edit project ${row.name}`,
					title: "Edit project outcome or status",
				},
			});
			setIcon(editProjBtn, "pencil");
			editProjBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				new ProjectModal(
					this.app,
					this.plugin.vaultService,
					row.project,
					(folderName, renamedFrom) =>
						void this.handleProjectSaved(folderName, renamedFrom),
					(proj) => this.confirmDeleteProject(proj)
				).open();
			});
		}

		const quickAddRowBtn = actions.createEl("button", {
			cls: "clickable-icon skyline-row-action-btn",
			attr: {
				type: "button",
				"aria-label": `Add note to ${row.name}`,
				title: "Add note to this project",
			},
		});
		setIcon(quickAddRowBtn, "plus");
		quickAddRowBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			new QuickAddIdeaModal(
				this.app,
				this.plugin.vaultService,
				this.plugin.settings,
				workspace.activeProjects,
				workspace.projectGroups,
				{ projectId: row.projectId },
				() => this.render()
			).open();
		});

		if (options.isOutsideTop && row.project) {
			const pinFirstBtn = actions.createEl("button", {
				cls: "clickable-icon skyline-row-action-btn",
				attr: {
					type: "button",
					"aria-label": `Move ${row.name} to the first column`,
					title: "Keep on board (move to first column)",
				},
			});
			setIcon(pinFirstBtn, "pin");
			pinFirstBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				const order = pinProjectColumnFirst(
					this.plugin.settings.projectColumnOrder,
					options.orderedFolderNames,
					row.project!.folderName
				);
				void this.saveProjectColumnOrder(order);
			});
		}

		const focusBtn = actions.createEl("button", {
			cls: "clickable-icon skyline-row-action-btn",
			attr: {
				type: "button",
				"aria-label": isFocused ? "Show all projects" : `Focus on ${row.name}`,
				title: isFocused ? "Show all projects" : "Focus on this project",
			},
		});
		setIcon(focusBtn, isFocused ? "minimize-2" : "maximize-2");
		focusBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			this.focusedRowKey = isFocused ? null : row.key;
			this.render();
		});

		if (row.project) {
			header.addEventListener("contextmenu", (e) => {
				e.preventDefault();
				e.stopPropagation();
				this.openProjectContextMenu(e, row.project!, options.orderedFolderNames);
			});
		}

		if (canDrag && dragHandle && folderName) {
			const draggedName = folderName;
			dragHandle.addEventListener("dragstart", (event: DragEvent) => {
				event.stopPropagation();
				this.draggedProjectColumn = draggedName;
				header.addClass("is-dragging");
				dragHandle?.addClass("is-dragging");
				if (event.dataTransfer) {
					event.dataTransfer.effectAllowed = "move";
					event.dataTransfer.setData("text/plain", draggedName);
					event.dataTransfer.setDragImage(header, 24, 24);
				}
			});
			dragHandle.addEventListener("dragend", () => {
				this.finishProjectColumnDrag();
			});
		}

		if (
			!Platform.isMobile &&
			!isFocused &&
			folderName !== null &&
			options.orderedFolderNames.length > 1
		) {
			const targetName = folderName;
			const dropPlacement = (event: DragEvent): "before" | "after" => {
				const rect = header.getBoundingClientRect();
				return event.clientX < rect.left + rect.width / 2 ? "before" : "after";
			};
			header.addEventListener("dragover", (event: DragEvent) => {
				if (!this.draggedProjectColumn || this.draggedProjectColumn === targetName) return;
				event.preventDefault();
				event.stopPropagation();
				if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
				this.clearProjectColumnDropIndicators();
				const placement = dropPlacement(event);
				header.addClass(
					placement === "before" ? "is-project-drop-before" : "is-project-drop-after"
				);
			});
			header.addEventListener("dragleave", (event: DragEvent) => {
				const related = event.relatedTarget as Node | null;
				if (!related || !header.contains(related)) {
					header.removeClass("is-project-drop-before", "is-project-drop-after");
				}
			});
			header.addEventListener("drop", (event: DragEvent) => {
				const dragged = this.draggedProjectColumn;
				if (!dragged || dragged === targetName) return;
				event.preventDefault();
				event.stopPropagation();
				const placement = dropPlacement(event);
				const nextOrder = reorderProjectColumnOrder(
					this.plugin.settings.projectColumnOrder,
					options.orderedFolderNames,
					dragged,
					targetName,
					placement
				);
				this.finishProjectColumnDrag();
				void this.saveProjectColumnOrder(nextOrder);
			});
		}
	}

	private clearProjectColumnDropIndicators(): void {
		this.contentEl
			.querySelectorAll(".is-project-drop-before, .is-project-drop-after")
			.forEach((el) => el.removeClass("is-project-drop-before", "is-project-drop-after"));
	}

	private finishProjectColumnDrag(): void {
		this.draggedProjectColumn = null;
		this.contentEl
			.querySelectorAll(
				".skyline-project-column-header.is-dragging, .skyline-project-drag-handle.is-dragging"
			)
			.forEach((el) => el.removeClass("is-dragging"));
		this.clearProjectColumnDropIndicators();
	}

	private async saveProjectColumnOrder(order: string[]): Promise<void> {
		this.plugin.settings.projectColumnOrder = order;
		await this.plugin.saveSettingsWithoutRefresh();
		this.render();
	}

	private renderStageRowHeader(
		parent: HTMLElement,
		stage: string,
		visibleRows: BoardRow[],
		isCollapsed: boolean
	): void {
		const isNeedsAttention = stage === NEEDS_ATTENTION_COLUMN;
		const isComplete = stage === getCompleteWorkflowColumn(this.plugin.settings);

		let stageCount = 0;
		for (const r of visibleRows) {
			stageCount += r.cells.get(stage)?.totalCount ?? 0;
		}

		const stageHeader = parent.createDiv({
			cls: `skyline-matrix-stage-header ${isNeedsAttention ? "is-attention" : ""} ${
				isComplete ? "is-complete" : ""
			}`,
		});
		if (!isNeedsAttention) {
			stageHeader.addEventListener("contextmenu", (event) => {
				event.preventDefault();
				event.stopPropagation();
				this.openColumnContextMenu(event, stage);
			});
		}
		if (isNeedsAttention) {
			stageHeader.setAttr(
				"title",
				"Notes whose status is not configured globally or is disabled for their project."
			);
		} else if (isComplete) {
			stageHeader.setAttr(
				"title",
				"Complete column: stamps completed date when notes arrive here."
			);
		}

		const top = stageHeader.createDiv({ cls: "skyline-stage-row-top" });
		const toggle = top.createDiv({
			cls: "skyline-row-header-left skyline-stage-row-toggle",
			attr: {
				role: "button",
				tabindex: "0",
				"aria-expanded": isCollapsed ? "false" : "true",
				"aria-label": `${isCollapsed ? "Expand" : "Collapse"} ${stage} stage row`,
			},
		});
		const chevron = toggle.createSpan({ cls: "skyline-row-chevron" });
		setIcon(chevron, isCollapsed ? "chevron-right" : "chevron-down");

		const iconSpan = toggle.createSpan({
			cls: `skyline-col-status-icon ${isNeedsAttention ? "is-attention" : ""} ${
				isComplete ? "is-complete" : ""
			}`,
		});
		setIcon(iconSpan, stageIconForColumn(stage, isComplete, isNeedsAttention));
		toggle.createSpan({ text: stage, cls: "skyline-row-title skyline-stage-row-name" });

		const toggleCollapse = () => {
			void this.toggleRowCollapse(projectsStageRowKey(stage));
		};
		toggle.addEventListener("click", toggleCollapse);
		toggle.addEventListener("keydown", (event) => {
			if (event.key === "Enter" || event.key === " ") {
				event.preventDefault();
				toggleCollapse();
			}
		});

		top.createSpan({
			text: String(stageCount),
			cls: "skyline-count-pill",
			attr: {
				title: `${stageCount} note${stageCount === 1 ? "" : "s"} in ${stage} across the visible projects`,
			},
		});

		const actions = stageHeader.createDiv({ cls: "skyline-stage-row-actions" });
		this.renderNoteActionButtons(actions, actions, stage, { column: stage });
		if (this.activeColumnSearchCol === stage) {
			stageHeader.addClass("has-open-popover");
		}
	}

	private renderCollapsedStageSummary(
		parent: HTMLElement,
		stage: string,
		displayedRows: BoardRow[]
	): void {
		const summary = parent.createDiv({
			cls: "skyline-matrix-collapsed-summary skyline-stage-collapsed-summary",
		});
		const counts = displayedRows.map((row) => ({
			row,
			count: row.cells.get(stage)?.totalCount ?? 0,
		}));
		const total = counts.reduce((sum, entry) => sum + entry.count, 0);
		if (total === 0) {
			summary.createSpan({
				cls: "skyline-collapsed-stage-empty",
				text: `No notes in ${stage}`,
			});
			return;
		}
		for (const { row, count } of counts) {
			if (count <= 0) continue;
			const chip = summary.createSpan({ cls: "skyline-stage-chip has-items" });
			chip.createSpan({ text: row.name, cls: "skyline-stage-chip-name" });
			chip.createSpan({ text: String(count), cls: "skyline-stage-chip-num" });
		}
	}

	private attachCollapsedStageRowExpand(
		matrixRow: HTMLElement,
		stage: string,
		displayedRows: BoardRow[],
		workspace: SkylineWorkspaceModel,
		renderGen: number
	): void {
		const stageKey = projectsStageRowKey(stage);
		matrixRow.addEventListener("dragover", (e: DragEvent) => {
			if (!this.draggedIdea || !matrixRow.hasClass("is-collapsed")) return;
			e.preventDefault();
			if (e.dataTransfer) {
				e.dataTransfer.dropEffect = "move";
			}
			matrixRow.addClass("is-spring-hover");
			if (this.springExpandRowKey !== stageKey) {
				this.clearSpringExpandTimer();
				this.springExpandRowKey = stageKey;
				this.springExpandTimer = window.setTimeout(() => {
					this.springExpandTimer = null;
					this.springExpandRowKey = null;
					if (!this.draggedIdea || !matrixRow.isConnected) return;
					this.tempExpandedRows.add(stageKey);
					matrixRow.removeClass("is-collapsed", "is-spring-hover");
					matrixRow.addClass("is-temp-expanded");
					matrixRow.empty();
					this.populateExpandedMatrixRow(
						matrixRow,
						stage,
						displayedRows,
						workspace,
						renderGen
					);
				}, 200);
			}
		});

		matrixRow.addEventListener("dragleave", (e: DragEvent) => {
			const related = e.relatedTarget as Node | null;
			if (!related || !matrixRow.contains(related)) {
				matrixRow.removeClass("is-spring-hover");
				if (this.springExpandRowKey === stageKey) {
					this.clearSpringExpandTimer();
				}
			}
		});
	}

	private renderProjectsHiddenCompleteNotice(
		parent: HTMLElement,
		rows: readonly BoardRow[]
	): void {
		const settings = this.plugin.settings;
		const completeStage = getCompleteWorkflowColumn(settings);
		if (settings.projectsShowCompleteStage) return;
		if (!settings.columns.includes(completeStage)) return;
		if (settings.hiddenColumns.includes(completeStage)) return;

		let hiddenCount = 0;
		for (const row of rows) {
			hiddenCount += row.cells.get(completeStage)?.totalCount ?? 0;
		}
		const singular = hiddenCount === 1;
		const detail =
			hiddenCount > 0
				? ` ${hiddenCount} note${singular ? "" : "s"} in ${completeStage} ${
						singular ? "is" : "are"
					} safely kept and will appear when you show ${completeStage}.`
				: ` Show ${completeStage} whenever you need it.`;

		const notice = parent.createDiv({ cls: "skyline-projects-stage-notice" });
		const icon = notice.createSpan({ cls: "skyline-notice-icon" });
		setIcon(icon, "archive");
		notice.createSpan({
			cls: "skyline-projects-stage-notice-text",
			text: `${completeStage} is hidden on the Projects page to keep the board focused.${detail}`,
		});
		const showBtn = notice.createEl("button", {
			cls: "skyline-btn-ghost skyline-stage-notice-btn",
			text: `Show ${completeStage}`,
			attr: {
				type: "button",
				"aria-label": `Show ${completeStage} stage row on the Projects page`,
			},
		});
		showBtn.addEventListener("click", () => {
			void (async () => {
				settings.projectsShowCompleteStage = true;
				await this.plugin.saveSettingsWithoutRefresh();
				this.render();
			})();
		});
	}

	private renderProjectsOverflowNotice(
		parent: HTMLElement,
		allRows: BoardRow[],
		displayedRows: BoardRow[],
		orderedFolderNames: string[]
	): void {
		const shownFolderNames = new Set(
			displayedRows
				.map((row) => row.projectFolderName)
				.filter((name): name is string => Boolean(name))
		);
		const outside = orderedFolderNames.filter((name) => !shownFolderNames.has(name));
		if (outside.length === 0) return;
		const shownProjects = displayedRows.filter((row) => !row.isUnassigned).length;
		const labelForFolder = new Map<string, string>();
		for (const row of allRows) {
			if (row.projectFolderName) labelForFolder.set(row.projectFolderName, row.name);
		}

		const notice = parent.createDiv({ cls: "skyline-projects-overflow-notice" });
		const icon = notice.createSpan({ cls: "skyline-notice-icon" });
		setIcon(icon, "info");
		notice.createSpan({
			cls: "skyline-projects-overflow-text",
			text: `Showing the top ${shownProjects} of ${orderedFolderNames.length} projects. Choose a project to bring it to the first column:`,
		});
		const select = notice.createEl("select", {
			cls: "dropdown skyline-projects-overflow-select",
			attr: { "aria-label": "Bring another project onto the Projects board" },
		});
		select.createEl("option", { value: "", text: "Choose a project..." });
		for (const folderName of outside) {
			select.createEl("option", {
				value: folderName,
				text: labelForFolder.get(folderName) ?? folderName,
			});
		}
		select.addEventListener("change", () => {
			const folderName = select.value;
			if (!folderName) return;
			const order = pinProjectColumnFirst(
				this.plugin.settings.projectColumnOrder,
				orderedFolderNames,
				folderName
			);
			void this.saveProjectColumnOrder(order);
		});
	}

	private renderRestrictedMatrixCell(
		parent: HTMLElement,
		column: string,
		row?: BoardRow
	): void {
		const cellEl = parent.createDiv({ cls: "skyline-matrix-cell is-restricted" });
		const mobileColLabel = cellEl.createDiv({ cls: "skyline-cell-mobile-header" });
		mobileColLabel.createSpan({ text: column, cls: "skyline-cell-mobile-col" });
		cellEl.createDiv({
			text: "Not used by this project",
			cls: "skyline-restricted-cell-label",
			attr: {
				title: `${row ? `${row.name} does not use` : "This project does not use"} the "${column}" stage. Adjust project workflow columns in Skyline settings.`,
			},
		});
	}

	private renderMatrixDataCell(
		parent: HTMLElement,
		row: BoardRow,
		cell: BoardCell,
		workspace: SkylineWorkspaceModel,
		renderGen: number
	): void {
		const cellEl = parent.createDiv({
			cls: `skyline-matrix-cell ${cell.isNeedsAttentionColumn ? "is-attention" : ""}`,
		});

		const mobileColLabel = cellEl.createDiv({ cls: "skyline-cell-mobile-header" });
		mobileColLabel.createSpan({ text: cell.column, cls: "skyline-cell-mobile-col" });
		mobileColLabel.createSpan({ text: String(cell.totalCount), cls: "skyline-col-count" });

		if (!cell.isNeedsAttentionColumn) {
			this.attachDropTarget(cellEl, {
				targetStatus: cell.column,
				targetProject: row.project,
				explicitGroupPath: undefined,
			});
		}

		if (cell.totalCount === 0 && cell.isNeedsAttentionColumn) {
			const clear = cellEl.createDiv({ cls: "skyline-attention-clear" });
			const clearIcon = clear.createSpan({ cls: "skyline-attention-clear-icon" });
			setIcon(clearIcon, "check-circle-2");
			clear.createSpan({ text: "All clear" });
			return;
		}

		if (cell.totalCount === 0 && !cell.isNeedsAttentionColumn) {
			const emptyAdd = cellEl.createEl("button", {
				cls: "skyline-matrix-empty-add",
				attr: {
					type: "button",
					"aria-label": `Add note in ${row.name} (${cell.column})`,
				},
			});
			const plusIcon = emptyAdd.createSpan({ cls: "skyline-btn-icon" });
			setIcon(plusIcon, "plus");
			emptyAdd.createSpan({ text: "Add note" });
			emptyAdd.addEventListener("click", (e) => {
				e.stopPropagation();
				this.openNewNoteModal(workspace, {
					projectId: row.project?.id ?? null,
					groupPath: "",
					status: cell.column,
				});
			});
			return;
		}

		const maxNotes = this.plugin.settings.maxNotesPerCell;
		const cellExpandKey = `${row.key}::${cell.column}`;
		const isCellExpanded = this.expandedCells.has(cellExpandKey);
		const shouldLimit = maxNotes > 0 && !isCellExpanded && cell.totalCount > maxNotes;

		if (shouldLimit) {
			const { visibleCell, hiddenCount } = limitCellForDisplay(
				cell,
				maxNotes,
				this.columnSortBy.get(cell.column) ?? this.plugin.settings.noteSortBy
			);
			this.renderCellContents(cellEl, row, visibleCell, workspace, renderGen);
			if (hiddenCount > 0) {
				const moreBtn = cellEl.createEl("button", {
					cls: "skyline-cell-expand-btn",
					text: `Show ${hiddenCount} more`,
					attr: {
						type: "button",
						"aria-label": `Show ${hiddenCount} more notes in ${row.name} (${cell.column})`,
					},
				});
				moreBtn.addEventListener("click", (e) => {
					e.stopPropagation();
					this.expandedCells.add(cellExpandKey);
					this.render();
				});
			}
		} else {
			this.renderCellContents(cellEl, row, cell, workspace, renderGen);
			if (maxNotes > 0 && isCellExpanded && cell.totalCount > maxNotes) {
				const lessBtn = cellEl.createEl("button", {
					cls: "skyline-cell-expand-btn",
					text: "Show less",
					attr: {
						type: "button",
						"aria-label": `Show fewer notes in ${row.name} (${cell.column})`,
					},
				});
				lessBtn.addEventListener("click", (e) => {
					e.stopPropagation();
					this.expandedCells.delete(cellExpandKey);
					this.render();
				});
			}
		}

		if (!cell.isNeedsAttentionColumn) {
			this.renderAddNoteTrigger(
				cellEl,
				`Add note in ${row.name} (${cell.column})`,
				workspace,
				{
					projectId: row.project?.id ?? null,
					groupPath: "",
					status: cell.column,
				}
			);
		}
	}

	private renderCellContents(
		cellEl: HTMLElement,
		row: BoardRow,
		cell: BoardCell,
		workspace: SkylineWorkspaceModel,
		renderGen: number,
		showContentOverride?: boolean
	): void {
		const bodyEl = cellEl.createDiv({ cls: "skyline-cell-body" });
		const contentOverride = showContentOverride ?? this.columnShowContent.get(cell.column);

		if (cell.groups.length === 0) {
			for (const idea of cell.ungroupedItems) {
				this.renderIdeaCard(bodyEl, idea, workspace, renderGen, {
					showContentOverride: contentOverride,
				});
			}
		} else {
			for (const groupNode of cell.groups) {
				this.renderGroupBranch(
					bodyEl,
					row,
					cell,
					groupNode,
					workspace,
					renderGen,
					showContentOverride
				);
			}

			if (cell.ungroupedItems.length > 0) {
				const ungroupedBox = bodyEl.createDiv({ cls: "skyline-ungrouped-section" });
				if (!cell.isNeedsAttentionColumn) {
					this.attachDropTarget(ungroupedBox, {
						targetStatus: cell.column,
						targetProject: row.project,
						explicitGroupPath: "",
					});
				}
				const ungroupedHeader = ungroupedBox.createDiv({
					cls: "skyline-ungrouped-header",
				});
				ungroupedHeader.createSpan({
					text: "Ungrouped",
					cls: "skyline-ungrouped-label",
				});
				ungroupedHeader.createSpan({
					text: String(cell.ungroupedItems.length),
					cls: "skyline-group-count",
				});

				const ungroupedCards = ungroupedBox.createDiv({
					cls: "skyline-ungrouped-cards",
				});
				for (const idea of cell.ungroupedItems) {
					this.renderIdeaCard(ungroupedCards, idea, workspace, renderGen, {
						showContentOverride: contentOverride,
					});
				}
			}
		}
	}

	private renderEmptyProjectsCallout(
		parent: HTMLElement,
		workspace: SkylineWorkspaceModel
	): void {
		const empty = parent.createDiv({ cls: "skyline-empty-board" });
		const iconEl = empty.createDiv({ cls: "skyline-empty-icon" });
		const hasVisibleProjectRow = workspace.ideasBoard.rows.some((row) => !row.isUnassigned);
		if (workspace.projects.length > 0 && !hasVisibleProjectRow) {
			setIcon(iconEl, "eye-off");
			empty.createEl("h3", { text: "No visible projects" });
			empty.createEl("p", {
				text: "Show hidden projects under Settings → Skyline → Projects and visibility, or enable archived projects in settings.",
			});
			return;
		}
		setIcon(iconEl, "sparkles");
		empty.createEl("h3", { text: "Your Projects board is ready" });
		empty.createEl("p", {
			text: `Create your first project under "${this.plugin.settings.rootFolder || "/"}", or capture an unassigned note right away.`,
		});
		const btns = empty.createDiv({ cls: "skyline-empty-actions" });
		const projBtn = btns.createEl("button", {
			text: "Create first project",
			cls: "mod-cta",
		});
		projBtn.addEventListener("click", () => {
			new ProjectModal(
				this.app,
				this.plugin.vaultService,
				null,
				(folderName, renamedFrom, isNewProject) => {
					void this.handleProjectSaved(folderName, renamedFrom, isNewProject);
				}
			).open();
		});
		const itemBtn = btns.createEl("button", { text: "New note" });
		itemBtn.addEventListener("click", () => {
			new QuickAddIdeaModal(
				this.app,
				this.plugin.vaultService,
				this.plugin.settings,
				workspace.activeProjects,
				workspace.projectGroups,
				{},
				() => this.render()
			).open();
		});
	}

	private renderGroupBranch(
		parent: HTMLElement,
		row: BoardRow,
		cell: BoardCell,
		node: GroupTreeNode,
		workspace: SkylineWorkspaceModel,
		renderGen: number,
		showContentOverride?: boolean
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
		togglePart.createSpan({
			text: String(node.subtreeCount),
			cls: "skyline-group-count",
		});

		togglePart.addEventListener("click", (e) => {
			e.stopPropagation();
			void this.toggleGroupCollapse(collapseKey);
		});

		const groupActions = headerEl.createDiv({ cls: "skyline-group-actions" });
		if (!cell.isNeedsAttentionColumn && row.project !== null) {
			const addBtn = groupActions.createEl("button", {
				cls: "clickable-icon skyline-group-btn",
				attr: {
					"aria-label": `Add note in ${node.name}`,
					title: `Add note in ${node.fullPath}`,
				},
			});
			setIcon(addBtn, "plus");
			addBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				this.openNewNoteModal(workspace, {
					projectId: row.project?.id ?? null,
					groupPath: node.fullPath,
					status: cell.column,
				});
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
				this.openGroupContextMenu(e, row, cell.column, node, workspace);
			});

			headerEl.addEventListener("contextmenu", (e) => {
				e.preventDefault();
				e.stopPropagation();
				this.openGroupContextMenu(e, row, cell.column, node, workspace);
			});
		}

		if (!isCollapsed) {
			const contentEl = branchEl.createDiv({ cls: "skyline-group-content" });

			for (const idea of node.directItems) {
				this.renderIdeaCard(contentEl, idea, workspace, renderGen, {
					showContentOverride:
						showContentOverride ?? this.columnShowContent.get(cell.column),
				});
			}

			for (const child of node.children) {
				this.renderGroupBranch(
					contentEl,
					row,
					cell,
					child,
					workspace,
					renderGen,
					showContentOverride
				);
			}
		}
	}

	private openNewNoteModal(
		workspace: SkylineWorkspaceModel,
		defaults: QuickAddIdeaDefaults = {}
	): void {
		new QuickAddIdeaModal(
			this.app,
			this.plugin.vaultService,
			this.plugin.settings,
			workspace.activeProjects,
			workspace.projectGroups,
			defaults,
			() => this.render()
		).open();
	}

	private renderAddNoteTrigger(
		parent: HTMLElement,
		ariaLabel: string,
		workspace: SkylineWorkspaceModel,
		defaults: QuickAddIdeaDefaults
	): void {
		const addTrigger = parent.createEl("button", {
			cls: "skyline-inline-add-trigger",
			attr: {
				type: "button",
				"aria-label": ariaLabel,
			},
		});
		const icon = addTrigger.createSpan({ cls: "skyline-btn-icon" });
		setIcon(icon, "plus");
		addTrigger.createSpan({ text: "Add note" });
		addTrigger.addEventListener("click", (e) => {
			e.stopPropagation();
			this.openNewNoteModal(workspace, defaults);
		});
	}

	private renderIdeaCard(
		parent: HTMLElement,
		idea: SkylineIdea,
		workspace: SkylineWorkspaceModel,
		renderGen: number,
		options?: { isPrioritiesView?: boolean; showContentOverride?: boolean }
	): void {
		const isPrioritiesView = options?.isPrioritiesView ?? false;
		const effectiveShowContent =
			options?.showContentOverride ?? this.plugin.settings.showNoteContent;
		const shouldShowContent =
			effectiveShowContent || this.expandedCardPaths.has(idea.path);
		const isDraggable = !Platform.isMobile && !isPrioritiesView;

		const isSelected = this.selectedIdeaPaths.has(idea.path);
		const cardEl = parent.createDiv({
			cls: `skyline-card ${skylineColourClass(idea.colour)} ${
				isSelected ? "is-selected" : ""
			}`,
			attr: { draggable: isDraggable ? "true" : "false" },
		});
		applySkylineColourStyle(cardEl, idea.colour);

		if (isDraggable) {
			cardEl.addEventListener("dragstart", (e: DragEvent) => {
				e.stopPropagation();
				this.draggedIdea = idea;
				if (this.selectedIdeaPaths.has(idea.path) && this.selectedIdeaPaths.size > 1) {
					this.draggedIdeas = workspace.allIdeas.filter((i) =>
						this.selectedIdeaPaths.has(i.path)
					);
				} else {
					this.draggedIdeas = [idea];
				}
				cardEl.addClass("is-dragging");
				if (e.dataTransfer) {
					e.dataTransfer.effectAllowed = "move";
					e.dataTransfer.setData("text/plain", idea.path);
				}
			});
			cardEl.addEventListener("dragend", () => {
				this.draggedIdea = null;
				this.draggedIdeas = [];
				cardEl.removeClass("is-dragging");
				this.contentEl
					.querySelectorAll(".is-drop-target")
					.forEach((el) => el.removeClass("is-drop-target"));
				this.finishDragCleanup(true);
			});
		}

		const topRow = cardEl.createDiv({ cls: "skyline-card-top" });
		const titleWrap = topRow.createDiv({ cls: "skyline-card-title-wrap" });

		const selectBtn = titleWrap.createEl("button", {
			cls: `skyline-card-select-btn ${isSelected ? "is-checked" : ""}`,
			attr: {
				type: "button",
				"aria-label": isSelected ? `Deselect ${idea.title}` : `Select ${idea.title}`,
				"aria-pressed": isSelected ? "true" : "false",
				title: isSelected ? "Deselect note" : "Select note",
			},
		});
		if (isSelected) {
			setIcon(selectBtn, "check");
		}
		selectBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			this.toggleIdeaSelection(idea.path);
		});

		const titleEl = titleWrap.createSpan({
			text: idea.title,
			cls: "skyline-card-title",
		});

		const cardActions = topRow.createDiv({ cls: "skyline-card-actions" });

		const completeColumn = this.plugin.settings.completeColumn.trim() || "Archive";
		const isAlreadyArchived = idea.status === completeColumn;
		if (!isAlreadyArchived) {
			const currentProject = idea.projectId
				? workspace.projects.find((p) => p.id === idea.projectId) ?? null
				: null;
			const doneBtn = cardActions.createEl("button", {
				cls: "skyline-card-done-btn",
				attr: {
					type: "button",
					"aria-label": `Make "${idea.title}" a task and move to ${completeColumn}`,
					title: `Make task and move to ${completeColumn}`,
				},
			});
			const doneIcon = doneBtn.createSpan({ cls: "skyline-card-done-icon" });
			setIcon(doneIcon, "check");
			doneBtn.createSpan({ text: completeColumn });
			doneBtn.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				void this.plugin.vaultService.convertNoteToTaskAndArchive(idea, currentProject);
			});
		}

		if (!isPrioritiesView && idea.inPriorities) {
			const pinBadge = cardActions.createSpan({
				cls: "skyline-card-pin-indicator",
				attr: { "aria-label": "In Priorities", title: "In Priorities" },
			});
			setIcon(pinBadge, "pin");
		}

		if (isPrioritiesView) {
			const removeBtn = cardActions.createEl("button", {
				cls: "clickable-icon skyline-card-menu-btn",
				attr: {
					"aria-label": "Remove from Priorities",
					title: "Remove from Priorities",
				},
			});
			setIcon(removeBtn, "x");
			removeBtn.addEventListener("click", (e) => {
				e.stopPropagation();
				void this.plugin.vaultService.setIdeaInPriorities(idea, false);
			});
		}

		if (!effectiveShowContent) {
			const isExpanded = this.expandedCardPaths.has(idea.path);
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
				if (this.expandedCardPaths.has(idea.path)) {
					this.expandedCardPaths.delete(idea.path);
				} else {
					this.expandedCardPaths.add(idea.path);
				}
				this.render();
			});
		}

		const moreBtn = cardActions.createEl("button", {
			cls: "clickable-icon skyline-card-menu-btn",
			attr: {
				"aria-label": "Note actions",
				title: "Move or actions",
			},
		});
		setIcon(moreBtn, "more-horizontal");
		moreBtn.addEventListener("click", (e) => {
			e.stopPropagation();
			this.openIdeaMenu(e, idea, workspace);
		});

		cardEl.addEventListener("click", (e: MouseEvent) => {
			if (e.shiftKey || this.selectedIdeaPaths.size > 0) {
				e.preventDefault();
				e.stopPropagation();
				this.toggleIdeaSelection(idea.path);
				return;
			}
			const openInNewTab = e.metaKey || e.ctrlKey || e.button === 1;
			void this.plugin.vaultService.openItem(idea.path, openInNewTab);
		});

		cardEl.addEventListener("contextmenu", (e: MouseEvent) => {
			e.preventDefault();
			e.stopPropagation();
			this.openIdeaMenu(e, idea, workspace);
		});

		titleEl.addEventListener("mouseover", (event: MouseEvent) => {
			this.app.workspace.trigger("hover-link", {
				event,
				source: VIEW_TYPE_SKYLINE,
				hoverParent: this,
				targetEl: titleEl,
				linktext: idea.path,
			});
		});

		if (isPrioritiesView) {
			const project = idea.projectId
				? workspace.projects.find((p) => p.id === idea.projectId) ?? null
				: null;
			const locationParts: string[] = [project ? project.title : UNASSIGNED_LABEL];
			if (idea.groupPath) {
				locationParts.push(idea.groupPath);
			}
			const contextRow = cardEl.createDiv({ cls: "skyline-prio-card-context" });
			contextRow.createSpan({
				text: locationParts.join(" / "),
				cls: "skyline-prio-card-location",
			});
			contextRow.createSpan({
				text: idea.status,
				cls: "skyline-prio-card-status",
			});
		}

		const hasProperties =
			idea.isNeedsAttention ||
			idea.linkedTaskCount > 0 ||
			Boolean(idea.start) ||
			Boolean(idea.due) ||
			Boolean(idea.estimate) ||
			idea.subtasksTotal > 0 ||
			Boolean(idea.completed) ||
			idea.customProperties.length > 0 ||
			idea.tags.length > 0;

		if (hasProperties) {
			const metaRow = cardEl.createDiv({ cls: "skyline-card-meta" });

			if (idea.isNeedsAttention) {
				metaRow.createSpan({
					text: idea.status,
					cls: "skyline-badge is-attention",
					attr: { title: `Unrecognised status "${idea.status}"` },
				});
			}

			if (idea.linkedTaskCount > 0) {
				const allTasksDone =
					idea.linkedTaskDoneCount === idea.linkedTaskCount;
				const linkedBadge = metaRow.createEl("button", {
					cls: `skyline-badge skyline-subtasks-badge is-clickable ${allTasksDone ? "is-done" : ""}`,
					attr: {
						type: "button",
						title: `${idea.linkedTaskDoneCount} of ${idea.linkedTaskCount} linked tasks done. Click to view tasks.`,
					},
				});
				const tIcon = linkedBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(tIcon, "check-circle-2");
				linkedBadge.createSpan({
					text: `${idea.linkedTaskDoneCount}/${idea.linkedTaskCount} tasks`,
				});
				linkedBadge.addEventListener("click", (e) => {
					e.stopPropagation();
					this.taskFilterIdeaId = idea.id;
					this.focusedRowKey = null;
					this.activeView = "priorities";
					this.render();
				});
			}

			if (idea.tags.length > 0) {
				for (const tag of idea.tags.slice(0, 6)) {
					renderTagBadge(metaRow, tag);
				}
				if (idea.tags.length > 6) {
					metaRow.createSpan({
						text: `+${idea.tags.length - 6}`,
						cls: "skyline-badge skyline-tag-overflow",
						attr: { title: idea.tags.map((t) => `#${t}`).join(" ") },
					});
				}
			}

			if (idea.start || idea.due) {
				const today = todayIsoDate();
				const isCompletedStage =
					idea.status === this.plugin.settings.completeColumn;
				const isOverdue = Boolean(
					idea.due && idea.due < today && !isCompletedStage
				);
				const isToday = Boolean(
					idea.due && idea.due === today && !isCompletedStage
				);

				let dateLabel = "";
				let dateTooltip = "";
				if (idea.start && idea.due) {
					dateLabel = `${formatShortDate(idea.start)} -> ${formatShortDate(idea.due)}`;
					dateTooltip = `Start: ${idea.start} | Due: ${idea.due}`;
				} else if (idea.due) {
					dateLabel = isToday ? "Due today" : `Due ${formatShortDate(idea.due)}`;
					dateTooltip = `Due ${idea.due}`;
				} else if (idea.start) {
					dateLabel = `Start ${formatShortDate(idea.start)}`;
					dateTooltip = `Starts ${idea.start}`;
				}

				const dateBadge = metaRow.createSpan({
					cls: `skyline-badge skyline-due ${isOverdue ? "is-overdue" : ""} ${isToday ? "is-today" : ""}`,
					attr: { title: dateTooltip },
				});
				const calIcon = dateBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(calIcon, "calendar");
				dateBadge.createSpan({ text: dateLabel });
			}

			if (idea.estimate) {
				const estBadge = metaRow.createSpan({
					cls: "skyline-badge",
					attr: { title: `Estimate: ${idea.estimate}` },
				});
				const clockIcon = estBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(clockIcon, "clock");
				estBadge.createSpan({ text: idea.estimate });
			}

			if (idea.subtasksTotal > 0) {
				const allDone = idea.subtasksDone === idea.subtasksTotal;
				const pct = Math.round((idea.subtasksDone / idea.subtasksTotal) * 100);
				const taskBadge = metaRow.createSpan({
					cls: `skyline-badge skyline-subtasks-badge ${allDone ? "is-done" : ""}`,
					attr: {
						title: `${idea.subtasksDone} of ${idea.subtasksTotal} checklist items completed (${pct}%)`,
					},
				});
				const checkIcon = taskBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(checkIcon, "check-square");
				taskBadge.createSpan({ text: `${idea.subtasksDone}/${idea.subtasksTotal}` });
			}

			if (idea.completed) {
				const doneBadge = metaRow.createSpan({
					cls: "skyline-badge is-done",
					attr: { title: `Completed ${idea.completed}` },
				});
				const doneIcon = doneBadge.createSpan({ cls: "skyline-badge-icon" });
				setIcon(doneIcon, "check-circle-2");
				doneBadge.createSpan({ text: formatShortDate(idea.completed) });
			}

			for (const prop of idea.customProperties) {
				const propBadge = metaRow.createSpan({
					cls: "skyline-badge skyline-custom-prop",
					attr: { title: `${prop.key}: ${prop.value}` },
				});
				propBadge.createSpan({ text: `${prop.key}:`, cls: "skyline-prop-key" });
				propBadge.createSpan({ text: prop.value, cls: "skyline-prop-val" });
			}
		}

		if (shouldShowContent) {
			const contentPreviewEl = cardEl.createDiv({
				cls: "skyline-card-content is-empty",
			});
			contentPreviewEl.addEventListener("click", (e: MouseEvent) => {
				const target = e.target as HTMLElement | null;
				const promoteBtn = target?.closest<HTMLButtonElement>(
					"button.skyline-checklist-promote-btn"
				);
				if (promoteBtn) {
					e.preventDefault();
					e.stopPropagation();
					void this.promoteCardChecklistItem(idea, promoteBtn);
					return;
				}
				const checkbox = target?.closest('.task-list-item > input[type="checkbox"]');
				if (checkbox && checkbox.instanceOf(HTMLInputElement)) {
					e.preventDefault();
					e.stopPropagation();
					void this.toggleCardChecklistItem(idea, checkbox);
					return;
				}
				const anchor = target?.closest("a");
				if (anchor) {
					e.stopPropagation();
					if (anchor.classList.contains("internal-link")) {
						e.preventDefault();
						const href =
							anchor.getAttribute("data-href") ??
							anchor.getAttribute("href");
						if (href) {
							void this.app.workspace.openLinkText(
								href,
								idea.path,
								e.metaKey || e.ctrlKey
							);
						}
					}
				}
			});

			void this.populateCardMarkdown(idea, contentPreviewEl, renderGen);
		}
	}

	private async populateCardMarkdown(
		idea: SkylineIdea,
		containerEl: HTMLElement,
		renderGen: number
	): Promise<void> {
		const body = await this.plugin.vaultService.readNoteBody(idea.path);
		if (this.renderGeneration !== renderGen || !this.renderComponent) {
			return;
		}
		if (!body) {
			if (
				!this.plugin.settings.showNoteContent &&
				this.expandedCardPaths.has(idea.path)
			) {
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
			idea.path,
			this.renderComponent
		);
		containerEl
			.querySelectorAll<HTMLInputElement>('.task-list-item > input[type="checkbox"]')
			.forEach((checkbox, index) => {
				checkbox.dataset.skylineChecklistIndex = String(index);
				if (!checkbox.getAttribute("aria-label")) {
					checkbox.setAttribute("aria-label", `Toggle checklist item ${index + 1}`);
				}
				const li = checkbox.parentElement;
				if (li && !checkbox.checked) {
					const promoteBtn = createEl("button", {
						cls: "clickable-icon skyline-checklist-promote-btn",
						attr: {
							type: "button",
							"aria-label": "Mark done in note and add as task",
							title: "Mark done in note and add as task",
						},
					});
					promoteBtn.dataset.skylineChecklistIndex = String(index);
					setIcon(promoteBtn, "list-plus");
					const nestedList = Array.from(li.children).find(
						(child) => child.tagName === "UL" || child.tagName === "OL"
					);
					if (nestedList) {
						li.insertBefore(promoteBtn, nestedList);
					} else {
						li.appendChild(promoteBtn);
					}
				}
			});
	}

	private async promoteCardChecklistItem(
		idea: SkylineIdea,
		button: HTMLButtonElement
	): Promise<void> {
		const itemIndex = Number(button.dataset.skylineChecklistIndex);
		if (!Number.isInteger(itemIndex) || itemIndex < 0 || button.disabled) return;
		const li = button.closest("li.task-list-item");
		const checkbox = li?.querySelector<HTMLInputElement>(':scope > input[type="checkbox"]');
		button.disabled = true;
		if (checkbox) checkbox.disabled = true;
		try {
			const { title } = await this.plugin.vaultService.promoteChecklistItemToTask(
				idea,
				itemIndex
			);
			if (checkbox) checkbox.checked = true;
			if (li) li.classList.add("is-checked");
			button.remove();
			new Notice(`Added task "${title}" and marked done in note.`);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(`Could not create task: ${msg}`);
			if (button.isConnected) button.disabled = false;
			if (checkbox && checkbox.isConnected) checkbox.disabled = false;
		}
	}

	private async toggleCardChecklistItem(
		idea: SkylineIdea,
		checkbox: HTMLInputElement
	): Promise<void> {
		const itemIndex = Number(checkbox.dataset.skylineChecklistIndex);
		if (!Number.isInteger(itemIndex) || itemIndex < 0 || checkbox.disabled) return;
		const checked = checkbox.checked;
		checkbox.disabled = true;
		try {
			const updated = await this.plugin.vaultService.setChecklistItemStatus(
				idea.path,
				itemIndex,
				checked
			);
			if (!updated) {
				new Notice("Could not find this checklist item in the note. Try reloading Skyline.");
				return;
			}
			checkbox.checked = checked;
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(`Could not update checklist item: ${msg}`);
		} finally {
			if (checkbox.isConnected) checkbox.disabled = false;
		}
	}

	private attachDropTarget(
		element: HTMLElement,
		target: {
			targetStatus: string;
			targetProject: SkylineProject | null;
			explicitGroupPath: string | undefined;
		}
	): void {
		element.addEventListener("dragover", (e: DragEvent) => {
			if (!this.draggedIdea) return;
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
			if (!this.draggedIdea) return;
			e.preventDefault();
			e.stopPropagation();
			element.removeClass("is-drop-target");

			const idea = this.draggedIdea;
			const ideasToMove =
				this.draggedIdeas.length > 0
					? [...this.draggedIdeas]
					: idea
						? [idea]
						: [];
			this.draggedIdea = null;
			this.draggedIdeas = [];
			const hadTemp = this.finishDragCleanup(false);
			if (ideasToMove.length === 0) {
				if (hadTemp) this.render();
				return;
			}

			if (ideasToMove.length > 1) {
				this.selectedIdeaPaths.clear();
				void this.plugin.vaultService
					.moveIdeas({
						ideas: ideasToMove,
						targetStatus: target.targetStatus,
						targetProject: target.targetProject,
						explicitGroupPath: target.explicitGroupPath,
					})
					.then((count) => {
						if (hadTemp && count === 0) {
							this.render();
						}
					});
				return;
			}

			void this.plugin.vaultService
				.moveIdea({
					idea: ideasToMove[0]!,
					targetStatus: target.targetStatus,
					targetProject: target.targetProject,
					explicitGroupPath: target.explicitGroupPath,
				})
				.then((moved) => {
					if (hadTemp && !moved) {
						this.render();
					}
				});
		});
	}

	private openIdeaMenu(
		event: MouseEvent,
		idea: SkylineIdea,
		workspace: SkylineWorkspaceModel
	): void {
		const menu = this.createThemedMenu();
		const isSelected = this.selectedIdeaPaths.has(idea.path);
		menu.addItem((mi) => {
			mi.setTitle(isSelected ? "Deselect note" : "Select note")
				.setIcon(isSelected ? "check-square" : "square")
				.onClick(() => {
					this.toggleIdeaSelection(idea.path);
				});
		});

		menu.addItem((mi) => {
			mi.setTitle("Focus on this note")
				.setIcon("target")
				.onClick(() => {
					this.requestStartTargetFocus("note", idea.id, idea.title, workspace);
				});
		});

		menu.addSeparator();

		menu.addItem((mi) => {
			mi.setTitle(
				idea.inPriorities ? "Remove from Priorities" : "Send to Priorities"
			)
				.setIcon(idea.inPriorities ? "pin-off" : "pin")
				.onClick(() => {
					void this.plugin.vaultService.setIdeaInPriorities(
						idea,
						!idea.inPriorities
					);
				});
		});

		menu.addItem((mi) => {
			mi.setTitle("Time-box note...")
				.setIcon("calendar-plus")
				.onClick(() => {
					const viewTz = resolveEffectiveTimezone(this.plugin.settings.defaultTimezone);
					const nowParts = getZonedParts(Date.now(), viewTz);
					const startHour = Math.min(22, Math.max(8, nowParts.hour));
					new TimeboxModal(
						this.app,
						this.plugin.vaultService,
						this.plugin.settings,
						workspace.projects,
						workspace.allIdeas,
						workspace.allTasks,
						{
							mode: "idea",
							ideaId: idea.id,
							date: nowParts.dateIso,
							startTime: `${String(startHour).padStart(2, "0")}:00`,
							endTime: `${String(startHour + 1).padStart(2, "0")}:00`,
						},
						() => this.render()
					).open();
				});
		});

		menu.addSeparator();

		const currentProject = idea.projectId
			? workspace.projects.find((p) => p.id === idea.projectId) ?? null
			: null;
		const configuredColumns = getProjectWorkflowColumns(
			this.plugin.settings,
			currentProject?.folderName ?? null
		);

		this.addSubmenuMenuItem(menu, "Move to...", "arrow-right-circle", (submenu) => {
			for (const col of configuredColumns) {
				submenu.addItem((subItem) => {
					subItem.setTitle(col)
						.setIcon(idea.status === col ? "check" : "arrow-right")
						.onClick(() => {
							void this.plugin.vaultService.moveIdea({
								idea,
								targetStatus: col,
								targetProject: currentProject,
							});
						});
				});
			}
		});

		menu.addSeparator();

		menu.addItem((mi) => {
			mi.setTitle("Add task for this note...")
				.setIcon("check-circle-2")
				.onClick(() => {
					new QuickAddTaskModal(
						this.app,
						this.plugin.vaultService,
						this.plugin.settings,
						workspace.ideas,
						workspace.projects,
						{ ideaId: idea.id },
						() => this.render()
					).open();
				});
		});

		const archiveTarget = this.plugin.settings.completeColumn.trim() || "Archive";
		if (idea.status !== archiveTarget) {
			menu.addItem((mi) => {
				mi.setTitle(`${archiveTarget}: make task and move to ${archiveTarget}`)
					.setIcon("check-square")
					.onClick(() => {
						void this.plugin.vaultService.convertNoteToTaskAndArchive(
							idea,
							currentProject
						);
					});
			});
		}

		menu.addItem((mi) => {
			mi.setTitle("Move to project or group...")
				.setIcon("folder-input")
				.onClick(() => {
					new MoveIdeaModal(
						this.app,
						idea,
						this.plugin.vaultService,
						this.plugin.settings,
						workspace.activeProjects,
						workspace.projectGroups
					).open();
				});
		});

		if (idea.groupPath !== "" && currentProject !== null) {
			menu.addItem((mi) => {
				mi.setTitle("Move to project root (ungroup)")
					.setIcon("corner-left-up")
					.onClick(() => {
						void this.plugin.vaultService.moveIdea({
							idea,
							targetStatus: idea.status,
							targetProject: currentProject,
							explicitGroupPath: "",
						});
					});
			});
		}

		menu.addSeparator();

		menu.addItem((mi) => {
			mi.setTitle("Tags...")
				.setIcon("tags")
				.onClick(() => {
					new EditTagsModal(
						this.app,
						`Tags for "${idea.title}"`,
						"Comma or space separated tags, for example design, v1.",
						idea.tags,
						(tags) => {
							void this.plugin.vaultService.setIdeaTags(idea, tags);
						}
					).open();
				});
		});

		menu.addSeparator();
		this.addSubmenuMenuItem(menu, "Colour...", "palette", (submenu) => {
			for (const colour of SKYLINE_COLOUR_OPTIONS) {
				submenu.addItem((subItem) => {
					subItem.setTitle(colour.label)
						.setIcon(idea.colour === colour.value ? "check" : "palette")
						.onClick(() => {
							void this.plugin.vaultService.setIdeaColour(idea, colour.value);
						});
				});
			}
			submenu.addSeparator();
			submenu.addItem((subItem) => {
				subItem.setTitle("Custom...")
					.setIcon(isCustomHexColour(idea.colour) ? "check" : "pipette")
					.onClick(() => {
						new CustomColourModal(
							this.app,
							`Colour for "${idea.title}"`,
							idea.colour,
							(c) => {
								void this.plugin.vaultService.setIdeaColour(idea, c);
							}
						).open();
					});
			});
		});

		menu.addSeparator();

		menu.addItem((mi) => {
			mi.setTitle("Open note")
				.setIcon("file-text")
				.onClick(() => {
					void this.plugin.vaultService.openItem(idea.path, false);
				});
		});
		menu.addItem((mi) => {
			mi.setTitle("Open in new tab")
				.setIcon("file-plus")
				.onClick(() => {
					void this.plugin.vaultService.openItem(idea.path, true);
				});
		});

		menu.addSeparator();

		menu.addItem((mi) => {
			mi.setTitle("Delete note")
				.setIcon("trash-2")
				.onClick(() => {
					void this.plugin.vaultService.deleteIdea(idea);
				});
		});

		menu.showAtMouseEvent(event);
	}

	private openTaskEditor(
		task: SkylineTask,
		workspace: SkylineWorkspaceModel
	): void {
		new TaskDetailModal(
			this.app,
			task,
			this.plugin.vaultService,
			this.plugin.settings,
			workspace.allIdeas,
			workspace.projects,
			() => this.render()
		).open();
	}

	private openTaskMenu(
		event: MouseEvent,
		resolved: ResolvedTask,
		workspace: SkylineWorkspaceModel
	): void {
		const { task, idea } = resolved;
		const menu = this.createThemedMenu();

		if (task.status !== "done") {
			menu.addItem((item) => {
				item
					.setTitle("Focus on this task")
					.setIcon("play")
					.onClick(() => this.requestStartFocus(resolved, workspace));
			});
			menu.addSeparator();
		}

		const buckets: { label: string; value: TaskBucket }[] = [
			{ label: "Bucket: Current", value: "current" },
			{ label: "Bucket: Next", value: "next" },
		];
		for (const b of buckets) {
			menu.addItem((mi) => {
				mi.setTitle(b.label)
					.setIcon(task.bucket === b.value ? "check" : "layers")
					.onClick(() => {
						void this.plugin.vaultService.setTaskBucket(task, b.value);
					});
			});
		}

		menu.addSeparator();

		const statuses: { label: string; value: TaskStatus }[] = [
			{ label: "Status: Todo", value: "todo" },
			{ label: "Status: In progress", value: "in-progress" },
			{ label: "Status: Done", value: "done" },
		];
		for (const s of statuses) {
			menu.addItem((mi) => {
				mi.setTitle(s.label)
					.setIcon(task.status === s.value ? "check" : "circle")
					.onClick(() => {
						void this.plugin.vaultService.setTaskStatus(task, s.value);
					});
			});
		}

		menu.addSeparator();

		menu.addItem((mi) => {
			mi.setTitle("Edit task / link note...")
				.setIcon("pencil")
				.onClick(() => {
					this.openTaskEditor(task, workspace);
				});
		});

		if (idea) {
			menu.addItem((mi) => {
				mi.setTitle(`Open linked note "${idea.title}"`)
					.setIcon("lightbulb")
					.onClick(() => {
						void this.plugin.vaultService.openItem(idea.path, false);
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
					.setIcon(task.priority === p.value ? "check" : "flag")
					.onClick(() => {
						void this.plugin.vaultService.setTaskPriority(task, p.value);
					});
			});
		}

		menu.addSeparator();
		this.addSubmenuMenuItem(menu, "Colour...", "palette", (submenu) => {
			for (const colour of SKYLINE_COLOUR_OPTIONS) {
				submenu.addItem((subItem) => {
					subItem.setTitle(colour.label)
						.setIcon(task.colour === colour.value ? "check" : "palette")
						.onClick(() => {
							void this.plugin.vaultService.setTaskColour(task, colour.value);
						});
				});
			}
			submenu.addSeparator();
			submenu.addItem((subItem) => {
				subItem.setTitle("Custom...")
					.setIcon(isCustomHexColour(task.colour) ? "check" : "pipette")
					.onClick(() => {
						new CustomColourModal(
							this.app,
							`Colour for "${task.title}"`,
							task.colour,
							(c) => {
								void this.plugin.vaultService.setTaskColour(task, c);
							}
						).open();
					});
			});
		});

		menu.addSeparator();

		menu.addItem((mi) => {
			mi.setTitle("Open task note")
				.setIcon("file-text")
				.onClick(() => {
					void this.plugin.vaultService.openItem(task.path, false);
				});
		});
		menu.addItem((mi) => {
			mi.setTitle("Open in new tab")
				.setIcon("file-plus")
				.onClick(() => {
					void this.plugin.vaultService.openItem(task.path, true);
				});
		});

		menu.addSeparator();
		menu.addItem((mi) => {
			mi.setTitle("Delete task")
				.setIcon("trash-2")
				.onClick(() => {
					void (async () => {
						await this.plugin.vaultService.deleteTask(task);
						if (this.plugin.settings.focusSession?.taskId === task.id) {
							this.plugin.settings.focusSession = null;
							await this.plugin.saveSettingsWithoutRefresh();
						}
						this.render();
					})();
				});
		});

		menu.showAtMouseEvent(event);
	}

	private openColumnContextMenu(event: MouseEvent, column: string): void {
		if (!this.plugin.settings.columns.includes(column)) return;
		const menu = this.createThemedMenu();
		menu.addItem((item) => {
			item
				.setTitle(`Hide column "${column}" from views`)
				.setIcon("eye-off")
				.onClick(() => {
					void (async () => {
						if (getVisibleWorkflowColumns(this.plugin.settings).length <= 1) {
							new Notice("Keep at least one workflow column visible.");
							return;
						}
						if (!this.plugin.settings.hiddenColumns.includes(column)) {
							this.plugin.settings.hiddenColumns.push(column);
						}
						await this.plugin.saveSettings();
						new Notice(`Column "${column}" hidden. Restore it in Skyline settings.`);
					})();
				});
		});
		menu.showAtMouseEvent(event);
	}

	private async handleProjectSaved(
		nextFolderName: string,
		renamedFromFolder?: string,
		isNewProject = false
	): Promise<void> {
		if (isNewProject) {
			this.plugin.settings.projectColumnOrder = addProjectColumnFirst(
				this.plugin.settings.projectColumnOrder,
				nextFolderName
			);
			await this.plugin.saveSettings();
			return;
		}
		if (renamedFromFolder && renamedFromFolder !== nextFolderName) {
			const overrides = this.plugin.settings.projectColumnOverrides;
			if (Object.prototype.hasOwnProperty.call(overrides, renamedFromFolder)) {
				overrides[nextFolderName] = overrides[renamedFromFolder]!;
				delete overrides[renamedFromFolder];
			}
			if (this.plugin.settings.hiddenProjects.includes(renamedFromFolder)) {
				this.plugin.settings.hiddenProjects = this.plugin.settings.hiddenProjects.map(
					(name) => (name === renamedFromFolder ? nextFolderName : name)
				);
			}
			this.plugin.settings.projectColumnOrder =
				this.plugin.settings.projectColumnOrder.map((name) =>
					name === renamedFromFolder ? nextFolderName : name
				);
			await this.plugin.saveSettings();
			return;
		}
		this.render();
	}

	private async openProjectHubNote(
		project: SkylineProject,
		newTab = false
	): Promise<void> {
		if (project.path) {
			await this.plugin.vaultService.openItem(project.path, newTab);
			return;
		}
		try {
			const ensured = await this.plugin.vaultService.ensureProjectNote(project.folderName);
			await this.plugin.vaultService.openItem(ensured.file.path, newTab);
		} catch (err) {
			new Notice(err instanceof Error ? err.message : String(err));
		}
	}

	private openProjectContextMenu(
		event: MouseEvent,
		project: SkylineProject,
		knownFolderNames: readonly string[] = [],
		workspace?: SkylineWorkspaceModel
	): void {
		void knownFolderNames;
		const menu = this.createThemedMenu();

		menu.addItem((mi) => {
			mi.setTitle("Edit project outcome or status...")
				.setIcon("pencil")
				.onClick(() => {
					new ProjectModal(
						this.app,
						this.plugin.vaultService,
						project,
						(folderName, renamedFrom) =>
							void this.handleProjectSaved(folderName, renamedFrom),
						(proj) => this.confirmDeleteProject(proj)
					).open();
				});
		});

		menu.addItem((mi) => {
			mi.setTitle("Open project note")
				.setIcon("file-text")
				.onClick(() => {
					void this.openProjectHubNote(project, false);
				});
		});

		menu.addItem((mi) => {
			mi.setTitle("Focus on this project")
				.setIcon("target")
				.onClick(() => {
					const targetWorkspace = workspace ?? this.buildWorkspaceForFocus();
					this.requestStartTargetFocus(
						"project",
						project.id,
						project.title,
						targetWorkspace
					);
				});
		});

		menu.addItem((mi) => {
			mi.setTitle("New group folder...")
				.setIcon("folder-plus")
				.onClick(() => {
					this.promptCreateGroup(project.folderName, "");
				});
		});

		menu.addSeparator();
		for (const lane of PROJECT_LANES) {
			const laneLabel = PROJECT_LANE_LABELS[lane];
			menu.addItem((mi) => {
				mi.setTitle(`Move to ${laneLabel}`)
					.setIcon(project.lane === lane ? "check" : "circle")
					.onClick(() => {
						void this.plugin.vaultService
							.setProjectLane(project, lane)
							.then(() => this.render());
					});
			});
		}

		menu.addSeparator();
		this.addSubmenuMenuItem(menu, "Colour...", "palette", (submenu) => {
			for (const colour of SKYLINE_COLOUR_OPTIONS) {
				submenu.addItem((subItem) => {
					subItem.setTitle(colour.label)
						.setIcon(project.colour === colour.value ? "check" : "palette")
						.onClick(() => {
							void this.plugin.vaultService.setProjectColour(
								project,
								colour.value
							);
						});
				});
			}
			submenu.addSeparator();
			submenu.addItem((subItem) => {
				subItem.setTitle("Custom...")
					.setIcon(isCustomHexColour(project.colour) ? "check" : "pipette")
					.onClick(() => {
						new CustomColourModal(
							this.app,
							`Colour for "${project.title}"`,
							project.colour,
							(c) => {
								void this.plugin.vaultService.setProjectColour(project, c);
							}
						).open();
					});
			});
		});

		menu.addSeparator();
		menu.addItem((mi) => {
			mi.setTitle(`Hide project "${project.title}" from views`)
				.setIcon("eye-off")
				.onClick(() => {
					void (async () => {
						if (!this.plugin.settings.hiddenProjects.includes(project.folderName)) {
							this.plugin.settings.hiddenProjects.push(project.folderName);
						}
						await this.plugin.saveSettings();
						new Notice(`Project "${project.title}" hidden. Restore it in Skyline settings.`);
					})();
				});
		});

		menu.addItem((mi) => {
			mi.setTitle(`Delete project "${project.title}"...`)
				.setIcon("trash-2")
				.onClick(() => {
					this.confirmDeleteProject(project);
				});
		});

		menu.showAtMouseEvent(event);
	}

	private confirmDeleteProject(project: SkylineProject): void {
		new DeleteProjectModal(this.app, project, async () => {
			await this.plugin.vaultService.deleteProject(project);
			const rowKey = `project:${project.id}`;
			this.plugin.settings.hiddenProjects = this.plugin.settings.hiddenProjects.filter(
				(name) => name !== project.folderName
			);
			this.plugin.settings.projectColumnOrder =
				this.plugin.settings.projectColumnOrder.filter(
					(name) => name !== project.folderName
				);
			delete this.plugin.settings.projectColumnOverrides[project.folderName];
			this.plugin.settings.collapsedRows = this.plugin.settings.collapsedRows.filter(
				(key) => key !== rowKey
			);
			this.plugin.settings.collapsedGroups = this.plugin.settings.collapsedGroups.filter(
				(key) => !key.startsWith(`${rowKey}::`)
			);
			if (this.focusedRowKey === rowKey) {
				this.focusedRowKey = null;
			}
			await this.plugin.saveSettings();
		}).open();
	}

	private openGroupContextMenu(
		event: MouseEvent,
		row: BoardRow,
		column: string,
		node: GroupTreeNode,
		workspace: SkylineWorkspaceModel
	): void {
		const project = row.project;
		if (!project) return;
		const menu = this.createThemedMenu();

		if (column !== NEEDS_ATTENTION_COLUMN) {
			menu.addItem((mi) => {
				mi.setTitle("Add note in group")
					.setIcon("plus")
					.onClick(() => {
						this.openNewNoteModal(workspace, {
							projectId: project.id,
							groupPath: node.fullPath,
							status: column,
						});
					});
			});
		}

		menu.addItem((mi) => {
			mi.setTitle("New subgroup...")
				.setIcon("folder-plus")
				.onClick(() => {
					this.promptCreateGroup(project.folderName, node.fullPath);
				});
		});

		menu.addItem((mi) => {
			mi.setTitle("Rename group...")
				.setIcon("pencil")
				.onClick(() => {
					new TextPromptModal(this.app, {
						heading: "Rename group",
						fieldLabel: "Group name",
						initialValue: node.name,
						submitLabel: "Rename",
						onSubmit: async (newName) => {
							await this.plugin.vaultService.renameGroup(
								project.folderName,
								node.fullPath,
								newName
							);
						},
					}).open();
				});
		});

		menu.showAtMouseEvent(event);
	}

	private promptCreateGroup(
		projectFolderName: string,
		parentGroupPath: string
	): void {
		new TextPromptModal(this.app, {
			heading: parentGroupPath
				? `New subgroup in ${parentGroupPath}`
				: `New group in ${projectFolderName}`,
			fieldLabel: "Group folder name",
			description:
				"Groups appear on the board as soon as they contain a note in that stage (and are immediately available in New note).",
			placeholder: "e.g. YouTube or Shorts",
			submitLabel: "Create group",
			onSubmit: async (val) => {
				const fullRel = parentGroupPath ? `${parentGroupPath}/${val}` : val;
				const created = await this.plugin.vaultService.createGroup(
					projectFolderName,
					fullRel
				);
				new Notice(`Created group "${created}" in "${projectFolderName}".`);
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

function stageIconForColumn(
	col: string,
	isComplete: boolean,
	isNeedsAttention: boolean
): string {
	if (isNeedsAttention) return "alert-circle";
	if (isComplete) return "archive";
	const lower = col.toLowerCase();
	if (lower.includes("inbox")) return "inbox";
	if (lower.includes("draft")) return "file-text";
	if (lower.includes("organis") || lower.includes("organiz")) return "layout-grid";
	if (lower.includes("archiv")) return "archive";
	return "columns";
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
