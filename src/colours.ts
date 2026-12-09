import { SkylineColour } from "./types";

export const SKYLINE_COLOUR_OPTIONS: { value: SkylineColour; label: string }[] = [
	{ value: "", label: "None" },
	{ value: "red", label: "Red" },
	{ value: "orange", label: "Orange" },
	{ value: "yellow", label: "Yellow" },
	{ value: "green", label: "Green" },
	{ value: "blue", label: "Blue" },
	{ value: "purple", label: "Purple" },
];

export function normaliseSkylineColour(raw: unknown): SkylineColour {
	if (typeof raw !== "string") return "";
	const cleaned = raw.trim().toLowerCase();
	return SKYLINE_COLOUR_OPTIONS.some((option) => option.value === cleaned)
		? (cleaned as SkylineColour)
		: "";
}

export function skylineColourClass(colour: SkylineColour): string {
	return colour ? `skyline-has-colour skyline-colour-${colour}` : "";
}
