// Preview colors for node names. The viewer has no textures, so it takes a node's color from the
// colormapping data when it lists the name, and otherwise guesses from words in the name ("stone",
// "leaves", "red"…), falling back to a stable color from a hash of the name.

import type { ColorMap } from './colormapping';

/** Names that never show unless asked: air clears space, ignore leaves the world as it is */
export const HIDDEN_BY_DEFAULT = new Set(['air', 'ignore']);

const COLOR_WORDS: [RegExp, string][] = [
	[/dark_?gre[ey]/, '#4a4a4a'],
	[/dark_?green/, '#2b6a2b'],
	[/light_?blue/, '#74c0fc'],
	[/light_?gr[ae]y|silver/, '#b5b5b5'],
	[/magenta/, '#cc4ec4'],
	[/violet|purple/, '#7e4fc4'],
	[/pink/, '#f59ac0'],
	[/cyan/, '#22a6b3'],
	[/orange/, '#f08c2e'],
	[/yellow/, '#f4d03f'],
	[/brown/, '#7b5236'],
	[/black/, '#222222'],
	[/white/, '#f0f0f0'],
	[/gr[ae]y/, '#808080'],
	[/red/, '#c0392b'],
	[/blue/, '#2f5fc4'],
	[/green|lime/, '#4caf50'],
];

// First match wins, so specific words come before the general ones they contain
const MATERIAL_WORDS: [RegExp, string][] = [
	[/lava/, '#e8590c'],
	[/water/, '#3b7dd8'],
	[/glass/, '#bfe3ee'],
	[/ice/, '#a5d8ff'],
	[/snow/, '#f1f3f5'],
	[/torch|lamp|lantern|glow|light/, '#ffd43b'],
	[/leaves|leaf|needles/, '#3f8f3a'],
	[/apple/, '#d8312b'],
	[/cactus/, '#2f9e44'],
	[/papyrus|reed|sugar_?cane/, '#8ce99a'],
	[/flower|rose|tulip|dandelion|geranium|viola/, '#d6336c'],
	[/dirt_with_grass|grass_block|grass/, '#5c9e31'],
	[/dirt|soil|mud/, '#7a5230'],
	[/sandstone/, '#d8c58a'],
	[/sand/, '#e3d59a'],
	[/gravel/, '#8d8680'],
	[/clay/, '#9aa5b1'],
	[/obsidian/, '#2b1f3a'],
	[/brick/, '#9c4a3c'],
	[/cobble|mossy/, '#6d6d6d'],
	[/stone|rock|granite|basalt|marble|slate/, '#8a8a8a'],
	[/tree|log|trunk/, '#6b4a2b'],
	[/fence|door|ladder|chest|bookshelf|table|chair|sign/, '#8b6239'],
	[/wood|plank/, '#b58b54'],
	[/coal/, '#2d2d2d'],
	[/iron|steel/, '#c9ccd1'],
	[/gold/, '#f2c94c'],
	[/copper/, '#c87533'],
	[/bronze|tin/, '#b08d57'],
	[/diamond/, '#5ce1e6'],
	[/mese/, '#e6e600'],
	[/wool|carpet/, '#e9e9e9'],
];

/** Words for nodes that are see-through: they don't hide what's behind them */
const TRANSPARENT = /water|lava|glass|ice|air|ignore|barrier/;

function itemPart(name: string): string {
	const colon = name.indexOf(':');
	return (colon >= 0 ? name.slice(colon + 1) : name).toLowerCase();
}

/** FNV-1a, for colors that stay the same between visits */
function hash(text: string): number {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return h >>> 0;
}

function hslToHex(h: number, s: number, l: number): string {
	const a = s * Math.min(l, 1 - l);
	const f = (n: number) => {
		const k = (n + h / 30) % 12;
		const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(c * 255)
			.toString(16)
			.padStart(2, '0');
	};
	return `#${f(0)}${f(8)}${f(4)}`;
}

/** Where a node's preview color came from */
export type ColorSource = 'mapped' | 'guessed';

/** A preview color for a node name, as #rrggbb, from `map` when it lists the name */
export function colorFor(name: string, map?: ColorMap): string {
	if (name === 'air') return '#e0f0ff';
	if (name === 'ignore') return '#ff00ff';
	const mapped = map?.get(name);
	if (mapped) return mapped.hex;
	return guessColor(name);
}

/** Whether `colorFor` takes the name's color from `map` */
export function colorSource(name: string, map?: ColorMap): ColorSource {
	return name !== 'air' && name !== 'ignore' && map?.has(name)
		? 'mapped'
		: 'guessed';
}

/** A color guessed from the words in a node name */
export function guessColor(name: string): string {
	const item = itemPart(name);
	// Wool, dye and concrete name their color, sometimes only in the mod name (mcl_wool:red);
	// most others name their material
	const dyed = /wool|carpet|dye|concrete|terracotta|stained|hardened_clay/.test(
		name.toLowerCase(),
	);
	const tables = dyed
		? [COLOR_WORDS, MATERIAL_WORDS]
		: [MATERIAL_WORDS, COLOR_WORDS];
	for (const table of tables) {
		for (const [re, color] of table) if (re.test(item)) return color;
	}
	const h = hash(name);
	return hslToHex(
		h % 360,
		0.45 + ((h >>> 9) % 20) / 100,
		0.45 + ((h >>> 17) % 15) / 100,
	);
}

/**
 * Whether the viewer draws a node see-through, so it doesn't hide nodes behind it: when `map`
 * gives it some transparency, or its name sounds see-through
 */
export function isTransparent(name: string, map?: ColorMap): boolean {
	const alpha = map?.get(name)?.alpha ?? 255;
	return alpha < 255 || TRANSPARENT.test(itemPart(name));
}
