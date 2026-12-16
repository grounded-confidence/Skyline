import { setIcon } from "obsidian";
import { formatFocusTimer, getFocusRemainingMs, getNextChecklistItem } from "./focusSession";
import { ResolvedTask, SkylineFocusSession } from "./types";

export interface FocusRenderCallbacks {
	onShowBoard: () => void;
	onComplete: () => void;
	onTogglePause: () => void;
	onExtend: () => void;
	onChooseNext: () => void;
	onOpenNote: (path: string) => void;
	onCapture: () => void;
	loadNoteBody: (path: string) => Promise<string>;
}

export function updateFocusCountdown(
	container: HTMLElement,
	session: SkylineFocusSession,
	nowUtcMs: number
): void {
	const timerEl = container.querySelector<HTMLElement>(".skyline-focus-timer");
	if (!timerEl) return;
	timerEl.setText(formatFocusTimer(session, nowUtcMs));
	const remainingMs = getFocusRemainingMs(session, nowUtcMs);
	timerEl.toggleClass("is-finished", remainingMs === 0 && !session.paused);
}

export function renderFocusSession(params: {
	container: HTMLElement;
	resolved: ResolvedTask;
	session: SkylineFocusSession;
	renderGeneration: number;
	isCurrentRender: (generation: number) => boolean;
	callbacks: FocusRenderCallbacks;
}): void {
	const {
		container,
		resolved,
		session,
		renderGeneration,
		isCurrentRender,
		callbacks,
	} = params;
	const { task, idea, project } = resolved;

	const surface = container.createDiv({ cls: "skyline-focus-surface" });
	const header = surface.createEl("header", { cls: "skyline-focus-header" });
	const nowLabel = header.createDiv({ cls: "skyline-focus-now-label" });
	const targetIcon = nowLabel.createSpan({ cls: "skyline-btn-icon" });
	setIcon(targetIcon, "target");
	nowLabel.createSpan({ text: "Now" });

	const showBoardBtn = header.createEl("button", {
		text: "Show board",
		cls: "skyline-btn-ghost skyline-focus-show-board",
		attr: { type: "button", "aria-label": "Leave Focus and show the board" },
	});
	showBoardBtn.addEventListener("click", callbacks.onShowBoard);

	const main = surface.createEl("main", { cls: "skyline-focus-main" });
	const context = [
		project?.title,
		idea?.title,
	].filter((value): value is string => Boolean(value));
	if (context.length > 0) {
		main.createDiv({ text: context.join(" / "), cls: "skyline-focus-context" });
	}
	main.createEl("h1", { text: task.title, cls: "skyline-focus-task-title" });

	const timerEl = main.createDiv({
		text: formatFocusTimer(session, Date.now()),
		cls: `skyline-focus-timer ${session.paused ? "is-paused" : ""}`,
		attr: { role: "timer", "aria-label": "Focus session timer", "aria-live": "off" },
	});
	timerEl.toggleClass(
		"is-finished",
		getFocusRemainingMs(session, Date.now()) === 0 && !session.paused
	);

	const nextStep = main.createDiv({ cls: "skyline-focus-next-step skyline-is-hidden" });
	nextStep.createDiv({ text: "Next step", cls: "skyline-focus-section-label" });
	const nextStepText = nextStep.createDiv({ cls: "skyline-focus-next-step-text" });

	const primaryActions = main.createDiv({ cls: "skyline-focus-primary-actions" });
	const completeBtn = primaryActions.createEl("button", {
		text: "Complete task",
		cls: "mod-cta skyline-focus-action",
		attr: { type: "button" },
	});
	completeBtn.addEventListener("click", () => {
		completeBtn.disabled = true;
		callbacks.onComplete();
	});

	const pauseBtn = primaryActions.createEl("button", {
		text: session.paused ? "Resume" : "Pause",
		cls: "skyline-btn-subtle skyline-focus-action",
		attr: { type: "button" },
	});
	pauseBtn.addEventListener("click", callbacks.onTogglePause);

	if (session.endAtMs !== null || session.pausedRemainingMs !== null) {
		const extendBtn = primaryActions.createEl("button", {
			text: "+15 min",
			cls: "skyline-btn-subtle skyline-focus-action",
			attr: { type: "button", title: "Extend this Focus session without changing the calendar" },
		});
		extendBtn.addEventListener("click", callbacks.onExtend);
	}

	const chooseNextBtn = primaryActions.createEl("button", {
		text: "Choose next task",
		cls: "skyline-btn-ghost skyline-focus-action",
		attr: { type: "button" },
	});
	chooseNextBtn.addEventListener("click", callbacks.onChooseNext);

	const secondaryActions = main.createDiv({ cls: "skyline-focus-secondary-actions" });
	const workingNotePath = idea?.path ?? task.path;
	const openNoteBtn = secondaryActions.createEl("button", {
		cls: "skyline-btn-subtle",
		attr: { type: "button" },
	});
	const openIcon = openNoteBtn.createSpan({ cls: "skyline-btn-icon" });
	setIcon(openIcon, "file-text");
	openNoteBtn.createSpan({ text: idea ? "Open working note" : "Open task note" });
	openNoteBtn.addEventListener("click", () => callbacks.onOpenNote(workingNotePath));

	const captureBtn = secondaryActions.createEl("button", {
		cls: "skyline-btn-ghost",
		attr: { type: "button" },
	});
	const captureIcon = captureBtn.createSpan({ cls: "skyline-btn-icon" });
	setIcon(captureIcon, "inbox");
	captureBtn.createSpan({ text: "Capture thought" });
	captureBtn.addEventListener("click", callbacks.onCapture);

	void (async () => {
		const paths = idea && idea.path !== task.path ? [idea.path, task.path] : [task.path];
		for (const path of paths) {
			const body = await callbacks.loadNoteBody(path);
			if (!isCurrentRender(renderGeneration)) return;
			const item = getNextChecklistItem(body);
			if (!item) continue;
			nextStepText.setText(item);
			nextStep.removeClass("skyline-is-hidden");
			return;
		}
	})().catch(() => {
		// A checklist preview is optional; Focus remains usable if a note cannot be read.
	});
}
