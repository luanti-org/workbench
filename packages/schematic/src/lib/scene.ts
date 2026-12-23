import { indexOf, probabilityOf, type Schematic, type Size } from './mts';

export interface ViewOptions {
	/** Per name index: whether that name is shown */
	shown: ArrayLike<boolean>;
	/** Per name index: whether that name is see-through (doesn't hide its neighbours) */
	transparent: ArrayLike<boolean>;
	/** Lowest and highest Y layer shown, inclusive */
	yMin: number;
	yMax: number;
	/** Show nodes with a 0% chance of being placed, which Luanti never places */
	showNeverPlaced: boolean;
}

export interface View {
	/** Per position: 1 when the node is shown (whether or not it's drawn), else 0 */
	shown: Uint8Array;
	/** Per name index: x, y, z triples of the shown nodes that can be seen and must be drawn */
	drawn: Int32Array[];
	/** Nodes shown, buried ones included */
	shownCount: number;
	/** Nodes drawn */
	drawnCount: number;
}

/** Works out which nodes are shown and which of those need drawing */
export function computeView(s: Schematic, opts: ViewOptions): View {
	const { size, content, param1 } = s;
	const volume = content.length;
	const shown = new Uint8Array(volume);
	const yMin = Math.max(0, opts.yMin);
	const yMax = Math.min(size.y - 1, opts.yMax);
	let shownCount = 0;
	for (let z = 0; z < size.z; z++) {
		for (let y = yMin; y <= yMax; y++) {
			let i = indexOf(size, 0, y, z);
			for (let x = 0; x < size.x; x++, i++) {
				if (!opts.shown[content[i]]) continue;
				if (!opts.showNeverPlaced && probabilityOf(param1[i]) === 0) continue;
				shown[i] = 1;
				shownCount++;
			}
		}
	}

	// A neighbour hides a face when it's shown and opaque, or the same see-through node (so the
	// inside of a pond isn't drawn)
	const hides = (i: number, j: number) =>
		shown[j] === 1 &&
		(!opts.transparent[content[j]] || content[j] === content[i]);

	const counts = new Uint32Array(s.names.length);
	const exposed = new Uint8Array(volume);
	const sx = size.x;
	const sxy = size.x * size.y;
	let drawnCount = 0;
	for (let z = 0; z < size.z; z++) {
		for (let y = yMin; y <= yMax; y++) {
			let i = indexOf(size, 0, y, z);
			for (let x = 0; x < size.x; x++, i++) {
				if (!shown[i]) continue;
				const visible =
					x === 0 ||
					x === size.x - 1 ||
					y === yMin ||
					y === yMax ||
					z === 0 ||
					z === size.z - 1 ||
					!hides(i, i - 1) ||
					!hides(i, i + 1) ||
					!hides(i, i - sx) ||
					!hides(i, i + sx) ||
					!hides(i, i - sxy) ||
					!hides(i, i + sxy);
				if (visible) {
					exposed[i] = 1;
					counts[content[i]]++;
					drawnCount++;
				}
			}
		}
	}

	const drawn = Array.from(counts, (n) => new Int32Array(n * 3));
	const fill = new Uint32Array(s.names.length);
	for (let z = 0; z < size.z; z++) {
		for (let y = yMin; y <= yMax; y++) {
			let i = indexOf(size, 0, y, z);
			for (let x = 0; x < size.x; x++, i++) {
				if (!exposed[i]) continue;
				const id = content[i];
				const out = drawn[id];
				const at = fill[id]++ * 3;
				out[at] = x;
				out[at + 1] = y;
				out[at + 2] = z;
			}
		}
	}
	return { shown, drawn, shownCount, drawnCount };
}

/** Nodes of each name, by name index */
export function countByName(s: Schematic): Uint32Array {
	const counts = new Uint32Array(s.names.length);
	for (const id of s.content) counts[id]++;
	return counts;
}

export interface Hit {
	x: number;
	y: number;
	z: number;
}

export function raycast(
	size: Size,
	shown: Uint8Array,
	origin: [number, number, number],
	dir: [number, number, number],
): Hit | null {
	const dims = [size.x, size.y, size.z];
	// Move the start onto the box if it's outside
	let tEnter = 0;
	let tExit = Number.POSITIVE_INFINITY;
	for (let a = 0; a < 3; a++) {
		if (dir[a] === 0) {
			if (origin[a] < 0 || origin[a] > dims[a]) return null;
			continue;
		}
		let t0 = (0 - origin[a]) / dir[a];
		let t1 = (dims[a] - origin[a]) / dir[a];
		if (t0 > t1) [t0, t1] = [t1, t0];
		tEnter = Math.max(tEnter, t0);
		tExit = Math.min(tExit, t1);
	}
	if (tEnter > tExit) return null;

	const p = [0, 1, 2].map((a) => origin[a] + dir[a] * tEnter);
	const cell = p.map((v, a) =>
		Math.min(dims[a] - 1, Math.max(0, Math.floor(v))),
	);
	const step = dir.map((d) => (d > 0 ? 1 : d < 0 ? -1 : 0));
	const tDelta = dir.map((d) =>
		d === 0 ? Number.POSITIVE_INFINITY : Math.abs(1 / d),
	);
	const tMax = [0, 1, 2].map((a) => {
		if (dir[a] === 0) return Number.POSITIVE_INFINITY;
		const next = dir[a] > 0 ? cell[a] + 1 : cell[a];
		return tEnter + (next - p[a]) / dir[a];
	});

	for (;;) {
		const [x, y, z] = cell;
		if (shown[indexOf(size, x, y, z)]) return { x, y, z };
		const a =
			tMax[0] < tMax[1]
				? tMax[0] < tMax[2]
					? 0
					: 2
				: tMax[1] < tMax[2]
					? 1
					: 2;
		cell[a] += step[a];
		if (cell[a] < 0 || cell[a] >= dims[a]) return null;
		tMax[a] += tDelta[a];
	}
}
