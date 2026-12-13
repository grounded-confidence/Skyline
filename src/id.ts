export type EntityIdPrefix = "proj" | "idea" | "task" | "tb";

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
const ID_LENGTH = 8;

/**
 * Generates a short prefixed identifier such as `idea_a1b2c3d4`.
 * Uses the Web Crypto API when available (desktop and mobile) with a Math.random fallback.
 */
export function generateEntityId(prefix: EntityIdPrefix): string {
	const bytes = new Uint8Array(ID_LENGTH);
	const cryptoRef = typeof crypto !== "undefined" ? crypto : undefined;
	if (cryptoRef && typeof cryptoRef.getRandomValues === "function") {
		cryptoRef.getRandomValues(bytes);
	} else {
		for (let i = 0; i < ID_LENGTH; i++) {
			bytes[i] = Math.floor(Math.random() * 256);
		}
	}
	let suffix = "";
	for (const byte of bytes) {
		suffix += ALPHABET[byte % ALPHABET.length];
	}
	return `${prefix}_${suffix}`;
}
