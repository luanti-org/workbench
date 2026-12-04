import { afterEach, describe, expect, it, vi } from 'vitest';
import * as z from 'zod/mini';
import {
	createMemoryStorage,
	createSessionStore,
	type StorageLike,
	sessionKey,
} from './session';

describe('sessionKey', () => {
	it('namespaces keys by tool and slot', () => {
		expect(sessionKey('formspec')).toBe('workbench:formspec:session');
		expect(sessionKey('formspec', 'prefs')).toBe('workbench:formspec:prefs');
	});
});

const stringFormat = { version: 1, schema: z.string() };

describe('createSessionStore', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('saves and loads versioned values', () => {
		const storage = createMemoryStorage();
		const store = createSessionStore<{ text: string }>({
			tool: 'demo',
			format: { version: 1, schema: z.object({ text: z.string() }) },
			storage,
		});

		expect(store.load()).toBeNull();
		expect(store.save({ text: 'hello' })).toBe(true);
		expect(store.load()).toEqual({ text: 'hello' });
	});

	it('supports migrating from an older version', () => {
		const storage = createMemoryStorage();
		storage.setItem(
			sessionKey('demo'),
			JSON.stringify({ v: 1, data: { old: 'abc' } }),
		);

		const store = createSessionStore<{ current: string }>({
			tool: 'demo',
			format: {
				version: 2,
				schema: z.object({ current: z.string() }),
				migrations: {
					1: (data) => ({ current: (data as { old: string }).old }),
				},
			},
			storage,
		});

		expect(store.load()).toEqual({ current: 'abc' });
	});

	it('returns null for corrupt JSON or bad envelopes', () => {
		const storage = createMemoryStorage();
		const store = createSessionStore<string>({
			tool: 'demo',
			format: stringFormat,
			storage,
		});

		storage.setItem(store.key, '{not json');
		expect(store.load()).toBeNull();

		storage.setItem(store.key, JSON.stringify({ v: 0, data: 'x' }));
		expect(store.load()).toBeNull();

		storage.setItem(store.key, JSON.stringify({ v: 1, data: 123 }));
		expect(store.load()).toBeNull();
	});

	it('debounces scheduled saves and flushes immediately on demand', () => {
		vi.useFakeTimers();
		const storage = createMemoryStorage();
		let value = 'first';
		const store = createSessionStore<string>({
			tool: 'demo',
			format: stringFormat,
			storage,
			debounceMs: 250,
		});

		store.scheduleSave(() => value);
		expect(store.load()).toBeNull();

		value = 'second';
		store.scheduleSave(() => value);
		vi.advanceTimersByTime(200);
		expect(store.load()).toBeNull();

		vi.advanceTimersByTime(60);
		expect(store.load()).toBe('second');

		value = 'third';
		store.scheduleSave(() => value);
		expect(store.flush()).toBe(true);
		expect(store.load()).toBe('third');
		expect(store.flush()).toBe(false);
	});

	it('cancels pending saves on clear', () => {
		vi.useFakeTimers();
		const storage = createMemoryStorage();
		const store = createSessionStore<string>({
			tool: 'demo',
			format: stringFormat,
			storage,
			debounceMs: 100,
		});

		store.save('saved');
		store.scheduleSave(() => 'pending');
		store.clear();
		vi.advanceTimersByTime(200);
		expect(store.load()).toBeNull();
	});

	it('flushes on pagehide and when hidden via bindFlush', () => {
		vi.useFakeTimers();
		const storage = createMemoryStorage();
		const listeners = new Map<string, Set<EventListener>>();
		const target = {
			addEventListener: (type: string, fn: EventListener) => {
				if (!listeners.has(type)) listeners.set(type, new Set());
				listeners.get(type)?.add(fn);
			},
			removeEventListener: (type: string, fn: EventListener) => {
				listeners.get(type)?.delete(fn);
			},
		} as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>;

		const store = createSessionStore<string>({
			tool: 'demo',
			format: stringFormat,
			storage,
			debounceMs: 500,
		});

		const unbind = store.bindFlush(target);
		store.scheduleSave(() => 'unsaved');
		for (const fn of listeners.get('pagehide') ?? []) {
			fn(new Event('pagehide'));
		}
		expect(store.load()).toBe('unsaved');

		const fireVisibility = (visibilityState: string) => {
			for (const fn of listeners.get('visibilitychange') ?? []) {
				fn({ target: { visibilityState } } as unknown as Event);
			}
		};
		store.scheduleSave(() => 'backgrounded');
		fireVisibility('visible');
		expect(store.load()).toBe('unsaved');
		fireVisibility('hidden');
		expect(store.load()).toBe('backgrounded');

		unbind();
		expect(listeners.get('pagehide')?.size).toBe(0);
		expect(listeners.get('visibilitychange')?.size).toBe(0);
	});

	it('handles throwing or missing storage safely', () => {
		const broken: StorageLike = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('quota');
			},
			removeItem: () => {
				throw new Error('blocked');
			},
		};
		const store = createSessionStore<string>({
			tool: 'demo',
			format: stringFormat,
			storage: broken,
		});

		expect(store.load()).toBeNull();
		expect(store.save('x')).toBe(false);
		expect(() => store.clear()).not.toThrow();

		const nullStore = createSessionStore<string>({
			tool: 'demo',
			format: stringFormat,
			storage: null,
		});
		expect(nullStore.load()).toBeNull();
		expect(nullStore.save('x')).toBe(false);
	});

	it('requests persistent storage once after the first default-storage save', async () => {
		const persist = vi.fn(async () => true);
		const persisted = vi.fn(async () => false);
		vi.stubGlobal('localStorage', createMemoryStorage());
		vi.stubGlobal('navigator', { storage: { persist, persisted } });
		vi.resetModules();
		try {
			const fresh = await import('./session');
			const store = fresh.createSessionStore<string>({
				tool: 'demo',
				format: stringFormat,
			});
			expect(persisted).not.toHaveBeenCalled();
			store.save('a');
			store.save('b');
			await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
			expect(persisted).toHaveBeenCalledTimes(1);
		} finally {
			vi.unstubAllGlobals();
		}
	});
});
