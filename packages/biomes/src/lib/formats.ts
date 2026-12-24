import {
	type Biome,
	hexToRgb,
	isPaletteIndex,
	nearestPaletteIndex,
	PALETTE,
	WORLD_MAX,
	WORLD_MIN,
} from './biomes';

export type ExportFormat = 'lua' | 'libpov' | 'amidst';
export type ImportFormat = 'libpov' | 'amidst';

export const FORMATS: Record<
	ExportFormat,
	{ label: string; extension: string; mime: string }
> = {
	lua: { label: 'Lua', extension: 'lua', mime: 'text/x-lua;charset=utf-8' },
	libpov: {
		label: 'LiBPoV JSON',
		extension: 'json',
		mime: 'application/json;charset=utf-8',
	},
	amidst: {
		label: 'Amidst for Minetest profile',
		extension: 'mt',
		mime: 'application/json;charset=utf-8',
	},
};

/** A Lua string literal */
export function luaString(s: string): string {
	return `"${s
		.replace(/\\/g, '\\\\')
		.replace(/"/g, '\\"')
		.replace(/\n/g, '\\n')
		.replace(/\r/g, '\\r')
		.replace(/\0/g, '\\0')}"`;
}

export function toLua(biomes: readonly Biome[]): string {
	return biomes
		.map((b) => {
			const lines = [
				`\tname = ${luaString(b.name)},`,
				`\theat_point = ${b.heat},`,
				`\thumidity_point = ${b.humidity},`,
			];
			const xz =
				b.min.x !== WORLD_MIN ||
				b.max.x !== WORLD_MAX ||
				b.min.z !== WORLD_MIN ||
				b.max.z !== WORLD_MAX;
			if (xz) {
				lines.push(
					`\tmin_pos = {x = ${b.min.x}, y = ${b.min.y}, z = ${b.min.z}},`,
					`\tmax_pos = {x = ${b.max.x}, y = ${b.max.y}, z = ${b.max.z}},`,
				);
			} else if (b.min.y !== WORLD_MIN || b.max.y !== WORLD_MAX) {
				lines.push(`\ty_min = ${b.min.y},`, `\ty_max = ${b.max.y},`);
			}
			return `core.register_biome({\n${lines.join('\n')}\n})\n`;
		})
		.join('\n');
}

export function toLibpovJson(biomes: readonly Biome[]): string {
	return JSON.stringify(
		biomes.map((b) => ({
			name: b.name,
			heat_point: b.heat,
			humidity_point: b.humidity,
			x_min: b.min.x,
			x_max: b.max.x,
			y_min: b.min.y,
			y_max: b.max.y,
			z_min: b.min.z,
			z_max: b.max.z,
			color_index: b.color,
		})),
		null,
		4,
	);
}

export function toAmidst(
	biomes: readonly Biome[],
	name = 'LiBPoV Export',
): string {
	return JSON.stringify(
		{
			name,
			biomeList: biomes.map((b) => {
				const [r, g, bl] = hexToRgb(PALETTE[b.color] ?? '#ffffff');
				return {
					name: b.name,
					color: { r, g, b: bl },
					y_min: b.min.y,
					y_max: b.max.y,
					heat_point: b.heat,
					humidity_point: b.humidity,
				};
			}),
		},
		null,
		4,
	);
}

export function exportBiomes(
	format: ExportFormat,
	biomes: readonly Biome[],
): string {
	if (format === 'lua') return toLua(biomes);
	if (format === 'amidst') return toAmidst(biomes);
	return toLibpovJson(biomes);
}

export type ImportResult =
	| { ok: true; format: ImportFormat; biomes: Biome[] }
	| { ok: false; error: string };

const fail = (error: string): ImportResult => ({ ok: false, error });

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

const isNumber = (v: unknown): v is number =>
	typeof v === 'number' && Number.isFinite(v);

export function importBiomes(text: string): ImportResult {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch (err) {
		return fail(`Not valid JSON: ${(err as Error).message}`);
	}

	let format: ImportFormat;
	let list: unknown[];
	if (Array.isArray(data)) {
		format = 'libpov';
		list = data;
	} else if (isObject(data) && Array.isArray(data.biomeList)) {
		format = 'amidst';
		list = data.biomeList;
	} else {
		return fail(
			'Expected LiBPoV JSON (an array of biomes) or an Amidst for Minetest profile (an object with a biomeList).',
		);
	}

	const biomes: Biome[] = [];
	for (let i = 0; i < list.length; i++) {
		const entry = list[i];
		const where = `Biome #${i + 1}`;
		if (!isObject(entry)) return fail(`${where} is not an object.`);
		if (typeof entry.name !== 'string') {
			return fail(`${where}: "name" must be a string.`);
		}
		for (const key of ['heat_point', 'humidity_point']) {
			if (!isNumber(entry[key]))
				return fail(`${where}: "${key}" must be a number.`);
		}
		const bound = (key: string, fallback: number) => {
			const v = entry[key];
			if (v === undefined || (format === 'amidst' && key[0] !== 'y')) {
				return fallback;
			}
			if (!isNumber(v)) throw new Error(`${where}: "${key}" must be a number.`);
			return v;
		};
		let color = i % PALETTE.length;
		if (format === 'libpov' && isPaletteIndex(entry.color_index)) {
			color = entry.color_index;
		} else if (format === 'amidst' && isObject(entry.color)) {
			const { r, g, b } = entry.color;
			if (isNumber(r) && isNumber(g) && isNumber(b)) {
				color = nearestPaletteIndex(r, g, b);
			}
		}
		try {
			biomes.push({
				name: entry.name,
				heat: entry.heat_point as number,
				humidity: entry.humidity_point as number,
				min: {
					x: bound('x_min', WORLD_MIN),
					y: bound('y_min', WORLD_MIN),
					z: bound('z_min', WORLD_MIN),
				},
				max: {
					x: bound('x_max', WORLD_MAX),
					y: bound('y_max', WORLD_MAX),
					z: bound('z_max', WORLD_MAX),
				},
				color,
			});
		} catch (err) {
			return fail((err as Error).message);
		}
	}
	return { ok: true, format, biomes };
}
