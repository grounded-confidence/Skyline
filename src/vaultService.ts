import { App, Notice, TAbstractFile, TFile, TFolder, normalizePath } from "obsidian";
import { FolderSnapshot } from "./boardBuilder";
import {
	extractChecklistLineText,
	findChecklistLineNumbers,
	setChecklistLineStatus,
} from "./checklist";
import {
	createEmptyDirectionData,
	DIRECTION_FOLDER_NAME,
	DIRECTION_LIVE_FILE_NAME,
	DIRECTION_LOG_FOLDER_NAME,
	DirectionData,
	DirectionLogEntry,
	DirectionLogResult,
	isDirectionNotePath,
	isValidDirectionDate,
	moveCheckedSpecificHabits,
	parseDirectionBody,
	serializeDirectionDocument,
	serializeDirectionLog,
} from "./direction";
import { generateEntityId } from "./id";
import {
	legacyStageTagForStatus,
	normalizeFolderPath,
	normalizeTags,
	replaceNoteBody,
	stripFrontmatter,
} from "./parser";
import { getProjectWorkflowColumns } from "./projectColumns";
import {
	Priority,
	ProjectLane,
	ProjectStatus,
	RawNoteEntry,
	SkylineIdea,
	SkylineColour,
	SkylineProject,
	SkylineSettings,
	SkylineTask,
	SkylineTimebox,
	TaskBucket,
	TaskStatus,
	TimeboxMode,
	TimeboxOccurrence,
	WeekdayKey,
} from "./types";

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

export interface CreateProjectInput {
	title: string;
	outcome?: string;
	status?: ProjectStatus;
	colour?: SkylineColour;
}

export interface CreateIdeaInput {
	title: string;
	project: SkylineProject | null;
	groupPath: string;
	status: string;
	colour?: SkylineColour;
	inPriorities?: boolean;
	due?: string;
	start?: string;
	estimate?: string;
	tags?: string[];
	notes?: string;
}

export interface MoveIdeaOptions {
	idea: SkylineIdea;
	targetStatus: string;
	targetProject: SkylineProject | null;
	/**
	 * Explicit relative group path in `targetProject`.
	 * When `undefined` and moving across projects, Skyline preserves `idea.groupPath`
	 * if that subfolder already exists in `targetProject`, otherwise falls back to `""`.
	 */
	explicitGroupPath?: string;
	/** Suppress individual undo notices when running as part of a bulk move. */
	silent?: boolean;
}

export interface CreateTaskInput {
	title: string;
	status: TaskStatus;
	bucket?: TaskBucket;
	ideaId: string | null;
	priority: Priority;
	colour?: SkylineColour;
	inPriorities?: boolean;
	start?: string;
	due?: string;
	notes?: string;
}

export interface UpdateTaskInput {
	title?: string;
	status?: TaskStatus;
	bucket?: TaskBucket;
	ideaId?: string | null;
	priority?: Priority;
	colour?: SkylineColour;
	start?: string;
	due?: string;
	notes?: string;
}

export interface CreateTimeboxInput {
	title: string;
	mode: TimeboxMode;
	colour?: SkylineColour;
	date: string | null;
	endDate?: string | null;
	startTime: string;
	endTime: string;
	timezone: string;
	repeatDays?: WeekdayKey[];
	ideaId?: string | null;
	taskId?: string | null;
	notePath?: string | null;
	includedProjects?: string[];
	excludedProjects?: string[];
	notes?: string;
}

export interface UpdateTimeboxInput {
	title?: string;
	mode?: TimeboxMode;
	colour?: SkylineColour;
	date?: string | null;
	endDate?: string | null;
	startTime?: string;
	endTime?: string;
	timezone?: string;
	repeatDays?: WeekdayKey[];
	skippedDates?: string[];
	ideaId?: string | null;
	taskId?: string | null;
	notePath?: string | null;
	includedProjects?: string[];
	excludedProjects?: string[];
}

export class VaultService {
	private readonly taskIdUpgrades = new Map<string, Promise<string>>();

	constructor(
		private readonly app: App,
		private readonly getSettings: () => SkylineSettings
	) {}

	/**
	 * Collects project folders (excluding the Tasks folder), nested group folders,
	 * and cached note metadata without reading any Markdown file contents from disk.
	 */
	collectSnapshot(): { entries: RawNoteEntry[]; folders: FolderSnapshot } {
		const settings = this.getSettings();
		const rootNormalized = normalizeFolderPath(settings.rootFolder);
		const tasksFolderLower = normalizeFolderPath(settings.tasksFolder || "Tasks").toLowerCase();
		const timeboxesFolderLower = normalizeFolderPath(
			settings.timeboxesFolder || "Timeboxes"
		).toLowerCase();
		const directionFolderLower = DIRECTION_FOLDER_NAME.toLowerCase();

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
				if (tasksFolderLower !== "" && child.name.toLowerCase() === tasksFolderLower) {
					continue;
				}
				if (
					timeboxesFolderLower !== "" &&
					child.name.toLowerCase() === timeboxesFolderLower
				) {
					continue;
				}
				if (child.name.toLowerCase() === directionFolderLower) {
					continue;
				}
				projectNames.push(child.name);

				const groups: string[] = [];
				this.collectNestedFolders(child, "", groups);
				projectGroups.set(child.name, groups);
			}
		}

		const entries: RawNoteEntry[] = [];
		const markdownFiles = this.app.vault.getMarkdownFiles();
		const rootPrefix = rootNormalized ? `${rootNormalized}/` : "";

		for (const file of markdownFiles) {
			if (rootPrefix && !file.path.startsWith(rootPrefix)) {
				continue;
			}
			if (isDirectionNotePath(file.path, rootNormalized)) {
				continue;
			}
			const cache = this.app.metadataCache.getFileCache(file);

			let subtasksTotal = 0;
			let subtasksDone = 0;
			if (cache?.listItems) {
				for (const li of cache.listItems) {
					if (li.task !== undefined) {
						subtasksTotal++;
						if (li.task.trim().length > 0) {
							subtasksDone++;
						}
					}
				}
			}

			const inlineTags = cache?.tags?.map((t) => t.tag) ?? [];

			entries.push({
				path: file.path,
				basename: file.basename,
				frontmatter: cache?.frontmatter,
				inlineTags,
				subtasksTotal,
				subtasksDone,
				ctime: file.stat?.ctime ?? 0,
				mtime: file.stat?.mtime ?? 0,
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

	buildFolderPath(projectFolderName: string | null, groupPath = ""): string {
		const root = normalizeFolderPath(this.getSettings().rootFolder);
		const parts: string[] = [];
		if (root) parts.push(root);
		if (projectFolderName) {
			parts.push(projectFolderName);
			const cleanGroup = sanitizeRelativeGroupPath(groupPath);
			if (cleanGroup) parts.push(cleanGroup);
		}
		return parts.join("/");
	}

	buildTasksFolderPath(): string {
		const settings = this.getSettings();
		const root = normalizeFolderPath(settings.rootFolder);
		const tasks = sanitizeSegment(settings.tasksFolder || "Tasks") || "Tasks";
		return root ? `${root}/${tasks}` : tasks;
	}

	buildTimeboxesFolderPath(): string {
		const settings = this.getSettings();
		const root = normalizeFolderPath(settings.rootFolder);
		const timeboxes = sanitizeSegment(settings.timeboxesFolder || "Timeboxes") || "Timeboxes";
		return root ? `${root}/${timeboxes}` : timeboxes;
	}

	buildDirectionFolderPath(): string {
		const root = normalizeFolderPath(this.getSettings().rootFolder);
		return root ? `${root}/${DIRECTION_FOLDER_NAME}` : DIRECTION_FOLDER_NAME;
	}

	buildDirectionFilePath(): string {
		return `${this.buildDirectionFolderPath()}/${DIRECTION_LIVE_FILE_NAME}`;
	}

	buildDirectionLogFolderPath(): string {
		return `${this.buildDirectionFolderPath()}/${DIRECTION_LOG_FOLDER_NAME}`;
	}

	private buildDirectionLogFilePath(dateIso: string): string {
		if (!isValidDirectionDate(dateIso)) {
			throw new Error("Invalid Direction log date.");
		}
		return `${this.buildDirectionLogFolderPath()}/${dateIso}.md`;
	}

	async loadDirectionData(): Promise<DirectionData> {
		const abstractFile = this.app.vault.getAbstractFileByPath(
			normalizePath(this.buildDirectionFilePath())
		);
		if (!(abstractFile instanceof TFile)) return createEmptyDirectionData();
		const raw = await this.app.vault.read(abstractFile);
		return parseDirectionBody(raw);
	}

	async saveDirectionData(data: DirectionData): Promise<void> {
		const folderPath = this.buildDirectionFolderPath();
		const filePath = normalizePath(this.buildDirectionFilePath());
		const content = serializeDirectionDocument(data);
		const existing = this.app.vault.getAbstractFileByPath(filePath);
		if (existing instanceof TFile) {
			await this.app.vault.process(existing, () => content);
			return;
		}
		if (existing) {
			throw new Error("The Direction note path is occupied by a folder.");
		}
		await this.ensureFolder(folderPath);
		await this.app.vault.create(filePath, content);
	}

	async listDirectionLogs(): Promise<DirectionLogEntry[]> {
		const logFolder = normalizePath(this.buildDirectionLogFolderPath()).toLowerCase();
		const prefix = `${logFolder}/`;
		const files = this.app.vault.getMarkdownFiles().filter((file) => {
			const lowerPath = file.path.toLowerCase();
			if (!lowerPath.startsWith(prefix)) return false;
			const relative = lowerPath.slice(prefix.length);
			if (relative.includes("/")) return false;
			return isValidDirectionDate(file.basename);
		});
		const entries = await Promise.all(
			files.map(async (file) => {
				const raw = await this.app.vault.read(file);
				return { dateIso: file.basename, data: parseDirectionBody(raw) };
			})
		);
		return entries.sort((a, b) => b.dateIso.localeCompare(a.dateIso));
	}

	async readDirectionLog(dateIso: string): Promise<DirectionData | null> {
		if (!isValidDirectionDate(dateIso)) return null;
		const abstractFile = this.app.vault.getAbstractFileByPath(
			normalizePath(this.buildDirectionLogFilePath(dateIso))
		);
		if (!(abstractFile instanceof TFile)) return null;
		const raw = await this.app.vault.read(abstractFile);
		return parseDirectionBody(raw);
	}

	/**
	 * Snapshots the live Direction into the log for `dateIso` and moves checked Specific Habit
	 * items out of the live note. Repeated logs on the same day retain earlier checked items.
	 */
	async logDirection(
		dateIso: string,
		loggedAtIso = new Date().toISOString()
	): Promise<DirectionLogResult> {
		const logPath = normalizePath(this.buildDirectionLogFilePath(dateIso));
		const live = await this.loadDirectionData();
		const existingLog = await this.readDirectionLog(dateIso);
		const result = moveCheckedSpecificHabits(live, existingLog, dateIso);

		// Write the log first so completions are never lost if saving the live note fails.
		const existingLogFile = this.app.vault.getAbstractFileByPath(logPath);
		if (existingLogFile instanceof TFile) {
			const content = serializeDirectionLog(dateIso, result.logEntry.data, loggedAtIso);
			await this.app.vault.process(existingLogFile, () => content);
		} else {
			if (existingLogFile) {
				throw new Error("The Direction log path is occupied by a folder.");
			}
			await this.ensureFolder(this.buildDirectionLogFolderPath());
			await this.app.vault.create(
				logPath,
				serializeDirectionLog(dateIso, result.logEntry.data, loggedAtIso)
			);
		}
		await this.saveDirectionData(result.liveData);
		return result;
	}

	async ensureRootFolder(): Promise<void> {
		const root = normalizeFolderPath(this.getSettings().rootFolder);
		if (root) {
			await this.ensureFolder(root);
		}
	}

	async createProject(input: CreateProjectInput): Promise<SkylineProject> {
		const projectName = sanitizeSegment(input.title);
		if (!projectName) {
			throw new Error("Please enter a valid project name.");
		}

		const tasksName = sanitizeSegment(this.getSettings().tasksFolder || "Tasks").toLowerCase();
		if (projectName.toLowerCase() === tasksName) {
			throw new Error(`"${projectName}" is reserved for the Tasks folder.`);
		}
		const timeboxesName = sanitizeSegment(
			this.getSettings().timeboxesFolder || "Timeboxes"
		).toLowerCase();
		if (projectName.toLowerCase() === timeboxesName) {
			throw new Error(`"${projectName}" is reserved for the Timeboxes folder.`);
		}
		if (projectName.toLowerCase() === DIRECTION_FOLDER_NAME.toLowerCase()) {
			throw new Error(`"${projectName}" is reserved for the Direction folder.`);
		}

		const folderPath = this.buildFolderPath(projectName);
		const normalizedFolder = normalizePath(folderPath);
		if (this.app.vault.getAbstractFileByPath(normalizedFolder)) {
			throw new Error(`Project "${projectName}" already exists.`);
		}

		await this.ensureFolder(normalizedFolder);
		const notePath = normalizePath(`${folderPath}/${projectName}.md`);
		const file = await this.app.vault.create(notePath, "\n");
		const id = generateEntityId("proj");
		const outcome = (input.outcome ?? "").trim();
		const status: ProjectStatus = input.status ?? "active";
		const lane: ProjectLane = "current";
		const colour: SkylineColour = input.colour ?? "";

		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm["type"] = "project";
			fm["id"] = id;
			fm["outcome"] = outcome;
			fm["status"] = status;
			fm["lane"] = lane;
			if (colour) fm["colour"] = colour;
		});

		return {
			id,
			title: projectName,
			folderName: projectName,
			folderPath,
			path: file.path,
			outcome,
			status,
			lane,
			colour,
			isImplicit: false,
		};
	}

	/**
	 * Ensures a project folder has a real `type: project` note and returns its stable `proj_...` ID.
	 */
	async ensureProjectNote(folderName: string): Promise<{ id: string; file: TFile }> {
		const folderPath = this.buildFolderPath(folderName);
		await this.ensureFolder(folderPath);

		const folderObj = this.app.vault.getAbstractFileByPath(normalizePath(folderPath));
		if (folderObj instanceof TFolder) {
			for (const child of folderObj.children) {
				if (!(child instanceof TFile) || child.extension !== "md") continue;
				const cache = this.app.metadataCache.getFileCache(child);
				const fmType: unknown = cache?.frontmatter?.["type"];
				if (typeof fmType === "string" && fmType.trim().toLowerCase() === "project") {
					const existingId: unknown = cache?.frontmatter?.["id"];
					if (typeof existingId === "string" && existingId.trim().length > 0) {
						return { id: existingId.trim(), file: child };
					}
					const stampedId = generateEntityId("proj");
					await this.app.fileManager.processFrontMatter(
						child,
						(fm: Record<string, unknown>) => {
							fm["id"] = stampedId;
						}
					);
					return { id: stampedId, file: child };
				}
			}
		}

		let candidatePath = normalizePath(`${folderPath}/${folderName}.md`);
		if (this.app.vault.getAbstractFileByPath(candidatePath)) {
			candidatePath = normalizePath(`${folderPath}/_project.md`);
		}
		const existingAlt = this.app.vault.getAbstractFileByPath(candidatePath);
		const file =
			existingAlt instanceof TFile
				? existingAlt
				: await this.app.vault.create(candidatePath, "\n");
		const newId = generateEntityId("proj");
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm["type"] = "project";
			fm["id"] = newId;
			if (fm["outcome"] === undefined) fm["outcome"] = "";
			if (fm["status"] === undefined) fm["status"] = "active";
			if (fm["lane"] === undefined) fm["lane"] = "current";
		});
		return { id: newId, file };
	}

	async setProjectLane(project: SkylineProject, lane: ProjectLane): Promise<void> {
		let targetFile: TFile | null = null;
		if (project.path) {
			const existing = this.app.vault.getAbstractFileByPath(project.path);
			if (existing instanceof TFile) targetFile = existing;
		}
		if (!targetFile) {
			const ensured = await this.ensureProjectNote(project.folderName);
			targetFile = ensured.file;
		}
		await this.app.fileManager.processFrontMatter(
			targetFile,
			(fm: Record<string, unknown>) => {
				fm["type"] = "project";
				fm["lane"] = lane;
			}
		);
	}

	async updateProject(
		project: SkylineProject,
		updates: {
			title?: string;
			outcome: string;
			status: ProjectStatus;
			colour?: SkylineColour;
		}
	): Promise<{ title: string; folderName: string; renamedFromFolder?: string }> {
		let targetFile: TFile | null = null;
		if (project.path) {
			const existing = this.app.vault.getAbstractFileByPath(project.path);
			if (existing instanceof TFile) targetFile = existing;
		}
		if (!targetFile) {
			const ensured = await this.ensureProjectNote(project.folderName);
			targetFile = ensured.file;
		}

		const nextName =
			updates.title !== undefined ? sanitizeSegment(updates.title) : project.folderName;
		if (!nextName) {
			throw new Error("Please enter a valid project name.");
		}

		const isFolderRename = nextName !== project.folderName;
		if (isFolderRename) {
			const tasksName = sanitizeSegment(
				this.getSettings().tasksFolder || "Tasks"
			).toLowerCase();
			if (nextName.toLowerCase() === tasksName) {
				throw new Error(`"${nextName}" is reserved for the Tasks folder.`);
			}
			const timeboxesName = sanitizeSegment(
				this.getSettings().timeboxesFolder || "Timeboxes"
			).toLowerCase();
			if (nextName.toLowerCase() === timeboxesName) {
				throw new Error(`"${nextName}" is reserved for the Timeboxes folder.`);
			}

			const destFolderPath = normalizePath(this.buildFolderPath(nextName));
			const isCaseOnlyRename = nextName.toLowerCase() === project.folderName.toLowerCase();
			if (!isCaseOnlyRename && this.app.vault.getAbstractFileByPath(destFolderPath)) {
				throw new Error(`Project "${nextName}" already exists.`);
			}
		}

		await this.app.fileManager.processFrontMatter(
			targetFile,
			(fm: Record<string, unknown>) => {
				fm["type"] = "project";
				if (!fm["id"]) {
					fm["id"] = project.isImplicit ? generateEntityId("proj") : project.id;
				}
				fm["outcome"] = updates.outcome.trim();
				fm["status"] = updates.status;
				if (updates.colour) fm["colour"] = updates.colour;
				else if (updates.colour !== undefined) delete fm["colour"];
				if (updates.colour !== undefined) delete fm["color"];
			}
		);

		let finalFolderName = project.folderName;
		if (isFolderRename) {
			const oldFolderPath = normalizePath(this.buildFolderPath(project.folderName));
			const destFolderPath = normalizePath(this.buildFolderPath(nextName));
			const folderObj = this.app.vault.getAbstractFileByPath(oldFolderPath);
			if (folderObj instanceof TFolder) {
				await this.app.fileManager.renameFile(folderObj, destFolderPath);
				finalFolderName = nextName;
			}
		}

		const finalFolderPath = normalizePath(this.buildFolderPath(finalFolderName));
		const destNotePath = normalizePath(`${finalFolderPath}/${nextName}.md`);
		if (targetFile.basename !== nextName) {
			const existingAtDest = this.app.vault.getAbstractFileByPath(destNotePath);
			const isCaseOnlyNoteRename =
				targetFile.path.toLowerCase() === destNotePath.toLowerCase();
			if (!existingAtDest || isCaseOnlyNoteRename) {
				await this.app.fileManager.renameFile(targetFile, destNotePath);
			}
		}

		return {
			title: targetFile.basename,
			folderName: finalFolderName,
			renamedFromFolder:
				finalFolderName !== project.folderName ? project.folderName : undefined,
		};
	}

	async createGroup(projectFolderName: string, rawGroupPath: string): Promise<string> {
		const cleanGroup = sanitizeRelativeGroupPath(rawGroupPath);
		if (!cleanGroup) {
			throw new Error("Please enter a valid group folder name.");
		}

		const folderPath = this.buildFolderPath(projectFolderName, cleanGroup);
		const normalized = normalizePath(folderPath);
		if (this.app.vault.getAbstractFileByPath(normalized)) {
			throw new Error(`Group "${cleanGroup}" already exists in "${projectFolderName}".`);
		}

		await this.ensureFolder(normalized);
		return cleanGroup;
	}

	async renameGroup(
		projectFolderName: string,
		oldGroupPath: string,
		rawNewLeafName: string
	): Promise<void> {
		const newLeaf = sanitizeSegment(rawNewLeafName);
		if (!newLeaf) {
			throw new Error("Please enter a valid group name.");
		}

		const oldFull = normalizePath(this.buildFolderPath(projectFolderName, oldGroupPath));
		const folder = this.app.vault.getAbstractFileByPath(oldFull);
		if (!(folder instanceof TFolder)) {
			throw new Error(`Group folder "${oldGroupPath}" was not found.`);
		}

		const parentSegments = oldGroupPath.split("/").slice(0, -1);
		const newGroupPath = [...parentSegments, newLeaf].join("/");
		if (newGroupPath === oldGroupPath) return;

		const newFull = normalizePath(this.buildFolderPath(projectFolderName, newGroupPath));
		if (this.app.vault.getAbstractFileByPath(newFull)) {
			throw new Error(`A group named "${newLeaf}" already exists here.`);
		}

		await this.app.fileManager.renameFile(folder, newFull);
		new Notice(`Renamed group to "${newLeaf}".`);
	}

	async createIdea(input: CreateIdeaInput): Promise<TFile> {
		const settings = this.getSettings();
		const allowedColumns = getProjectWorkflowColumns(
			settings,
			input.project?.folderName ?? null
		);
		if (!allowedColumns.includes(input.status)) {
			const targetName = input.project ? `project "${input.project.title}"` : "Unassigned files";
			throw new Error(`Status "${input.status}" is not enabled for ${targetName}.`);
		}
		const cleanTitle = sanitizeSegment(input.title);
		if (!cleanTitle) {
			throw new Error("Please enter a valid note title.");
		}

		const projectFolderName = input.project ? input.project.folderName : null;

		const folderPath = this.buildFolderPath(
			projectFolderName,
			projectFolderName ? input.groupPath : ""
		);
		if (folderPath) {
			await this.ensureFolder(folderPath);
		}

		const filePath = normalizePath(
			folderPath ? `${folderPath}/${cleanTitle}.md` : `${cleanTitle}.md`
		);
		if (this.app.vault.getAbstractFileByPath(filePath)) {
			throw new Error(`A note named "${cleanTitle}.md" already exists in this location.`);
		}

		const initialBody = input.notes?.trim() ? `${input.notes.trim()}\n` : "";
		const file = await this.app.vault.create(filePath, initialBody);

		const defaultStatus = allowedColumns[0] ?? settings.columns[0] ?? "Current";
		const isCompleteStatus = Boolean(
			settings.completeColumn && input.status === settings.completeColumn
		);
		const needsFrontmatter =
			input.status !== defaultStatus ||
			Boolean(input.colour) ||
			Boolean(input.inPriorities) ||
			Boolean(input.start?.trim()) ||
			Boolean(input.due?.trim()) ||
			Boolean(input.estimate?.trim()) ||
			Boolean(input.tags && input.tags.length > 0) ||
			isCompleteStatus;

		if (needsFrontmatter) {
			await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
				if (input.status !== defaultStatus) {
					fm["status"] = input.status;
				}
				if (input.colour) fm["colour"] = input.colour;
				if (input.inPriorities) {
					fm["in_priorities"] = true;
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
				if (isCompleteStatus) {
					fm["completed"] = todayIsoDate();
				}
			});
		}

		return file;
	}

	/**
	 * Moves an idea across statuses, projects, and/or nested groups safely,
	 * updating both folder path and `project_id`, guarding against overwrites, and showing Undo.
	 */
	async moveIdea(options: MoveIdeaOptions): Promise<boolean> {
		const { idea, targetStatus, targetProject, explicitGroupPath } = options;
		const settings = this.getSettings();
		const targetProjectChanged = (targetProject?.id ?? null) !== idea.projectId;
		if (targetProjectChanged || targetStatus !== idea.status) {
			const allowedColumns = getProjectWorkflowColumns(
				settings,
				targetProject?.folderName ?? null
			);
			if (!allowedColumns.includes(targetStatus)) {
				const targetName = targetProject
					? `project "${targetProject.title}"`
					: "Unassigned files";
				new Notice(`Status "${targetStatus}" is not enabled for ${targetName}.`);
				return false;
			}
		}

		const abstractFile = this.app.vault.getAbstractFileByPath(idea.path);
		if (!(abstractFile instanceof TFile)) {
			new Notice(`Could not find note "${idea.title}".`);
			return false;
		}

		let targetProjectId: string | null = null;
		const targetFolderName = targetProject ? targetProject.folderName : null;
		if (targetProject) {
			if (targetProject.isImplicit) {
				const ensured = await this.ensureProjectNote(targetProject.folderName);
				targetProjectId = ensured.id;
			} else {
				targetProjectId = targetProject.id;
			}
		}

		let destGroupPath = "";
		if (targetFolderName !== null) {
			if (explicitGroupPath !== undefined) {
				destGroupPath = sanitizeRelativeGroupPath(explicitGroupPath);
			} else if (targetFolderName === idea.folderProjectName) {
				destGroupPath = idea.groupPath;
			} else if (idea.groupPath) {
				const candidateFolder = normalizePath(
					this.buildFolderPath(targetFolderName, idea.groupPath)
				);
				const existingGroup = this.app.vault.getAbstractFileByPath(candidateFolder);
				destGroupPath = existingGroup instanceof TFolder ? idea.groupPath : "";
			}
		}

		const destFolder = this.buildFolderPath(targetFolderName, destGroupPath);
		const destFilePath = normalizePath(
			destFolder ? `${destFolder}/${abstractFile.name}` : abstractFile.name
		);

		const pathChanged = destFilePath !== abstractFile.path;
		const statusChanged = targetStatus !== idea.status;
		const projectChanged = targetProjectId !== idea.projectId;

		if (!pathChanged && !statusChanged && !projectChanged) {
			return false;
		}

		if (pathChanged) {
			const collision: TAbstractFile | null =
				this.app.vault.getAbstractFileByPath(destFilePath);
			if (collision) {
				new Notice(
					`Cannot move "${idea.title}": a note with that name already exists in the destination folder.`
				);
				return false;
			}
			if (destFolder) {
				await this.ensureFolder(destFolder);
			}
		}

		const previousPath = abstractFile.path;
		const previousStatus = idea.status;
		const previousProjectId = idea.projectId;
		const previousCompleted = idea.completed;

		if (pathChanged) {
			await this.app.fileManager.renameFile(abstractFile, destFilePath);
		}

		if (statusChanged || projectChanged) {
			const cache = this.app.metadataCache.getFileCache(abstractFile);
			const hasExplicitProjectId = cache?.frontmatter?.["project_id"] !== undefined;
			const legacyTag = statusChanged
				? legacyStageTagForStatus(cache?.frontmatter?.["status"])
				: null;
			if (statusChanged || hasExplicitProjectId) {
				await this.app.fileManager.processFrontMatter(
					abstractFile,
					(fm: Record<string, unknown>) => {
						if (statusChanged) {
							if (legacyTag) {
								const tags = normalizeTags(fm["tags"] ?? fm["tag"]);
								if (!tags.includes(legacyTag)) {
									tags.push(legacyTag);
								}
								delete fm["tag"];
								fm["tags"] = tags;
							}
							fm["status"] = targetStatus;
						}
						if (projectChanged && fm["project_id"] !== undefined) {
							if (targetProjectId) {
								fm["project_id"] = targetProjectId;
							} else {
								delete fm["project_id"];
							}
						}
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
		}

		if (!options.silent) {
			this.showIdeaUndoNotice({
				file: abstractFile,
				title: idea.title,
				previousPath,
				newPath: destFilePath,
				previousStatus,
				newStatus: targetStatus,
				previousProjectId,
				previousCompleted,
				pathChanged,
				frontmatterChanged: statusChanged || projectChanged,
			});
		}

		return true;
	}

	async moveIdeas(options: {
		ideas: SkylineIdea[];
		targetStatus?: string;
		targetProject: SkylineProject | null;
		explicitGroupPath?: string;
	}): Promise<number> {
		let movedCount = 0;
		const settings = this.getSettings();
		const targetFolderName = options.targetProject?.folderName ?? null;
		const allowedColumns = getProjectWorkflowColumns(settings, targetFolderName);

		for (const idea of options.ideas) {
			const resolvedStatus =
				options.targetStatus ??
				(allowedColumns.includes(idea.status)
					? idea.status
					: allowedColumns[0] ?? settings.columns[0] ?? "Current");
			const moved = await this.moveIdea({
				idea,
				targetStatus: resolvedStatus,
				targetProject: options.targetProject,
				explicitGroupPath: options.explicitGroupPath,
				silent: true,
			});
			if (moved) movedCount++;
		}

		if (movedCount > 0) {
			new Notice(`Moved ${movedCount} ${movedCount === 1 ? "note" : "notes"}.`);
		}
		return movedCount;
	}

	async setIdeaColour(idea: SkylineIdea, colour: SkylineColour): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(idea.path);
		if (!(abstractFile instanceof TFile)) return;
		await this.app.fileManager.processFrontMatter(
			abstractFile,
			(fm: Record<string, unknown>) => {
				if (colour) fm["colour"] = colour;
				else delete fm["colour"];
				delete fm["color"];
			}
		);
	}

	async setTaskColour(task: SkylineTask, colour: SkylineColour): Promise<void> {
		await this.updateTask(task, { colour });
	}

	async setProjectColour(project: SkylineProject, colour: SkylineColour): Promise<void> {
		await this.updateProject(project, {
			outcome: project.outcome,
			status: project.status,
			colour,
		});
	}

	/**
	 * Safely moves a project folder and its contents to the system trash.
	 * Guards against deleting the vault root, Skyline root, Tasks, or Timeboxes folders.
	 */
	async deleteIdea(idea: SkylineIdea): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(idea.path);
		if (!(abstractFile instanceof TFile)) return;
		await this.app.fileManager.trashFile(abstractFile);
		new Notice(`Deleted note "${idea.title}".`);
	}

	async deleteTask(task: SkylineTask): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(task.path);
		if (!(abstractFile instanceof TFile)) return;
		await this.app.fileManager.trashFile(abstractFile);
		new Notice(`Deleted task "${task.title}".`);
	}

	async deleteIdeas(ideas: SkylineIdea[]): Promise<number> {
		let deletedCount = 0;
		for (const idea of ideas) {
			const abstractFile = this.app.vault.getAbstractFileByPath(idea.path);
			if (!(abstractFile instanceof TFile)) continue;
			await this.app.fileManager.trashFile(abstractFile);
			deletedCount++;
		}
		if (deletedCount > 0) {
			new Notice(`Deleted ${deletedCount} ${deletedCount === 1 ? "note" : "notes"}.`);
		}
		return deletedCount;
	}

	async deleteProject(project: SkylineProject): Promise<void> {
		const normalizedPath = normalizePath(project.folderPath);
		const rootNormalized = normalizeFolderPath(this.getSettings().rootFolder);
		const tasksPath = normalizePath(this.buildTasksFolderPath()).toLowerCase();
		const timeboxesPath = normalizePath(this.buildTimeboxesFolderPath()).toLowerCase();

		if (
			!normalizedPath ||
			normalizedPath === "/" ||
			normalizedPath === rootNormalized ||
			normalizedPath.toLowerCase() === tasksPath ||
			normalizedPath.toLowerCase() === timeboxesPath
		) {
			throw new Error(`Cannot delete reserved folder "${project.folderPath}".`);
		}

		const abstractFolder = this.app.vault.getAbstractFileByPath(normalizedPath);
		if (!(abstractFolder instanceof TFolder)) {
			throw new Error(`Project folder "${project.folderPath}" was not found.`);
		}

		await this.app.fileManager.trashFile(abstractFolder);
		new Notice(`Deleted project "${project.title}" (moved to trash).`);
	}

	async setIdeaTags(idea: SkylineIdea, tags: string[]): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(idea.path);
		if (!(abstractFile instanceof TFile)) return;

		const normalized = normalizeTags(tags);
		await this.app.fileManager.processFrontMatter(
			abstractFile,
			(fm: Record<string, unknown>) => {
				delete fm["tag"];
				if (normalized.length > 0) {
					fm["tags"] = normalized;
				} else {
					delete fm["tags"];
				}
			}
		);
	}

	async setFileInPriorities(file: TFile, inPriorities: boolean): Promise<void> {
		await this.app.fileManager.processFrontMatter(
			file,
			(fm: Record<string, unknown>) => {
				if (inPriorities) {
					fm["in_priorities"] = true;
				} else {
					delete fm["in_priorities"];
				}
			}
		);
		new Notice(
			inPriorities
				? `Added "${file.basename}" to Priorities.`
				: `Removed "${file.basename}" from Priorities.`
		);
	}

	async setIdeaInPriorities(idea: SkylineIdea, inPriorities: boolean): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(idea.path);
		if (!(abstractFile instanceof TFile)) {
			new Notice(`Could not find note "${idea.title}".`);
			return;
		}
		await this.setFileInPriorities(abstractFile, inPriorities);
	}

	/**
	 * Upgrades a synthetic `path:` idea ID to a stable `idea_...` frontmatter ID
	 * so task links survive file moves and renames.
	 */
	async ensureIdeaId(ideaId: string): Promise<string> {
		if (!ideaId.startsWith("path:")) return ideaId;
		const filePath = ideaId.slice("path:".length);
		const abstractFile = this.app.vault.getAbstractFileByPath(filePath);
		if (!(abstractFile instanceof TFile)) return ideaId;

		const cache = this.app.metadataCache.getFileCache(abstractFile);
		const existingId: unknown = cache?.frontmatter?.["id"];
		if (typeof existingId === "string" && existingId.trim().length > 0) {
			return existingId.trim();
		}

		const newId = generateEntityId("idea");
		await this.app.fileManager.processFrontMatter(
			abstractFile,
			(fm: Record<string, unknown>) => {
				if (!fm["id"]) {
					fm["id"] = newId;
				}
			}
		);
		return newId;
	}

	/** Upgrades a synthetic `path:` Task ID before it is stored in a Focus or TimeBox link. */
	async ensureTaskId(taskId: string): Promise<string> {
		if (!taskId.startsWith("path:")) return taskId;
		const filePath = taskId.slice("path:".length);
		const pending = this.taskIdUpgrades.get(filePath);
		if (pending) return pending;

		const upgrade = this.upgradeTaskId(filePath, taskId);
		this.taskIdUpgrades.set(filePath, upgrade);
		try {
			return await upgrade;
		} finally {
			if (this.taskIdUpgrades.get(filePath) === upgrade) {
				this.taskIdUpgrades.delete(filePath);
			}
		}
	}

	private async upgradeTaskId(filePath: string, fallbackId: string): Promise<string> {
		const abstractFile = this.app.vault.getAbstractFileByPath(filePath);
		if (!(abstractFile instanceof TFile)) return fallbackId;
		const cachedId: unknown = this.app.metadataCache.getFileCache(abstractFile)?.frontmatter?.["id"];
		if (typeof cachedId === "string" && cachedId.trim()) return cachedId.trim();

		let resolvedId = generateEntityId("task");
		await this.app.fileManager.processFrontMatter(abstractFile, (fm: Record<string, unknown>) => {
			const existingId = fm["id"];
			if (typeof existingId === "string" && existingId.trim()) {
				resolvedId = existingId.trim();
			} else {
				fm["id"] = resolvedId;
			}
		});
		return resolvedId;
	}

	/**
	 * Creates a Task note in `<root>/<tasksFolder>/`.
	 * Strictly never writes `project_id` or `project` onto a Task.
	 */
	async createTask(input: CreateTaskInput): Promise<TFile> {
		const cleanTitle = sanitizeSegment(input.title);
		if (!cleanTitle) {
			throw new Error("Please enter a valid task title.");
		}

		const tasksFolder = this.buildTasksFolderPath();
		await this.ensureFolder(tasksFolder);

		const filePath = normalizePath(`${tasksFolder}/${cleanTitle}.md`);
		if (this.app.vault.getAbstractFileByPath(filePath)) {
			throw new Error(`A task named "${cleanTitle}.md" already exists.`);
		}

		const resolvedIdeaId = input.ideaId ? await this.ensureIdeaId(input.ideaId) : null;
		const initialBody = input.notes?.trim() ? `\n${input.notes.trim()}\n` : "\n";
		const file = await this.app.vault.create(filePath, initialBody);
		const taskId = generateEntityId("task");

		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm["type"] = "task";
			fm["id"] = taskId;
			fm["status"] = input.status;
			fm["bucket"] = input.bucket ?? "next";
			if (input.colour) fm["colour"] = input.colour;
			if (resolvedIdeaId) {
				fm["idea_id"] = resolvedIdeaId;
			}
			if (input.priority) {
				fm["priority"] = input.priority;
			}
			if (input.inPriorities) {
				fm["in_priorities"] = true;
			}
			if (input.start?.trim()) {
				fm["start"] = input.start.trim();
			}
			if (input.due?.trim()) {
				fm["due"] = input.due.trim();
			}
			if (input.status === "done") {
				fm["completed"] = todayIsoDate();
			}
		});

		return file;
	}

	/**
	 * Converts a Note into a linked Task in `<root>/<tasksFolder>/` and moves the
	 * Note to the archive/complete column of its project.
	 */
	async convertNoteToTaskAndArchive(
		idea: SkylineIdea,
		currentProject: SkylineProject | null
	): Promise<TFile | null> {
		const abstractFile = this.app.vault.getAbstractFileByPath(idea.path);
		if (!(abstractFile instanceof TFile)) {
			new Notice(`Could not find note "${idea.title}".`);
			return null;
		}

		const settings = this.getSettings();
		const allowed = getProjectWorkflowColumns(settings, currentProject?.folderName ?? null);
		const preferred = settings.completeColumn.trim() || "Archive";
		const archiveColumn = allowed.includes(preferred)
			? preferred
			: allowed.includes("Archive")
				? "Archive"
				: (allowed[allowed.length - 1] ?? preferred);

		const tasksFolder = this.buildTasksFolderPath();
		await this.ensureFolder(tasksFolder);

		const baseTitle = sanitizeSegment(idea.title) || "Task";
		let taskTitle = baseTitle;
		let suffix = 2;
		while (this.app.vault.getAbstractFileByPath(normalizePath(`${tasksFolder}/${taskTitle}.md`))) {
			taskTitle = `${baseTitle} ${suffix}`;
			suffix++;
		}

		const resolvedIdeaId = await this.ensureIdeaId(idea.id);
		const taskFile = await this.createTask({
			title: taskTitle,
			status: "todo",
			bucket: idea.due ? "current" : "next",
			ideaId: resolvedIdeaId,
			priority: settings.defaultPriority,
			colour: idea.colour,
			due: idea.due ?? undefined,
		});

		await this.app.fileManager.processFrontMatter(
			abstractFile,
			(fm: Record<string, unknown>) => {
				const legacyTag = legacyStageTagForStatus(fm["status"]);
				if (legacyTag) {
					const tags = normalizeTags(fm["tags"] ?? fm["tag"]);
					if (!tags.includes(legacyTag)) {
						tags.push(legacyTag);
					}
					delete fm["tag"];
					fm["tags"] = tags;
				}
				fm["status"] = archiveColumn;
				if (!fm["completed"]) {
					fm["completed"] = todayIsoDate();
				}
				if (idea.inPriorities) {
					delete fm["in_priorities"];
				}
			}
		);

		new Notice(`Created task "${taskFile.basename}" and moved "${idea.title}" to ${archiveColumn}.`);
		return taskFile;
	}

	async setTaskStatus(task: SkylineTask, targetStatus: TaskStatus): Promise<boolean> {
		if (task.status === targetStatus) return false;
		const abstractFile = this.app.vault.getAbstractFileByPath(task.path);
		if (!(abstractFile instanceof TFile)) {
			new Notice(`Could not find task "${task.title}".`);
			return false;
		}

		const previousStatus = task.status;
		const previousCompleted = task.completed;

		await this.app.fileManager.processFrontMatter(
			abstractFile,
			(fm: Record<string, unknown>) => {
				fm["status"] = targetStatus;
				if (targetStatus === "done") {
					fm["completed"] = todayIsoDate();
				} else {
					delete fm["completed"];
				}
			}
		);

		this.showTaskUndoNotice({
			file: abstractFile,
			title: task.title,
			previousStatus,
			newStatus: targetStatus,
			previousCompleted,
		});

		return true;
	}

	async updateTask(task: SkylineTask, updates: UpdateTaskInput): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(task.path);
		if (!(abstractFile instanceof TFile)) {
			throw new Error(`Could not find task "${task.title}".`);
		}

		if (updates.title !== undefined) {
			const cleanTitle = sanitizeSegment(updates.title);
			if (!cleanTitle) {
				throw new Error("Please enter a valid task title.");
			}
			if (cleanTitle !== abstractFile.basename) {
				const parentPath = abstractFile.parent?.path ?? this.buildTasksFolderPath();
				const destPath = normalizePath(
					parentPath ? `${parentPath}/${cleanTitle}.md` : `${cleanTitle}.md`
				);
				const isCaseOnlyRename = destPath.toLowerCase() === abstractFile.path.toLowerCase();
				if (!isCaseOnlyRename && this.app.vault.getAbstractFileByPath(destPath)) {
					throw new Error(`A task named "${cleanTitle}.md" already exists.`);
				}
				await this.app.fileManager.renameFile(abstractFile, destPath);
			}
		}

		const resolvedIdeaId =
			updates.ideaId !== undefined
				? updates.ideaId
					? await this.ensureIdeaId(updates.ideaId)
					: null
				: undefined;

		await this.app.fileManager.processFrontMatter(
			abstractFile,
			(fm: Record<string, unknown>) => {
				if (updates.status !== undefined) {
					fm["status"] = updates.status;
					if (updates.status === "done") {
						if (!fm["completed"]) fm["completed"] = todayIsoDate();
					} else {
						delete fm["completed"];
					}
				}
				if (updates.bucket !== undefined) {
					fm["bucket"] = updates.bucket;
				}
				if (resolvedIdeaId !== undefined) {
					if (resolvedIdeaId) {
						fm["idea_id"] = resolvedIdeaId;
					} else {
						delete fm["idea_id"];
					}
				}
				if (updates.priority !== undefined) {
					if (updates.priority) {
						fm["priority"] = updates.priority;
					} else {
						delete fm["priority"];
					}
				}
				if (updates.colour !== undefined) {
					if (updates.colour) fm["colour"] = updates.colour;
					else delete fm["colour"];
					delete fm["color"];
				}
				if (updates.start !== undefined) {
					if (updates.start.trim()) {
						fm["start"] = updates.start.trim();
					} else {
						delete fm["start"];
					}
				}
				if (updates.due !== undefined) {
					if (updates.due.trim()) {
						fm["due"] = updates.due.trim();
					} else {
						delete fm["due"];
					}
				}
			}
		);

		if (updates.notes !== undefined) {
			await this.app.vault.process(abstractFile, (raw) =>
				replaceNoteBody(raw, updates.notes ?? "")
			);
		}
	}

	async setTaskPriority(task: SkylineTask, priority: Priority): Promise<void> {
		await this.updateTask(task, { priority });
	}

	async setTaskBucket(task: SkylineTask, bucket: TaskBucket): Promise<void> {
		if (task.bucket === bucket) return;
		await this.updateTask(task, { bucket });
	}

	/** Creates a plain Markdown time-box note inside `<root>/<timeboxesFolder>/`. */
	async createTimebox(input: CreateTimeboxInput): Promise<TFile> {
		const cleanTitle = sanitizeSegment(input.title);
		if (!cleanTitle) {
			throw new Error("Please enter a valid time-box title.");
		}

		const folder = this.buildTimeboxesFolderPath();
		await this.ensureFolder(folder);

		let candidatePath = normalizePath(`${folder}/${cleanTitle}.md`);
		let suffix = 2;
		while (this.app.vault.getAbstractFileByPath(candidatePath)) {
			candidatePath = normalizePath(`${folder}/${cleanTitle} ${suffix}.md`);
			suffix++;
		}

		const resolvedIdeaId = input.ideaId ? await this.ensureIdeaId(input.ideaId) : null;
		const resolvedTaskId =
			input.mode === "idea" && resolvedIdeaId && input.taskId?.trim()
				? await this.ensureTaskId(input.taskId.trim())
				: null;
		const formattedNoteLink = this.formatFrontmatterNoteLink(input.notePath);
		const initialBody = input.notes?.trim() ? `\n${input.notes.trim()}\n` : "\n";
		const file = await this.app.vault.create(candidatePath, initialBody);
		const tbId = generateEntityId("tb");

		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			fm["type"] = "timebox";
			fm["id"] = tbId;
			fm["mode"] = input.mode;
			if (input.colour) fm["colour"] = input.colour;
			if (input.date?.trim()) {
				fm["date"] = input.date.trim();
			}
			if (input.endDate?.trim() && input.date?.trim() && input.endDate.trim() > input.date.trim()) {
				fm["end_date"] = input.endDate.trim();
			}
			fm["start_time"] = input.startTime;
			fm["end_time"] = input.endTime;
			if (input.timezone.trim()) {
				fm["timezone"] = input.timezone.trim();
			}
			if (input.repeatDays && input.repeatDays.length > 0) {
				fm["repeat_days"] = input.repeatDays;
			}
			if (resolvedIdeaId) {
				fm["idea_id"] = resolvedIdeaId;
			}
			if (resolvedTaskId) {
				fm["task_id"] = resolvedTaskId;
			}
			if (formattedNoteLink) {
				fm["note"] = formattedNoteLink;
			}
			if (input.mode === "projects") {
				if (input.includedProjects && input.includedProjects.length > 0) {
					fm["included_projects"] = input.includedProjects;
				}
				if (input.excludedProjects && input.excludedProjects.length > 0) {
					fm["excluded_projects"] = input.excludedProjects;
				}
			}
		});

		return file;
	}

	async updateTimebox(timebox: SkylineTimebox, updates: UpdateTimeboxInput): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(timebox.path);
		if (!(abstractFile instanceof TFile)) {
			throw new Error(`Could not find time-box "${timebox.title}".`);
		}

		if (updates.title !== undefined) {
			const cleanTitle = sanitizeSegment(updates.title);
			if (cleanTitle && cleanTitle !== abstractFile.basename) {
				const folder = this.buildTimeboxesFolderPath();
				const destPath = normalizePath(`${folder}/${cleanTitle}.md`);
				if (!this.app.vault.getAbstractFileByPath(destPath)) {
					await this.app.fileManager.renameFile(abstractFile, destPath);
				}
			}
		}

		const nextMode = updates.mode ?? timebox.mode;
		const resolvedIdeaId =
			updates.ideaId !== undefined
				? updates.ideaId
					? await this.ensureIdeaId(updates.ideaId)
					: null
				: undefined;
		const effectiveIdeaId = resolvedIdeaId !== undefined ? resolvedIdeaId : timebox.ideaId;
		const resolvedTaskId =
			nextMode === "idea" && effectiveIdeaId && updates.taskId?.trim()
				? await this.ensureTaskId(updates.taskId.trim())
				: null;

		await this.app.fileManager.processFrontMatter(
			abstractFile,
			(fm: Record<string, unknown>) => {
				fm["type"] = "timebox";
				if (!fm["id"]) {
					fm["id"] = timebox.id.startsWith("path:")
						? generateEntityId("tb")
						: timebox.id;
				}
				if (updates.mode !== undefined) {
					fm["mode"] = updates.mode;
				}
				if (updates.colour !== undefined) {
					if (updates.colour) fm["colour"] = updates.colour;
					else delete fm["colour"];
					delete fm["color"];
				}
				if (updates.date !== undefined) {
					if (updates.date && updates.date.trim()) {
						fm["date"] = updates.date.trim();
					} else {
						delete fm["date"];
					}
				}
				if (updates.endDate !== undefined) {
					const effectiveStart =
						typeof fm["date"] === "string" ? fm["date"].trim() : timebox.date ?? "";
					if (
						updates.endDate &&
						updates.endDate.trim() &&
						effectiveStart &&
						updates.endDate.trim() > effectiveStart
					) {
						fm["end_date"] = updates.endDate.trim();
					} else {
						delete fm["end_date"];
					}
				}
				if (updates.startTime !== undefined) fm["start_time"] = updates.startTime;
				if (updates.endTime !== undefined) fm["end_time"] = updates.endTime;
				if (updates.timezone !== undefined) {
					if (updates.timezone.trim()) {
						fm["timezone"] = updates.timezone.trim();
					} else {
						delete fm["timezone"];
					}
				}
				if (updates.repeatDays !== undefined) {
					if (updates.repeatDays.length > 0) {
						fm["repeat_days"] = updates.repeatDays;
					} else {
						delete fm["repeat_days"];
					}
				}
				if (updates.skippedDates !== undefined) {
					if (updates.skippedDates.length > 0) {
						fm["skipped_dates"] = updates.skippedDates;
					} else {
						delete fm["skipped_dates"];
					}
				}

				if (resolvedIdeaId !== undefined) {
					if (resolvedIdeaId) {
						fm["idea_id"] = resolvedIdeaId;
						if (updates.ideaId !== timebox.ideaId && updates.taskId === undefined) {
							delete fm["task_id"];
						}
					} else {
						delete fm["idea_id"];
						delete fm["task_id"];
					}
				}
				if (nextMode !== "idea") {
					delete fm["task_id"];
				} else if (updates.taskId !== undefined) {
					if (resolvedTaskId) fm["task_id"] = resolvedTaskId;
					else delete fm["task_id"];
				}
				if (updates.notePath !== undefined) {
					const formatted = this.formatFrontmatterNoteLink(updates.notePath);
					if (formatted) fm["note"] = formatted;
					else delete fm["note"];
				}

				if (nextMode === "projects") {
					if (updates.includedProjects !== undefined) {
						if (updates.includedProjects.length > 0) {
							fm["included_projects"] = updates.includedProjects;
						} else {
							delete fm["included_projects"];
						}
					}
					if (updates.excludedProjects !== undefined) {
						if (updates.excludedProjects.length > 0) {
							fm["excluded_projects"] = updates.excludedProjects;
						} else {
							delete fm["excluded_projects"];
						}
					}
				} else {
					delete fm["included_projects"];
					delete fm["excluded_projects"];
				}
			}
		);
	}

	async skipTimeboxDate(timebox: SkylineTimebox, sourceDateIso: string): Promise<void> {
		if (timebox.skippedDates.includes(sourceDateIso)) return;
		await this.updateTimebox(timebox, {
			skippedDates: [...timebox.skippedDates, sourceDateIso],
		});
	}

	async deleteTimebox(timebox: SkylineTimebox): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(timebox.path);
		if (!(abstractFile instanceof TFile)) return;
		await this.app.fileManager.trashFile(abstractFile);
		new Notice(`Deleted time-box "${timebox.title}".`);
	}

	/**
	 * Assigns a chosen Idea to a Play occurrence:
	 * - One-off Play block: converts that block directly to `mode: idea`.
	 * - Recurring Play block: skips only `occurrence.sourceDateIso` and creates a one-off
	 *   Idea time-box for that date so future recurring Play slots stay open.
	 */
	async assignPlayOccurrenceToIdea(
		occurrence: TimeboxOccurrence,
		idea: SkylineIdea
	): Promise<void> {
		const { timebox, sourceDateIso, sourceTimezone } = occurrence;
		const resolvedIdeaId = await this.ensureIdeaId(idea.id);

		if (timebox.repeatDays.length === 0) {
			await this.updateTimebox(timebox, {
				title: idea.title,
				mode: "idea",
				ideaId: resolvedIdeaId,
				taskId: null,
			});
			new Notice(`Assigned "${idea.title}" to Play block.`);
			return;
		}

		await this.skipTimeboxDate(timebox, sourceDateIso);
		await this.createTimebox({
			title: `${idea.title} (${sourceDateIso})`,
			mode: "idea",
			date: sourceDateIso,
			startTime: timebox.startTime,
			endTime: timebox.endTime,
			timezone: timebox.timezone || sourceTimezone,
			ideaId: resolvedIdeaId,
			taskId: null,
		});
		new Notice(`Assigned "${idea.title}" for ${sourceDateIso}.`);
	}

	private formatFrontmatterNoteLink(raw: string | null | undefined): string | null {
		if (!raw) return null;
		let cleaned = raw.trim();
		if (!cleaned) return null;
		if (cleaned.startsWith("[[") && cleaned.endsWith("]]")) {
			cleaned = cleaned.slice(2, -2).trim();
		}
		if (!cleaned) return null;
		cleaned = cleaned.replace(/\.md$/i, "");
		return `[[${cleaned}]]`;
	}

	async openLinkedNote(notePath: string, sourcePath = "", newTab = false): Promise<void> {
		const trimmed = notePath.trim();
		if (!trimmed) return;
		const direct =
			this.app.vault.getAbstractFileByPath(trimmed) ??
			this.app.vault.getAbstractFileByPath(trimmed.endsWith(".md") ? trimmed : `${trimmed}.md`);
		const resolved =
			direct instanceof TFile
				? direct
				: this.app.metadataCache.getFirstLinkpathDest(trimmed, sourcePath);
		if (!(resolved instanceof TFile)) {
			new Notice(`Note "${trimmed}" not found.`);
			return;
		}
		const leaf = this.app.workspace.getLeaf(newTab ? "tab" : false);
		await leaf.openFile(resolved);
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

	/** Toggles a rendered checklist item by its source order in the Markdown body. */
	async setChecklistItemStatus(
		path: string,
		itemIndex: number,
		checked: boolean
	): Promise<boolean> {
		const abstractFile = this.app.vault.getAbstractFileByPath(path);
		if (!(abstractFile instanceof TFile)) return false;

		let updated = false;
		await this.app.vault.process(abstractFile, (raw) => {
			const sourceLine = findChecklistLineNumbers(raw)[itemIndex];
			if (sourceLine === undefined) return raw;
			const next = setChecklistLineStatus(raw, sourceLine, checked);
			if (next === null) return raw;
			updated = true;
			return next;
		});
		return updated;
	}

	/**
	 * Creates a linked task from a checklist item in a note and then marks that checklist item done.
	 * Creating the task first ensures the note is not modified if task creation fails.
	 */
	async promoteChecklistItemToTask(
		source: { path: string; id?: string | null },
		itemIndex: number
	): Promise<{ title: string; file: TFile }> {
		const abstractFile = this.app.vault.getAbstractFileByPath(source.path);
		if (!(abstractFile instanceof TFile)) {
			throw new Error("Could not find the source note.");
		}

		const raw = await this.app.vault.read(abstractFile);
		const lineNumber = findChecklistLineNumbers(raw)[itemIndex];
		if (lineNumber === undefined) {
			throw new Error("Could not find this checklist item in the note.");
		}
		const title = extractChecklistLineText(raw, lineNumber);
		if (!title) {
			throw new Error("Checklist item has no text to turn into a task.");
		}

		const file = await this.createTask({
			title,
			status: "todo",
			bucket: "next",
			ideaId: source.id ?? null,
			priority: this.getSettings().defaultPriority,
		});

		await this.app.vault.process(abstractFile, (latest) => {
			const latestLine = findChecklistLineNumbers(latest)[itemIndex];
			if (latestLine === undefined) return latest;
			return setChecklistLineStatus(latest, latestLine, true) ?? latest;
		});

		return { title, file };
	}

	async readNoteBody(path: string): Promise<string> {
		const abstractFile = this.app.vault.getAbstractFileByPath(path);
		if (!(abstractFile instanceof TFile)) return "";
		const raw = await this.app.vault.cachedRead(abstractFile);
		return stripFrontmatter(raw);
	}

	async writeNoteBody(path: string, body: string): Promise<void> {
		const abstractFile = this.app.vault.getAbstractFileByPath(path);
		if (!(abstractFile instanceof TFile)) {
			throw new Error("Note not found.");
		}
		await this.app.vault.process(abstractFile, (raw) => replaceNoteBody(raw, body));
	}

	private showIdeaUndoNotice(params: {
		file: TFile;
		title: string;
		previousPath: string;
		newPath: string;
		previousStatus: string;
		newStatus: string;
		previousProjectId: string | null;
		previousCompleted: string | null;
		pathChanged: boolean;
		frontmatterChanged: boolean;
	}): void {
		const fragment = createFragment();
		const wrapper = fragment.createDiv({ cls: "skyline-toast" });

		let summary = `Updated "${params.title}"`;
		if (params.pathChanged && params.previousStatus !== params.newStatus) {
			summary = `Moved "${params.title}" -> ${params.newStatus}`;
		} else if (params.previousStatus !== params.newStatus) {
			summary = `"${params.title}" -> ${params.newStatus}`;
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
					if (params.frontmatterChanged) {
						await this.app.fileManager.processFrontMatter(
							params.file,
							(fm: Record<string, unknown>) => {
								fm["status"] = params.previousStatus;
								if (params.previousProjectId) {
									fm["project_id"] = params.previousProjectId;
								} else {
									delete fm["project_id"];
								}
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

	private showTaskUndoNotice(params: {
		file: TFile;
		title: string;
		previousStatus: TaskStatus;
		newStatus: TaskStatus;
		previousCompleted: string | null;
	}): void {
		const fragment = createFragment();
		const wrapper = fragment.createDiv({ cls: "skyline-toast" });
		const label =
			params.newStatus === "done"
				? `Completed "${params.title}"`
				: `"${params.title}" -> ${params.newStatus}`;

		wrapper.createSpan({ text: label, cls: "skyline-toast-text" });
		const undoBtn = wrapper.createEl("button", {
			text: "Undo",
			cls: "skyline-toast-undo",
		});

		const notice = new Notice(fragment, 5000);
		undoBtn.addEventListener("click", () => {
			notice.hide();
			void (async () => {
				try {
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
					new Notice(`Reverted "${params.title}".`);
				} catch (err) {
					const msg = err instanceof Error ? err.message : String(err);
					new Notice(`Undo failed: ${msg}`);
				}
			})();
		});
	}
}
