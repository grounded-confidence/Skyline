import { tagColour } from "./colours";

/** Renders a coloured pill for a note tag. */
export function renderTagBadge(parent: HTMLElement, tag: string): HTMLElement {
	const badge = parent.createSpan({
		cls: `skyline-badge skyline-tag-badge skyline-colour-${tagColour(tag)}`,
		attr: { title: `Tag: #${tag}` },
	});
	badge.createSpan({ cls: "skyline-tag-dot" });
	badge.createSpan({ text: `#${tag}`, cls: "skyline-tag-label" });
	return badge;
}
