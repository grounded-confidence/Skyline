import { App, Component, MarkdownRenderer, Modal, Notice, setIcon, Setting } from "obsidian";
import { renderColourPickerControl } from "./colourPicker";
import { buildLinkableNoteOptions, LinkableNoteOption } from "./modals";
import { applySkylineTheme } from "./themes";
import {
	Priority,
	SkylineColour,
	SkylineIdea,
	SkylineProject,
	SkylineSettings,
	SkylineTask,
	TaskBucket,
	TaskStatus,
	UNASSIGNED_LABEL,
} from "./types";
import { VaultService } from "./vaultService";

const STANDALONE_IDEA_VALUE = "__standalone__";

export class TaskDetailModal extends Modal {
	private titleText: string;
	private selectedIdeaId: string | null;
	private selectedBucket: TaskBucket;
	private selectedStatus: TaskStatus;
	private selectedPriority: Priority;
	private selectedColour: SkylineColour;
	private startDate: string;
	private dueDate: string;

	private linkedNoteBody = "";
	private linkedNoteLoadedPath: string | null = null;
	private linkedNoteDirty = false;
	private linkedNoteEditMode = false;
	private linkedNoteGeneration = 0;

	private notePaneEl: HTMLElement | null = null;
	private projectHintEl: HTMLElement | null = null;
	private noteRenderComponent: Component | null = null;
	private isClosed = false;
	private isSaving = false;

	private readonly ideaById: Map<string, SkylineIdea>;
	private readonly projectById: Map<string, SkylineProject>;
	private readonly linkableOptions: LinkableNoteOption[];

	constructor(
		app: App,
		private readonly task: SkylineTask,
		private readonly vaultService: VaultService,
		private readonly settings: SkylineSettings,
		ideas: SkylineIdea[],
		projects: SkylineProject[],
		private readonly onSaved?: () => void
	) {
		super(app);
		this.titleText = task.title;
		this.selectedIdeaId = task.ideaId;
		this.selectedBucket = task.bucket;
		this.selectedStatus = task.status;
		this.selectedPriority = task.priority;
		this.selectedColour = task.colour;
		this.startDate = task.start ?? "";
		this.dueDate = task.due ?? "";

		this.projectById = new Map(projects.map((p) => [p.id, p]));
		this.ideaById = new Map(ideas.map((i) => [i.id, i]));
		this.linkableOptions = buildLinkableNoteOptions(ideas, projects);
	}

	private getSelectedIdea(): SkylineIdea | null {
		if (!this.selectedIdeaId) return null;
		return this.ideaById.get(this.selectedIdeaId) ?? null;
	}

	private getDerivedProject(idea: SkylineIdea | null): SkylineProject | null {
		if (!idea?.projectId) return null;
		return this.projectById.get(idea.projectId) ?? null;
	}

	onOpen(): void {
		this.isClosed = false;
		this.setTitle("Edit task");
		this.modalEl.addClass("skyline-task-detail-modal", "skyline-themed-modal");
		applySkylineTheme(this.modalEl, this.settings);

		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");
		contentEl.addClass("skyline-task-detail-content");

		contentEl.addEventListener("keydown", (e: KeyboardEvent) => {
			if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
				e.preventDefault();
				void this.submit();
			}
		});

		const layout = contentEl.createDiv({ cls: "skyline-task-detail-layout" });
		const fieldsPane = layout.createDiv({ cls: "skyline-task-detail-fields" });
		this.notePaneEl = layout.createDiv({ cls: "skyline-task-detail-note-pane" });

		this.renderFieldsPane(fieldsPane);
		this.renderFooter(contentEl);

		void this.refreshLinkedNotePane();
	}

	private renderFieldsPane(container: HTMLElement): void {
		const sectionTitle = container.createDiv({ cls: "skyline-task-detail-section-header" });
		sectionTitle.createSpan({ text: "Task details", cls: "skyline-task-detail-section-title" });

		new Setting(container).setName("Title").addText((text) => {
			text.setPlaceholder("Task title");
			text.setValue(this.titleText);
			text.inputEl.addClass("skyline-input-full");
			text.onChange((val) => {
				this.titleText = val;
			});
			window.setTimeout(() => {
				if (!this.isClosed) text.inputEl.focus();
			}, 20);
		});

		let linkedDropdown: HTMLSelectElement | null = null;
		let clearLinkedBtnEl: HTMLElement | null = null;
		const syncClearLinkedBtn = (): void => {
			if (!clearLinkedBtnEl) return;
			const isNone = this.selectedIdeaId === null;
			clearLinkedBtnEl.toggleClass("is-disabled", isNone);
			clearLinkedBtnEl.setAttribute("aria-disabled", isNone ? "true" : "false");
		};

		const applyLinkedIdea = (nextId: string | null): void => {
			if (nextId === this.selectedIdeaId) return;
			this.selectedIdeaId = nextId;
			if (linkedDropdown) {
				linkedDropdown.value = nextId ?? STANDALONE_IDEA_VALUE;
			}
			this.linkedNoteEditMode = false;
			this.linkedNoteDirty = false;
			this.linkedNoteLoadedPath = null;
			syncClearLinkedBtn();
			this.updateProjectHint();
			void this.refreshLinkedNotePane();
		};

		const linkedSetting = new Setting(container)
			.setName("Linked note")
			.addDropdown((dropdown) => {
				linkedDropdown = dropdown.selectEl;
				dropdown.addOption(STANDALONE_IDEA_VALUE, "None (standalone task)");
				for (const option of this.linkableOptions) {
					dropdown.addOption(option.id, option.label);
				}
				if (
					this.selectedIdeaId &&
					!this.ideaById.has(this.selectedIdeaId) &&
					!this.projectById.has(this.selectedIdeaId)
				) {
					dropdown.addOption(this.selectedIdeaId, this.selectedIdeaId);
				}
				dropdown.setValue(this.selectedIdeaId ?? STANDALONE_IDEA_VALUE);
				dropdown.onChange((val) => {
					applyLinkedIdea(val === STANDALONE_IDEA_VALUE ? null : val);
				});
			})
			.addExtraButton((btn) => {
				clearLinkedBtnEl = btn.extraSettingsEl;
				btn.setIcon("x")
					.setTooltip("Reset linked note to none")
					.onClick(() => {
						applyLinkedIdea(null);
					});
				syncClearLinkedBtn();
			});
		this.projectHintEl = linkedSetting.descEl;
		this.updateProjectHint();

		new Setting(container).setName("Bucket").addDropdown((dropdown) => {
			dropdown.addOption("due-soon", "Due Soon");
			dropdown.addOption("next", "Next");
			dropdown.addOption("later", "Later");
			dropdown.setValue(this.selectedBucket);
			dropdown.onChange((val) => {
				this.selectedBucket = val as TaskBucket;
			});
		});

		new Setting(container).setName("Status").addDropdown((dropdown) => {
			dropdown.addOption("todo", "Todo");
			dropdown.addOption("in-progress", "In progress");
			dropdown.addOption("done", "Done");
			dropdown.setValue(this.selectedStatus);
			dropdown.onChange((val) => {
				this.selectedStatus = val as TaskStatus;
			});
		});

		new Setting(container).setName("Priority").addDropdown((dropdown) => {
			dropdown.addOption("", "None");
			dropdown.addOption("low", "Low");
			dropdown.addOption("medium", "Medium");
			dropdown.addOption("high", "High");
			dropdown.setValue(this.selectedPriority);
			dropdown.onChange((val) => {
				this.selectedPriority = val as Priority;
			});
		});

		new Setting(container).setName("Start date").addText((text) => {
			text.inputEl.type = "date";
			text.setValue(this.startDate);
			text.onChange((val) => {
				this.startDate = val;
			});
		});

		new Setting(container).setName("Due date").addText((text) => {
			text.inputEl.type = "date";
			text.setValue(this.dueDate);
			text.onChange((val) => {
				this.dueDate = val;
			});
		});

		const colourSetting = new Setting(container).setName("Colour");
		renderColourPickerControl(colourSetting.controlEl, this.selectedColour, (val) => {
			this.selectedColour = val;
		});
	}

	private getSelectedLinkedTarget(): {
		id: string;
		title: string;
		path: string;
		status: string;
		priority: Priority;
		project: SkylineProject | null;
		isProject: boolean;
	} | null {
		if (!this.selectedIdeaId) return null;
		const idea = this.ideaById.get(this.selectedIdeaId);
		if (idea) {
			return {
				id: idea.id,
				title: idea.title,
				path: idea.path,
				status: idea.status,
				priority: idea.priority,
				project: this.getDerivedProject(idea),
				isProject: false,
			};
		}
		const project = this.projectById.get(this.selectedIdeaId);
		if (project && project.path) {
			return {
				id: project.id,
				title: project.title,
				path: project.path,
				status: "Project",
				priority: "",
				project,
				isProject: true,
			};
		}
		return null;
	}

	private updateProjectHint(): void {
		if (!this.projectHintEl) return;
		const target = this.getSelectedLinkedTarget();
		if (!target) {
			this.projectHintEl.setText("Project is derived automatically from the linked note.");
			return;
		}
		this.projectHintEl.setText(
			target.project ? `Project: ${target.project.title}` : `Project: ${UNASSIGNED_LABEL}`
		);
	}

	private async refreshLinkedNotePane(): Promise<void> {
		const pane = this.notePaneEl;
		if (!pane) return;

		const generation = ++this.linkedNoteGeneration;
		this.unloadNoteComponent();
		pane.empty();

		const target = this.getSelectedLinkedTarget();
		const header = pane.createDiv({ cls: "skyline-task-note-header" });
		const headerLeft = header.createDiv({ cls: "skyline-task-note-header-left" });

		if (!target) {
			headerLeft.createSpan({
				text: "Attached note",
				cls: "skyline-task-detail-section-title",
			});
			const empty = pane.createDiv({ cls: "skyline-task-note-empty" });
			const iconWrap = empty.createDiv({ cls: "skyline-task-note-empty-icon" });
			setIcon(iconWrap, "file-text");
			empty.createDiv({
				text: this.selectedIdeaId
					? "The linked note could not be found in your vault."
					: "No note attached to this task.",
				cls: "skyline-task-note-empty-title",
			});
			empty.createDiv({
				text: "Select a linked note in Task details to view or edit it alongside this task.",
				cls: "skyline-task-note-empty-desc",
			});
			return;
		}

		const titleRow = headerLeft.createDiv({ cls: "skyline-task-note-title-row" });
		const noteIcon = titleRow.createSpan({ cls: "skyline-task-note-title-icon" });
		setIcon(noteIcon, target.isProject ? "folder" : "lightbulb");
		titleRow.createSpan({
			text: target.title,
			cls: "skyline-task-note-title",
			attr: { title: target.path },
		});

		const metaRow = headerLeft.createDiv({ cls: "skyline-task-note-meta" });
		if (target.project && !target.isProject) {
			metaRow.createSpan({ text: target.project.title, cls: "skyline-badge" });
		}
		if (target.status) {
			metaRow.createSpan({ text: target.status, cls: "skyline-badge" });
		}

		const actions = header.createDiv({ cls: "skyline-task-note-actions" });
		const modeBtn = actions.createEl("button", {
			cls: "skyline-task-note-action-btn",
			attr: {
				type: "button",
				title: this.linkedNoteEditMode ? "Switch to preview" : "Edit attached note",
			},
		});
		const modeIcon = modeBtn.createSpan({ cls: "skyline-task-note-btn-icon" });
		setIcon(modeIcon, this.linkedNoteEditMode ? "eye" : "pencil");
		modeBtn.createSpan({ text: this.linkedNoteEditMode ? "Preview" : "Edit" });
		modeBtn.addEventListener("click", () => {
			this.linkedNoteEditMode = !this.linkedNoteEditMode;
			void this.refreshLinkedNotePane();
		});

		const openBtn = actions.createEl("button", {
			cls: "skyline-task-note-action-btn",
			attr: {
				type: "button",
				title: "Open attached note in Obsidian",
			},
		});
		const openIcon = openBtn.createSpan({ cls: "skyline-task-note-btn-icon" });
		setIcon(openIcon, "external-link");
		openBtn.createSpan({ text: "Open" });
		openBtn.addEventListener("click", (e: MouseEvent) => {
			const openInNewTab = e.metaKey || e.ctrlKey;
			this.close();
			void this.vaultService.openItem(target.path, openInNewTab);
		});

		const bodyWrap = pane.createDiv({ cls: "skyline-task-note-body" });

		if (this.linkedNoteLoadedPath !== target.path) {
			bodyWrap.createDiv({
				text: "Loading attached note...",
				cls: "skyline-task-note-loading",
			});
			const loadedBody = await this.vaultService.readNoteBody(target.path);
			if (this.isClosed || this.linkedNoteGeneration !== generation) return;
			this.linkedNoteBody = loadedBody;
			this.linkedNoteLoadedPath = target.path;
			this.linkedNoteDirty = false;
			bodyWrap.empty();
		}

		if (this.linkedNoteEditMode) {
			const editor = bodyWrap.createEl("textarea", {
				cls: "skyline-task-note-editor",
				attr: {
					placeholder: "Write Markdown content for this attached note...",
				},
			});
			editor.value = this.linkedNoteBody;
			editor.addEventListener("input", () => {
				this.linkedNoteBody = editor.value;
				this.linkedNoteDirty = true;
			});
			window.setTimeout(() => {
				if (!this.isClosed && editor.isConnected) editor.focus();
			}, 10);
			return;
		}

		if (!this.linkedNoteBody.trim()) {
			const emptyBody = bodyWrap.createDiv({ cls: "skyline-task-note-empty-body" });
			emptyBody.createDiv({
				text: "This note has no body content yet.",
				cls: "skyline-task-note-empty-desc",
			});
			const startWritingBtn = emptyBody.createEl("button", {
				text: "Edit note",
				attr: { type: "button" },
			});
			startWritingBtn.addEventListener("click", () => {
				this.linkedNoteEditMode = true;
				void this.refreshLinkedNotePane();
			});
			return;
		}

		const previewEl = bodyWrap.createDiv({
			cls: "markdown-rendered skyline-task-note-preview",
		});
		const comp = new Component();
		comp.load();
		this.noteRenderComponent = comp;

		await MarkdownRenderer.render(
			this.app,
			this.linkedNoteBody,
			previewEl,
			target.path,
			comp
		);
		if (this.isClosed || this.linkedNoteGeneration !== generation) {
			return;
		}

		previewEl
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

		previewEl.addEventListener("click", (e: MouseEvent) => {
			const clickEl = e.target as HTMLElement | null;
			if (!clickEl) return;

			const promoteBtn = clickEl.closest<HTMLButtonElement>(
				"button.skyline-checklist-promote-btn"
			);
			if (promoteBtn) {
				e.preventDefault();
				e.stopPropagation();
				void this.promoteAttachedChecklistItem(target, promoteBtn);
				return;
			}

			const checkbox = clickEl.closest<HTMLInputElement>(
				'.task-list-item > input[type="checkbox"]'
			);
			if (checkbox) {
				e.preventDefault();
				e.stopPropagation();
				void this.toggleAttachedChecklistItem(target, checkbox);
				return;
			}

			const link = clickEl.closest<HTMLAnchorElement>("a.internal-link");
			if (link) {
				e.preventDefault();
				e.stopPropagation();
				const href = link.dataset.href ?? link.getAttribute("href") ?? "";
				if (href) {
					void this.app.workspace.openLinkText(href, target.path, e.metaKey || e.ctrlKey);
				}
			}
		});
	}

	private async toggleAttachedChecklistItem(
		noteTarget: { path: string },
		checkbox: HTMLInputElement
	): Promise<void> {
		if (this.linkedNoteDirty) {
			new Notice("Save your edits to the attached note before toggling checklist items.");
			return;
		}
		const itemIndex = Number(checkbox.dataset.skylineChecklistIndex);
		if (!Number.isInteger(itemIndex) || itemIndex < 0 || checkbox.disabled) return;
		const checked = checkbox.checked;
		checkbox.disabled = true;
		try {
			const updated = await this.vaultService.setChecklistItemStatus(
				noteTarget.path,
				itemIndex,
				checked
			);
			if (!updated) {
				new Notice("Could not find this checklist item in the note.");
				return;
			}
			checkbox.checked = checked;
			this.linkedNoteBody = await this.vaultService.readNoteBody(noteTarget.path);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(`Could not update checklist item: ${msg}`);
		} finally {
			if (checkbox.isConnected) checkbox.disabled = false;
		}
	}

	private async promoteAttachedChecklistItem(
		noteTarget: { path: string; id: string; priority: Priority },
		button: HTMLButtonElement
	): Promise<void> {
		if (this.linkedNoteDirty) {
			new Notice("Save your edits to the attached note before promoting checklist items.");
			return;
		}
		const itemIndex = Number(button.dataset.skylineChecklistIndex);
		if (!Number.isInteger(itemIndex) || itemIndex < 0 || button.disabled) return;
		const li = button.closest("li.task-list-item");
		const checkbox = li?.querySelector<HTMLInputElement>(':scope > input[type="checkbox"]');
		button.disabled = true;
		if (checkbox) checkbox.disabled = true;
		try {
			const { title } = await this.vaultService.promoteChecklistItemToTask(
				noteTarget,
				itemIndex
			);
			if (checkbox) checkbox.checked = true;
			if (li) li.classList.add("is-checked");
			button.remove();
			this.linkedNoteBody = await this.vaultService.readNoteBody(noteTarget.path);
			this.onSaved?.();
			new Notice(`Added task "${title}" and marked done in note.`);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(`Could not create task: ${msg}`);
			if (button.isConnected) button.disabled = false;
			if (checkbox && checkbox.isConnected) checkbox.disabled = false;
		}
	}

	private renderFooter(container: HTMLElement): void {
		const footer = container.createDiv({ cls: "skyline-modal-footer skyline-tb-footer" });
		const leftActions = footer.createDiv({ cls: "skyline-tb-footer-left" });
		const openTaskBtn = leftActions.createEl("button", {
			text: "Open task file",
			attr: { type: "button" },
		});
		openTaskBtn.addEventListener("click", (e: MouseEvent) => {
			const openInNewTab = e.metaKey || e.ctrlKey;
			this.close();
			void this.vaultService.openItem(this.task.path, openInNewTab);
		});

		const deleteTaskBtn = leftActions.createEl("button", {
			text: "Delete task",
			cls: "mod-warning",
			attr: { type: "button" },
		});
		deleteTaskBtn.addEventListener("click", () => {
			if (this.isSaving) return;
			this.isSaving = true;
			deleteTaskBtn.disabled = true;
			void (async () => {
				try {
					await this.vaultService.deleteTask(this.task);
					this.close();
					this.onSaved?.();
				} catch (err) {
					this.isSaving = false;
					if (deleteTaskBtn.isConnected) deleteTaskBtn.disabled = false;
					const msg = err instanceof Error ? err.message : String(err);
					new Notice(msg);
				}
			})();
		});

		const rightActions = footer.createDiv({ cls: "skyline-tb-footer-right" });
		rightActions
			.createEl("button", { text: "Cancel", attr: { type: "button" } })
			.addEventListener("click", () => this.close());
		rightActions
			.createEl("button", { text: "Save task", cls: "mod-cta", attr: { type: "button" } })
			.addEventListener("click", () => void this.submit());
	}

	private async submit(): Promise<void> {
		if (this.isSaving) return;
		if (!this.titleText.trim()) {
			new Notice("Please enter a task title.");
			return;
		}

		this.isSaving = true;
		try {
			await this.vaultService.updateTask(this.task, {
				title: this.titleText,
				bucket: this.selectedBucket,
				status: this.selectedStatus,
				ideaId: this.selectedIdeaId,
				priority: this.selectedPriority,
				colour: this.selectedColour,
				start: this.startDate,
				due: this.dueDate,
			});

			if (this.linkedNoteDirty && this.linkedNoteLoadedPath) {
				await this.vaultService.writeNoteBody(
					this.linkedNoteLoadedPath,
					this.linkedNoteBody
				);
			}

			this.close();
			this.onSaved?.();
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(msg);
		} finally {
			this.isSaving = false;
		}
	}

	private unloadNoteComponent(): void {
		if (this.noteRenderComponent) {
			this.noteRenderComponent.unload();
			this.noteRenderComponent = null;
		}
	}

	onClose(): void {
		this.isClosed = true;
		this.unloadNoteComponent();
		this.contentEl.empty();
	}
}
