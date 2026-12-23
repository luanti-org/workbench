// Reads Luanti's .mts schematic format. flint handles converting everything else to .mts

export interface Size {
	x: number;
	y: number;
	z: number;
}

export interface Schematic {
	version: number;
	size: Size;
	/** Node names; `content` indexes into this */
	names: string[];
	/** Node name index per position, x fastest, then y, then z (see `indexOf`) */
	content: Uint16Array;
	/**
	 * Version 4 param1: bits 0–6 the chance it's placed (0–127, 127 always, 0 never), bit 7 force
	 * placement over existing nodes. Older versions are converted to this on read.
	 */
	param1: Uint8Array;
	param2: Uint8Array;
	/** Chance each Y slice is placed, 0–127 */
	sliceProb: Uint8Array;
}

/** Probability that means "always placed" */
export const PROB_ALWAYS = 127;
/** param1 bit for force placement */
export const FORCE_PLACE = 0x80;

/** Largest volume read, so a corrupt header can't ask for gigabytes */
export const MAX_VOLUME = 64 * 1024 * 1024;

export class SchematicError extends Error {
	override name = 'SchematicError';
}

/** Index of a position into `content`, `param1` and `param2` */
export function indexOf(size: Size, x: number, y: number, z: number): number {
	return (z * size.y + y) * size.x + x;
}

/** The chance a node is placed, 0–127 */
export function probabilityOf(param1: number): number {
	return param1 & 0x7f;
}

/** Whether a node replaces what's already in the world */
export function isForcePlaced(param1: number): boolean {
	return (param1 & FORCE_PLACE) !== 0;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
	const stream = new Blob([data as Uint8Array<ArrayBuffer>])
		.stream()
		.pipeThrough(new DecompressionStream('deflate'));
	try {
		return new Uint8Array(await new Response(stream).arrayBuffer());
	} catch {
		throw new SchematicError("the node data isn't valid zlib");
	}
}

/** Parses an .mts file. Throws a SchematicError saying what's wrong with it. */
export async function parseMts(bytes: Uint8Array): Promise<Schematic> {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let pos = 0;
	const need = (n: number, what: string) => {
		if (pos + n > bytes.byteLength) {
			throw new SchematicError(`the file ends before its ${what}`);
		}
	};
	const u16 = (what: string) => {
		need(2, what);
		const v = view.getUint16(pos);
		pos += 2;
		return v;
	};

	need(4, 'header');
	const magic = String.fromCharCode(...bytes.subarray(0, 4));
	if (magic !== 'MTSM') {
		throw new SchematicError(
			"not an .mts schematic (it doesn't start with MTSM)",
		);
	}
	pos = 4;
	const version = u16('version');
	if (version < 1 || version > 4) {
		throw new SchematicError(`unsupported .mts version ${version}`);
	}
	const size = { x: u16('size'), y: u16('size'), z: u16('size') };
	const volume = size.x * size.y * size.z;
	if (volume > MAX_VOLUME) {
		throw new SchematicError(
			`${size.x}×${size.y}×${size.z} is too large to view (over ${MAX_VOLUME / 1024 / 1024}M nodes)`,
		);
	}

	const sliceProb = new Uint8Array(size.y).fill(PROB_ALWAYS);
	if (version >= 3) {
		need(size.y, 'layer probabilities');
		for (let y = 0; y < size.y; y++) sliceProb[y] = bytes[pos + y] & 0x7f;
		pos += size.y;
	}

	const nameCount = u16('node names');
	const names: string[] = [];
	const decoder = new TextDecoder();
	for (let i = 0; i < nameCount; i++) {
		const len = u16('node names');
		need(len, 'node names');
		names.push(decoder.decode(bytes.subarray(pos, pos + len)));
		pos += len;
	}

	const data = await inflate(bytes.subarray(pos));
	if (data.byteLength < volume * 4) {
		throw new SchematicError(
			`the node data is ${data.byteLength} bytes, ${size.x}×${size.y}×${size.z} needs ${volume * 4}`,
		);
	}
	const dataView = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const content = new Uint16Array(volume);
	for (let i = 0; i < volume; i++) {
		const id = dataView.getUint16(i * 2);
		if (id >= names.length) {
			throw new SchematicError(
				`node ${i} uses name #${id}, but there are only ${names.length} names`,
			);
		}
		content[i] = id;
	}
	const param1 = data.slice(volume * 2, volume * 3);
	const param2 = data.slice(volume * 3, volume * 4);

	// Older versions stored a 0–255 chance with no force bit; version 1 also used 0 for "always"
	if (version === 1) {
		for (let i = 0; i < volume; i++) if (param1[i] === 0) param1[i] = 0xff;
	}
	if (version < 4) {
		for (let i = 0; i < volume; i++) param1[i] >>= 1;
	}

	return { version, size, names, content, param1, param2, sliceProb };
}
