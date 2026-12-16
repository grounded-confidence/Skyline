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
			prompt.startsWith("Migrate my Obsidian notes, tasks, ideas, calendar events, and time-boxes into Skyline.")
		).toBe(true);
		expect(prompt).toContain("Start in dry-run mode:");
		expect(prompt).toContain("never add project_id or project to a Task");
		expect(prompt).toContain("Finish with:");
		expect(prompt).not.toContain("```");
	});

	it("documents the complete Priorities and TimeBox migration schema", () => {
		for (const field of [
			"in_priorities",
			"type: timebox",
			"tb_",
			"colour",
			"start_time",
			"end_time",
			"timezone",
			"repeat_days",
			"skipped_dates",
			"task_id",
			"included_projects",
			"excluded_projects",
		]) {
			expect(canonicalGuide).toContain(field);
		}
		for (const mode of ["mode: event", "mode: idea", "mode: projects", "mode: play"]) {
			expect(canonicalGuide).toContain(mode);
		}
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
