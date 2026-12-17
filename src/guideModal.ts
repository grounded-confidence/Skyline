import { App, Component, MarkdownRenderer, Modal, Notice, Setting } from "obsidian";
import vaultStructureGuide from "../docs/VAULT_STRUCTURE.md";
import { extractMigrationAgentPrompt } from "./migrationGuide";
import { applyActiveSkylineTheme } from "./themes";

/** Displays the canonical repository guide from the text bundled into main.js. */
export class VaultStructureGuideModal extends Modal {
	private readonly renderComponent = new Component();

	constructor(app: App) {
		super(app);
	}

	async onOpen(): Promise<void> {
		applyActiveSkylineTheme(this.modalEl);
		this.setTitle("Vault structure and migration guide");
		this.modalEl.addClass("skyline-guide-modal");
		this.contentEl.empty();
		this.contentEl.addClass("skyline-guide-modal-content");

		new Setting(this.contentEl)
			.setName("Migrate an existing vault")
			.setDesc("Copy the maintained instructions below and give them to an agent with vault access.")
			.addButton((button) => {
				button
					.setButtonText("Copy migration-agent prompt")
					.setCta()
					.onClick(() => void this.copyMigrationPrompt());
			});

		const guideEl = this.contentEl.createDiv({
			cls: "markdown-rendered skyline-guide-content",
		});
		const markdownWithoutTitle = vaultStructureGuide.replace(/^#[^\r\n]+\r?\n+/, "");
		this.renderComponent.load();
		await MarkdownRenderer.render(
			this.app,
			markdownWithoutTitle,
			guideEl,
			"",
			this.renderComponent
		);
	}

	onClose(): void {
		this.renderComponent.unload();
		this.contentEl.empty();
	}

	private async copyMigrationPrompt(): Promise<void> {
		try {
			const prompt = extractMigrationAgentPrompt(vaultStructureGuide);
			await navigator.clipboard.writeText(prompt);
			new Notice("Skyline migration-agent prompt copied.");
		} catch {
			new Notice("Could not copy the prompt. Select the prompt in the guide and copy it manually.");
		}
	}
}
