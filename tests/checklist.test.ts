import { describe, expect, it } from "vitest";
import {
	extractChecklistLineText,
	findChecklistLineNumbers,
	setChecklistLineStatus,
} from "../src/checklist";

describe("Checklist note updates", () => {
	it("toggles only the requested checklist item and preserves CRLF line endings", () => {
		const source = [
			"---",
			"status: Organised",
			"---",
			"# Trip",
			"- [ ] Book flights",
			"- [x] Passport check",
			"1. [ ] Reserve hotel",
			"> - [ ] Confirm visa",
		].join("\r\n");
		const updated = setChecklistLineStatus(source, 4, true);
		expect(updated).toBe(source.replace("- [ ] Book flights", "- [x] Book flights"));
		expect(updated).toContain("\r\n");
		expect(setChecklistLineStatus(source, 5, false)).toBe(
			source.replace("- [x] Passport check", "- [ ] Passport check")
		);
		expect(setChecklistLineStatus(source, 6, true)).toContain("1. [x] Reserve hotel");
		expect(setChecklistLineStatus(source, 7, true)).toContain("> - [x] Confirm visa");
	});

	it("rejects missing, unchanged, and non-checklist lines", () => {
		const source = "# Notes\n- [ ] Already open\nPlain text";
		expect(setChecklistLineStatus(source, 1, false)).toBeNull();
		expect(setChecklistLineStatus(source, 2, true)).toBeNull();
		expect(setChecklistLineStatus(source, 8, true)).toBeNull();
		expect(setChecklistLineStatus(source, -1, true)).toBeNull();
	});

	it("finds checklist lines outside frontmatter and fenced code blocks", () => {
		const source = [
			"---",
			"title: Trip",
			"- [ ] Ignored in frontmatter",
			"---",
			"- [ ] First item",
			"```md",
			"- [ ] Ignored in code fence",
			"```",
			"  - [x] Second item",
			"1. [ ] Third item",
		].join("\n");

		expect(findChecklistLineNumbers(source)).toEqual([4, 8, 9]);
	});

	it("extracts clean plain-text task titles from checklist lines", () => {
		const source = [
			"- [ ] **Pack** [[Luggage Guide|luggage]] (Max 20kg)",
			"- [ ] Setup [eSIM](https://example.com) and `roaming`",
			"- [ ]   ",
			"Regular bullet",
		].join("\n");

		expect(extractChecklistLineText(source, 0)).toBe("Pack luggage (Max 20kg)");
		expect(extractChecklistLineText(source, 1)).toBe("Setup eSIM and roaming");
		expect(extractChecklistLineText(source, 2)).toBeNull();
		expect(extractChecklistLineText(source, 3)).toBeNull();
	});
});
