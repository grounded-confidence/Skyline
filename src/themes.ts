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
		description: "Soft low-glare slate and cobalt surfaces",
		surface: "#f6f7f9",
		surfaceContainer: "#edf0f5",
		surfaceHigh: "#e2e7f0",
		accent: "#1d5bbf",
		text: "#181d26",
		textMuted: "#454f60",
		textFaint: "#5a6578",
		border: "#cdd6e3",
		hover: "rgba(29, 91, 191, 0.08)",
	},
	{
		id: "light-sand",
		name: "Warm Sand",
		mode: "light",
		description: "Night-light friendly sandstone and terracotta tones",
		surface: "#faf6f0",
		surfaceContainer: "#f0e9de",
		surfaceHigh: "#e5dccd",
		accent: "#b54b27",
		text: "#1f1813",
		textMuted: "#564a40",
		textFaint: "#695b4f",
		border: "#d8cbb9",
		hover: "rgba(181, 75, 39, 0.08)",
	},
	{
		id: "dark-slate",
		name: "Slate Dark",
		mode: "dark",
		description: "Low-glare charcoal-slate and soft indigo elevation",
		surface: "#14171f",
		surfaceContainer: "#1c212c",
		surfaceHigh: "#252c3b",
		accent: "#7aa7ff",
		text: "#eceff5",
		textMuted: "#aeb8cc",
		textFaint: "#8b97ad",
		border: "#323b4f",
		hover: "rgba(122, 167, 255, 0.12)",
	},
	{
		id: "dark-forest",
		name: "Forest Dark",
		mode: "dark",
		description: "Night-light friendly deep charcoal and sage elevation",
		surface: "#121714",
		surfaceContainer: "#1a221d",
		surfaceHigh: "#243029",
		accent: "#59c993",
		text: "#e9f1ec",
		textMuted: "#abc0b4",
		textFaint: "#89a194",
		border: "#304037",
		hover: "rgba(89, 201, 147, 0.12)",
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
	"--interactive-accent-hsl",
	"--accent-h",
	"--accent-s",
	"--accent-l",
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
	"--checkbox-color",
	"--checkbox-color-hover",
	"--checkbox-border-color",
	"--checkbox-border-color-hover",
	"--checkbox-marker-color",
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

function relativeLuminance(hex: string): number {
	const norm = normaliseHexColour(hex);
	if (!norm) return 0;
	const linear = (channel: number): number =>
		channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
	const r = linear(Number.parseInt(norm.slice(1, 3), 16) / 255);
	const g = linear(Number.parseInt(norm.slice(3, 5), 16) / 255);
	const b = linear(Number.parseInt(norm.slice(5, 7), 16) / 255);
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Computes WCAG 2.1 contrast ratio between two hex colours (1..21). */
export function getContrastRatio(hexA: string, hexB: string): number {
	const l1 = relativeLuminance(hexA);
	const l2 = relativeLuminance(hexB);
	const lighter = Math.max(l1, l2);
	const darker = Math.min(l1, l2);
	return (lighter + 0.05) / (darker + 0.05);
}

/** Converts a hex colour into HSL components for Obsidian's `--interactive-accent-hsl`. */
export function hexToHslParts(hex: string): { h: number; s: number; l: number; hsl: string } | null {
	const norm = normaliseHexColour(hex);
	if (!norm) return null;
	const r = Number.parseInt(norm.slice(1, 3), 16) / 255;
	const g = Number.parseInt(norm.slice(3, 5), 16) / 255;
	const b = Number.parseInt(norm.slice(5, 7), 16) / 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const delta = max - min;
	const l = (max + min) / 2;
	let h = 0;
	let s = 0;
	if (delta !== 0) {
		s = delta / (1 - Math.abs(2 * l - 1));
		if (max === r) h = ((g - b) / delta) % 6;
		else if (max === g) h = (b - r) / delta + 2;
		else h = (r - g) / delta + 4;
		h *= 60;
		if (h < 0) h += 360;
	}
	const hRound = Math.round(h);
	const sRound = Math.round(s * 100);
	const lRound = Math.round(l * 100);
	return { h: hRound, s: sRound, l: lRound, hsl: `${hRound}, ${sRound}%, ${lRound}%` };
}

/** Returns `#ffffff` or `#111318` based on WCAG 2.1 relative luminance of `hex`. */
export function getContrastingTextHex(hex: string): string {
	const norm = normaliseHexColour(hex);
	if (!norm) return "#ffffff";
	const whiteRatio = getContrastRatio(norm, "#ffffff");
	const darkRatio = getContrastRatio(norm, "#111318");
	return darkRatio >= whiteRatio ? "#111318" : "#ffffff";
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
		vars["--checkbox-color"] = palette.accent;
		vars["--checkbox-color-hover"] = palette.accent;
		vars["--checkbox-border-color"] = palette.textMuted;
		vars["--checkbox-border-color-hover"] = palette.accent;
		vars["--checkbox-marker-color"] = getContrastingTextHex(palette.accent);
		const rgb = hexToRgbString(palette.accent);
		if (rgb) vars["--skyline-accent-rgb"] = rgb;
		const hsl = hexToHslParts(palette.accent);
		if (hsl) {
			vars["--interactive-accent-hsl"] = hsl.hsl;
			vars["--accent-h"] = String(hsl.h);
			vars["--accent-s"] = `${hsl.s}%`;
			vars["--accent-l"] = `${hsl.l}%`;
		}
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
		vars["--checkbox-color"] = cAccent;
		vars["--checkbox-color-hover"] = cAccent;
		vars["--checkbox-border-color-hover"] = cAccent;
		vars["--checkbox-marker-color"] = getContrastingTextHex(cAccent);
		const rgb = hexToRgbString(cAccent);
		if (rgb) {
			vars["--skyline-accent-rgb"] = rgb;
			vars["--background-modifier-hover"] = `rgba(${rgb}, 0.1)`;
		}
		const hsl = hexToHslParts(cAccent);
		if (hsl) {
			vars["--interactive-accent-hsl"] = hsl.hsl;
			vars["--accent-h"] = String(hsl.h);
			vars["--accent-s"] = `${hsl.s}%`;
			vars["--accent-l"] = `${hsl.l}%`;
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
