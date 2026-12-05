import {
	BoardCell,
	BoardModel,
	BoardRow,
	GroupTreeNode,
	NEEDS_ATTENTION_COLUMN,
	Priority,
	RawNoteEntry,
	SkylineItem,
	SkylineSettings,
	UNASSIGNED_LABEL,
	UNASSIGNED_ROW_KEY,
} from "./types";
import { parseNoteEntry } from "./parser";

const PRIORITY_RANK: Record<Priority, number> = {
	high: 0,
	medium: 1,
	low: 2,
	"": 3,
};

const COLLATOR = new Intl.Collator(undefined, {
	sensitivity: "base",
	numeric: true,
});

/**
 * Automatic card ordering for v1:
 * 1. Priority (high -> medium -> low -> none)
 * 2. Due date ascending (items with due date come before items without)
 * 3. Title alphabetical (case-insensitive, numeric-aware)
 */
export function compareItems(a: SkylineItem, b: SkylineItem): number {
	const prioDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
	if (prioDiff !== 0) return prioDiff;

	if (a.due && b.due) {
		const dueDiff = a.due.localeCompare(b.due);
		if (dueDiff !== 0) return dueDiff;
	} else if (a.due && !b.due) {
		return -1;
	} else if (!a.due && b.due) {
		return 1;
	}

	return COLLATOR.compare(a.title, b.title);
}

interface MutableGroupNode {
	name: string;
	fullPath: string;
	depth: number;
	directItems: SkylineItem[];
	childrenMap: Map<string, MutableGroupNode>;
}

function finalizeGroupNode(node: MutableGroupNode): GroupTreeNode {
	const children = Array.from(node.childrenMap.values())
		.sort((a, b) => COLLATOR.compare(a.name, b.name))
		.map(finalizeGroupNode)
		.filter((child) => child.subtreeCount > 0);

	const sortedDirect = [...node.directItems].sort(compareItems);
	const childrenTotal = children.reduce((sum, child) => sum + child.subtreeCount, 0);

	return {
		name: node.name,
		fullPath: node.fullPath,
		depth: node.depth,
		directItems: sortedDirect,
		children,
		subtreeCount: sortedDirect.length + childrenTotal,
	};
}

/**
 * Builds the collapsible group tree and ungrouped list for a single `(row, column)` cell.
 *
 * Visual & tree rules:
 * - Cells with no grouped items have `groups: []` (rendered as a flat card list)
 * - Parent groups stay visible as containers when only nested children have cards
 * - Sibling groups sort alphabetically
 * - `subtreeCount` totals all cards in `directItems` + nested `children`
 * - Ungrouped items are kept separate so they render last
 */
export function buildCellGroupTree(
	rowKey: string,
	project: string | null,
	column: string,
	isNeedsAttentionColumn: boolean,
	items: SkylineItem[]
): BoardCell {
	const rootMap = new Map<string, MutableGroupNode>();
	const ungrouped: SkylineItem[] = [];

	for (const item of items) {
		if (item.groupSegments.length === 0) {
			ungrouped.push(item);
			continue;
		}

		let currentMap = rootMap;
		let pathSoFar = "";

		for (let i = 0; i < item.groupSegments.length; i++) {
			const segment = item.groupSegments[i]!;
			pathSoFar = pathSoFar ? `${pathSoFar}/${segment}` : segment;

			let groupNode = currentMap.get(segment);
			if (!groupNode) {
				groupNode = {
					name: segment,
					fullPath: pathSoFar,
					depth: i,
					directItems: [],
					childrenMap: new Map(),
				};
				currentMap.set(segment, groupNode);
			}

			if (i === item.groupSegments.length - 1) {
				groupNode.directItems.push(item);
			}
			currentMap = groupNode.childrenMap;
		}
	}

	const groups = Array.from(rootMap.values())
		.sort((a, b) => COLLATOR.compare(a.name, b.name))
		.map(finalizeGroupNode)
		.filter((g) => g.subtreeCount > 0);

	const ungroupedItems = ungrouped.sort(compareItems);

	return {
		rowKey,
		project,
		column,
		isNeedsAttentionColumn,
		groups,
		ungroupedItems,
		totalCount: items.length,
	};
}

export interface FolderSnapshot {
	/** Whether the configured rootFolder exists in the vault */
	rootExists: boolean;
	/** Top-level project folder names directly under rootFolder */
	projectNames: string[];
	/** Map of project name -> all relative nested folder paths inside that project */
	projectGroups: Map<string, string[]>;
}

export function rowKeyForProject(project: string | null): string {
	return project === null ? UNASSIGNED_ROW_KEY : `project:${project}`;
}

export function groupCollapseKey(rowKey: string, column: string, groupPath: string): string {
	return `${rowKey}::${column}::${groupPath}`;
}

/**
 * Builds the full Skyline BoardModel from vault folder discovery and MetadataCache note entries.
 */
export function buildBoardModel(
	entries: RawNoteEntry[],
	folders: FolderSnapshot,
	settings: SkylineSettings,
	searchQuery = ""
): BoardModel {
	const trimmedQuery = searchQuery.trim().toLowerCase();
	const parsedItems: SkylineItem[] = [];

	for (const entry of entries) {
		const item = parseNoteEntry(entry, settings);
		if (!item) continue;
		if (trimmedQuery.length > 0 && !matchesSearch(item, trimmedQuery)) {
			continue;
		}
		parsedItems.push(item);
	}

	const hasNeedsAttention = parsedItems.some((item) => item.isNeedsAttention);
	const effectiveColumns = hasNeedsAttention
		? [...settings.columns, NEEDS_ATTENTION_COLUMN]
		: [...settings.columns];

	// Collect all project names (from folder structure + any parsed items)
	const projectSet = new Set<string>(folders.projectNames);
	for (const item of parsedItems) {
		if (item.project !== null) {
			projectSet.add(item.project);
		}
	}

	const sortedProjects = Array.from(projectSet).sort((a, b) => COLLATOR.compare(a, b));

	// Bucket items by rowKey -> column
	const itemsByRowAndCol = new Map<string, Map<string, SkylineItem[]>>();
	for (const item of parsedItems) {
		const rKey = rowKeyForProject(item.project);
		const targetColumn = item.isNeedsAttention ? NEEDS_ATTENTION_COLUMN : item.status;

		let colMap = itemsByRowAndCol.get(rKey);
		if (!colMap) {
			colMap = new Map();
			itemsByRowAndCol.set(rKey, colMap);
		}
		let cellList = colMap.get(targetColumn);
		if (!cellList) {
			cellList = [];
			colMap.set(targetColumn, cellList);
		}
		cellList.push(item);
	}

	const rows: BoardRow[] = [];

	for (const projectName of sortedProjects) {
		const rKey = rowKeyForProject(projectName);
		const colMap = itemsByRowAndCol.get(rKey);
		const cells = new Map<string, BoardCell>();
		let rowTotal = 0;

		for (const col of effectiveColumns) {
			const cellItems = colMap?.get(col) ?? [];
			rowTotal += cellItems.length;
			cells.set(
				col,
				buildCellGroupTree(
					rKey,
					projectName,
					col,
					col === NEEDS_ATTENTION_COLUMN,
					cellItems
				)
			);
		}

		const knownGroups = [...(folders.projectGroups.get(projectName) ?? [])].sort((a, b) =>
			COLLATOR.compare(a, b)
		);

		rows.push({
			key: rKey,
			name: projectName,
			project: projectName,
			isUnassigned: false,
			totalItems: rowTotal,
			knownGroups,
			cells,
		});
	}

	// Unassigned row: shown whenever unassigned items exist (or when no project folders exist yet so user can still capture)
	const unassignedColMap = itemsByRowAndCol.get(UNASSIGNED_ROW_KEY);
	let unassignedTotal = 0;
	if (unassignedColMap) {
		for (const list of unassignedColMap.values()) {
			unassignedTotal += list.length;
		}
	}

	if (unassignedTotal > 0 || sortedProjects.length === 0) {
		const cells = new Map<string, BoardCell>();
		for (const col of effectiveColumns) {
			const cellItems = unassignedColMap?.get(col) ?? [];
			cells.set(
				col,
				buildCellGroupTree(
					UNASSIGNED_ROW_KEY,
					null,
					col,
					col === NEEDS_ATTENTION_COLUMN,
					cellItems
				)
			);
		}
		rows.push({
			key: UNASSIGNED_ROW_KEY,
			name: UNASSIGNED_LABEL,
			project: null,
			isUnassigned: true,
			totalItems: unassignedTotal,
			knownGroups: [],
			cells,
		});
	}

	return {
		rootExists: folders.rootExists,
		columns: effectiveColumns,
		hasNeedsAttention,
		rows,
		totalItems: parsedItems.length,
	};
}

function matchesSearch(item: SkylineItem, query: string): boolean {
	if (item.title.toLowerCase().includes(query)) return true;
	if (item.project && item.project.toLowerCase().includes(query)) return true;
	if (item.groupPath && item.groupPath.toLowerCase().includes(query)) return true;
	if (item.tags.some((t) => t.toLowerCase().includes(query))) return true;
	if (item.priority && item.priority.includes(query)) return true;
	if (item.due && item.due.toLowerCase().includes(query)) return true;
	if (item.start && item.start.toLowerCase().includes(query)) return true;
	if (item.estimate && item.estimate.toLowerCase().includes(query)) return true;
	if (
		item.customProperties.some(
			(p) =>
				p.key.toLowerCase().includes(query) ||
				p.value.toLowerCase().includes(query)
		)
	) {
		return true;
	}
	return false;
}
