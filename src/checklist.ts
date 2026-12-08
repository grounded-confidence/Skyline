const CHECKLIST_MARKER = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)[^\]](\])/;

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
