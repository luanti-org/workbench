import { hexColor, truncatedInt } from '@workbench/storage/fields';
import type { DataFormat } from '@workbench/storage/format';
import * as z from 'zod/mini';
import {
	type BuiltFields,
	defaultValues,
	getTemplate,
	normalizeValues,
	type ParamValues,
	TEMPLATES,
} from './builder';
import { NODE_KINDS, type NodeKind } from './generate';
import { DEFAULT_TREEDEF, TRUNK_TYPES, type TreeDef } from './treedef';

export const LSYSTEM_TOOL = 'l-system';
export const CUSTOM_TEMPLATE = 'custom';

export type OutputMode = 'spawn' | 'decoration';

export interface LSystemSessionData {
	def: TreeDef;
	builder: {
		template: string;
		values: Record<string, ParamValues>;
		custom: BuiltFields | null;
	};
	colors: Partial<Record<NodeKind, string>>;
	outputMode: OutputMode;
}

const D = DEFAULT_TREEDEF;
const text = (fallback: string) => z.catch(z.string(), fallback);
const int = (fallback: number) => z.catch(truncatedInt(), fallback);

const builtFieldsShape = {
	axiom: text(D.axiom),
	rules_a: text(D.rules_a),
	rules_b: text(D.rules_b),
	rules_c: text(D.rules_c),
	rules_d: text(D.rules_d),
	angle: int(D.angle),
	iterations: int(D.iterations),
	random_level: int(D.random_level),
	trunk_type: z.catch(z.enum(TRUNK_TYPES), D.trunk_type),
	thin_branches: z.catch(z.boolean(), D.thin_branches),
};

const treeDefSchema = z.object({
	...builtFieldsShape,
	trunk: text(D.trunk),
	leaves: text(D.leaves),
	leaves2: text(D.leaves2),
	leaves2_chance: int(D.leaves2_chance),
	fruit: text(D.fruit),
	fruit_chance: int(D.fruit_chance),
	seed: z.catch(
		z.optional(
			z.pipe(
				z.number(),
				z.transform((n) => n | 0),
			),
		),
		undefined,
	),
});

const templateIds = new Set(TEMPLATES.map((t) => t.id));

const templateSchema = z.catch(
	z
		.string()
		.check(z.refine((id) => id === CUSTOM_TEMPLATE || templateIds.has(id))),
	TEMPLATES[0].id,
);

const paramValue = z.union([z.number(), z.string(), z.boolean()]);

// Unknown templates and bad values are dropped one by one, not the whole map.
const templateValuesSchema = z.pipe(
	z.catch(z.record(z.string(), z.unknown()), {}),
	z.transform((raw) => {
		const values: Record<string, ParamValues> = {};
		for (const [id, entry] of Object.entries(raw)) {
			if (!templateIds.has(id)) continue;
			const parsed = z.safeParse(
				z.record(z.string(), z.catch(z.optional(paramValue), undefined)),
				entry,
			);
			if (!parsed.success) continue;
			const cleaned: ParamValues = {};
			for (const [key, val] of Object.entries(parsed.data)) {
				if (val !== undefined) cleaned[key] = val;
			}
			values[id] = normalizeValues(getTemplate(id), cleaned);
		}
		return values;
	}),
);

const builderSchema = z.catch(
	z.object({
		template: templateSchema,
		values: templateValuesSchema,
		custom: z.catch(z.nullable(z.object(builtFieldsShape)), null),
	}),
	() => ({ template: TEMPLATES[0].id, values: {}, custom: null }),
);

const colorsSchema = z.pipe(
	z.catch(z.record(z.string(), z.unknown()), {}),
	z.transform((raw) => {
		const colors: Partial<Record<NodeKind, string>> = {};
		for (const kind of NODE_KINDS) {
			const parsed = z.safeParse(hexColor(), raw[kind]);
			if (parsed.success) colors[kind] = parsed.data;
		}
		return colors;
	}),
);

const sessionSchema = z.object({
	def: treeDefSchema,
	builder: builderSchema,
	colors: colorsSchema,
	outputMode: z.catch(z.enum(['spawn', 'decoration']), 'spawn'),
});

export const LSYSTEM_SESSION_FORMAT: DataFormat<LSystemSessionData> = {
	version: 1,
	schema: sessionSchema,
};

const sameJSON = (a: unknown, b: unknown) =>
	JSON.stringify(a) === JSON.stringify(b);

/** Whether a session matches what Reset produces, so there is nothing to lose. */
export function isDefaultLSystemSession(
	data: LSystemSessionData,
	defaultColors: Record<NodeKind, string>,
): boolean {
	const first = TEMPLATES[0];
	const { builder } = data;
	if (data.outputMode !== 'spawn') return false;
	if (builder.template !== first.id || builder.custom) return false;
	for (const [id, values] of Object.entries(builder.values)) {
		if (!sameJSON(values, defaultValues(getTemplate(id)))) return false;
	}
	for (const kind of NODE_KINDS) {
		if ((data.colors[kind] ?? defaultColors[kind]) !== defaultColors[kind]) {
			return false;
		}
	}
	const expected: TreeDef = {
		...DEFAULT_TREEDEF,
		...first.build(defaultValues(first)).fields,
		seed: undefined,
	};
	const keys = Object.keys(expected) as (keyof TreeDef)[];
	return keys.every((key) => data.def[key] === expected[key]);
}
