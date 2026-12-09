// The shift-click ring of listring[] elements, read and written as "from -> to" rules.
import type { Element } from './parse';

export interface InvList {
	location: string;
	list: string;
}

/** Where shift-clicking an item in `from` sends it */
export interface RingRule {
	from: InvList;
	to: InvList;
}

/** Equal lists share a key; context and current_name both mean the form's own inventory */
export function listKey({ location, list }: InvList): string {
	const loc = location === 'current_name' ? 'context' : location;
	return `${loc};${list}`;
}

export const sameList = (a: InvList, b: InvList) => listKey(a) === listKey(b);

/** m_inventory_rings as regenerateGui builds it: listring[] takes the last two list[] parsed so far */
export function ringEntries(elements: readonly Element[]): InvList[] {
	const lists: InvList[] = [];
	const ring: InvList[] = [];
	for (const el of elements) {
		if (el.type === 'list') {
			lists.push({ location: el.location, list: el.list });
		} else if (el.type === 'listring') {
			if (el.location !== undefined && el.list !== undefined)
				ring.push({ location: el.location, list: el.list });
			else if (lists.length >= 2) ring.push(...lists.slice(-2));
		}
	}
	return ring;
}

/** getNextInventoryRing: a list's first entry sends to the entry after it, the last wrapping to the first */
export function ringRules(entries: readonly InvList[]): RingRule[] {
	if (entries.length < 2) return [];
	const seen = new Set<string>();
	const rules: RingRule[] = [];
	entries.forEach((from, i) => {
		const key = listKey(from);
		if (seen.has(key)) return;
		seen.add(key);
		rules.push({ from, to: entries[(i + 1) % entries.length] });
	});
	return rules;
}

export interface RuleProblem {
	/** Index into the rules */
	index: number;
	message: string;
}

/** Rules the ring cannot hold: a second rule for the same list */
export function ruleProblems(rules: readonly RingRule[]): RuleProblem[] {
	const problems: RuleProblem[] = [];
	const seen = new Set<string>();
	rules.forEach((r, i) => {
		const key = listKey(r.from);
		if (seen.has(key))
			problems.push({
				index: i,
				message: `${r.from.location}; ${r.from.list} already has a rule`,
			});
		else seen.add(key);
	});
	return problems;
}

/**
 * The listring[] entries for a set of rules with no problems: follow each chain of destinations
 * from a list not written yet until it reaches one that is, so a list's first entry is always
 * followed by its destination. A chain ending at a list without a rule repeats its first list,
 * so that list sends back to where the chain started.
 */
export function encodeRing(rules: readonly RingRule[]): InvList[] {
	const dest = new Map(rules.map((r) => [listKey(r.from), r.to]));
	const written = new Set<string>();
	const out: InvList[] = [];
	for (const rule of rules) {
		if (written.has(listKey(rule.from))) continue;
		let cur: InvList | undefined = rule.from;
		while (cur) {
			out.push(cur);
			const key = listKey(cur);
			if (written.has(key)) break;
			written.add(key);
			cur = dest.get(key);
			if (!cur) out.push(rule.from);
		}
	}
	// The last entry wraps to the first, so a closing repeat of the first is not needed
	if (out.length > 2 && sameList(out[out.length - 1], out[0])) out.pop();
	return out;
}

/** What the ring does once the rules are written: every rule, implicit ones included */
export const effectiveRules = (rules: readonly RingRule[]) =>
	ringRules(encodeRing(rules));

/** Rules the ring adds for destinations that have none of their own */
export function implicitRules(rules: readonly RingRule[]): RingRule[] {
	const explicit = new Set(rules.map((r) => listKey(r.from)));
	return effectiveRules(rules).filter((r) => !explicit.has(listKey(r.from)));
}

/** The rules without those the ring would imply anyway, the later ones dropped first */
export function minimalRules(rules: readonly RingRule[]): RingRule[] {
	const target = rulesKey(effectiveRules(rules));
	let kept = [...rules];
	for (let i = kept.length - 1; i >= 0; i--) {
		const without = kept.filter((_, j) => j !== i);
		if (rulesKey(effectiveRules(without)) === target) kept = without;
	}
	return kept;
}

/** The rules as text, for telling whether two rule sets differ */
export function rulesKey(rules: readonly RingRule[]): string {
	return rules
		.map((r) => `${listKey(r.from)}>${listKey(r.to)}`)
		.sort()
		.join('\n');
}
