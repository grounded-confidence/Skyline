import { describe, expect, it } from "vitest";
import { buildWorkspaceModel, FolderSnapshot } from "../src/boardBuilder";
import { DEFAULT_SETTINGS, RawNoteEntry, SkylineSettings } from "../src/types";

function idea(
	path: string,
	id: string,
	status: string,
	inPriorities = false
): RawNoteEntry {
	return {
		path,
		basename: id,
		frontmatter: { type: "idea", id, status, ...(inPriorities ? { in_priorities: true } : {}) },
		subtasksTotal: 0,
		subtasksDone: 0,
	};
}

function task(title: string, ideaId?: string): RawNoteEntry {
	return {
		path: `Skyline/Tasks/${title}.md`,
		basename: title,
		frontmatter: { type: "task", status: "todo", idea_id: ideaId },
		subtasksTotal: 0,
		subtasksDone: 0,
	};
}

describe("Board visibility settings", () => {
	it("hides selected projects and columns without disabling their underlying data", () => {
		const settings: SkylineSettings = {
			...DEFAULT_SETTINGS,
			hiddenProjects: ["Assets"],
			hiddenColumns: ["Next"],
		};
		const folders: FolderSnapshot = {
			rootExists: true,
			projectNames: ["Assets", "Writing"],
			projectGroups: new Map([
				["Assets", []],
				["Writing", []],
			]),
		};
		const entries: RawNoteEntry[] = [
			idea("Skyline/Assets/Logo.md", "asset", "Archive", true),
			idea("Skyline/Writing/Next note.md", "writing-next", "Next", true),
			idea("Skyline/Writing/Current draft.md", "writing-draft", "Current", true),
			idea("Skyline/Writing/Organised note.md", "writing-organised", "Current"),
			idea("Skyline/Loose draft.md", "loose-draft", "Current", true),
			idea("Skyline/Loose next.md", "loose-next", "Next", true),
			task("Asset task", "asset"),
			task("Writing task", "writing-draft"),
			task("Standalone task"),
		];

		const workspace = buildWorkspaceModel(entries, folders, settings, {
			todayIso: "2026-12-08",
		});

		expect(workspace.ideasBoard.columns).toEqual(["Current", "Archive"]);
		expect(workspace.ideasBoard.rows.map((row) => row.name)).toEqual(["Writing", "Unassigned"]);
		expect(workspace.ideasBoard.totalItems).toBe(3);
		expect(workspace.ideasBoard.hasNeedsAttention).toBe(false);
		const writing = workspace.ideasBoard.rows.find((row) => row.name === "Writing")!;
		expect(writing.cells.get("Next")).toBeUndefined();
		expect(writing.cells.get("Current")?.totalCount).toBe(2);
		expect(writing.cells.get("Archive")?.totalCount ?? 0).toBe(0);

		expect(workspace.priorities.ideas.map((item) => item.id)).toEqual([
			"loose-draft",
			"writing-draft",
		]);
		expect(workspace.tasks.map((resolved) => resolved.task.title)).toEqual([
			"Writing task",
			"Standalone task",
		]);

		// Hidden projects and statuses remain available for capture and relationships.
		expect(workspace.projects.map((project) => project.folderName)).toEqual(["Assets", "Writing"]);
		expect(workspace.ideas).toHaveLength(6);
	});
});
