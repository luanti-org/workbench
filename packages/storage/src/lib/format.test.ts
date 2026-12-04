import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { clampedNumber, hexColor, optionalName, truncatedInt } from './fields';
import { decodeVersioned } from './format';

describe('decodeVersioned', () => {
	const format = {
		version: 3,
		schema: z.object({ name: z.string(), size: z.number() }),
		migrations: {
			1: (data: unknown) => ({ name: (data as { title: string }).title }),
			2: (data: unknown) => ({ ...(data as object), size: 1 }),
		},
	};

	it('applies migrations step by step up to the current version', () => {
		expect(decodeVersioned(format, { title: 'a' }, 1)).toEqual({
			name: 'a',
			size: 1,
		});
		expect(decodeVersioned(format, { name: 'b' }, 2)).toEqual({
			name: 'b',
			size: 1,
		});
		expect(decodeVersioned(format, { name: 'c', size: 4 }, 3)).toEqual({
			name: 'c',
			size: 4,
		});
	});

	it('rejects future, invalid or unmigratable versions', () => {
		expect(decodeVersioned(format, { name: 'c', size: 4 }, 4)).toBeNull();
		expect(decodeVersioned(format, { name: 'c', size: 4 }, 0)).toBeNull();
		expect(decodeVersioned(format, { name: 'c', size: 4 }, 1.5)).toBeNull();
		expect(
			decodeVersioned({ version: 2, schema: z.string() }, 'x', 1),
		).toBeNull();
	});

	it('returns null when a migration throws or the schema fails', () => {
		expect(decodeVersioned(format, null, 1)).toBeNull();
		expect(decodeVersioned(format, { name: 5, size: 1 }, 3)).toBeNull();
	});
});

describe('field schemas', () => {
	it('validates and lowercases hex colours', () => {
		expect(z.safeParse(hexColor(), '#AbCdEf').data).toBe('#abcdef');
		expect(z.safeParse(hexColor(), '#abc').success).toBe(false);
		expect(z.safeParse(hexColor(), 'red').success).toBe(false);
	});

	it('clamps and optionally rounds numbers', () => {
		const range = { min: 0, max: 10 };
		expect(z.parse(clampedNumber(range), 12)).toBe(10);
		expect(z.parse(clampedNumber(range), -1)).toBe(0);
		expect(z.parse(clampedNumber(range), 2.4)).toBe(2.4);
		expect(z.parse(clampedNumber({ ...range, integer: true }), 2.6)).toBe(3);
		expect(z.safeParse(clampedNumber(range), Number.NaN).success).toBe(false);
		expect(z.safeParse(clampedNumber(range), '5').success).toBe(false);
	});

	it('truncates integers and trims optional names', () => {
		expect(z.parse(truncatedInt(), -2.7)).toBe(-2);
		expect(z.safeParse(truncatedInt(), Infinity).success).toBe(false);
		expect(z.parse(optionalName(), '  Shop  ')).toBe('Shop');
		expect(z.parse(optionalName(), '   ')).toBeUndefined();
		expect(z.parse(optionalName(), 42)).toBeUndefined();
		expect(z.parse(optionalName(), undefined)).toBeUndefined();
	});
});
