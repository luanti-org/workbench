import * as z from 'zod/mini';

export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/** A `#rrggbb` colour, normalized to lowercase. */
export const hexColor = () =>
	z.string().check(z.regex(HEX_COLOR_RE), z.toLowerCase());

/** A finite number truncated towards zero. */
export const truncatedInt = () =>
	z.pipe(
		z.number(),
		z.transform((v) => Math.trunc(v)),
	);

export interface NumberRange {
	min: number;
	max: number;
	/** Round to a whole number after clamping. */
	integer?: boolean;
}

export function clampToRange(value: number, range: NumberRange): number {
	const clamped = Math.min(range.max, Math.max(range.min, value));
	return range.integer ? Math.round(clamped) : clamped;
}

/** A finite number clamped into `range`. */
export const clampedNumber = (range: NumberRange) =>
	z.pipe(
		z.number(),
		z.transform((v) => clampToRange(v, range)),
	);

/** A trimmed string, or undefined when blank or not a string. */
export const optionalName = () =>
	z.catch(
		z.optional(
			z.pipe(
				z.string(),
				z.transform((s) => s.trim() || undefined),
			),
		),
		undefined,
	);
