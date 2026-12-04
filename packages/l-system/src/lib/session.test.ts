import { decodeVersioned } from '@workbench/storage/format';
import { describe, expect, it } from 'vitest';
import { defaultValues, TEMPLATES } from './builder';
import {
	CUSTOM_TEMPLATE,
	isDefaultLSystemSession,
	LSYSTEM_SESSION_FORMAT,
	type LSystemSessionData,
} from './session';
import { DEFAULT_TREEDEF } from './treedef';

const parseLSystemSession = (data: unknown, v: number) =>
	decodeVersioned(LSYSTEM_SESSION_FORMAT, data, v);

const COLORS = {
	trunk: '#7a5230',
	leaves: '#3f8f3a',
	leaves2: '#a3c94a',
	fruit: '#d8312b',
};

function defaultSession(): LSystemSessionData {
	const first = TEMPLATES[0];
	return {
		def: {
			...DEFAULT_TREEDEF,
			...first.build(defaultValues(first)).fields,
			seed: undefined,
		},
		builder: {
			template: first.id,
			values: { [first.id]: defaultValues(first) },
			custom: null,
		},
		colors: { ...COLORS },
		outputMode: 'spawn',
	};
}

describe('parseLSystemSession', () => {
	it('parses a complete session payload', () => {
		const first = TEMPLATES[0];
		const parsed = parseLSystemSession(
			{
				def: { ...DEFAULT_TREEDEF, axiom: 'TTFA', seed: 1234 },
				builder: {
					template: first.id,
					values: { [first.id]: defaultValues(first) },
					custom: null,
				},
				colors: { trunk: '#112233', leaves: '#445566' },
				outputMode: 'decoration',
			},
			1,
		);

		expect(parsed).not.toBeNull();
		expect(parsed?.def.axiom).toBe('TTFA');
		expect(parsed?.def.seed).toBe(1234);
		expect(parsed?.builder.template).toBe(first.id);
		expect(parsed?.builder.values[first.id]).toEqual(defaultValues(first));
		expect(parsed?.colors).toEqual({ trunk: '#112233', leaves: '#445566' });
		expect(parsed?.outputMode).toBe('decoration');
	});

	it('preserves custom template and custom fields', () => {
		const parsed = parseLSystemSession(
			{
				def: { ...DEFAULT_TREEDEF, axiom: 'FA', angle: 25 },
				builder: {
					template: CUSTOM_TEMPLATE,
					values: {},
					custom: {
						axiom: 'FA',
						rules_a: 'F[+A][-A]',
						rules_b: '',
						rules_c: '',
						rules_d: '',
						angle: 25,
						iterations: 3,
						random_level: 1,
						trunk_type: 'crossed',
						thin_branches: true,
					},
				},
				colors: { trunk: 'invalid' },
				outputMode: 'unknown',
			},
			1,
		);

		expect(parsed?.builder.template).toBe(CUSTOM_TEMPLATE);
		expect(parsed?.builder.custom?.rules_a).toBe('F[+A][-A]');
		expect(parsed?.builder.custom?.trunk_type).toBe('crossed');
		expect(parsed?.colors).toEqual({});
		expect(parsed?.outputMode).toBe('spawn');
	});

	it('rejects unsupported versions or missing def', () => {
		expect(parseLSystemSession({ def: DEFAULT_TREEDEF }, 2)).toBeNull();
		expect(parseLSystemSession({ builder: {} }, 1)).toBeNull();
		expect(parseLSystemSession(null, 1)).toBeNull();
	});

	it('falls back per field instead of rejecting the session', () => {
		const first = TEMPLATES[0];
		const parsed = parseLSystemSession(
			{
				def: { axiom: 7, angle: 12.9, trunk_type: 'twisted', seed: 'x' },
				builder: {
					template: 'no-such-template',
					values: {
						[first.id]: { [first.params[0].key]: { nested: true } },
						'no-such-template': { a: 1 },
						[TEMPLATES[1]?.id ?? first.id]: 'not an object',
					},
					custom: 'nope',
				},
				colors: { trunk: '#ABCDEF', bogus: '#000000', leaves: 5 },
			},
			1,
		);

		expect(parsed?.def.axiom).toBe(DEFAULT_TREEDEF.axiom);
		expect(parsed?.def.angle).toBe(12);
		expect(parsed?.def.trunk_type).toBe(DEFAULT_TREEDEF.trunk_type);
		expect(parsed?.def.seed).toBeUndefined();
		expect(parsed?.builder.template).toBe(first.id);
		expect(Object.keys(parsed?.builder.values ?? {})).toEqual([first.id]);
		expect(parsed?.builder.values[first.id]).toEqual(defaultValues(first));
		expect(parsed?.builder.custom).toBeNull();
		expect(parsed?.colors).toEqual({ trunk: '#abcdef' });
		expect(parsed?.outputMode).toBe('spawn');
	});
});

describe('isDefaultLSystemSession', () => {
	it('accepts the reset state and rejects any change', () => {
		expect(isDefaultLSystemSession(defaultSession(), COLORS)).toBe(true);

		const withOtherTemplate = defaultSession();
		const second = TEMPLATES[1] ?? TEMPLATES[0];
		withOtherTemplate.builder.values[second.id] = defaultValues(second);
		expect(isDefaultLSystemSession(withOtherTemplate, COLORS)).toBe(true);

		const changes: ((s: LSystemSessionData) => void)[] = [
			(s) => {
				s.def.trunk = 'default:jungletree';
			},
			(s) => {
				s.def.seed = 42;
			},
			(s) => {
				s.colors.leaves = '#000000';
			},
			(s) => {
				s.outputMode = 'decoration';
			},
			(s) => {
				s.builder.template = CUSTOM_TEMPLATE;
			},
			(s) => {
				const first = TEMPLATES[0];
				const p = first.params[0];
				s.builder.values[first.id] = {
					...defaultValues(first),
					[p.key]: p.type === 'toggle' ? !p.default : '__changed__',
				};
			},
		];
		for (const change of changes) {
			const session = defaultSession();
			change(session);
			expect(isDefaultLSystemSession(session, COLORS)).toBe(false);
		}
	});
});
