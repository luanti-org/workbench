// Node colors from luanti-golang/colormapping (the colormapping/ git submodule, kept current by
// Dependabot). Its colors/*.txt files have one node per line: `name r g b [a]`, with # comments.

export interface MappedColor {
	/** #rrggbb */
	hex: string;
	/** 0–255 */
	alpha: number;
}

export type ColorMap = Map<string, MappedColor>;

/**
 * The files upstream loads, in the order its LoadDefaults loads them: a later file overrides an
 * earlier one for the same name. A test checks this against colormapping.go, so a Dependabot
 * update that changes the list fails CI instead of silently changing colors.
 */
export const COLORMAPPING_FILES = [
	'advtrains.txt',
	'custom.txt',
	'everness.txt',
	'mc2.txt',
	'miles.txt',
	'naturalbiomes.txt',
	'mtg.txt',
	'nodecore.txt',
	'scifi_nodes.txt',
	'vanessa.txt',
];

const hex2 = (n: number) => n.toString(16).padStart(2, '0');

/**
 * Adds a file's colors to `into` (overriding names already there) and returns it. Skips lines it
 * can't read, as a viewer should rather lose one color than all of them.
 */
export function parseColorMapping(
	text: string,
	into: ColorMap = new Map(),
): ColorMap {
	for (const raw of text.split('\n')) {
		const line = raw.trim();
		if (!line || line.startsWith('#')) continue;
		const [name, ...rest] = line.split(/\s+/);
		if (rest.length < 3) continue;
		const [r, g, b, a = 255] = rest.map(Number);
		const channels = [r, g, b, a];
		if (!channels.every((c) => Number.isInteger(c) && c >= 0 && c <= 255)) {
			continue;
		}
		into.set(name, { hex: `#${hex2(r)}${hex2(g)}${hex2(b)}`, alpha: a });
	}
	return into;
}

/** Merges files given in load order, later ones winning */
export function buildColorMap(texts: string[]): ColorMap {
	const map: ColorMap = new Map();
	for (const text of texts) parseColorMapping(text, map);
	return map;
}
