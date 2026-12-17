import { App, Modal } from "obsidian";
import {
	isCustomHexColour,
	normaliseHexColour,
	SKYLINE_COLOUR_OPTIONS,
} from "./colours";
import { applyActiveSkylineTheme } from "./themes";
import { SkylineColour } from "./types";

/**
 * Renders a compact Material-style colour swatch bar with preset pills and a custom hex picker.
 */
export function renderColourPickerControl(
	parentEl: HTMLElement,
	initialValue: SkylineColour,
	onChange: (next: SkylineColour) => void
): void {
	let current: SkylineColour = initialValue;
	const wrap = parentEl.createDiv({ cls: "skyline-colour-picker" });
	const swatchBtns: Array<{ value: SkylineColour; btn: HTMLButtonElement }> = [];

	const customWrap = wrap.createEl("label", {
		cls: `skyline-colour-swatch is-custom ${isCustomHexColour(current) ? "is-selected" : ""}`,
		attr: { title: "Custom colour" },
	});
	const customInput = customWrap.createEl("input", {
		type: "color",
		value: isCustomHexColour(current) ? current : "#4f6bed",
		cls: "skyline-colour-native-input",
		attr: { "aria-label": "Custom hex colour" },
	});
	const customDot = customWrap.createSpan({ cls: "skyline-colour-custom-dot" });
	const syncCustomVisual = (): void => {
		const isHex = isCustomHexColour(current);
		customWrap.toggleClass("is-selected", isHex);
		customDot.style.backgroundColor = isHex ? current : "";
	};

	const selectValue = (next: SkylineColour): void => {
		current = next;
		for (const item of swatchBtns) {
			item.btn.toggleClass("is-selected", item.value === current);
		}
		syncCustomVisual();
		onChange(current);
	};

	for (const option of SKYLINE_COLOUR_OPTIONS) {
		const btn = createEl("button", {
			cls: `skyline-colour-swatch ${
				option.value === "" ? "is-none" : ""
			} ${current === option.value ? "is-selected" : ""}`,
			attr: {
				type: "button",
				title: option.label,
				"aria-label": option.label,
			},
		});
		if (option.swatchHex) {
			btn.style.backgroundColor = option.swatchHex;
		}
		btn.addEventListener("click", () => selectValue(option.value));
		wrap.insertBefore(btn, customWrap);
		swatchBtns.push({ value: option.value, btn });
	}

	customInput.addEventListener("input", () => {
		const hex = normaliseHexColour(customInput.value);
		if (hex) selectValue(hex);
	});

	syncCustomVisual();
}

/** Lightweight modal for picking a custom hex colour from context menus. */
export class CustomColourModal extends Modal {
	private draft: SkylineColour;

	constructor(
		app: App,
		private readonly heading: string,
		initialColour: SkylineColour,
		private readonly onPick: (colour: SkylineColour) => void
	) {
		super(app);
		this.draft = initialColour;
	}

	onOpen(): void {
		applyActiveSkylineTheme(this.modalEl);
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("skyline-modal");
		contentEl.createEl("h3", { text: this.heading });

		const row = contentEl.createDiv({ cls: "skyline-custom-colour-modal-row" });
		const colorInput = row.createEl("input", {
			type: "color",
			value: isCustomHexColour(this.draft) ? this.draft : "#4f6bed",
		});
		const hexInput = row.createEl("input", {
			type: "text",
			value: isCustomHexColour(this.draft) ? this.draft : "#4f6bed",
			placeholder: "#4f6bed",
		});

		colorInput.addEventListener("input", () => {
			hexInput.value = colorInput.value.toLowerCase();
			this.draft = normaliseHexColour(colorInput.value);
		});
		hexInput.addEventListener("input", () => {
			const parsed = normaliseHexColour(hexInput.value);
			if (parsed) {
				colorInput.value = parsed;
				this.draft = parsed;
			}
		});

		const actions = contentEl.createDiv({ cls: "skyline-modal-actions" });
		const clearBtn = actions.createEl("button", {
			text: "Clear colour",
			attr: { type: "button" },
		});
		clearBtn.addEventListener("click", () => {
			this.close();
			this.onPick("");
		});

		const applyBtn = actions.createEl("button", {
			text: "Apply",
			cls: "mod-cta",
			attr: { type: "button" },
		});
		applyBtn.addEventListener("click", () => {
			const resolved =
				normaliseHexColour(hexInput.value) || normaliseHexColour(colorInput.value);
			this.close();
			this.onPick(resolved);
		});
	}
}
