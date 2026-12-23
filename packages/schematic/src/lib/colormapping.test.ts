/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	buildColorMap,
	COLORMAPPING_FILES,
	parseColorMapping,
} from './colormapping';

describe('parseColorMapping', () => {
	it('reads names, colors and optional alpha, skipping comments', () => {
		const map = parseColorMapping(
			'# Luanti Game\n\ndefault:stone 112 112 112\n  default:water_source 29 130 223 128  \n',
		);
		expect([...map]).toEqual([
			['default:stone', { hex: '#707070', alpha: 255 }],
			['default:water_source', { hex: '#1d82df', alpha: 128 }],
		]);
	});

	it('skips lines it cannot read rather than failing', () => {
		const map = parseColorMapping(
			'a:short 1 2\na:junk x 2 3\na:big 256 0 0\na:neg -1 0 0\na:ok 1 2 3',
		);
		expect([...map.keys()]).toEqual(['a:ok']);
	});

	it('lets later files override earlier ones', () => {
		const map = buildColorMap(['a:x 0 0 0\na:y 0 0 0', 'a:x 255 255 255']);
		expect(map.get('a:x')?.hex).toBe('#ffffff');
		expect(map.get('a:y')?.hex).toBe('#000000');
	});
});

const root = new URL('../../colormapping/', import.meta.url);
const present = existsSync(new URL('colormapping.go', root));

describe.skipIf(!present && !process.env.CI)('colormapping submodule', () => {
	const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

	it('is checked out', () => {
		expect(
			present,
			'run `git submodule update --init` to fetch packages/schematic/colormapping',
		).toBe(true);
	});

	it('loads the files upstream loads, in its order', () => {
		const body = read('colormapping.go').match(
			/func \(m \*ColorMapping\) LoadDefaults\(\)[\s\S]*?list := \[\]string\{([\s\S]*?)\}/,
		);
		expect(
			body,
			'LoadDefaults list not found in colormapping.go',
		).not.toBeNull();
		const upstream = [...(body?.[1] ?? '').matchAll(/"([^"]+)"/g)].map(
			(m) => m[1],
		);
		expect(COLORMAPPING_FILES).toEqual(upstream);
		const onDisk = readdirSync(new URL('colors/', root));
		for (const file of COLORMAPPING_FILES) expect(onDisk).toContain(file);
	});

	it('reads every color line in every file', () => {
		for (const file of COLORMAPPING_FILES) {
			const text = read(`colors/${file}`);
			const lines = text
				.split('\n')
				.map((l) => l.trim())
				.filter((l) => l && !l.startsWith('#'));
			const names = new Set(lines.map((l) => l.split(/\s+/)[0]));
			expect(parseColorMapping(text).size, file).toBe(names.size);
		}
	});
});
