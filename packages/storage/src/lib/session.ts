import { type DataFormat, decodeVersioned } from './format';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface SessionStoreOptions<T> {
	tool: string;
	slot?: string;
	format: DataFormat<T>;
	storage?: StorageLike | null;
	debounceMs?: number;
}

export interface SessionStore<T> {
	readonly key: string;
	load(): T | null;
	save(value: T): boolean;
	scheduleSave(getValue: () => T): void;
	flush(): boolean;
	cancel(): void;
	clear(): void;
	bindFlush(
		target?: Pick<Window, 'addEventListener' | 'removeEventListener'>,
	): () => void;
}

interface SessionEnvelope {
	v: number;
	data: unknown;
}

export function createMemoryStorage(): StorageLike {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => {
			map.set(key, String(value));
		},
		removeItem: (key) => {
			map.delete(key);
		},
	};
}

function getDefaultStorage(): StorageLike | null {
	try {
		return globalThis.localStorage ?? null;
	} catch {
		return null;
	}
}

let persistRequested = false;

// Asks the browser not to evict localStorage under storage pressure (Safari ITP, quota).
function requestPersistence() {
	if (persistRequested) return;
	persistRequested = true;
	const storage = globalThis.navigator?.storage;
	if (!storage?.persist || !storage.persisted) return;
	storage
		.persisted()
		.then((granted) => (granted ? true : storage.persist()))
		.catch(() => {});
}

export function sessionKey(tool: string, slot = 'session'): string {
	return `workbench:${tool}:${slot}`;
}

export function createSessionStore<T>(
	options: SessionStoreOptions<T>,
): SessionStore<T> {
	const key = sessionKey(options.tool, options.slot);
	const debounceMs = options.debounceMs ?? 300;
	const resolveStorage = () =>
		options.storage !== undefined ? options.storage : getDefaultStorage();

	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending: (() => T) | null = null;

	function cancel() {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
		pending = null;
	}

	function load(): T | null {
		const storage = resolveStorage();
		if (!storage) return null;
		let raw: string | null = null;
		try {
			raw = storage.getItem(key);
		} catch {
			return null;
		}
		if (raw === null) return null;
		try {
			const parsed: unknown = JSON.parse(raw);
			if (!parsed || typeof parsed !== 'object') return null;
			const envelope = parsed as Partial<SessionEnvelope>;
			if (typeof envelope.v !== 'number') return null;
			return decodeVersioned(options.format, envelope.data, envelope.v);
		} catch {
			return null;
		}
	}

	function save(value: T): boolean {
		cancel();
		const storage = resolveStorage();
		if (!storage) return false;
		try {
			const envelope: SessionEnvelope = {
				v: options.format.version,
				data: value,
			};
			storage.setItem(key, JSON.stringify(envelope));
			if (options.storage === undefined) requestPersistence();
			return true;
		} catch {
			return false;
		}
	}

	function scheduleSave(getValue: () => T) {
		pending = getValue;
		if (timer !== undefined) clearTimeout(timer);
		timer = setTimeout(() => {
			const getter = pending;
			cancel();
			if (getter) save(getter());
		}, debounceMs);
	}

	function flush(): boolean {
		const getter = pending;
		cancel();
		if (!getter) return false;
		return save(getter());
	}

	function clear() {
		cancel();
		const storage = resolveStorage();
		if (!storage) return;
		try {
			storage.removeItem(key);
		} catch {}
	}

	function bindFlush(
		target?: Pick<Window, 'addEventListener' | 'removeEventListener'>,
	): () => void {
		const host = target ?? (typeof window !== 'undefined' ? window : undefined);
		if (!host) return () => {};
		const onHide = () => {
			flush();
		};
		// Mobile browsers may kill a backgrounded tab without firing pagehide.
		const onVisibility = (e: Event) => {
			const doc = e.target as Pick<Document, 'visibilityState'> | null;
			if (doc?.visibilityState === 'hidden') flush();
		};
		host.addEventListener('pagehide', onHide);
		host.addEventListener('visibilitychange', onVisibility);
		return () => {
			host.removeEventListener('pagehide', onHide);
			host.removeEventListener('visibilitychange', onVisibility);
		};
	}

	return {
		key,
		load,
		save,
		scheduleSave,
		flush,
		cancel,
		clear,
		bindFlush,
	};
}
