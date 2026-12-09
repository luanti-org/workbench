import { describe, expect, it } from 'vitest';
import { applyEdit, ringEdit } from './edit';
import { parseFormspec } from './parse';
import {
	effectiveRules,
	encodeRing,
	type InvList,
	implicitRules,
	listKey,
	minimalRules,
	type RingRule,
	ringEntries,
	ringRules,
	ruleProblems,
	rulesKey,
} from './ring';

const L = (location: string, list: string): InvList => ({ location, list });
const main = L('current_player', 'main');
const src = L('context', 'src');
const dst = L('context', 'dst');
const craft = L('current_player', 'craft');
const show = (rules: RingRule[]) =>
	rules.map((r) => `${r.from.list}>${r.to.list}`);

describe('reading the ring', () => {
	const head = 'formspec_version[6]size[8,6]';
	const read = (s: string) =>
		ringRules(ringEntries(parseFormspec(head + s).formspec.elements));

	it('sends each list to the entry after it, the last wrapping to the first', () => {
		expect(
			show(read('listring[context;src]listring[current_player;main]')),
		).toEqual(['src>main', 'main>src']);
	});

	it('uses only the first entry of a list as its source', () => {
		const s =
			'listring[current_player;main]listring[context;process]listring[current_player;craft]listring[context;process]';
		expect(show(read(s))).toEqual([
			'main>process',
			'process>craft',
			'craft>process',
		]);
	});

	it('expands listring[] to the last two lists before it', () => {
		const s =
			'list[context;src;0,0;1,1]listring[]list[current_player;main;0,2;8,1]listring[]';
		// Too few lists for the first one; the second adds src, main
		expect(show(read(s))).toEqual(['src>main', 'main>src']);
	});

	it('treats context and current_name as the same location', () => {
		expect(listKey(L('current_name', 'a'))).toBe(listKey(L('context', 'a')));
		expect(
			show(
				read(
					'listring[current_name;src]listring[current_player;main]listring[context;src]',
				),
			),
		).toEqual(['src>main', 'main>src']);
	});

	it('has no rules with fewer than two entries', () => {
		expect(read('listring[context;src]')).toEqual([]);
	});
});

describe('ruleProblems', () => {
	it('flags only a second rule for the same list', () => {
		const rules = [
			{ from: main, to: src },
			{ from: main, to: craft },
		];
		expect(ruleProblems(rules).map((p) => p.index)).toEqual([1]);
		expect(ruleProblems([{ from: main, to: src }])).toEqual([]);
	});
});

describe('implicit rules', () => {
	const input = L('node', 'input');

	it('sends a destination without a rule back to the start of its chain', () => {
		const one = [{ from: main, to: input }];
		expect(encodeRing(one)).toEqual([main, input]);
		expect(show(implicitRules(one))).toEqual(['input>main']);
		const two = [
			{ from: main, to: input },
			{ from: craft, to: dst },
		];
		expect(encodeRing(two)).toEqual([main, input, main, craft, dst, craft]);
		expect(show(implicitRules(two))).toEqual(['input>main', 'dst>craft']);
	});

	it('keeps only the rules the ring does not imply', () => {
		const pair = [
			{ from: main, to: input },
			{ from: input, to: main },
		];
		expect(show(minimalRules(pair))).toEqual(['main>input']);
		const furnace = [
			{ from: dst, to: main },
			{ from: main, to: src },
			{ from: src, to: main },
		];
		expect(show(minimalRules(furnace))).toEqual(show(furnace));
	});
});

describe('encodeRing', () => {
	it('writes the usual pairs and the furnace pattern', () => {
		expect(
			encodeRing([
				{ from: src, to: main },
				{ from: main, to: src },
			]),
		).toEqual([src, main]);
		expect(
			encodeRing([
				{ from: dst, to: main },
				{ from: main, to: src },
				{ from: src, to: main },
			]),
		).toEqual([dst, main, src, main]);
	});

	it('keeps every rule and gives every destination one, for any rule set', () => {
		const pool = [main, src, dst, craft, L('detached:x', 'a'), L('node', 'b')];
		let seed = 7;
		const rand = (n: number) => {
			seed = (seed * 1103515245 + 12345) % 2147483648;
			return seed % n;
		};
		for (let t = 0; t < 500; t++) {
			const order = [...pool];
			for (let i = order.length - 1; i > 0; i--) {
				const j = rand(i + 1);
				[order[i], order[j]] = [order[j], order[i]];
			}
			// Some sources, each sending to any list, possibly one without a rule
			const rules = order
				.slice(0, 1 + rand(pool.length))
				.map((from) => ({ from, to: pool[rand(pool.length)] }));
			const eff = effectiveRules(rules);
			const effKeys = new Set(
				eff.map((r) => `${listKey(r.from)}>${listKey(r.to)}`),
			);
			for (const r of rules)
				expect(effKeys.has(`${listKey(r.from)}>${listKey(r.to)}`)).toBe(true);
			const sources = new Set(eff.map((r) => listKey(r.from)));
			for (const r of rules) expect(sources.has(listKey(r.to))).toBe(true);
			expect(rulesKey(effectiveRules(eff))).toBe(rulesKey(eff));
			expect(rulesKey(effectiveRules(minimalRules(eff)))).toBe(rulesKey(eff));
		}
	});
});

describe('ringEdit', () => {
	const head = 'formspec_version[6]size[8,6]';

	it('replaces all listrings with explicit ones after the last other element', () => {
		const s = `${head}\nlistring[]\nlist[context;src;0,0;1,1]\nlabel[0,1;x]\nlist[current_player;main;0,2;8,1]\nlistring[]`;
		const parsed = parseFormspec(s);
		const edit = ringEdit(s, parsed, [src, main]);
		if (!edit) throw new Error('no edit');
		expect(applyEdit(s, edit)).toBe(
			`${head}\nlist[context;src;0,0;1,1]\nlabel[0,1;x]\nlist[current_player;main;0,2;8,1]\nlistring[context;src]\nlistring[current_player;main]`,
		);
	});

	it('removes them all for an empty ring, on one line too', () => {
		const s = `${head}listring[context;src]list[a;b;0,0;1,1]listring[current_player;main]`;
		const edit = ringEdit(s, parseFormspec(s), []);
		if (!edit) throw new Error('no edit');
		expect(applyEdit(s, edit)).toBe(`${head}list[a;b;0,0;1,1]`);
	});
});
