import { describe, expect, it } from "vitest";
import { setChecklistLineStatus } from "../src/checklist";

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
});
