import { hexToRgbString, normaliseHexColour } from "./colours";
import {
	DEFAULT_CUSTOM_THEME_COLOURS,
	SkylineCustomThemeColours,
	SkylineSettings,
	SkylineThemePreset,
} from "./types";

export interface ThemePalette {
	id: Exclude<SkylineThemePreset, "auto">;
	name: string;
	mode: "light" | "dark";
	description: string;
	surface: string;
	surfaceContainer: string;
	surfaceHigh: string;
	accent: string;
	text: string;
	textMuted: string;
	textFaint: string;
	border: string;
	hover: string;
}

/**
 * Four Material Design 3 inspired tonal palettes: 2 Light + 2 Dark.
 */
export const SKYLINE_THEME_PALETTES: readonly ThemePalette[] = [
	{
		id: "light-cloud",
		name: "Cloud Light",
		mode: "light",
		description: "Cool Material 3 slate and cobalt surfaces",
		surface: "#f8f9fc",
		surfaceContainer: "#eef2f8",
		surfaceHigh: "#e3e9f3",
		accent: "#2563eb",
		text: "#181c24",
		textMuted: "#545e70",
		textFaint: "#8792a6",
		border: "#d8e0ec",
		hover: "rgba(37, 99, 235, 0.08)",
	},
	{
		id: "light-sand",
		name: "Warm Sand",
		mode: "light",
		description: "Warm Material 3 sandstone and terracotta tones",
		surface: "#fbf8f4",
		surfaceContainer: "#f2ece3",
		surfaceHigh: "#e8dfd2",
		accent: "#c25934",
		text: "#241d18",
		textMuted: "#685b50",
		textFaint: "#9a8b7d",
		border: "#e2d6c8",
		hover: "rgba(194, 89, 52, 0.08)",
	},
	{
		id: "dark-slate",
		name: "Slate Dark",
		mode: "dark",
		description: "Deep Material 3 indigo and slate elevation",
		surface: "#12151c",
		surfaceContainer: "#1a1f2b",
		surfaceHigh: "#242b3b",
		accent: "#7aa2ff",
		text: "#e6eaf2",
		textMuted: "#9ea8bd",
		textFaint: "#6e788e",
		border: "#2c3447",
		hover: "rgba(122, 162, 255, 0.12)",
	},
	{
		id: "dark-forest",
		name: "Forest Dark",
		mode: "dark",
		description: "Calm Material 3 charcoal and sage elevation",
		surface: "#101613",
		surfaceContainer: "#18221d",
		surfaceHigh: "#223029",
		accent: "#52c48c",
		text: "#e4eee8",
		textMuted: "#99b0a3",
		textFaint: "#6a8074",
		border: "#293931",
		hover: "rgba(82, 196, 140, 0.12)",
	},
];

const THEME_PRESET_IDS = new Set<string>([
	"auto",
	...SKYLINE_THEME_PALETTES.map((p) => p.id),
]);

const MANAGED_THEME_VARS = [
	"--background-primary",
	"--background-primary-alt",
	"--background-secondary",
	"--background-secondary-alt",
	"--background-modifier-border",
	"--background-modifier-border-hover",
	"--background-modifier-border-focus",
	"--background-modifier-hover",
	"--background-modifier-form-field",
	"--dropdown-background",
	"--dropdown-background-hover",
	"--interactive-normal",
	"--interactive-hover",
	"--interactive-accent",
	"--interactive-accent-hover",
	"--color-accent",
	"--color-accent-1",
	"--color-accent-2",
	"--modal-background",
	"--modal-border-color",
	"--prompt-border-color",
	"--text-normal",
	"--text-muted",
	"--text-faint",
	"--text-on-accent",
	"--icon-color",
	"--icon-color-hover",
	"--icon-color-focused",
	"--h1-color",
	"--h2-color",
	"--h3-color",
	"--h4-color",
	"--h5-color",
	"--h6-color",
	"--checkbox-border-color",
	"--skyline-surface-high",
	"--skyline-accent-rgb",
];

export function normaliseThemePreset(raw: unknown): SkylineThemePreset {
	if (typeof raw === "string" && THEME_PRESET_IDS.has(raw.trim())) {
		return raw.trim() as SkylineThemePreset;
	}
	return "auto";
}

export function normaliseCustomThemeColours(raw: unknown): SkylineCustomThemeColours {
	const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
	return {
		surface: normaliseHexColour(obj["surface"]),
		surfaceContainer: normaliseHexColour(obj["surfaceContainer"]),
		accent: normaliseHexColour(obj["accent"]),
		text: normaliseHexColour(obj["text"]),
		border: normaliseHexColour(obj["border"]),
	};
}

export function hasCustomThemeOverrides(custom: SkylineCustomThemeColours): boolean {
	return Boolean(
		custom.surface || custom.surfaceContainer || custom.accent || custom.text || custom.border
	);
}

/** Returns `#ffffff` or `#111318` based on WCAG relative luminance of `hex`. */
export function getContrastingTextHex(hex: string): string {
	const norm = normaliseHexColour(hex);
	if (!norm) return "#ffffff";
	const r = Number.parseInt(norm.slice(1, 3), 16) / 255;
	const g = Number.parseInt(norm.slice(3, 5), 16) / 255;
	const b = Number.parseInt(norm.slice(5, 7), 16) / 255;
	const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return lum > 0.56 ? "#111318" : "#ffffff";
}

/**
 * Resolves the effective CSS variable map for the chosen preset and custom hex overrides.
 * Returns an empty record when `themePreset === "auto"` and no custom overrides are set.
 */
export function resolveThemeVariables(
	preset: SkylineThemePreset,
	custom: SkylineCustomThemeColours
): Record<string, string> {
	const vars: Record<string, string> = {};
	const palette = SKYLINE_THEME_PALETTES.find((p) => p.id === preset) ?? null;

	if (palette) {
		vars["--background-primary"] = palette.surface;
		vars["--background-primary-alt"] = palette.surfaceContainer;
		vars["--background-secondary"] = palette.surfaceContainer;
		vars["--background-secondary-alt"] = palette.surfaceHigh;
		vars["--modal-background"] = palette.surface;
		vars["--modal-border-color"] = palette.border;
		vars["--prompt-border-color"] = palette.border;
		vars["--skyline-surface-high"] = palette.surfaceHigh;
		vars["--background-modifier-border"] = palette.border;
		vars["--background-modifier-border-hover"] = palette.border;
		vars["--background-modifier-border-focus"] = palette.accent;
		vars["--background-modifier-hover"] = palette.hover;
		vars["--background-modifier-form-field"] = palette.surfaceContainer;
		vars["--dropdown-background"] = palette.surfaceContainer;
		vars["--dropdown-background-hover"] = palette.surfaceHigh;
		vars["--interactive-normal"] = palette.surfaceContainer;
		vars["--interactive-hover"] = palette.surfaceHigh;
		vars["--interactive-accent"] = palette.accent;
		vars["--interactive-accent-hover"] = palette.accent;
		vars["--color-accent"] = palette.accent;
		vars["--color-accent-1"] = palette.accent;
		vars["--color-accent-2"] = palette.accent;
		vars["--text-normal"] = palette.text;
		vars["--text-muted"] = palette.textMuted;
		vars["--text-faint"] = palette.textFaint;
		vars["--text-on-accent"] = getContrastingTextHex(palette.accent);
		vars["--icon-color"] = palette.textMuted;
		vars["--icon-color-hover"] = palette.text;
		vars["--icon-color-focused"] = palette.accent;
		vars["--h1-color"] = palette.text;
		vars["--h2-color"] = palette.text;
		vars["--h3-color"] = palette.text;
		vars["--h4-color"] = palette.text;
		vars["--h5-color"] = palette.text;
		vars["--h6-color"] = palette.text;
		vars["--checkbox-border-color"] = palette.textMuted;
		const rgb = hexToRgbString(palette.accent);
		if (rgb) vars["--skyline-accent-rgb"] = rgb;
	}

	const cSurface = normaliseHexColour(custom.surface);
	const cContainer = normaliseHexColour(custom.surfaceContainer);
	const cAccent = normaliseHexColour(custom.accent);
	const cText = normaliseHexColour(custom.text);
	const cBorder = normaliseHexColour(custom.border);

	if (cSurface) {
		vars["--background-primary"] = cSurface;
		vars["--modal-background"] = cSurface;
	}
	if (cContainer) {
		vars["--background-secondary"] = cContainer;
		vars["--background-primary-alt"] = cContainer;
		vars["--background-modifier-form-field"] = cContainer;
		vars["--dropdown-background"] = cContainer;
		vars["--dropdown-background-hover"] = cContainer;
		vars["--interactive-normal"] = cContainer;
		vars["--interactive-hover"] = cContainer;
	}
	if (cBorder) {
		vars["--background-modifier-border"] = cBorder;
		vars["--background-modifier-border-hover"] = cBorder;
		vars["--modal-border-color"] = cBorder;
		vars["--prompt-border-color"] = cBorder;
	}
	if (cText) {
		vars["--text-normal"] = cText;
		vars["--icon-color-hover"] = cText;
		vars["--h1-color"] = cText;
		vars["--h2-color"] = cText;
		vars["--h3-color"] = cText;
		vars["--h4-color"] = cText;
		vars["--h5-color"] = cText;
		vars["--h6-color"] = cText;
	}
	if (cAccent) {
		vars["--interactive-accent"] = cAccent;
		vars["--interactive-accent-hover"] = cAccent;
		vars["--color-accent"] = cAccent;
		vars["--color-accent-1"] = cAccent;
		vars["--color-accent-2"] = cAccent;
		vars["--text-on-accent"] = getContrastingTextHex(cAccent);
		const rgb = hexToRgbString(cAccent);
		if (rgb) {
			vars["--skyline-accent-rgb"] = rgb;
			vars["--background-modifier-hover"] = `rgba(${rgb}, 0.1)`;
		}
	}

	return vars;
}

/** Applies the Skyline theme preset and custom colour overrides cleanly to a container element. */
export function applySkylineTheme(
	el: HTMLElement,
	settings: Pick<SkylineSettings, "themePreset" | "customThemeColours">
): void {
	for (const key of MANAGED_THEME_VARS) {
		el.style.removeProperty(key);
	}
	const preset = normaliseThemePreset(settings.themePreset);
	const custom = normaliseCustomThemeColours(
		settings.customThemeColours ?? DEFAULT_CUSTOM_THEME_COLOURS
	);

	el.setAttribute("data-skyline-theme", preset);
	const palette = SKYLINE_THEME_PALETTES.find((p) => p.id === preset) ?? null;
	const customSurface = normaliseHexColour(custom.surface);
	const effectiveMode = customSurface
		? getContrastingTextHex(customSurface) === "#111318"
			? "light"
			: "dark"
		: palette?.mode ?? null;
	if (effectiveMode) {
		el.setAttribute("data-skyline-mode", effectiveMode);
	} else {
		el.removeAttribute("data-skyline-mode");
	}
	const vars = resolveThemeVariables(preset, custom);
	for (const [key, val] of Object.entries(vars)) {
		el.style.setProperty(key, val);
	}
}

let activeThemeSettings: Pick<SkylineSettings, "themePreset" | "customThemeColours"> = {
	themePreset: "auto",
	customThemeColours: { ...DEFAULT_CUSTOM_THEME_COLOURS },
};

/** Stores the active Skyline theme so detached modals, prompts, and menus inherit it. */
export function setActiveSkylineTheme(
	settings: Pick<SkylineSettings, "themePreset" | "customThemeColours">
): void {
	activeThemeSettings = {
		themePreset: normaliseThemePreset(settings.themePreset),
		customThemeColours: normaliseCustomThemeColours(settings.customThemeColours),
	};
}

/** Applies the active Skyline theme and optional modal class to any detached Obsidian overlay. */
export function applyActiveSkylineTheme(el: HTMLElement, isModal = true): void {
	if (isModal) {
		el.addClass("skyline-themed-modal");
	}
	applySkylineTheme(el, activeThemeSettings);
}
