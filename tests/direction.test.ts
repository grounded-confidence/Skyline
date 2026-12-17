import { describe, expect, it } from "vitest";
import {
	addDirectionItem,
	cloneDirectionData,
	createEmptyDirectionData,
	DirectionData,
	formatDirectionDate,
	isCheckedSpecificHabit,
	isDirectionNotePath,
	isValidDirectionDate,
	moveCheckedSpecificHabits,
	parseDirectionBody,
	removeDirectionItem,
	serializeDirectionBody,
	serializeDirectionDocument,
	serializeDirectionLog,
	toggleDirectionItem,
	updateDirectionItemText,
} from "../src/direction";
import { parseIdeaNote } from "../src/parser";
import { DEFAULT_SETTINGS, RawNoteEntry } from "../src/types";

function buildLiveDirection(): DirectionData {
	return {
		generalGoal: [
			{ text: "Live a deliberate life", kind: "list", checked: false },
		],
		generalHabit: [{ text: "Plan the week on Sunday", kind: "list", checked: false }],
		specificGoal: [{ text: "Ship the portfolio", kind: "list", checked: false }],
		specificHabit: [
			{ text: "Walk twenty minutes", kind: "checklist", checked: false },
			{ text: "Read ten pages", kind: "checklist", checked: true },
			{ text: "Write journal", kind: "checklist", checked: false },
		],
	};
}

describe("Direction parsing and serialisation", () => {
	it("parses the four matrix sections from a log note with frontmatter", () => {
		const source = [
			"---",
			"type: direction-log",
			"date: 2026-12-17",
			"---",
			"",
			"# Direction",
			"",
			"## General Goal",
			"- Live a deliberate life",
			"- [X] Review values",
			"",
			"## General Habit",
			"- Plan the week on Sunday",
			"",
			"## Specific Goal",
			"* Ship the portfolio",
			"",
			"## Specific Habit",
			"- [ ] Walk twenty minutes",
			"- [x] Read ten pages",
			"",
			"## Notes",
			"- This section is ignored",
		].join("\r\n");

		expect(parseDirectionBody(source)).toEqual({
			generalGoal: [
				{ text: "Live a deliberate life", kind: "list", checked: false },
				{ text: "Review values", kind: "checklist", checked: true },
			],
			generalHabit: [
				{ text: "Plan the week on Sunday", kind: "list", checked: false },
			],
			specificGoal: [{ text: "Ship the portfolio", kind: "list", checked: false }],
			specificHabit: [
				{ text: "Walk twenty minutes", kind: "checklist", checked: false },
				{ text: "Read ten pages", kind: "checklist", checked: true },
			],
		});
	});

	it("handles empty sections, list variants, and missing notes", () => {
		const parsed = parseDirectionBody(
			[
				"## General Goal",
				"1. First aim",
				"## General Habit",
				"## Specific Goal",
				"- [ ]   Spaced   text  ",
				"",
				"## Specific Habit",
				"- [x] Done habit",
			].join("\n")
		);
		expect(parsed.generalGoal).toEqual([
			{ text: "First aim", kind: "list", checked: false },
		]);
		expect(parsed.generalHabit).toEqual([]);
		expect(parsed.specificGoal).toEqual([
			{ text: "Spaced text", kind: "checklist", checked: false },
		]);
		expect(parsed.specificHabit).toEqual([
			{ text: "Done habit", kind: "checklist", checked: true },
		]);
		expect(parseDirectionBody("")).toEqual(createEmptyDirectionData());
	});

	it("serialises the body and full documents deterministically", () => {
		const data = buildLiveDirection();
		const body = serializeDirectionBody(data);
		expect(body).toBe(
			[
				"## General Goal",
				"- Live a deliberate life",
				"",
				"## General Habit",
				"- Plan the week on Sunday",
				"",
				"## Specific Goal",
				"- Ship the portfolio",
				"",
				"## Specific Habit",
				"- [ ] Walk twenty minutes",
				"- [x] Read ten pages",
				"- [ ] Write journal",
			].join("\n")
		);
		expect(parseDirectionBody(body)).toEqual(data);

		const doc = serializeDirectionDocument(data);
		expect(doc.startsWith("---\ntype: direction\n---\n\n")).toBe(true);
		expect(parseDirectionBody(doc)).toEqual(data);

		const log = serializeDirectionLog(
			"2026-12-17",
			data,
			"2026-12-17T09:30:00.000Z"
		);
		expect(log).toContain(
			"---\ntype: direction-log\ndate: 2026-12-17\nlogged_at: 2026-12-17T09:30:00.000Z\n---"
		);
		expect(parseDirectionBody(log)).toEqual(data);
		expect(serializeDirectionLog("2026-12-17", data)).not.toContain("logged_at:");
	});
});

describe("Direction item editing", () => {
	it("adds, updates, toggles, and removes items without mutating input", () => {
		const original = createEmptyDirectionData();
		const added = addDirectionItem(original, "specificHabit", "checklist", "  Stretch  ");
		expect(original.specificHabit).toEqual([]);
		expect(added.specificHabit).toEqual([
			{ text: "Stretch", kind: "checklist", checked: false },
		]);

		const updated = updateDirectionItemText(added, "specificHabit", 0, "Stretch   daily");
		expect(updated.specificHabit[0]?.text).toBe("Stretch daily");
		expect(added.specificHabit[0]?.text).toBe("Stretch");
		expect(updateDirectionItemText(updated, "specificHabit", 0, "   ")).toBe(updated);

		const toggled = toggleDirectionItem(updated, "specificHabit", 0, true);
		expect(toggled.specificHabit[0]?.checked).toBe(true);
		expect(updated.specificHabit[0]?.checked).toBe(false);
		expect(toggleDirectionItem(updated, "specificHabit", 0, false)).toBe(updated);

		const listItem = addDirectionItem(original, "generalGoal", "list", "Aim");
		expect(toggleDirectionItem(listItem, "generalGoal", 0, true)).toBe(listItem);

		const removed = removeDirectionItem(toggled, "specificHabit", 0);
		expect(removed.specificHabit).toEqual([]);
		expect(toggled.specificHabit).toHaveLength(1);
		expect(removeDirectionItem(removed, "specificHabit", 0)).toBe(removed);
	});

	it("identifies only checked checklist items as completed habits", () => {
		expect(isCheckedSpecificHabit({ text: "Walk", kind: "checklist", checked: true })).toBe(true);
		expect(isCheckedSpecificHabit({ text: "Walk", kind: "checklist", checked: false })).toBe(false);
		expect(isCheckedSpecificHabit({ text: "Walk", kind: "list", checked: true })).toBe(false);
	});

	it("clones independently", () => {
		const original = buildLiveDirection();
		const copy = cloneDirectionData(original);
		copy.specificHabit[0]!.checked = true;
		expect(original.specificHabit[0]?.checked).toBe(false);
	});
});

describe("Direction logging", () => {
	it("moves checked Specific Habits into the day's snapshot and keeps the rest live", () => {
		const live = buildLiveDirection();
		const result = moveCheckedSpecificHabits(live, null, "2026-12-17");

		expect(result.movedCount).toBe(1);
		expect(result.hadExistingLog).toBe(false);
		expect(result.logEntry.dateIso).toBe("2026-12-17");
		expect(result.liveData.specificHabit).toEqual([
			{ text: "Walk twenty minutes", kind: "checklist", checked: false },
			{ text: "Write journal", kind: "checklist", checked: false },
		]);
		expect(result.logEntry.data.generalGoal).toEqual(live.generalGoal);
		expect(result.logEntry.data.generalHabit).toEqual(live.generalHabit);
		expect(result.logEntry.data.specificGoal).toEqual(live.specificGoal);
		expect(result.logEntry.data.specificHabit).toEqual([
			{ text: "Walk twenty minutes", kind: "checklist", checked: false },
			{ text: "Read ten pages", kind: "checklist", checked: true },
			{ text: "Write journal", kind: "checklist", checked: false },
		]);
		// Live and logged copies stay independent.
		result.liveData.specificHabit.push({
			text: "Extra",
			kind: "checklist",
			checked: false,
		});
		expect(result.logEntry.data.specificHabit).toHaveLength(3);
	});

	it("retains earlier same-day checked habits and refreshes the rest of the snapshot", () => {
		const live = buildLiveDirection();
		live.generalGoal = [{ text: "Updated vision", kind: "list", checked: false }];
		live.specificHabit = [
			{ text: "Walk twenty minutes", kind: "checklist", checked: true },
			{ text: "Write journal", kind: "checklist", checked: false },
		];
		const existingLog: DirectionData = {
			generalGoal: [{ text: "Old vision", kind: "list", checked: false }],
			generalHabit: [],
			specificGoal: [],
			specificHabit: [
				{ text: "Read ten pages", kind: "checklist", checked: true },
				{ text: "Walk twenty minutes", kind: "checklist", checked: false },
			],
		};

		const result = moveCheckedSpecificHabits(live, existingLog, "2026-12-17");
		expect(result.hadExistingLog).toBe(true);
		expect(result.movedCount).toBe(1);
		expect(result.liveData.specificHabit).toEqual([
			{ text: "Write journal", kind: "checklist", checked: false },
		]);
		expect(result.logEntry.data.generalGoal).toEqual([
			{ text: "Updated vision", kind: "list", checked: false },
		]);
		expect(result.logEntry.data.specificHabit).toEqual([
			{ text: "Read ten pages", kind: "checklist", checked: true },
			{ text: "Walk twenty minutes", kind: "checklist", checked: true },
			{ text: "Write journal", kind: "checklist", checked: false },
		]);
	});

	it("still snapshots the full matrix when nothing is checked", () => {
		const live = createEmptyDirectionData();
		live.specificHabit = [
			{ text: "Walk twenty minutes", kind: "checklist", checked: false },
		];
		const result = moveCheckedSpecificHabits(live, null, "2026-12-18");
		expect(result.movedCount).toBe(0);
		expect(result.liveData).toEqual(live);
		expect(result.logEntry.data).toEqual(live);
	});
});

describe("Direction dates and vault path guards", () => {
	it("validates strict ISO dates", () => {
		expect(isValidDirectionDate("2026-12-17")).toBe(true);
		expect(isValidDirectionDate("2024-02-29")).toBe(true);
		expect(isValidDirectionDate("2026-02-29")).toBe(false);
		expect(isValidDirectionDate("2026-13-01")).toBe(false);
		expect(isValidDirectionDate("2026-1-1")).toBe(false);
		expect(isValidDirectionDate("../etc/passwd")).toBe(false);
	});

	it("formats dates for display and tolerates invalid input", () => {
		expect(formatDirectionDate("2026-12-17")).toBe("17 December 2026");
		expect(formatDirectionDate("not-a-date")).toBe("not-a-date");
		expect(formatDirectionDate("2026-02-30")).toBe("2026-02-30");
	});

	it("recognises only the reserved top-level Direction folder", () => {
		expect(isDirectionNotePath("Skyline/Direction/Direction.md", "Skyline")).toBe(true);
		expect(
			isDirectionNotePath("Skyline/Direction/Log/2026-12-17.md", "Skyline")
		).toBe(true);
		expect(isDirectionNotePath("Skyline/Direction Notes/note.md", "Skyline")).toBe(false);
		expect(isDirectionNotePath("Skyline/Project/Direction/note.md", "Skyline")).toBe(false);
		expect(isDirectionNotePath("Direction/Direction.md", "")).toBe(true);
		expect(isDirectionNotePath("Other/Direction/note.md", "Skyline")).toBe(false);
	});

	it("does not parse Direction notes as ideas", () => {
		const base: RawNoteEntry = {
			path: "Skyline/Direction/Direction.md",
			basename: "Direction",
			frontmatter: { type: "direction" },
			inlineTags: [],
			subtasksTotal: 0,
			subtasksDone: 0,
			ctime: 0,
			mtime: 0,
		};
		expect(parseIdeaNote(base, DEFAULT_SETTINGS)).toBeNull();
		expect(
			parseIdeaNote(
				{
					...base,
					path: "Skyline/Direction/Log/2026-12-17.md",
					basename: "2026-12-17",
					frontmatter: { type: "direction-log", date: "2026-12-17" },
				},
				DEFAULT_SETTINGS
			)
		).toBeNull();
	});
});
