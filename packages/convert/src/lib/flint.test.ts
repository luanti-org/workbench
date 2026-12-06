/// <reference types="node" />
// Smoke tests against the real flint-convert-wasm build in vendor/ (see scripts/fetch-flint.mjs)
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import {
	convert,
	initSync,
	supported,
} from '../../vendor/flint-convert-wasm/flint_convert_wasm.js';
import { INPUT_EXTENSIONS, outputsFor } from './formats';

const encode = (s: string) => new TextEncoder().encode(s);
const decode = (b: Uint8Array) => new TextDecoder().decode(b);

function run(input: string, output: string, data: Uint8Array, scale?: number) {
	const result = convert(input, output, data, scale);
	try {
		return { bytes: result.bytes, warnings: result.warnings };
	} finally {
		result.free();
	}
}

const WE =
	'5:return {{["x"] = 0, ["y"] = 0, ["z"] = 0, ["name"] = "default:stone"}, ' +
	'{["x"] = 1, ["y"] = 0, ["z"] = 0, ["name"] = "default:dirt", ["param2"] = 3}}';

beforeAll(() => {
	const wasm = readFileSync(
		new URL(
			'../../vendor/flint-convert-wasm/flint_convert_wasm_bg.wasm',
			import.meta.url,
		),
	);
	initSync({ module: wasm });
});

describe('flint-convert-wasm', () => {
	it('offers exactly what flint supports', () => {
		const candidates = [...INPUT_EXTENSIONS, 'glb', 'gltf', 'po', 'png'];
		for (const from of candidates) {
			const ours = outputsFor(`f.${from}`)
				.map((o) => o.ext)
				.sort();
			const flint = candidates.filter((to) => supported(from, to)).sort();
			expect(ours, from).toEqual(flint);
		}
	});

	it.each(['mts', 'zip', 'lua'])('round-trips .we through .%s', (ext) => {
		const there = run('tiny.we', `tiny.${ext}`, encode(WE));
		expect(there.warnings).toEqual([]);
		const back = run(`tiny.${ext}`, 'tiny.we', there.bytes);
		expect(decode(back.bytes)).toBe(WE);
	});

	it('reads the language of a .tr from its name', () => {
		const po = decode(
			run(
				'mymod.de.tr',
				'mymod.de.po',
				encode('# textdomain: mymod\nHello=Hallo\n'),
			).bytes,
		);
		expect(po).toContain('Language: de');
		expect(po).toContain('msgstr "Hallo"');
	});

	it("throws flint's message", () => {
		expect(() => run('mymod.tr', 'mymod.po', encode(''))).toThrow(
			/<textdomain>\.<lang>\.tr/,
		);
		expect(() => run('a.we', 'a.mts', encode(WE), 2)).toThrow(
			/scale only applies/,
		);
		expect(() => run('a.mts', 'a.we', new Uint8Array([1, 2, 3]))).toThrow(
			/MTSM/,
		);
	});
});
