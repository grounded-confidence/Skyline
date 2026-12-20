import { describe, expect, it } from "vitest";
import { normaliseSkylineColour, skylineColourClass, tagColour } from "../src/colours";
import { parseIdeaNote, parseProjectNote, parseTaskNote, parseTimeboxNote } from "../src/parser";
import { DEFAULT_SETTINGS, RawNoteEntry } from "../src/types";

const SETTINGS = { ...DEFAULT_SETTINGS };
const BASE = { subtasksTotal: 0, subtasksDone: 0 };

function entry(path: string, frontmatter: Record<string, unknown>): RawNoteEntry {
	return { ...BASE, path, basename: "Coloured", frontmatter };
}

describe("Skyline colour coding", () => {
	it("accepts only shared palette colours and maps classes", () => {
		expect(normaliseSkylineColour(" BLUE ")).toBe("blue");
		expect(normaliseSkylineColour("chartreuse")).toBe("");
		expect(normaliseSkylineColour(null)).toBe("");
		expect(skylineColourClass("purple")).toBe("skyline-has-colour skyline-colour-purple");
		expect(skylineColourClass("")).toBe("");
	});

	it("reads colour on projects, ideas, tasks, and time-boxes with a color alias", () => {
		const project = parseProjectNote(
			entry("Skyline/Content/Content.md", { type: "project", colour: "blue" }),
			SETTINGS
		);
		const idea = parseIdeaNote(
			entry("Skyline/Content/Coloured.md", { type: "idea", color: "purple" }),
			SETTINGS
		);
		const task = parseTaskNote(
			entry("Skyline/Tasks/Coloured.md", { type: "task", colour: "red" }),
			SETTINGS
		);
		const timebox = parseTimeboxNote(
			entry("Skyline/Timeboxes/Coloured.md", {
				type: "timebox",
				mode: "event",
				colour: "green",
				date: "2026-12-10",
				start_time: "09:00",
				end_time: "10:00",
			}),
			SETTINGS
		);
		expect(project?.colour).toBe("blue");
		expect(idea?.colour).toBe("purple");
		expect(task?.colour).toBe("red");
		expect(timebox?.mode).toBe("event");
		expect(timebox?.colour).toBe("green");
	});

	it("assigns tags stable palette colours", () => {
		expect(tagColour("writing")).toBe(tagColour("#Writing"));
		expect(["red", "orange", "yellow", "green", "blue", "purple"]).toContain(
			tagColour("writing")
		);
		expect(tagColour("writing")).not.toBe(tagColour("video"));
	});

	it("defaults existing notes to no colour", () => {
		expect(parseIdeaNote(entry("Skyline/Plain.md", {}), SETTINGS)?.colour).toBe("");
		expect(parseTaskNote(entry("Skyline/Tasks/Plain.md", { type: "task" }), SETTINGS)?.colour).toBe("");
	});
});
