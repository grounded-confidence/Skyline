const MIGRATION_PROMPT_PATTERN =
	/## Copyable prompt for a migration agent[\s\S]*?```text\r?\n([\s\S]*?)\r?\n```/;

/** Extracts the single maintained agent prompt from the bundled vault guide. */
export function extractMigrationAgentPrompt(guideMarkdown: string): string {
	const match = MIGRATION_PROMPT_PATTERN.exec(guideMarkdown);
	const prompt = match?.[1]?.trim().replace(/\r\n/g, "\n");
	if (!prompt) {
		throw new Error("The migration-agent prompt is missing from the vault structure guide.");
	}
	return prompt;
}
