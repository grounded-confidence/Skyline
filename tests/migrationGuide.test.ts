import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractMigrationAgentPrompt } from "../src/migrationGuide";

const canonicalGuide = readFileSync(
	new URL("../docs/VAULT_STRUCTURE.md", import.meta.url),
	"utf8"
);

describe("Bundled vault structure and migration guide", () => {
	it("extracts the maintained agent prompt from the canonical guide", () => {
		const prompt = extractMigrationAgentPrompt(canonicalGuide);

		expect(
			prompt.startsWith("Migrate my existing Obsidian vault into Skyline's folder and file structure.")
		).toBe(true);
		expect(prompt).toContain("Start in dry-run mode:");
		expect(prompt).toContain("Never put project_id or project on a Task.");
		expect(prompt).toContain("Finish with:");
		expect(prompt).not.toContain("```");
	});

	it("supports CRLF Markdown and rejects a guide without the maintained prompt", () => {
		const sample = [
			"# Guide",
			"",
			"## Copyable prompt for a migration agent",
			"",
			"```text",
			"First instruction.",
			"Second instruction.",
			"```",
		].join("\r\n");
		expect(extractMigrationAgentPrompt(sample)).toBe("First instruction.\nSecond instruction.");

		expect(() => extractMigrationAgentPrompt("# Guide without a prompt")).toThrow(
			"The migration-agent prompt is missing from the vault structure guide."
		);
	});
});
