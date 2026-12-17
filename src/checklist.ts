const CHECKLIST_MARKER = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)[^\]](\])/;
const CHECKLIST_LINE_PREFIX = /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[[^\]]\]\s*/;

/** Returns 0-based line numbers for all checklist items outside frontmatter and fenced code blocks. */
export function findChecklistLineNumbers(markdown: string): number[] {
	const lines = markdown.split(/\r?\n/);
	const result: number[] = [];
	let startIdx = 0;

	if (lines[0]?.trim() === "---") {
		for (let i = 1; i < lines.length; i++) {
			if (lines[i]?.trim() === "---") {
				startIdx = i + 1;
				break;
			}
		}
	}

	let fence: "```" | "~~~" | null = null;
	for (let i = startIdx; i < lines.length; i++) {
		const line = lines[i] ?? "";
		const fenceMatch = /^\s*(```|~~~)/.exec(line);
		if (fenceMatch) {
			const marker = fenceMatch[1] as "```" | "~~~";
			if (fence === null) fence = marker;
			else if (fence === marker) fence = null;
			continue;
		}
		if (fence !== null) continue;
		if (CHECKLIST_MARKER.test(line)) {
			result.push(i);
		}
	}

	return result;
}

/** Extracts a clean plain-text task title from one Markdown checklist line. */
export function extractChecklistLineText(markdown: string, lineNumber: number): string | null {
	if (!Number.isInteger(lineNumber) || lineNumber < 0) return null;
	const lines = markdown.split(/\r?\n/);
	const line = lines[lineNumber];
	if (line === undefined || !CHECKLIST_MARKER.test(line)) return null;

	const cleaned = line
		.replace(CHECKLIST_LINE_PREFIX, "")
		.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
		.replace(/\[\[([^\]]+)\]\]/g, "$1")
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
		.replace(/(`|\*\*|__|~~|\*|_)/g, "")
		.replace(/\s+/g, " ")
		.trim();

	return cleaned.length > 0 ? cleaned : null;
}

/** Updates one cached checklist line while preserving all other note content and line endings. */
export function setChecklistLineStatus(
	markdown: string,
	lineNumber: number,
	checked: boolean
): string | null {
	if (!Number.isInteger(lineNumber) || lineNumber < 0) return null;
	const lines = markdown.split(/\r?\n/);
	const line = lines[lineNumber];
	if (line === undefined) return null;
	const updatedLine = line.replace(
		CHECKLIST_MARKER,
		(_match, prefix: string, closingBracket: string) =>
			`${prefix}${checked ? "x" : " "}${closingBracket}`
	);
	if (updatedLine === line) return null;
	lines[lineNumber] = updatedLine;
	return lines.join(markdown.includes("\r\n") ? "\r\n" : "\n");
}
