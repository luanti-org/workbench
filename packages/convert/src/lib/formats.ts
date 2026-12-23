// What flint convert turns into what, and the file names it needs. flint reads both formats from
// the file names it's given, so everything here works on names and extensions.

export interface OutputFormat {
	/** Extension without the dot */
	ext: string;
	label: string;
}

const SCHEMATICS: OutputFormat[] = [
	{ ext: 'mts', label: 'Luanti schematic (.mts)' },
	{ ext: 'we', label: 'WorldEdit (.we)' },
	{ ext: 'lua', label: 'aaschems (.lua)' },
	{ ext: 'zip', label: 'Blockexchange (.zip)' },
];

const MODEL_OUTPUTS: OutputFormat[] = [
	{ ext: 'glb', label: 'glTF binary (.glb, recommended)' },
	{ ext: 'gltf', label: 'glTF (.gltf)' },
];

/** Outputs per input extension, the preferred one first. Mirrors `supported()` in the wasm. */
const OUTPUTS: Record<string, OutputFormat[]> = {
	b3d: MODEL_OUTPUTS,
	x: MODEL_OUTPUTS,
	obj: [{ ext: 'lua', label: 'Node box (.lua)' }],
	tr: [{ ext: 'po', label: 'Gettext (.po)' }],
	// a schematic also converts to its own format, which renames it; that goes last
	...Object.fromEntries(
		SCHEMATICS.map((self) => [
			self.ext,
			[
				...SCHEMATICS.filter((s) => s !== self),
				{ ...self, label: `${self.label}, renamed` },
			],
		]),
	),
};

/** Schematic formats, which all convert to each other; .mts is Luanti's own */
export const SCHEMATIC_EXTENSIONS = SCHEMATICS.map((s) => s.ext);

/** For a file input's `accept` that takes only schematics */
export const SCHEMATIC_ACCEPT = SCHEMATIC_EXTENSIONS.map((e) => `.${e}`).join(
	',',
);

/** Every extension flint converts from, without the dot */
export const INPUT_EXTENSIONS = Object.keys(OUTPUTS);

/** For a file input's `accept` */
export const ACCEPT = INPUT_EXTENSIONS.map((e) => `.${e}`).join(',');

/** The last part of a path, whichever separator it uses */
export function baseName(name: string): string {
	return name.split(/[\\/]/).pop() ?? '';
}

/** Lower-case extension of a file name without the dot, or '' when it has none */
export function extensionOf(name: string): string {
	const base = baseName(name);
	const dot = base.lastIndexOf('.');
	return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

/** The file name without its last extension */
export function stemOf(name: string): string {
	const base = baseName(name);
	const dot = base.lastIndexOf('.');
	return dot > 0 ? base.slice(0, dot) : base;
}

/** Formats a file can be converted to, preferred first; empty when flint can't read it */
export function outputsFor(inputName: string): OutputFormat[] {
	return OUTPUTS[extensionOf(inputName)] ?? [];
}

/** Whether flint reads the file as a schematic (a .lua input is always an aaschems schematic) */
export function isSchematic(name: string): boolean {
	return SCHEMATIC_EXTENSIONS.includes(extensionOf(name));
}

/** Whether the scale option applies, which flint only allows for .obj */
export function takesScale(inputName: string): boolean {
	return extensionOf(inputName) === 'obj';
}

/**
 * The default output name: the input's stem with the new extension. For .tr files this keeps
 * `<textdomain>.<lang>`, and for schematics the stem becomes the schematic's name.
 */
export function outputName(inputName: string, outputExt: string): string {
	return `${stemOf(inputName)}.${outputExt}`;
}

export type ScaleResult =
	| { ok: true; scale: number | undefined }
	| { ok: false; error: string };

/** Parses the scale field: blank means flint's default, otherwise a positive number */
export function parseScale(text: string): ScaleResult {
	const trimmed = text.trim();
	if (trimmed === '') return { ok: true, scale: undefined };
	const scale = Number(trimmed);
	if (!Number.isFinite(scale) || scale <= 0) {
		return { ok: false, error: 'Scale must be a positive number' };
	}
	return { ok: true, scale };
}

/** A media type for the download, so browsers don't guess */
export function mimeType(outputName: string): string {
	switch (extensionOf(outputName)) {
		case 'glb':
			return 'model/gltf-binary';
		case 'gltf':
			return 'model/gltf+json';
		case 'zip':
			return 'application/zip';
		case 'lua':
		case 'po':
		case 'we':
			return 'text/plain';
		default:
			return 'application/octet-stream';
	}
}
