import { setIcon } from "obsidian";
import {
	DIRECTION_CELL_META,
	DirectionCellKey,
	DirectionCellMeta,
	DirectionData,
	DirectionItem,
	DirectionItemKind,
	DirectionLogEntry,
	formatDirectionDate,
} from "./direction";

export type DirectionSurfaceMode = "direction" | "journey";

export interface DirectionRenderCallbacks {
	onSetMode: (mode: DirectionSurfaceMode) => void;
	onAddItem: (cell: DirectionCellKey, kind: DirectionItemKind, text: string) => void;
	onUpdateItem: (cell: DirectionCellKey, index: number, text: string) => void;
	onToggleItem: (cell: DirectionCellKey, index: number, checked: boolean) => void;
	onRemoveItem: (cell: DirectionCellKey, index: number) => void;
	onKindChange: (cell: DirectionCellKey, kind: DirectionItemKind) => void;
	onLog: () => void;
}

export interface RenderDirectionSurfaceParams {
	container: HTMLElement;
	mode: DirectionSurfaceMode;
	data: DirectionData;
	addKinds: Readonly<Record<DirectionCellKey, DirectionItemKind>>;
	logs: readonly DirectionLogEntry[];
	todayIso: string;
	isLoading: boolean;
	isLogging: boolean;
	callbacks: DirectionRenderCallbacks;
}

const MODE_OPTIONS: ReadonlyArray<{ value: DirectionSurfaceMode; label: string }> = [
	{ value: "direction", label: "Direction" },
	{ value: "journey", label: "Journey" },
];

const MATRIX_ROWS: ReadonlyArray<{ label: string; cells: readonly DirectionCellKey[] }> = [
	{ label: "General", cells: ["generalGoal", "generalHabit"] },
	{ label: "Specific", cells: ["specificGoal", "specificHabit"] },
];

function cellMeta(cellKey: DirectionCellKey): DirectionCellMeta {
	return DIRECTION_CELL_META.find((meta) => meta.key === cellKey) ?? DIRECTION_CELL_META[0]!;
}

function renderHeader(
	page: HTMLElement,
	params: RenderDirectionSurfaceParams
): void {
	const { mode, isLoading, isLogging, todayIso, callbacks } = params;
	const header = page.createDiv({ cls: "skyline-direction-header" });
	const copy = header.createDiv({ cls: "skyline-direction-header-copy" });
	copy.createEl("h2", {
		text: mode === "direction" ? "Direction" : "Journey",
		cls: "skyline-direction-title",
	});
	copy.createEl("p", {
		text:
			mode === "direction"
				? "Set your goals and habits, tick off Specific Habits, then press Log to record today."
				: "Journey is the Destination. Look back at past snapshots at your own pace.",
		cls: "skyline-direction-subtitle",
	});

	const actions = header.createDiv({ cls: "skyline-direction-header-actions" });
	if (mode === "direction") {
		const logBtn = actions.createEl("button", {
			cls: "mod-cta skyline-direction-log-btn",
			attr: {
				type: "button",
				title: `Log Direction for ${formatDirectionDate(todayIso)}`,
			},
		});
		const icon = logBtn.createSpan({ cls: "skyline-btn-icon" });
		setIcon(icon, "check");
		logBtn.createSpan({ text: isLogging ? "Logging..." : "Log" });
		logBtn.disabled = isLogging || isLoading;
		logBtn.addEventListener("click", () => callbacks.onLog());
	}

	const switcher = actions.createDiv({
		cls: "skyline-segmented skyline-direction-mode-switch",
		attr: { role: "tablist", "aria-label": "Direction mode" },
	});
	for (const option of MODE_OPTIONS) {
		const isActive = option.value === mode;
		const btn = switcher.createEl("button", {
			text: option.label,
			cls: `skyline-segment-btn${isActive ? " is-active" : ""}`,
			attr: {
				type: "button",
				role: "tab",
				"aria-selected": isActive ? "true" : "false",
			},
		});
		btn.addEventListener("click", () => {
			if (!isActive) callbacks.onSetMode(option.value);
		});
	}
}

function renderEditableItem(
	list: HTMLElement,
	cellKey: DirectionCellKey,
	meta: DirectionCellMeta,
	item: DirectionItem,
	index: number,
	callbacks: DirectionRenderCallbacks
): void {
	const row = list.createDiv({
		cls: `skyline-direction-item is-${item.kind}${item.checked ? " is-checked" : ""}`,
	});

	if (item.kind === "checklist") {
		const checkbox = row.createEl("input", {
			cls: "skyline-direction-checkbox",
			attr: {
				type: "checkbox",
				"aria-label": `Toggle ${item.text}`,
				"data-focus-key": `toggle-${cellKey}-${index}`,
			},
		});
		checkbox.type = "checkbox";
		checkbox.checked = item.checked;
		checkbox.addEventListener("change", () => {
			callbacks.onToggleItem(cellKey, index, checkbox.checked);
		});
	} else {
		row.createSpan({
			cls: "skyline-direction-bullet",
			attr: { "aria-hidden": "true" },
		});
	}

	const input = row.createEl("input", {
		cls: "skyline-direction-item-input",
		attr: {
			type: "text",
			"aria-label": `${meta.title} item`,
			"data-focus-key": `item-${cellKey}-${index}`,
		},
	});
	input.type = "text";
	input.value = item.text;
	input.addEventListener("change", () => {
		const next = input.value.trim();
		if (!next) {
			input.value = item.text;
			return;
		}
		callbacks.onUpdateItem(cellKey, index, next);
	});
	input.addEventListener("keydown", (evt: KeyboardEvent) => {
		if (evt.key === "Enter") {
			evt.preventDefault();
			input.blur();
		} else if (evt.key === "Escape") {
			evt.preventDefault();
			input.value = item.text;
			input.blur();
		}
	});

	const removeBtn = row.createEl("button", {
		cls: "clickable-icon skyline-direction-item-delete",
		attr: {
			type: "button",
			"aria-label": `Remove ${item.text}`,
			title: "Remove item",
		},
	});
	setIcon(removeBtn, "x");
	removeBtn.addEventListener("click", () => callbacks.onRemoveItem(cellKey, index));
}

function renderReadonlyItem(
	list: HTMLElement,
	item: DirectionItem
): void {
	const row = list.createDiv({
		cls: `skyline-direction-item is-readonly is-${item.kind}${item.checked ? " is-checked" : ""}`,
	});
	if (item.kind === "checklist") {
		const check = row.createSpan({
			cls: `skyline-direction-readonly-check${item.checked ? " is-checked" : ""}`,
			attr: { "aria-hidden": "true" },
		});
		if (item.checked) setIcon(check, "check");
	} else {
		row.createSpan({
			cls: "skyline-direction-bullet",
			attr: { "aria-hidden": "true" },
		});
	}
	row.createSpan({ text: item.text, cls: "skyline-direction-readonly-text" });
}

function renderAddRow(
	cellEl: HTMLElement,
	cellKey: DirectionCellKey,
	meta: DirectionCellMeta,
	addKind: DirectionItemKind,
	callbacks: DirectionRenderCallbacks
): void {
	const addRow = cellEl.createDiv({ cls: "skyline-direction-add" });
	const input = addRow.createEl("input", {
		cls: "skyline-direction-add-input",
		attr: {
			type: "text",
			placeholder: meta.placeholder,
			"aria-label": meta.placeholder,
			"data-focus-key": `add-${cellKey}`,
		},
	});
	input.type = "text";

	const kindSelect = addRow.createEl("select", {
		cls: "dropdown skyline-direction-kind-select",
		attr: {
			"aria-label": `${meta.title} item type`,
			title: "Add as a list item or checklist item",
			"data-focus-key": `kind-${cellKey}`,
		},
	});
	kindSelect.createEl("option", { text: "List", value: "list" });
	kindSelect.createEl("option", { text: "Checklist", value: "checklist" });
	kindSelect.value = addKind;
	kindSelect.addEventListener("change", () => {
		const nextKind: DirectionItemKind =
			kindSelect.value === "checklist" ? "checklist" : "list";
		callbacks.onKindChange(cellKey, nextKind);
	});

	const addBtn = addRow.createEl("button", {
		cls: "skyline-btn-subtle skyline-direction-add-btn",
		text: "Add",
		attr: { type: "button" },
	});

	const submit = (): void => {
		const text = input.value.trim();
		if (!text) {
			input.focus();
			return;
		}
		const kind: DirectionItemKind =
			kindSelect.value === "checklist" ? "checklist" : "list";
		callbacks.onAddItem(cellKey, kind, text);
	};
	addBtn.addEventListener("click", submit);
	input.addEventListener("keydown", (evt: KeyboardEvent) => {
		if (evt.key === "Enter") {
			evt.preventDefault();
			submit();
		} else if (evt.key === "Escape") {
			evt.preventDefault();
			input.value = "";
		}
	});
}

function renderCell(
	parent: HTMLElement,
	cellKey: DirectionCellKey,
	data: DirectionData,
	editable: boolean,
	addKind: DirectionItemKind,
	callbacks?: DirectionRenderCallbacks
): void {
	const meta = cellMeta(cellKey);
	const isHighlighted = cellKey === "specificHabit";
	const cellEl = parent.createDiv({
		cls: `skyline-direction-cell${isHighlighted ? " is-highlighted" : ""}`,
		attr: { "data-cell": cellKey, role: "cell" },
	});

	const head = cellEl.createDiv({ cls: "skyline-direction-cell-head" });
	head.createEl("h3", { text: meta.title, cls: "skyline-direction-cell-title" });
	if (isHighlighted) {
		const badge = head.createSpan({
			cls: "skyline-direction-cell-badge",
			attr: { title: "Checked weekly habits move to the log" },
		});
		const badgeIcon = badge.createSpan({ cls: "skyline-btn-icon" });
		setIcon(badgeIcon, "check");
		badge.createSpan({ text: "Weekly" });
	}

	const items = data[cellKey];
	const list = cellEl.createDiv({ cls: "skyline-direction-items" });
	if (items.length === 0) {
		list.createDiv({
			cls: "skyline-direction-empty",
			text: editable ? "Nothing here yet." : "Nothing logged.",
		});
	} else if (editable && callbacks) {
		items.forEach((item, index) => {
			renderEditableItem(list, cellKey, meta, item, index, callbacks);
		});
	} else {
		items.forEach((item) => renderReadonlyItem(list, item));
	}

	if (editable && callbacks) {
		renderAddRow(cellEl, cellKey, meta, addKind, callbacks);
	}
	if (isHighlighted && editable) {
		cellEl.createDiv({
			cls: "skyline-direction-cell-hint",
			text: "Check off habits as you do them. Press Log to move them into today's log.",
		});
	}
}

function renderMatrix(options: {
	container: HTMLElement;
	data: DirectionData;
	editable: boolean;
	addKinds?: Readonly<Record<DirectionCellKey, DirectionItemKind>>;
	callbacks?: DirectionRenderCallbacks;
}): void {
	const { container, data, editable, addKinds, callbacks } = options;
	const isEditable = editable && Boolean(addKinds) && Boolean(callbacks);
	const matrix = container.createDiv({
		cls: `skyline-direction-matrix${isEditable ? " is-editable" : " is-readonly"}`,
		attr: { role: "table", "aria-label": "Direction matrix" },
	});

	const head = matrix.createDiv({ cls: "skyline-direction-matrix-head", attr: { role: "row" } });
	head.createDiv({
		cls: "skyline-direction-axis skyline-direction-corner",
		text: "Level",
		attr: { role: "columnheader" },
	});
	head.createDiv({
		cls: "skyline-direction-axis skyline-direction-col-label",
		text: "Goal",
		attr: { role: "columnheader" },
	});
	head.createDiv({
		cls: "skyline-direction-axis skyline-direction-col-label",
		text: "Habit",
		attr: { role: "columnheader" },
	});

	for (const row of MATRIX_ROWS) {
		const rowEl = matrix.createDiv({ cls: "skyline-direction-matrix-row", attr: { role: "row" } });
		rowEl.createDiv({
			cls: "skyline-direction-axis skyline-direction-row-label",
			text: row.label,
			attr: { role: "rowheader" },
		});
		for (const cellKey of row.cells) {
			if (isEditable && addKinds && callbacks) {
				renderCell(rowEl, cellKey, data, true, addKinds[cellKey], callbacks);
			} else {
				renderCell(rowEl, cellKey, data, false, "list");
			}
		}
	}
}

function renderJourney(
	page: HTMLElement,
	logs: readonly DirectionLogEntry[],
	todayIso: string
): void {
	const journey = page.createDiv({ cls: "skyline-direction-journey" });
	if (logs.length === 0) {
		const empty = journey.createDiv({ cls: "skyline-direction-journey-empty" });
		const icon = empty.createDiv({ cls: "skyline-empty-icon" });
		setIcon(icon, "compass");
		empty.createEl("h3", {
			text: "No snapshots yet",
			cls: "skyline-direction-journey-empty-title",
		});
		empty.createEl("p", {
			text: "Press Log in Direction to record today's matrix. Past snapshots will appear here for a quiet look back at the journey.",
			cls: "skyline-direction-journey-empty-text",
		});
		return;
	}

	logs.forEach((log, index) => {
		const details = journey.createEl("details", {
			cls: "skyline-direction-log-card",
		});
		details.open = index === 0;
		const summary = details.createEl("summary", { cls: "skyline-direction-log-summary" });
		const dateWrap = summary.createSpan({ cls: "skyline-direction-log-date-wrap" });
		dateWrap.createSpan({
			text: formatDirectionDate(log.dateIso),
			cls: "skyline-direction-log-date",
		});
		if (log.dateIso === todayIso) {
			dateWrap.createSpan({ text: "Today", cls: "skyline-direction-log-today" });
		}
		const chevron = summary.createSpan({ cls: "skyline-direction-log-chevron" });
		setIcon(chevron, "chevron-down");

		const body = details.createDiv({ cls: "skyline-direction-log-body" });
		renderMatrix({ container: body, data: log.data, editable: false });
	});
}

export function renderDirectionSurface(
	params: RenderDirectionSurfaceParams
): HTMLElement {
	const { container, mode, data, addKinds, logs, todayIso, isLoading, callbacks } = params;
	const scroll = container.createDiv({ cls: "skyline-board-scroll skyline-direction-scroll" });
	const page = scroll.createDiv({ cls: "skyline-direction-page" });
	renderHeader(page, params);

	if (isLoading) {
		page.createDiv({ cls: "skyline-direction-loading", text: "Loading Direction..." });
		return scroll;
	}

	if (mode === "direction") {
		renderMatrix({ container: page, data, editable: true, addKinds, callbacks });
	} else {
		renderJourney(page, logs, todayIso);
	}
	return scroll;
}
