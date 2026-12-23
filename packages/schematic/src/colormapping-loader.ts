// Fetches the colormapping data in the browser. Vite emits each colors/*.txt as its own static
// asset (2.8 MB raw, ~270 KB gzipped), so it loads alongside the page instead of inside its script.
//
// Without the submodule checked out (a clone without --recursive) the glob finds nothing and the
// viewer keeps guessing colors from names.

import {
	buildColorMap,
	COLORMAPPING_FILES,
	type ColorMap,
} from './lib/colormapping';

const urls = import.meta.glob('../colormapping/colors/*.txt', {
	query: '?url',
	import: 'default',
	eager: true,
}) as Record<string, string>;

const urlFor = (file: string) => urls[`../colormapping/colors/${file}`];

let loading: Promise<ColorMap> | null = null;

/** The merged color map, fetched once. Resolves to an empty map if the data can't be loaded. */
export function loadColorMap(): Promise<ColorMap> {
	loading ??= (async () => {
		const files = COLORMAPPING_FILES.filter(urlFor);
		if (files.length === 0) return new Map();
		try {
			const texts = await Promise.all(
				files.map(async (file) => {
					const res = await fetch(urlFor(file));
					if (!res.ok) throw new Error(`${file}: ${res.status}`);
					return res.text();
				}),
			);
			return buildColorMap(texts);
		} catch (err) {
			console.warn(
				'schematic viewer: no colormapping colors, guessing instead',
				err,
			);
			return new Map();
		}
	})();
	return loading;
}
