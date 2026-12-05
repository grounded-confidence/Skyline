import { App, Notice, TAbstractFile, TFile, TFolder, normalizePath } from "obsidian";
import { FolderSnapshot } from "./boardBuilder";
import { normalizeFolderPath, stripFrontmatter } from "./parser";
import { Priority, RawNoteEntry, SkylineItem, SkylineSettings } from "./types";

const ILLEGAL_FILENAME_CHARS = /[\\/:*?"<>|]/g;

export function sanitizeSegment(name: string): string {
	return name
		.replace(ILLEGAL_FILENAME_CHARS, "")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^\.+|\.+$/g, "")
		.trim();
}

export function sanitizeRelativeGroupPath(groupPath: string): string {
	return groupPath
		.replace(/\\/g, "/")
		.split("/")
		.map((part) => sanitizeSegment(part))
		.filter((part) => part.length > 0)
		.join("/");
}

export function todayIsoDate(): string {
	const now = new Date();
	const year = now.getFullYear();
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export interface CreateItemInput {
	title: string;
	project: string | null;
	groupPath: string;
	status: string;
	priority: Priority;
	due?: string;
	start?: string;
	estimate?: string;
	tags?: string[];
	body?: string;
}

export interface MoveItemOptions {
	item: SkylineItem;
	targetStatus: string;
	targetProject: string | null;
	/**
	 * Explicit relative group path in `targetProject`.
	 * When `undefined` and moving across projects, Skyline preserves `item.groupPath`
	 * if that subfolder already exists in `targetProject`, otherwise falls back to `""`.
	 */
	explicitGroupPath?: string;
}

export class VaultService {
	constructor(
		private readonly app: App,
		private readonly getSettings: () => SkylineSettings
	) {}

	/**
	 * Collects project folders, nested group folders, and cached note metadata
	 * without reading any Markdown file contents from disk.
	 */
	collectSnapshot(): { entries: RawNoteEntry[]; folders: FolderSnapshot } {
		const settings = this.getSettings();
		const rootNormalized = normalizeFolderPath(settings.rootFolder);

		let rootFolderObj: TFolder | null = null;
		if (rootNormalized === "") {
			rootFolderObj = this.app.vault.getRoot();
		} else {
			const abstractRoot = this.app.vault.getAbstractFileByPath(normalizePath(rootNormalized));
			if (abstractRoot instanceof TFolder) {
				rootFolderObj = abstractRoot;
			}
		}

		const projectNames: string[] = [];
		const projectGroups = new Map<string, string[]>();

		if (rootFolderObj) {
			for (const child of rootFolderObj.children) {
				if (!(child instanceof TFolder)) continue;
				if (child.name.startsWith(".")) continue;
				projectNames.push(child.name);

				const groups: string[] = [];
				this.collectNestedFolders(child, "", groups);
				projectGroups.set(child.name, groups);
			}
		}

		const entries: RawNoteEntry[] = [];
		const markdownFiles = this.app.vault.getMarkdownFiles();

		for (const file of markdownFiles) {
			const cache = this.app.metadataCache.getFileCache(file);
			if (!cache?.frontmatter) continue;

			let subtasksTotal = 0;
			let subtasksDone = 0;
			if (cache.listItems) {
				for (const li of cache.listItems) {
					if (li.task !== undefined) {
						subtasksTotal++;
						if (li.task.trim().length > 0) {
							subtasksDone++;
						}
					}
				}
			}

			const inlineTags = cache.tags?.map((t) => t.tag) ?? [];

			entries.push({
				path: file.path,
				basename: file.basename,
				frontmatter: cache.frontmatter,
				inlineTags,
				subtasksTotal,
				subtasksDone,
			});
		}

		return {
			entries,
			folders: {
				rootExists: rootFolderObj !== null,
				projectNames,
				projectGroups,
			},
		};
	}

	private collectNestedFolders(folder: TFolder, prefix: string, out: string[]): void {
		for (const child of folder.children) {
			if (!(child instanceof TFolder)) continue;
			if (child.name.startsWith(".")) continue;
			const relPath = prefix ? `${prefix}/${child.name}` : child.name;
			out.push(relPath);
			this.collectNestedFolders(child, relPath, out);
		}
	}

	/**
	 * Ensures a folder path exists in the vault, creating missing segments iteratively.
	 */
	async ensureFolder(folderPath: string): Promise<void> {
		const clean = normalizeFolderPath(folderPath);
		if (!clean) return;

		const segments = clean.split("/");
		let current = "";
		for (const seg of segments) {
			current = current ? `${current}/${seg}` : seg;
			const normalized = normalizePath(current);
			const existing = this.app.vault.getAbstractFileByPath(normalized);
			if (!existing) {
				await this.app.vault.createFolder(normalized);
			} else if (!(existing instanceof TFolder)) {
				throw new Error(`Cannot create folder "${normalized}" because a file already exists there.`);
			}
		}
	}

	buildFolderPath(project: string | null, groupPath = ""): string {
		const root = normalizeFolderPath(this.getSettings().rootFolder);
		const parts: string[] = [];
		if (root) parts.push(root);
		if (project) {
			parts.push(project);
			const cleanGroup = sanitizeRelativeGroupPath(groupPath);
			if (cleanGroup) parts.push(cleanGroup);
		}
		return parts.join("/");
	}

	async ensureRootFolder(): Promise<void> {
		const root = normalizeFolderPath(this.getSettings().rootFolder);
		if (root) {
			await this.ensureFolder(root);
		}
	}

	async createProject(rawName: string): Promise<string> {
		const projectName = sanitizeSegment(rawName);
		if (!projectName) {
			throw new Error("Please enter a valid project name.");
		}

		const folderPath = this.buildFolderPath(projectName);
		const normalized = normalizePath(folderPath);
		const existing = this.app.vault.getAbstractFileByPath(normalized);
		if (existing) {
			throw new Error(`Project "${projectName}" already exists.`);
		}

		await this.ensureFolder(normalized);
		return projectName;
	}

	async createGroup(project: string, rawGroupPath: string): Promise<string> {
		const cleanGroup = sanitizeRelativeGroupPath(rawGroupPath);
		if (!cleanGroup) {
			throw new Error("Please enter a valid group folder name.");
		}

		const folderPath = this.buildFolderPath(project, cleanGroup);
		const normalized = normalizePath(folderPath);
		const existing = this.app.vault.getAbstractFileByPath(normalized);
		if (existing) {
			throw new Error(`Group "${cleanGroup}" already exists in "${project}".`);
		}

		await this.ensureFolder(normalized);
		return cleanGroup;
	}

	async renameGroup(project: string, oldGroupPath: string, rawNewLeafName: string): Promise<void> {
		const newLeaf = sanitizeSegment(rawNewLeafName);
		if (!newLeaf) {
			throw new Error("Please enter a valid group name.");
		}

		const oldFull = normalizePath(this.buildFolderPath(project, oldGroupPath));
		const folder = this.app.vault.getAbstractFileByPath(oldFull);
		if (!(folder instanceof TFolder)) {
			throw new Error(`Group folder "${oldGroupPath}" was not found.`);
		}

		const parentSegments = oldGroupPath.split("/").slice(0, -1);
		const newGroupPath = [...parentSegments, newLeaf].join("/");
		if (newGroupPath === oldGroupPath) return;

		const newFull = normalizePath(this.buildFolderPath(project, newGroupPath));
		if (this.app.vault.getAbstractFileByPath(newFull)) {
			throw new Error(`A group named "${newLeaf}" already exists here.`);
		}

		await this.app.fileManager.renameFile(folder, newFull);
		new Notice(`Renamed group to "${newLeaf}".`);
	}

	async createItem(input: CreateItemInput): Promise<TFile> {
		const settings = this.getSettings();
		const cleanTitle = sanitizeSegment(input.title);
		if (!cleanTitle) {
			throw new Error("Please enter a valid item title.");
		}

		const folderPath = this.buildFolderPath(input.project, input.project ? input.groupPath : "");
		if (folderPath) {
			await this.ensureFolder(folderPath);
		}

		const filePath = normalizePath(folderPath ? `${folderPath}/${cleanTitle}.md` : `${cleanTitle}.md`);
		if (this.app.vault.getAbstractFileByPath(filePath)) {
			throw new Error(`A note named "${cleanTitle}.md" already exists in this location.`);
		}

		const initialBody = input.body?.trim() ? `\n${input.body.trim()}\n` : "\n";
		const file = await this.app.vault.create(filePath, initialBody);

		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm["status"] = input.status;
			if (input.priority) {
				fm["priority"] = input.priority;
			}
			if (input.start?.trim()) {
				fm["start"] = input.start.trim();
			}
			if (input.due?.trim()) {
				fm["due"] = input.due.trim();
			}
			if (input.estimate?.trim()) {
				fm["estimate"] = input.estimate.trim();
			}
			if (input.tags && input.tags.length > 0) {
				fm["tags"] = input.tags;
			}
			if (settings.completeColumn && input.status === settings.completeColumn) {
				fm["completed"] = todayIsoDate();
			}
		});

		return file;
	}

	/**
	 * Moves an item across statuses, projects, and/or nested groups safely,
	 * preserving internal links, guarding against overwrites, and providing a 1-click Undo toast.
	 */
	async moveItem(options: MoveItemOptions): Promise<boolean> {
		const { item, targetStatus, targetProject, explicitGroupPath } = options;
		const settings = this.getSettings();

		const abstractFile = this.app.vault.getAbstractFileByPath(item.path);
		if (!(abstractFile instanceof TFile)) {
			new Notice(`Could not find note "${item.title}".`);
			return false;
		}

		// Determine destination group path
		let destGroupPath = "";
		if (targetProject !== null) {
			if (explicitGroupPath !== undefined) {
				destGroupPath = sanitizeRelativeGroupPath(explicitGroupPath);
			} else if (targetProject === item.project) {
				destGroupPath = item.groupPath;
			} else if (item.groupPath) {
				// Moving to another project: preserve nested group path if that folder exists in targetProject
				const candidateFolder = normalizePath(this.buildFolderPath(targetProject, item.groupPath));
				const existingGroup = this.app.vault.getAbstractFileByPath(candidateFolder);
				destGroupPath = existingGroup instanceof TFolder ? item.groupPath : "";
			}
		}

		const destFolder = this.buildFolderPath(targetProject, destGroupPath);
		const destFilePath = normalizePath(
			destFolder ? `${destFolder}/${abstractFile.name}` : abstractFile.name
		);

		const pathChanged = destFilePath !== abstractFile.path;
		const statusChanged = targetStatus !== item.status;

		if (!pathChanged && !statusChanged) {
			return false;
		}

		// Collision check before any mutation
		if (pathChanged) {
			const collision: TAbstractFile | null = this.app.vault.getAbstractFileByPath(destFilePath);
			if (collision) {
				new Notice(
					`Cannot move "${item.title}": a note with that name already exists in the destination folder.`
				);
				return false;
			}
			if (destFolder) {
				await this.ensureFolder(destFolder);
			}
		}

		const previousPath = abstractFile.path;
		const previousStatus = item.status;
		const previousCompleted = item.completed;

		if (pathChanged) {
			await this.app.fileManager.renameFile(abstractFile, destFilePath);
		}

		if (statusChanged) {
			await this.app.fileManager.processFrontMatter(
				abstractFile,
				(fm: Record<string, unknown>) => {
					fm["status"] = targetStatus;
					if (settings.completeColumn) {
						if (
							targetStatus === settings.completeColumn &&
							previousStatus !== settings.completeColumn
						) {
							if (!fm["completed"]) {
								fm["completed"] = todayIsoDate();
							}
						} else if (
							previousStatus === settings.completeColumn &&
							targetStatus !== settings.completeColumn
						) {
							delete fm["completed"];
						}
					}
				}
			);
		}

		this.showUndoNotice({
			file: abstractFile,
			title: item.title,
			previousPath,
			newPath: destFilePath,
			previousStatus,
			newStatus: targetStatus,
			previousCompleted,
			pathChanged,
			statusChanged,
		});

		return true;
	}

	async setItemPriority(item: SkylineItem, priority: Priority): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(item.path);
		if (!(abstractFile instanceof TFile)) return;

		await this.app.fileManager.processFrontMatter(
			abstractFile,
			(fm: Record<string, unknown>) => {
				if (priority) {
					fm["priority"] = priority;
				} else {
					delete fm["priority"];
				}
			}
		);
	}

	async openItem(path: string, newTab = false): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(path);
		if (!(abstractFile instanceof TFile)) {
			new Notice("Note not found.");
			return;
		}
		const leaf = this.app.workspace.getLeaf(newTab ? "tab" : false);
		await leaf.openFile(abstractFile);
	}

	/**
	 * Reads a note's Markdown body (with frontmatter stripped) via Obsidian's memory cache.
	 */
	async readNoteBody(path: string): Promise<string> {
		const abstractFile = this.app.vault.getAbstractFileByPath(path);
		if (!(abstractFile instanceof TFile)) return "";
		const raw = await this.app.vault.cachedRead(abstractFile);
		return stripFrontmatter(raw);
	}

	private showUndoNotice(params: {
		file: TFile;
		title: string;
		previousPath: string;
		newPath: string;
		previousStatus: string;
		newStatus: string;
		previousCompleted: string | null;
		pathChanged: boolean;
		statusChanged: boolean;
	}): void {
		const fragment = document.createDocumentFragment();
		const wrapper = fragment.createDiv({ cls: "skyline-toast" });

		let summary = `Updated "${params.title}"`;
		if (params.pathChanged && params.statusChanged) {
			summary = `Moved "${params.title}" → ${params.newStatus}`;
		} else if (params.statusChanged) {
			summary = `"${params.title}" → ${params.newStatus}`;
		} else if (params.pathChanged) {
			summary = `Moved "${params.title}"`;
		}

		wrapper.createSpan({ text: summary, cls: "skyline-toast-text" });

		const undoBtn = wrapper.createEl("button", {
			text: "Undo",
			cls: "skyline-toast-undo",
		});

		const notice = new Notice(fragment, 5500);

		undoBtn.addEventListener("click", () => {
			notice.hide();
			void (async () => {
				try {
					if (params.pathChanged && params.file.path === params.newPath) {
						if (this.app.vault.getAbstractFileByPath(params.previousPath)) {
							new Notice("Cannot undo move: original location now has another file.");
							return;
						}
						await this.app.fileManager.renameFile(params.file, params.previousPath);
					}
					if (params.statusChanged) {
						await this.app.fileManager.processFrontMatter(
							params.file,
							(fm: Record<string, unknown>) => {
								fm["status"] = params.previousStatus;
								if (params.previousCompleted) {
									fm["completed"] = params.previousCompleted;
								} else {
									delete fm["completed"];
								}
							}
						);
					}
					new Notice(`Reverted "${params.title}".`);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					new Notice(`Undo failed: ${msg}`);
				}
			})();
		});
	}
}
