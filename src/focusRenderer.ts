import { App, Component, MarkdownRenderer, Notice, setIcon } from "obsidian";
import {
	formatFocusElapsed,
	formatFocusTimer,
	getFocusRemainingMs,
	getNextChecklistItem,
} from "./focusSession";
import {
	FocusTargetType,
	ResolvedTask,
	SkylineFocusSession,
	SkylineIdea,
	SkylineProject,
} from "./types";

export interface FocusRenderTarget {
	focusType: FocusTargetType;
	task?: ResolvedTask | null;
	idea?: SkylineIdea | null;
	project?: SkylineProject | null;
	relatedTasks?: ResolvedTask[];
	relatedNotes?: SkylineIdea[];
	workingNotePath: string | null;
	workingNoteTitle: string;
}

export interface FocusRenderCallbacks {
	onShowBoard: () => void;
	onComplete: () => void;
	onTogglePause: () => void;
	onStop: () => void;
	onExtend: () => void;
	onChooseNext: () => void;
	onOpenNote: (path: string) => void;
	onOpenLink: (href: string, sourcePath: string, newLeaf: boolean) => void;
	loadNoteBody: (path: string) => Promise<string>;
	saveNoteBody: (path: string, body: string) => Promise<void>;
	onToggleChecklistItem: (path: string, itemIndex: number, checked: boolean) => Promise<boolean>;
	onPromoteChecklistItem: (itemIndex: number) => Promise<{ title: string }>;
}

function formatElapsedCaption(session: SkylineFocusSession, nowUtcMs: number): string {
	const isTimed = session.endAtMs !== null || session.pausedRemainingMs !== null;
	if (isTimed) {
		return `In focus · ${formatFocusElapsed(session, nowUtcMs)}`;
	}
	return session.paused ? "Focus timer paused" : "Time in focus";
}

export function updateFocusCountdown(
	container: HTMLElement,
	session: SkylineFocusSession,
	nowUtcMs: number
): void {
	const timerEl = container.querySelector<HTMLElement>(".skyline-focus-timer");
	if (timerEl) {
		timerEl.setText(formatFocusTimer(session, nowUtcMs));
		const remainingMs = getFocusRemainingMs(session, nowUtcMs);
		timerEl.toggleClass("is-finished", remainingMs === 0 && !session.paused);
	}
	const elapsedEl = container.querySelector<HTMLElement>(".skyline-focus-elapsed");
	if (elapsedEl) {
		elapsedEl.setText(formatElapsedCaption(session, nowUtcMs));
	}
}

export function renderFocusEmptyState(params: {
	container: HTMLElement;
	onAddTask: () => void;
	onOpenPriorities: () => void;
	onChooseTarget?: () => void;
}): void {
	const { container, onAddTask, onOpenPriorities, onChooseTarget } = params;

	const surface = container.createDiv({ cls: "skyline-focus-surface is-idle" });
	const main = surface.createEl("main", { cls: "skyline-focus-idle-main" });

	const headerGroup = main.createDiv({ cls: "skyline-focus-idle-header" });
	const nowLabel = headerGroup.createDiv({ cls: "skyline-focus-eyebrow" });
	const targetIcon = nowLabel.createSpan({ cls: "skyline-btn-icon" });
	setIcon(targetIcon, "target");
	nowLabel.createSpan({ text: "Focus" });

	headerGroup.createEl("h1", {
		text: "No active tasks yet",
		cls: "skyline-focus-task-title",
	});
	headerGroup.createEl("p", {
		text: "Add a task, or choose a task, note, or project to focus on.",
		cls: "skyline-focus-idle-subtitle",
	});

	const actions = main.createDiv({ cls: "skyline-focus-idle-actions" });
	if (onChooseTarget) {
		const chooseBtn = actions.createEl("button", {
			text: "Choose what to focus",
			cls: "mod-cta skyline-focus-action",
			attr: { type: "button" },
		});
		chooseBtn.addEventListener("click", onChooseTarget);
	}
	const addBtn = actions.createEl("button", {
		text: "Add task",
		cls: "skyline-btn-subtle skyline-focus-action",
		attr: { type: "button" },
	});
	addBtn.addEventListener("click", onAddTask);

	const prioBtn = actions.createEl("button", {
		text: "Open Priorities",
		cls: "skyline-btn-subtle skyline-focus-action",
		attr: { type: "button" },
	});
	prioBtn.addEventListener("click", onOpenPriorities);
}

export function renderFocusSession(params: {
	app: App;
	renderComponent: Component;
	container: HTMLElement;
	target: FocusRenderTarget;
	session: SkylineFocusSession;
	renderGeneration: number;
	isCurrentRender: (generation: number) => boolean;
	callbacks: FocusRenderCallbacks;
}): void {
	const {
		app,
		renderComponent,
		container,
		target,
		session,
		renderGeneration,
		isCurrentRender,
		callbacks,
	} = params;
	const { task, idea, project } = target;
	const workingNotePath = target.workingNotePath;
	const workingNoteTitle = target.workingNoteTitle;

	const surface = container.createDiv({ cls: "skyline-focus-surface" });
	const layout = surface.createDiv({ cls: "skyline-focus-layout" });
	const main = layout.createEl("main", { cls: "skyline-focus-main" });
	const nowBadge = main.createDiv({ cls: "skyline-focus-eyebrow" });
	const targetIcon = nowBadge.createSpan({ cls: "skyline-btn-icon" });
	setIcon(targetIcon, "target");
	const kindLabel =
		target.focusType === "task" ? "task" : target.focusType === "note" ? "note" : "project";
	nowBadge.createSpan({
		text: session.paused ? "Paused" : `Focusing on a ${kindLabel}`,
	});

	const context = (
		target.focusType === "task"
			? [project?.title, idea?.title]
			: target.focusType === "note"
				? [project?.title ?? "Unassigned"]
				: [project?.outcome ?? ""]
	).filter((value): value is string => Boolean(value));
	if (context.length > 0) {
		main.createDiv({ text: context.join(" / "), cls: "skyline-focus-context" });
	}
	const heading =
		target.focusType === "task"
			? task?.task.title ?? ""
			: target.focusType === "note"
				? idea?.title ?? ""
				: project?.title ?? "";
	main.createEl("h1", { text: heading, cls: "skyline-focus-task-title" });

	const nowMs = Date.now();
	const timerCard = main.createDiv({ cls: "skyline-focus-timer-card" });
	const timerEl = timerCard.createDiv({
		text: formatFocusTimer(session, nowMs),
		cls: `skyline-focus-timer ${session.paused ? "is-paused" : ""}`,
		attr: { role: "timer", "aria-label": "Focus session timer", "aria-live": "off" },
	});
	timerEl.toggleClass(
		"is-finished",
		getFocusRemainingMs(session, nowMs) === 0 && !session.paused
	);
	timerCard.createDiv({
		text: formatElapsedCaption(session, nowMs),
		cls: "skyline-focus-elapsed",
	});

	const nextStep = main.createDiv({ cls: "skyline-focus-next-step skyline-is-hidden" });
	nextStep.createDiv({ text: "Next step", cls: "skyline-focus-section-label" });
	const nextStepText = nextStep.createDiv({ cls: "skyline-focus-next-step-text" });

	const primaryActions = main.createDiv({ cls: "skyline-focus-primary-actions" });
	if (target.focusType === "task" && task) {
		const completeBtn = primaryActions.createEl("button", {
			text: "Complete task",
			cls: "mod-cta skyline-focus-action",
			attr: { type: "button" },
		});
		completeBtn.addEventListener("click", () => {
			completeBtn.disabled = true;
			callbacks.onComplete();
		});
	}

	const pauseBtn = primaryActions.createEl("button", {
		cls: "skyline-btn-subtle skyline-focus-action",
		attr: { type: "button" },
	});
	const pauseIcon = pauseBtn.createSpan({ cls: "skyline-btn-icon" });
	setIcon(pauseIcon, session.paused ? "play" : "pause");
	pauseBtn.createSpan({ text: session.paused ? "Resume" : "Pause" });
	pauseBtn.addEventListener("click", callbacks.onTogglePause);

	const stopBtn = primaryActions.createEl("button", {
		cls: "skyline-btn-subtle skyline-focus-action skyline-focus-stop-btn",
		attr: {
			type: "button",
			title: "Stop Focus session and return to Priorities",
		},
	});
	const stopIcon = stopBtn.createSpan({ cls: "skyline-btn-icon" });
	setIcon(stopIcon, "square");
	stopBtn.createSpan({ text: "Stop" });
	stopBtn.addEventListener("click", () => {
		stopBtn.disabled = true;
		callbacks.onStop();
	});

	if (session.endAtMs !== null || session.pausedRemainingMs !== null) {
		const extendBtn = primaryActions.createEl("button", {
			text: "+15 min",
			cls: "skyline-btn-subtle skyline-focus-action",
			attr: { type: "button", title: "Extend this Focus session without changing the calendar" },
		});
		extendBtn.addEventListener("click", callbacks.onExtend);
	}

	const chooseNextBtn = primaryActions.createEl("button", {
		text: "Choose next",
		cls: "skyline-btn-ghost skyline-focus-action",
		attr: { type: "button" },
	});
	chooseNextBtn.addEventListener("click", callbacks.onChooseNext);

	const renderRelatedList = (
		label: string,
		entries: Array<{ title: string; meta: string }>
	): void => {
		if (entries.length === 0) return;
		const section = main.createDiv({ cls: "skyline-focus-related" });
		const header = section.createEl("button", {
			cls: "skyline-focus-related-header",
			attr: { type: "button", "aria-expanded": "true" },
		});
		const chevron = header.createSpan({ cls: "skyline-focus-related-chevron" });
		setIcon(chevron, "chevron-down");
		header.createSpan({ text: label, cls: "skyline-focus-related-label" });
		header.createSpan({
			text: String(entries.length),
			cls: "skyline-count-pill",
		});
		let collapsed = false;
		header.addEventListener("click", () => {
			collapsed = !collapsed;
			section.toggleClass("is-collapsed", collapsed);
			header.setAttribute("aria-expanded", String(!collapsed));
			setIcon(chevron, collapsed ? "chevron-right" : "chevron-down");
		});
		const list = section.createDiv({ cls: "skyline-focus-related-list" });
		for (const entry of entries) {
			const row = list.createDiv({ cls: "skyline-focus-related-item" });
			row.createSpan({ text: entry.title, cls: "skyline-focus-related-title" });
			if (entry.meta) {
				row.createSpan({ text: entry.meta, cls: "skyline-badge" });
			}
		}
	};
	if (target.focusType === "note") {
		renderRelatedList(
			"Linked tasks",
			(target.relatedTasks ?? []).map((resolved) => ({
				title: resolved.task.title,
				meta: resolved.task.status,
			}))
		);
	} else if (target.focusType === "project") {
		renderRelatedList(
			"Project notes",
			(target.relatedNotes ?? []).map((relatedIdea) => ({
				title: relatedIdea.title,
				meta: relatedIdea.status,
			}))
		);
		renderRelatedList(
			"Project tasks",
			(target.relatedTasks ?? []).map((resolved) => ({
				title: resolved.task.title,
				meta: resolved.task.status,
			}))
		);
	}

	// Embedded working note pane (beside Focus controls on wide screens, below on narrow screens)
	const notePane = layout.createEl("aside", { cls: "skyline-focus-note-pane" });
	const noteHeader = notePane.createDiv({ cls: "skyline-focus-note-header" });
	const noteTitleGroup = noteHeader.createDiv({ cls: "skyline-focus-note-title-group" });
	const noteIcon = noteTitleGroup.createSpan({ cls: "skyline-btn-icon" });
	setIcon(noteIcon, "file-text");
	noteTitleGroup.createSpan({ text: workingNoteTitle, cls: "skyline-focus-note-title" });

	const noteBodyEl = notePane.createDiv({ cls: "skyline-focus-note-body" });
	if (!workingNotePath) {
		noteBodyEl.createDiv({
			text: "No project note yet. Open the project to add one.",
			cls: "skyline-focus-note-empty",
		});
		return;
	}

	const noteActions = noteHeader.createDiv({ cls: "skyline-focus-note-actions" });
	const editToggleBtn = noteActions.createEl("button", {
		cls: "skyline-btn-ghost skyline-focus-note-btn",
		text: "Edit",
		attr: { type: "button" },
	});
	const saveBtn = noteActions.createEl("button", {
		cls: "mod-cta skyline-focus-note-btn skyline-is-hidden",
		text: "Save",
		attr: { type: "button" },
	});
	const openExternalBtn = noteActions.createEl("button", {
		cls: "clickable-icon skyline-icon-btn",
		attr: {
			type: "button",
			"aria-label": "Open note in new tab",
			title: "Open note in new tab",
		},
	});
	setIcon(openExternalBtn, "external-link");
	openExternalBtn.addEventListener("click", () => callbacks.onOpenNote(workingNotePath));

	let currentBody = "";
	let isEditing = false;
	let isDirty = false;
	let isSaving = false;

	const syncNextStep = (body: string): void => {
		const item = getNextChecklistItem(body);
		if (item) {
			nextStepText.setText(item);
			nextStep.removeClass("skyline-is-hidden");
		} else {
			nextStep.addClass("skyline-is-hidden");
		}
	};

	const saveEdits = async (): Promise<void> => {
		if (!isDirty || isSaving) return;
		isSaving = true;
		saveBtn.disabled = true;
		try {
			await callbacks.saveNoteBody(workingNotePath, currentBody);
			isDirty = false;
			saveBtn.addClass("skyline-is-hidden");
			syncNextStep(currentBody);
			new Notice("Saved note.");
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(`Could not save note: ${msg}`);
		} finally {
			isSaving = false;
			if (saveBtn.isConnected) saveBtn.disabled = false;
		}
	};

	const renderNoteBody = async (): Promise<void> => {
		noteBodyEl.empty();
		editToggleBtn.setText(isEditing ? "Preview" : "Edit");
		saveBtn.toggleClass("skyline-is-hidden", !isEditing || !isDirty);

		if (isEditing) {
			const editor = noteBodyEl.createEl("textarea", {
				cls: "skyline-focus-note-editor",
				attr: { "aria-label": `Edit ${workingNoteTitle}` },
			});
			editor.value = currentBody;
			editor.addEventListener("input", () => {
				currentBody = editor.value;
				isDirty = true;
				saveBtn.removeClass("skyline-is-hidden");
			});
			editor.addEventListener("keydown", (e: KeyboardEvent) => {
				if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
					e.preventDefault();
					void saveEdits();
				}
			});
			window.setTimeout(() => editor.focus(), 10);
			return;
		}

		if (!currentBody.trim()) {
			noteBodyEl.createDiv({
				text: "No note content yet. Click Edit to start writing.",
				cls: "skyline-focus-note-empty",
			});
			return;
		}

		const preview = noteBodyEl.createDiv({
			cls: "markdown-rendered skyline-focus-note-preview",
		});
		await MarkdownRenderer.render(
			app,
			currentBody,
			preview,
			workingNotePath,
			renderComponent
		);
		if (!isCurrentRender(renderGeneration) || isEditing) return;

		preview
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

		preview.addEventListener("click", (e: MouseEvent) => {
			const target = e.target as HTMLElement | null;
			if (!target) return;

			const promoteBtn = target.closest<HTMLButtonElement>(
				"button.skyline-checklist-promote-btn"
			);
			if (promoteBtn) {
				e.preventDefault();
				e.stopPropagation();
				const itemIndex = Number(promoteBtn.dataset.skylineChecklistIndex);
				if (!Number.isInteger(itemIndex) || itemIndex < 0 || promoteBtn.disabled) return;
				const li = promoteBtn.closest("li.task-list-item");
				const checkbox = li?.querySelector<HTMLInputElement>(
					':scope > input[type="checkbox"]'
				);
				promoteBtn.disabled = true;
				if (checkbox) checkbox.disabled = true;
				void (async () => {
					try {
						const { title } = await callbacks.onPromoteChecklistItem(itemIndex);
						if (checkbox) checkbox.checked = true;
						if (li) li.classList.add("is-checked");
						promoteBtn.remove();
						currentBody = await callbacks.loadNoteBody(workingNotePath);
						syncNextStep(currentBody);
						new Notice(`Added task "${title}" and marked done in note.`);
					} catch (err) {
						const msg = err instanceof Error ? err.message : String(err);
						new Notice(`Could not create task: ${msg}`);
						if (promoteBtn.isConnected) promoteBtn.disabled = false;
						if (checkbox && checkbox.isConnected) checkbox.disabled = false;
					}
				})();
				return;
			}

			const checkbox = target.closest<HTMLInputElement>(
				'.task-list-item > input[type="checkbox"]'
			);
			if (checkbox) {
				e.preventDefault();
				e.stopPropagation();
				const itemIndex = Number(checkbox.dataset.skylineChecklistIndex);
				if (!Number.isInteger(itemIndex) || itemIndex < 0 || checkbox.disabled) return;
				// Browser already flipped `checkbox.checked` before firing `click`; `preventDefault` reverts it afterwards.
				const checked = checkbox.checked;
				checkbox.disabled = true;
				void (async () => {
					try {
						const updated = await callbacks.onToggleChecklistItem(
							workingNotePath,
							itemIndex,
							checked
						);
						if (!updated) {
							new Notice("Could not find this checklist item in the note.");
							return;
						}
						checkbox.checked = checked;
						checkbox.parentElement?.classList.toggle("is-checked", checked);
						currentBody = await callbacks.loadNoteBody(workingNotePath);
						syncNextStep(currentBody);
					} catch (err) {
						const msg = err instanceof Error ? err.message : String(err);
						new Notice(`Could not update checklist item: ${msg}`);
					} finally {
						if (checkbox.isConnected) checkbox.disabled = false;
					}
				})();
				return;
			}

			const link = target.closest<HTMLAnchorElement>("a.internal-link");
			if (link) {
				e.preventDefault();
				e.stopPropagation();
				const href = link.dataset.href ?? link.getAttribute("href") ?? "";
				if (href) {
					callbacks.onOpenLink(href, workingNotePath, e.metaKey || e.ctrlKey);
				}
			}
		});
	};

	editToggleBtn.addEventListener("click", () => {
		void (async () => {
			if (isEditing && isDirty) {
				await saveEdits();
			}
			isEditing = !isEditing;
			await renderNoteBody();
		})();
	});

	saveBtn.addEventListener("click", () => {
		void saveEdits();
	});

	void (async () => {
		currentBody = await callbacks.loadNoteBody(workingNotePath);
		if (!isCurrentRender(renderGeneration)) return;
		syncNextStep(currentBody);
		await renderNoteBody();
	})().catch(() => {
		// Focus remains usable if the working note cannot be read.
	});
}
