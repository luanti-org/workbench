import { describe, expect, it } from 'vitest';
import {
	ACCEPT,
	baseName,
	extensionOf,
	isSchematic,
	mimeType,
	outputName,
	outputsFor,
	parseScale,
	stemOf,
	takesScale,
} from './formats';

const exts = (name: string) => outputsFor(name).map((o) => o.ext);

describe('names', () => {
	it('takes the last part of either kind of path', () => {
		expect(baseName('a/b/c.we')).toBe('c.we');
		expect(baseName('C:\\mods\\m\\model.b3d')).toBe('model.b3d');
		expect(baseName('plain.obj')).toBe('plain.obj');
	});

	it('reads the last extension, lower-cased', () => {
		expect(extensionOf('Model.B3D')).toBe('b3d');
		expect(extensionOf('mymod.de.tr')).toBe('tr');
		expect(extensionOf('dir.x/noext')).toBe('');
		expect(extensionOf('.hidden')).toBe('');
	});

	it('strips only the last extension', () => {
		expect(stemOf('mymod.de.tr')).toBe('mymod.de');
		expect(stemOf('path/to/house.mts')).toBe('house');
		expect(stemOf('noext')).toBe('noext');
	});

	it('keeps the stem for output names', () => {
		expect(outputName('mymod.de.tr', 'po')).toBe('mymod.de.po');
		expect(outputName('house.we', 'mts')).toBe('house.mts');
		expect(outputName('dir/char.b3d', 'glb')).toBe('char.glb');
	});
});

describe('outputsFor', () => {
	it('offers glTF for models, binary first', () => {
		expect(exts('a.b3d')).toEqual(['glb', 'gltf']);
		expect(exts('a.X')).toEqual(['glb', 'gltf']);
	});

	it('tells .lua apart by the input', () => {
		expect(exts('a.obj')).toEqual(['lua']);
		expect(exts('a.lua')).toEqual(['mts', 'we', 'zip', 'lua']);
	});

	it('puts the same schematic format last', () => {
		expect(exts('a.mts')).toEqual(['we', 'lua', 'zip', 'mts']);
		expect(exts('a.zip').at(-1)).toBe('zip');
	});

	it('offers .po for translations', () => {
		expect(exts('mymod.de.tr')).toEqual(['po']);
	});

	it('offers nothing for files flint cannot read', () => {
		expect(exts('a.png')).toEqual([]);
		expect(exts('a.glb')).toEqual([]);
		expect(exts('noext')).toEqual([]);
	});

	it('accepts every input extension', () => {
		expect(ACCEPT.split(',').sort()).toEqual(
			['.b3d', '.x', '.obj', '.tr', '.mts', '.we', '.lua', '.zip'].sort(),
		);
	});
});

describe('isSchematic', () => {
	it('knows the four schematic formats, in any case', () => {
		for (const name of ['a.mts', 'a.WE', 'dir/a.lua', 'a.zip']) {
			expect(isSchematic(name), name).toBe(true);
		}
		for (const name of ['a.obj', 'a.b3d', 'a.tr', 'mts']) {
			expect(isSchematic(name), name).toBe(false);
		}
	});
});

describe('scale', () => {
	it('only applies to .obj', () => {
		expect(takesScale('a.obj')).toBe(true);
		expect(takesScale('a.OBJ')).toBe(true);
		expect(takesScale('a.b3d')).toBe(false);
	});

	it('treats blank as the default', () => {
		expect(parseScale('')).toEqual({ ok: true, scale: undefined });
		expect(parseScale('  ')).toEqual({ ok: true, scale: undefined });
	});

	it('parses positive numbers', () => {
		expect(parseScale('2')).toEqual({ ok: true, scale: 2 });
		expect(parseScale(' 0.0625 ')).toEqual({ ok: true, scale: 0.0625 });
		expect(parseScale('1e-1')).toEqual({ ok: true, scale: 0.1 });
	});

	it('rejects zero, negatives and junk', () => {
		for (const bad of ['0', '-1', 'abc', '1,5', 'Infinity', 'NaN']) {
			expect(parseScale(bad).ok, bad).toBe(false);
		}
	});
});

describe('mimeType', () => {
	it('names glTF and falls back to octet-stream', () => {
		expect(mimeType('a.glb')).toBe('model/gltf-binary');
		expect(mimeType('a.gltf')).toBe('model/gltf+json');
		expect(mimeType('a.mts')).toBe('application/octet-stream');
		expect(mimeType('a.po')).toBe('text/plain');
	});
});
