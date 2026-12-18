import { describe, expect, it } from "vitest";
import {
	hexToRgbString,
	isCustomHexColour,
	normaliseHexColour,
	normaliseSkylineColour,
	skylineColourClass,
} from "../src/colours";
import {
	getContrastingTextHex,
	getContrastRatio,
	normaliseCustomThemeColours,
	normaliseThemePreset,
	resolveThemeVariables,
	SKYLINE_THEME_PALETTES,
} from "../src/themes";
import { DEFAULT_CUSTOM_THEME_COLOURS } from "../src/types";

describe("custom hex colours and presets", () => {
	it("normalises preset names, 3-digit and 6-digit hex colours, and rejects unsafe values", () => {
		expect(normaliseSkylineColour("Blue")).toBe("blue");
		expect(normaliseSkylineColour("#4F6BED")).toBe("#4f6bed");
		expect(normaliseSkylineColour("#abc")).toBe("#aabbcc");
		expect(normaliseSkylineColour("javascript:alert(1)")).toBe("");
		expect(normaliseHexColour("#12345")).toBe("");
	});

	it("identifies custom hex colours and computes RGB values and CSS classes", () => {
		expect(isCustomHexColour("#4f6bed")).toBe(true);
		expect(isCustomHexColour("blue")).toBe(false);
		expect(hexToRgbString("#4f6bed")).toBe("79, 107, 237");
		expect(skylineColourClass("#4f6bed")).toBe("skyline-has-colour skyline-colour-custom");
		expect(skylineColourClass("green")).toBe("skyline-has-colour skyline-colour-green");
	});
});

describe("Material 3 theme presets and custom overrides", () => {
	it("provides exactly 2 light and 2 dark curated theme presets", () => {
		const light = SKYLINE_THEME_PALETTES.filter((p) => p.mode === "light");
		const dark = SKYLINE_THEME_PALETTES.filter((p) => p.mode === "dark");
		expect(light).toHaveLength(2);
		expect(dark).toHaveLength(2);
		expect(normaliseThemePreset("dark-forest")).toBe("dark-forest");
		expect(normaliseThemePreset("unknown")).toBe("auto");
	});

	it("resolves preset variables and applies custom hex overrides with readable contrast", () => {
		expect(resolveThemeVariables("auto", DEFAULT_CUSTOM_THEME_COLOURS)).toEqual({});

		const slateVars = resolveThemeVariables("dark-slate", DEFAULT_CUSTOM_THEME_COLOURS);
		expect(slateVars["--background-primary"]).toBe("#14171f");
		expect(slateVars["--interactive-accent"]).toBe("#7aa7ff");
		expect(slateVars["--interactive-accent-hsl"]).toBe("220, 100%, 74%");

		const forestVars = resolveThemeVariables("dark-forest", DEFAULT_CUSTOM_THEME_COLOURS);
		expect(forestVars["--interactive-accent-hsl"]).toBe("151, 51%, 57%");

		const custom = normaliseCustomThemeColours({
			surface: "#ffffff",
			accent: "#111111",
			text: "not-a-hex",
		});
		const merged = resolveThemeVariables("light-cloud", custom);
		expect(merged["--background-primary"]).toBe("#ffffff");
		expect(merged["--interactive-accent"]).toBe("#111111");
		expect(merged["--interactive-accent-hsl"]).toBe("0, 0%, 7%");
		expect(merged["--text-on-accent"]).toBe("#ffffff");
		expect(getContrastingTextHex("#f6f7f9")).toBe("#111318");
	});

	it("ensures all curated themes meet WCAG AA readability on primary and container surfaces", () => {
		for (const palette of SKYLINE_THEME_PALETTES) {
			expect(getContrastRatio(palette.text, palette.surface)).toBeGreaterThanOrEqual(7);
			expect(getContrastRatio(palette.text, palette.surfaceContainer)).toBeGreaterThanOrEqual(7);
			expect(getContrastRatio(palette.textMuted, palette.surface)).toBeGreaterThanOrEqual(4.5);
			expect(getContrastRatio(palette.textMuted, palette.surfaceContainer)).toBeGreaterThanOrEqual(4.5);
			expect(getContrastRatio(palette.textFaint, palette.surface)).toBeGreaterThanOrEqual(4.5);
			expect(getContrastRatio(palette.textFaint, palette.surfaceContainer)).toBeGreaterThanOrEqual(4.5);
			expect(getContrastRatio(palette.accent, getContrastingTextHex(palette.accent))).toBeGreaterThanOrEqual(4.5);
		}
	});
});
