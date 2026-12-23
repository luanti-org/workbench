/// <reference types="node" />
// Loads the example through the real flint-convert-wasm build, the way the viewer does
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
	convert,
	initSync,
} from '@workbench/convert/wasm/flint_convert_wasm.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { EXAMPLE_NAME, exampleWorldEdit } from './example';
import { parseMts } from './mts';
import { countByName } from './scene';

beforeAll(() => {
	const require = createRequire(import.meta.url);
	initSync({
		module: readFileSync(
			require.resolve('@workbench/convert/wasm/flint_convert_wasm_bg.wasm'),
		),
	});
});

describe('example', () => {
	it('converts to .mts with flint and parses', async () => {
		const result = convert(
			EXAMPLE_NAME,
			'example_cottage.mts',
			new TextEncoder().encode(exampleWorldEdit()),
		);
		const bytes = result.bytes;
		expect(result.warnings).toEqual([]);
		result.free();

		const s = await parseMts(bytes);
		expect(s.size).toEqual({ x: 15, y: 9, z: 13 });
		const counts = countByName(s);
		const count = (name: string) => counts[s.names.indexOf(name)] ?? 0;
		expect(count('default:water_source')).toBe(4);
		expect(count('default:glass')).toBeGreaterThan(0);
		expect(count('default:torch_wall')).toBe(1);
		const torch = s.content.indexOf(s.names.indexOf('default:torch_wall'));
		expect(s.param2[torch]).toBe(4);
	});
});
