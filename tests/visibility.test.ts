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
			hiddenColumns: ["Inbox"],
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
			idea("Skyline/Assets/Logo.md", "asset", "Draft", true),
			idea("Skyline/Writing/Inbox note.md", "writing-inbox", "Inbox", true),
			idea("Skyline/Writing/Current draft.md", "writing-draft", "Draft", true),
			idea("Skyline/Writing/Organised note.md", "writing-organised", "Organised"),
			idea("Skyline/Loose draft.md", "loose-draft", "Draft", true),
			idea("Skyline/Loose inbox.md", "loose-inbox", "Inbox", true),
			task("Asset task", "asset"),
			task("Writing task", "writing-draft"),
			task("Standalone task"),
		];

		const workspace = buildWorkspaceModel(entries, folders, settings, {
			todayIso: "2026-12-08",
		});

		expect(workspace.ideasBoard.columns).toEqual(["Draft", "Organised", "Archive"]);
		expect(workspace.ideasBoard.rows.map((row) => row.name)).toEqual(["Writing", "Unassigned"]);
		expect(workspace.ideasBoard.totalItems).toBe(3);
		expect(workspace.ideasBoard.hasNeedsAttention).toBe(false);
		const writing = workspace.ideasBoard.rows.find((row) => row.name === "Writing")!;
		expect(writing.cells.get("Inbox")).toBeUndefined();
		expect(writing.cells.get("Draft")?.totalCount).toBe(1);
		expect(writing.cells.get("Organised")?.totalCount).toBe(1);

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
