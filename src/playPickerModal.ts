import { App, Modal, Notice, setIcon } from "obsidian";
import { renderTagBadge } from "./tagBadges";
import { applyActiveSkylineTheme } from "./themes";
import { buildPlayCandidates, PlayCandidate, PlayFilterMode } from "./timeboxEngine";
import {
	SkylineIdea,
	SkylineProject,
	SkylineSettings,
	SkylineTimebox,
	TimeboxOccurrence,
} from "./types";
import { VaultService } from "./vaultService";

export class PlayPickerModal extends Modal {
	private filterMode: PlayFilterMode = "recommended";
	private spotlightCandidate: PlayCandidate | null = null;
	private listEl: HTMLElement | null = null;
	private spotlightEl: HTMLElement | null = null;

	constructor(
		app: App,
		private readonly vaultService: VaultService,
		private readonly settings: SkylineSettings,
		private readonly ideas: SkylineIdea[],
		private readonly projects: SkylineProject[],
		private readonly timeboxes: SkylineTimebox[],
		private readonly occurrence: TimeboxOccurrence,
		private readonly onAssigned: () => void
	) {
		super(app);
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		this.modalEl.addClass("skyline-play-modal");

		contentEl.createEl("h2", { text: "Play time: pick a note" });

		const isRecurring = this.occurrence.timebox.repeatDays.length > 0;
		const metaText = `${this.occurrence.sourceDateIso}, ${this.occurrence.timebox.startTime} - ${this.occurrence.timebox.endTime} (${this.occurrence.durationMinutes}m). ${
			isRecurring
				? "Assigning a note applies only to this date; future sessions stay open for Play."
				: "Assigning a note updates this Play block into a Focus session."
		}`;
		contentEl.createEl("p", { text: metaText, cls: "skyline-play-meta" });

		// Controls bar: filter tabs + Surprise me button
		const controls = contentEl.createDiv({ cls: "skyline-play-controls" });
		const tabsWrap = controls.createDiv({ cls: "skyline-play-tabs" });

		const tabs: Array<{ mode: PlayFilterMode; label: string }> = [
			{ mode: "recommended", label: "Recommended" },
			{ mode: "neglected", label: "Neglected" },
			{ mode: "fits", label: "Fits block" },
		];
		const tabBtns: HTMLButtonElement[] = [];

		for (const tab of tabs) {
			const btn = tabsWrap.createEl("button", {
				text: tab.label,
				cls: `skyline-play-tab ${this.filterMode === tab.mode ? "is-active" : ""}`,
				attr: { type: "button" },
			});
			btn.addEventListener("click", () => {
				this.filterMode = tab.mode;
				this.spotlightCandidate = null;
				for (const b of tabBtns) b.removeClass("is-active");
				btn.addClass("is-active");
				this.renderCandidates();
			});
			tabBtns.push(btn);
		}

		const shuffleBtn = controls.createEl("button", {
			cls: "mod-cta skyline-play-shuffle-btn",
			attr: { type: "button" },
		});
		const icon = shuffleBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(icon, "shuffle");
		shuffleBtn.createSpan({ text: "Surprise me" });
		shuffleBtn.addEventListener("click", () => {
			this.pickRandomCandidate();
		});

		this.spotlightEl = contentEl.createDiv({ cls: "skyline-play-spotlight" });
		this.listEl = contentEl.createDiv({ cls: "skyline-play-list" });
		this.renderCandidates();
	}

	private getCandidates(): PlayCandidate[] {
		return buildPlayCandidates({
			ideas: this.ideas,
			projects: this.projects,
			timeboxes: this.timeboxes,
			occurrence: this.occurrence,
			completeColumn: this.settings.completeColumn,
			defaultTimezone: this.settings.defaultTimezone,
			filterMode: this.filterMode,
			nowUtcMs: Date.now(),
		});
	}

	private pickRandomCandidate(): void {
		const candidates = this.getCandidates();
		if (candidates.length === 0) {
			new Notice("No eligible notes match this filter.");
			return;
		}
		const pool =
			candidates.length > 1 && this.spotlightCandidate
				? candidates.filter((c) => c.idea.id !== this.spotlightCandidate?.idea.id)
				: candidates;
		const picked = pool[Math.floor(Math.random() * pool.length)] ?? candidates[0]!;
		this.spotlightCandidate = picked;
		this.renderSpotlight();
	}

	private renderSpotlight(): void {
		const container = this.spotlightEl;
		if (!container) return;
		container.empty();

		const cand = this.spotlightCandidate;
		if (!cand) {
			container.hide();
			return;
		}
		container.show();

		const header = container.createDiv({ cls: "skyline-play-spotlight-header" });
		header.createSpan({ text: "Suggested pick", cls: "skyline-play-spotlight-label" });
		if (cand.project) {
			header.createSpan({ text: cand.project.title, cls: "skyline-play-project-pill" });
		}

		container.createDiv({
			text: cand.idea.title,
			cls: "skyline-play-spotlight-title",
		});
		container.createDiv({
			text: cand.reason,
			cls: "skyline-play-reason",
		});

		const actions = container.createDiv({ cls: "skyline-play-spotlight-actions" });
		const lockBtn = actions.createEl("button", {
			text: "Lock in for this session",
			cls: "mod-cta",
			attr: { type: "button" },
		});
		lockBtn.addEventListener("click", () => {
			void this.assignIdea(cand.idea);
		});

		const againBtn = actions.createEl("button", {
			text: "Shuffle again",
			attr: { type: "button" },
		});
		againBtn.addEventListener("click", () => {
			this.pickRandomCandidate();
		});
	}

	private renderCandidates(): void {
		this.renderSpotlight();
		const list = this.listEl;
		if (!list) return;
		list.empty();

		const candidates = this.getCandidates();
		if (candidates.length === 0) {
			const msg =
				this.filterMode === "fits"
					? `No eligible notes have an estimate that fits within ${this.occurrence.durationMinutes} minutes.`
					: "No eligible notes are available for this Play slot (check active Project hours rules or add new notes).";
			list.createDiv({ text: msg, cls: "skyline-play-empty" });
			return;
		}

		for (const cand of candidates) {
			const row = list.createDiv({ cls: "skyline-play-row" });
			const info = row.createDiv({ cls: "skyline-play-row-info" });

			const titleLine = info.createDiv({ cls: "skyline-play-row-title-line" });
			titleLine.createSpan({ text: cand.idea.title, cls: "skyline-play-row-title" });
			for (const tag of cand.idea.tags.slice(0, 2)) {
				renderTagBadge(titleLine, tag);
			}
			if (cand.idea.tags.length > 2) {
				titleLine.createSpan({
					text: `+${cand.idea.tags.length - 2}`,
					cls: "skyline-badge skyline-tag-overflow",
					attr: { title: cand.idea.tags.map((t) => `#${t}`).join(" ") },
				});
			}

			const subLine = info.createDiv({ cls: "skyline-play-row-sub" });
			if (cand.project) {
				subLine.createSpan({ text: cand.project.title, cls: "skyline-play-project-pill" });
			}
			subLine.createSpan({ text: cand.reason, cls: "skyline-play-reason" });
			if (cand.idea.estimate) {
				subLine.createSpan({ text: `Est: ${cand.idea.estimate}`, cls: "skyline-play-est" });
			}

			const pickBtn = row.createEl("button", {
				text: "Choose",
				cls: "skyline-play-choose-btn",
				attr: { type: "button" },
			});
			pickBtn.addEventListener("click", () => {
				void this.assignIdea(cand.idea);
			});
		}
	}

	private async assignIdea(idea: SkylineIdea): Promise<void> {
		try {
			await this.vaultService.assignPlayOccurrenceToIdea(this.occurrence, idea);
			this.close();
			this.onAssigned();
		} catch (err) {
			new Notice(err instanceof Error ? err.message : String(err));
		}
	}
}
