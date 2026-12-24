import type { DataFormat } from '@workbench/storage/format';
import * as z from 'zod/mini';
import {
	type Biome,
	defaultBiomes,
	isPaletteIndex,
	type Vec3,
	WORLD_MAX,
	WORLD_MIN,
} from './biomes';
import {
	type BiomeMode,
	type ClimateNoise,
	cloneNoise,
	DEFAULT_NOISE,
	type NoiseParams,
} from './noise';
import { V6_DEFAULTS, type V6Settings } from './v6';

export const BIOMES_TOOL = 'biomes';

export interface ShowOptions {
	points: boolean;
	names: boolean;
	axes: boolean;
	grid: boolean;
	colors: boolean;
}

/** Everything the visualizer remembers between visits */
export interface BiomesSession {
	mode: BiomeMode;
	biomes: Biome[];
	/** Index into biomes, or -1 */
	selected: number;
	noise: Record<BiomeMode, ClimateNoise>;
	v6: V6Settings;
	/** World position the diagram shows biomes for */
	pos: Vec3;
	show: ShowOptions;
}

export const DEFAULT_SHOW: ShowOptions = {
	points: true,
	names: true,
	axes: false,
	grid: true,
	colors: true,
};

export function defaultSession(): BiomesSession {
	return {
		mode: 'points',
		biomes: defaultBiomes(),
		selected: 0,
		noise: {
			points: cloneNoise(DEFAULT_NOISE.points),
			v6: cloneNoise(DEFAULT_NOISE.v6),
		},
		v6: { ...V6_DEFAULTS },
		pos: { x: 0, y: 0, z: 0 },
		show: { ...DEFAULT_SHOW },
	};
}

const num = (fallback: number) => z.catch(z.number(), fallback);
const bool = (fallback: boolean) => z.catch(z.boolean(), fallback);

const vec = (fallback: number) =>
	z.catch(z.object({ x: num(fallback), y: num(fallback), z: num(fallback) }), {
		x: fallback,
		y: fallback,
		z: fallback,
	});

const noiseParams = (d: NoiseParams) =>
	z.catch(
		z.object({
			offset: num(d.offset),
			scale: num(d.scale),
			octaves: z.catch(
				z.pipe(
					z.number(),
					z.transform((n) => Math.min(16, Math.max(1, Math.trunc(n)))),
				),
				d.octaves,
			),
			persistence: num(d.persistence),
			absvalue: bool(d.absvalue),
		}),
		{ ...d },
	);

const climate = (d: ClimateNoise) =>
	z.catch(
		z.object({ heat: noiseParams(d.heat), humidity: noiseParams(d.humidity) }),
		cloneNoise(d),
	);

const biomeSchema = z.object({
	name: z.catch(z.string(), ''),
	heat: z.number(),
	humidity: z.number(),
	min: vec(WORLD_MIN),
	max: vec(WORLD_MAX),
	color: z.catch(z.number().check(z.refine(isPaletteIndex)), 0),
});

// A broken biome is dropped on its own, not the whole list
const biomesSchema = z.pipe(
	z.catch(z.array(z.unknown()), []),
	z.transform((raw) => {
		const out: Biome[] = [];
		for (const entry of raw) {
			const parsed = z.safeParse(biomeSchema, entry);
			if (parsed.success) out.push(parsed.data);
		}
		return out;
	}),
);

const D = defaultSession();

const sessionSchema = z.pipe(
	z.object({
		mode: z.catch(z.enum(['points', 'v6']), D.mode),
		biomes: biomesSchema,
		selected: z.catch(z.number(), -1),
		noise: z.catch(
			z.object({
				points: climate(D.noise.points),
				v6: climate(D.noise.v6),
			}),
			D.noise,
		),
		v6: z.catch(
			z.object({
				snowbiomes: bool(V6_DEFAULTS.snowbiomes),
				jungles: bool(V6_DEFAULTS.jungles),
				freqDesert: num(V6_DEFAULTS.freqDesert),
			}),
			{ ...V6_DEFAULTS },
		),
		pos: vec(0),
		show: z.catch(
			z.object({
				points: bool(DEFAULT_SHOW.points),
				names: bool(DEFAULT_SHOW.names),
				axes: bool(DEFAULT_SHOW.axes),
				grid: bool(DEFAULT_SHOW.grid),
				colors: bool(DEFAULT_SHOW.colors),
			}),
			{ ...DEFAULT_SHOW },
		),
	}),
	z.transform((s): BiomesSession => {
		const selected =
			Number.isInteger(s.selected) &&
			s.selected >= 0 &&
			s.selected < s.biomes.length
				? s.selected
				: s.biomes.length > 0
					? 0
					: -1;
		return { ...s, selected };
	}),
);

export const BIOMES_SESSION_FORMAT: DataFormat<BiomesSession> = {
	version: 1,
	schema: sessionSchema,
};

/** Whether a session matches what Reset produces, so there is nothing to lose */
export const isDefaultSession = (s: BiomesSession) =>
	JSON.stringify(s) === JSON.stringify(defaultSession());
