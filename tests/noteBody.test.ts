import { describe, expect, it } from "vitest";
import { replaceNoteBody, stripFrontmatter } from "../src/parser";

describe("replaceNoteBody", () => {
	it("preserves YAML frontmatter and replaces the Markdown body", () => {
		const original = "---\ntype: task\nid: task_1\nstatus: todo\n---\n\nOld body\n";
		const updated = replaceNoteBody(original, "Updated line 1\n- [ ] Checklist item");

		expect(updated).toBe(
			"---\ntype: task\nid: task_1\nstatus: todo\n---\n\nUpdated line 1\n- [ ] Checklist item\n"
		);
		expect(stripFrontmatter(updated)).toBe("Updated line 1\n- [ ] Checklist item");
	});

	it("preserves CRLF line endings when present", () => {
		const original = "---\r\ntype: task\r\n---\r\n\r\nOld\r\n";
		const updated = replaceNoteBody(original, "Line A\nLine B");

		expect(updated).toBe("---\r\ntype: task\r\n---\r\n\r\nLine A\r\nLine B\r\n");
	});

	it("handles frontmatter with no existing trailing body", () => {
		const original = "---\ntype: task\nid: task_2\n---";
		const updated = replaceNoteBody(original, "New notes");

		expect(updated).toBe("---\ntype: task\nid: task_2\n---\n\nNew notes\n");
	});

	it("clears the body while keeping frontmatter intact", () => {
		const original = "---\ntype: task\n---\n\nSome notes\n";
		const updated = replaceNoteBody(original, "   ");

		expect(updated).toBe("---\ntype: task\n---\n");
		expect(stripFrontmatter(updated)).toBe("");
	});

	it("replaces entire content when no frontmatter exists", () => {
		const original = "# Heading\n\n---\n\nHorizontal rule below";
		const updated = replaceNoteBody(original, "Fresh body");

		expect(updated).toBe("Fresh body\n");
		expect(replaceNoteBody(original, "")).toBe("");
	});
});
