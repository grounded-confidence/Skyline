import { NamedSkylineColour, SkylineColour } from "./types";

const HEX_6_PATTERN = /^#([0-9a-f]{6})$/i;
const HEX_3_PATTERN = /^#([0-9a-f]{3})$/i;

export interface SkylineColourOption {
	value: "" | NamedSkylineColour;
	label: string;
	swatchHex: string;
}

export const SKYLINE_COLOUR_OPTIONS: SkylineColourOption[] = [
	{ value: "", label: "None", swatchHex: "" },
	{ value: "red", label: "Red", swatchHex: "#d94848" },
	{ value: "orange", label: "Orange", swatchHex: "#e07a2f" },
	{ value: "yellow", label: "Yellow", swatchHex: "#d4a72c" },
	{ value: "green", label: "Green", swatchHex: "#3a9d66" },
	{ value: "blue", label: "Blue", swatchHex: "#3b7be5" },
	{ value: "purple", label: "Purple", swatchHex: "#8a5cf6" },
];

const TAG_COLOUR_PALETTE: readonly NamedSkylineColour[] = [
	"blue",
	"green",
	"purple",
	"orange",
	"red",
	"yellow",
];

/** Stable colour for a tag name, so each tag keeps its own colour across notes. */
export function tagColour(tag: string): NamedSkylineColour {
	const cleaned = tag.trim().replace(/^#+/, "").toLowerCase();
	let hash = 2166136261;
	for (let i = 0; i < cleaned.length; i++) {
		hash ^= cleaned.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return TAG_COLOUR_PALETTE[(hash >>> 0) % TAG_COLOUR_PALETTE.length]!;
}

const NAMED_SET = new Set<string>(
	SKYLINE_COLOUR_OPTIONS.map((option) => option.value).filter((v) => v !== "")
);

/** Normalises `#rgb` or `#rrggbb` to lowercase `#rrggbb`, returning `""` when invalid. */
export function normaliseHexColour(raw: unknown): `#${string}` | "" {
	if (typeof raw !== "string") return "";
	const cleaned = raw.trim().toLowerCase();
	if (HEX_6_PATTERN.test(cleaned)) {
		return cleaned as `#${string}`;
	}
	const shortMatch = HEX_3_PATTERN.exec(cleaned);
	if (shortMatch) {
		const [r, g, b] = shortMatch[1]!.split("");
		return `#${r}${r}${g}${g}${b}${b}`;
	}
	return "";
}

export function isCustomHexColour(colour: SkylineColour): colour is `#${string}` {
	return HEX_6_PATTERN.test(colour);
}

/** Parses a named Skyline colour or a custom `#rrggbb` / `#rgb` hex string. */
export function normaliseSkylineColour(raw: unknown): SkylineColour {
	if (typeof raw !== "string") return "";
	const cleaned = raw.trim().toLowerCase();
	if (!cleaned) return "";
	if (NAMED_SET.has(cleaned)) return cleaned as NamedSkylineColour;
	return normaliseHexColour(cleaned);
}

export function hexToRgbString(hex: string): string | null {
	const normalised = normaliseHexColour(hex);
	if (!normalised) return null;
	const r = Number.parseInt(normalised.slice(1, 3), 16);
	const g = Number.parseInt(normalised.slice(3, 5), 16);
	const b = Number.parseInt(normalised.slice(5, 7), 16);
	return `${r}, ${g}, ${b}`;
}

export function skylineColourClass(colour: SkylineColour): string {
	if (!colour) return "";
	if (isCustomHexColour(colour)) return "skyline-has-colour skyline-colour-custom";
	return `skyline-has-colour skyline-colour-${colour}`;
}

/** Applies custom CSS variables when `colour` is a custom `#rrggbb` hex value. */
export function applySkylineColourStyle(el: HTMLElement, colour: SkylineColour): void {
	if (!isCustomHexColour(colour)) return;
	const rgb = hexToRgbString(colour);
	if (!rgb) return;
	el.style.setProperty("--skyline-colour-hex", colour);
	el.style.setProperty("--skyline-colour-rgb", rgb);
}
