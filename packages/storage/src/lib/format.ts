import { type core, safeParse } from 'zod/mini';

export interface DataFormat<T> {
	/** Version written by the current code. */
	version: number;
	/** Validates data at the current version. */
	schema: core.$ZodType<T>;
	/** `migrations[v]` upgrades data written at version `v` to `v + 1`. */
	migrations?: Readonly<Record<number, (data: unknown) => unknown>>;
}

export function isFormatVersion(value: unknown): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

export function decodeVersioned<T>(
	format: DataFormat<T>,
	data: unknown,
	version: number,
): T | null {
	if (!isFormatVersion(version) || version > format.version) return null;
	let current = data;
	for (let v = version; v < format.version; v++) {
		const migrate = format.migrations?.[v];
		if (!migrate) return null;
		try {
			current = migrate(current);
		} catch {
			return null;
		}
	}
	const result = safeParse(format.schema, current);
	return result.success ? result.data : null;
}
