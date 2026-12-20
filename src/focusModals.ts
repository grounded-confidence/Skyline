import { App, FuzzySuggestModal, Modal, Notice, Setting } from "obsidian";
import { getProjectWorkflowColumns } from "./projectColumns";
import { applyActiveSkylineTheme } from "./themes";
import { FocusTargetType, ResolvedTask, SkylineSettings } from "./types";
import { VaultService } from "./vaultService";

export class CaptureThoughtModal extends Modal {
	private title = "";
	private destination: "note" | "task" = "note";
	private submitting = false;
	private submitButtonEl: HTMLButtonElement | null = null;

	constructor(
		app: App,
		private readonly vaultService: VaultService,
		private readonly settings: SkylineSettings,
		private readonly onFinished?: () => void
	) {
		super(app);
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		this.contentEl.addClass("skyline-modal", "skyline-capture-modal");
		new Setting(this.contentEl)
			.setName("Capture thought")
			.setDesc("Save it here and return to what you were doing.")
			.setHeading();

		new Setting(this.contentEl).setName("Thought or action").addText((text) => {
			text.setPlaceholder("What is on your mind?");
			text.inputEl.addClass("skyline-input-full");
			text.onChange((value) => {
				this.title = value;
			});
			text.inputEl.addEventListener("keydown", (event) => {
				if (event.key === "Enter") {
					event.preventDefault();
					void this.submit();
				}
			});
			window.setTimeout(() => text.inputEl.focus(), 20);
		});

		new Setting(this.contentEl).setName("Save as").addDropdown((dropdown) => {
			dropdown
				.addOption("note", "Unassigned note")
				.addOption("task", "Task in Next")
				.setValue(this.destination)
				.onChange((value) => {
					this.destination = value === "task" ? "task" : "note";
				});
		});

		const footer = this.contentEl.createDiv({ cls: "skyline-modal-footer" });
		footer.createEl("button", { text: "Cancel" }).addEventListener("click", () => this.close());
		this.submitButtonEl = footer.createEl("button", {
			text: "Capture and return",
			cls: "mod-cta",
		});
		this.submitButtonEl.addEventListener("click", () => void this.submit());
	}

	private async submit(): Promise<void> {
		if (this.submitting) return;
		if (!this.title.trim()) {
			new Notice("Enter a thought first.");
			return;
		}
		this.submitting = true;
		if (this.submitButtonEl) this.submitButtonEl.disabled = true;
		try {
			if (this.destination === "task") {
				await this.vaultService.createTask({
					title: this.title,
					status: "todo",
					bucket: "next",
					ideaId: null,
					priority: "",
				});
			} else {
				const status = getProjectWorkflowColumns(this.settings, null)[0] ?? "Current";
				await this.vaultService.createIdea({
					title: this.title,
					project: null,
					groupPath: "",
					status,
				});
			}
			this.close();
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error));
		} finally {
			this.submitting = false;
			if (this.submitButtonEl) this.submitButtonEl.disabled = false;
		}
	}

	onClose(): void {
		this.contentEl.empty();
		this.onFinished?.();
	}
}

export class FocusTaskPickerModal extends FuzzySuggestModal<ResolvedTask> {
	constructor(
		app: App,
		private readonly tasks: ResolvedTask[],
		private readonly onSelect: (task: ResolvedTask) => void
	) {
		super(app);
		this.setPlaceholder("Choose one task for this Focus session");
		this.modalEl.addClass("skyline-modal");
		applyActiveSkylineTheme(this.modalEl);
	}

	getItems(): ResolvedTask[] {
		return this.tasks;
	}

	getItemText(item: ResolvedTask): string {
		return item.idea ? `${item.task.title} · ${item.idea.title}` : item.task.title;
	}

	onChooseItem(item: ResolvedTask): void {
		this.onSelect(item);
	}
}

export interface FocusTargetChoice {
	type: FocusTargetType;
	id: string;
	title: string;
	subtitle: string;
	typeLabel: string;
}

export class FocusTargetPickerModal extends FuzzySuggestModal<FocusTargetChoice> {
	constructor(
		app: App,
		private readonly choices: FocusTargetChoice[],
		private readonly onSelect: (choice: FocusTargetChoice) => void
	) {
		super(app);
		this.setPlaceholder("Choose a task, note, or project to focus on");
		this.modalEl.addClass("skyline-modal");
		applyActiveSkylineTheme(this.modalEl);
	}

	getItems(): FocusTargetChoice[] {
		return this.choices;
	}

	getItemText(item: FocusTargetChoice): string {
		return item.subtitle
			? `${item.title} · ${item.typeLabel} · ${item.subtitle}`
			: `${item.title} · ${item.typeLabel}`;
	}

	onChooseItem(item: FocusTargetChoice): void {
		this.onSelect(item);
	}
}

export class SwitchFocusModal extends Modal {
	private submitting = false;
	private confirmButtonEl: HTMLButtonElement | null = null;
	private cancelButtonEl: HTMLButtonElement | null = null;

	constructor(
		app: App,
		private readonly nextTaskTitle: string,
		private readonly currentTaskTitles: string[],
		private readonly onConfirm: () => Promise<void>
	) {
		super(app);
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		this.contentEl.addClass("skyline-modal");
		new Setting(this.contentEl).setName(`Focus on "${this.nextTaskTitle}"?`).setHeading();
		const current = this.currentTaskTitles.join(", ");
		this.contentEl.createEl("p", {
			text: current
				? `Switch from ${current}. Other in-progress tasks will return to To do so only one task remains active.`
				: "Switch your current Focus session to this task.",
		});

		const footer = this.contentEl.createDiv({ cls: "skyline-modal-footer" });
		this.cancelButtonEl = footer.createEl("button", { text: "Stay here" });
		this.cancelButtonEl.addEventListener("click", () => {
			if (!this.submitting) this.close();
		});
		this.confirmButtonEl = footer.createEl("button", { text: "Switch focus", cls: "mod-cta" });
		this.confirmButtonEl.addEventListener("click", () => {
			if (this.submitting) return;
			this.submitting = true;
			if (this.confirmButtonEl) this.confirmButtonEl.disabled = true;
			if (this.cancelButtonEl) this.cancelButtonEl.disabled = true;
			void (async () => {
				try {
					await this.onConfirm();
					this.close();
				} catch (error) {
					new Notice(error instanceof Error ? error.message : String(error));
				} finally {
					this.submitting = false;
					if (this.confirmButtonEl) this.confirmButtonEl.disabled = false;
					if (this.cancelButtonEl) this.cancelButtonEl.disabled = false;
				}
			})();
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
