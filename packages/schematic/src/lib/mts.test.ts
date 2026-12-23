/// <reference types="node" />
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
	indexOf,
	isForcePlaced,
	parseMts,
	probabilityOf,
	SchematicError,
} from './mts';

interface Build {
	version?: number;
	size: [number, number, number];
	names: string[];
	content: number[];
	param1?: number[];
	param2?: number[];
	sliceProb?: number[];
	data?: Buffer;
}

/** Writes an .mts file the way Luanti does */
function mts({
	version = 4,
	size,
	names,
	content,
	param1,
	param2,
	sliceProb,
	data,
}: Build): Uint8Array {
	const n = size[0] * size[1] * size[2];
	const head: number[] = [...Buffer.from('MTSM')];
	const u16 = (v: number) => head.push(v >> 8, v & 0xff);
	u16(version);
	for (const s of size) u16(s);
	if (version >= 3) head.push(...(sliceProb ?? Array(size[1]).fill(127)));
	u16(names.length);
	for (const name of names) {
		u16(name.length);
		head.push(...Buffer.from(name));
	}
	const body = Buffer.alloc(n * 4);
	content.forEach((id, i) => {
		body.writeUInt16BE(id, i * 2);
	});
	body.set(param1 ?? Array(n).fill(127), n * 2);
	body.set(param2 ?? Array(n).fill(0), n * 3);
	return new Uint8Array([...head, ...(data ?? deflateSync(body))]);
}

describe('parseMts', () => {
	it('reads the header, names and node data', async () => {
		const s = await parseMts(
			mts({
				size: [2, 1, 2],
				names: ['air', 'default:stone'],
				content: [1, 0, 0, 1],
				param1: [127, 0, 0, 0x80 | 64],
				param2: [0, 0, 0, 3],
				sliceProb: [100],
			}),
		);
		expect(s.version).toBe(4);
		expect(s.size).toEqual({ x: 2, y: 1, z: 2 });
		expect(s.names).toEqual(['air', 'default:stone']);
		expect([...s.content]).toEqual([1, 0, 0, 1]);
		expect([...s.sliceProb]).toEqual([100]);
		const last = indexOf(s.size, 1, 0, 1);
		expect(probabilityOf(s.param1[last])).toBe(64);
		expect(isForcePlaced(s.param1[last])).toBe(true);
		expect(s.param2[last]).toBe(3);
	});

	it('lays nodes out x first, then y, then z', () => {
		const size = { x: 3, y: 4, z: 5 };
		expect(indexOf(size, 1, 0, 0)).toBe(1);
		expect(indexOf(size, 0, 1, 0)).toBe(3);
		expect(indexOf(size, 0, 0, 1)).toBe(12);
	});

	it('halves the 0–255 chance of versions before 4', async () => {
		const s = await parseMts(
			mts({
				version: 3,
				size: [2, 1, 1],
				names: ['a'],
				content: [0, 0],
				param1: [255, 128],
			}),
		);
		expect([...s.param1]).toEqual([127, 64]);
		expect(isForcePlaced(s.param1[0])).toBe(false);
	});

	it('reads versions without layer chances, and version 1’s 0 as always', async () => {
		const s = await parseMts(
			mts({
				version: 1,
				size: [1, 2, 1],
				names: ['a'],
				content: [0, 0],
				param1: [0, 254],
			}),
		);
		expect([...s.sliceProb]).toEqual([127, 127]);
		expect([...s.param1]).toEqual([127, 127]);
	});

	it.each([
		['not an .mts', new Uint8Array([1, 2, 3, 4, 5]), /MTSM/],
		['too short', new Uint8Array([0x4d, 0x54]), /ends before its header/],
		[
			'a version from the future',
			mts({ version: 9, size: [1, 1, 1], names: ['a'], content: [0] }),
			/version 9/,
		],
		[
			'cut-off names',
			mts({ size: [1, 1, 1], names: ['default:stone'], content: [0] }).slice(
				0,
				20,
			),
			/node names/,
		],
		[
			'broken zlib',
			mts({
				size: [1, 1, 1],
				names: ['a'],
				content: [0],
				data: Buffer.from([1, 2, 3, 4]),
			}),
			/zlib/,
		],
		[
			'too little node data',
			mts({
				size: [2, 2, 2],
				names: ['a'],
				content: [0],
				data: deflateSync(Buffer.alloc(4)),
			}),
			/needs 32/,
		],
		[
			'a name index out of range',
			mts({ size: [1, 1, 1], names: ['a'], content: [5] }),
			/only 1 names/,
		],
	])('rejects %s', async (_, bytes, message) => {
		const err = await parseMts(bytes).catch((e) => e);
		expect(err).toBeInstanceOf(SchematicError);
		expect(err.message).toMatch(message);
	});
});
