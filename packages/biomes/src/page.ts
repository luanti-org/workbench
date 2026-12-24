import { downloadTextFile } from '@workbench/storage/browser';
import { createSessionStore } from '@workbench/storage/session';
import {
	type Biome,
	biomesAt,
	displayName,
	makeBiome,
	nearestBiome,
	nextBiomeName,
	PALETTE,
	VALUE_LIMIT,
} from './lib/biomes';
import {
	type ExportFormat,
	exportBiomes,
	FORMATS,
	importBiomes,
} from './lib/formats';
import {
	type BiomeMode,
	climateRanges,
	cloneNoise,
	DEFAULT_NOISE,
	NOISE_SETTING,
	type NoiseParams,
	type Range,
} from './lib/noise';
import {
	decimalsFor,
	formatValue,
	type Plot,
	pickPoint,
	rangeProblem,
	roundFor,
	toValue,
} from './lib/plot';
import {
	BIOMES_SESSION_FORMAT,
	BIOMES_TOOL,
	type BiomesSession,
	defaultSession,
	isDefaultSession,
	type ShowOptions,
} from './lib/session';
import { v6BiomeAt, v6Info } from './lib/v6';
import { voronoiCells } from './lib/voronoi';
import { DiagramRenderer } from './renderer';

/** How close (CSS px) a pointer must come to a point to pick it */
const PICK_MOUSE = 20;
const PICK_TOUCH = 32;
/** How far (CSS px) a pointer moves before a press on a point becomes a drag */
const DRAG_THRESHOLD = 3;
/** Smallest diagram side (CSS px) */
const MIN_SIZE = 120;

function must<T extends Element>(
	selector: string,
	root: ParentNode = document,
): T {
	const el = root.querySelector<T>(selector);
	if (!el) throw new Error(`biome visualizer: missing ${selector}`);
	return el;
}

const clamp = (v: number, lo: number, hi: number) =>
	Math.min(hi, Math.max(lo, v));

/** A number input's value, or null while it doesn't hold a usable number */
function numberOf(input: HTMLInputElement): number | null {
	const v = input.valueAsNumber;
	if (!Number.isFinite(v)) return null;
	if (input.min !== '' && v < Number(input.min)) return null;
	if (input.max !== '' && v > Number(input.max)) return null;
	return v;
}

/** Set an input's value unless the user is typing in it */
function setValue(input: HTMLInputElement, value: string | number) {
	if (document.activeElement === input) return;
	input.value = String(value);
}

export function mountVisualizer() {
	const frame = must<HTMLElement>('#plot-frame');
	const canvas = must<HTMLCanvasElement>('#plot');
	const stats = must<HTMLElement>('#stats');
	const hover = must<HTMLElement>('#hover');
	const modeButtons =
		document.querySelectorAll<HTMLButtonElement>('[data-mode]');
	const biomeList = must<HTMLUListElement>('#biome-list');
	const biomeListEmpty = must<HTMLElement>('#biome-list-empty');
	const rowTemplate = must<HTMLTemplateElement>('#biome-row');
	const addBtn = must<HTMLButtonElement>('#add-biome');
	const removeBtn = must<HTMLButtonElement>('#remove-biome');
	const biomeNone = must<HTMLElement>('#biome-none');
	const biomeForm = must<HTMLFormElement>('#biome-form');
	const swatches = document.querySelectorAll<HTMLButtonElement>('[data-color]');
	const v6Snow = must<HTMLInputElement>('#v6-snowbiomes');
	const v6Jungles = must<HTMLInputElement>('#v6-jungles');
	const v6FreqDesert = must<HTMLInputElement>('#v6-freq-desert');
	const posInputs = document.querySelectorAll<HTMLInputElement>('[data-pos]');
	const showInputs = document.querySelectorAll<HTMLInputElement>('[data-show]');
	const noiseInputs =
		document.querySelectorAll<HTMLInputElement>('[data-noise]');
	const noiseRangeEl = must<HTMLElement>('#noise-range');
	const importText = must<HTMLTextAreaElement>('#import-text');
	const importFile = must<HTMLInputElement>('#import-file');
	const importMessage = must<HTMLElement>('#import-message');
	const exportFormat = must<HTMLSelectElement>('#export-format');
	const exportOutput = must<HTMLElement>('#export-output code');
	const exportNote = must<HTMLElement>('#export-note');
	const resetDialog = must<HTMLDialogElement>('#reset-session-dialog');

	const renderer = new DiagramRenderer(canvas);
	const session = createSessionStore<BiomesSession>({
		tool: BIOMES_TOOL,
		format: BIOMES_SESSION_FORMAT,
	});
	session.bindFlush();

	let state: BiomesSession = session.load() ?? defaultSession();
	let plot: Plot = {
		heat: { min: 0, max: 1 },
		humidity: { min: 0, max: 1 },
		width: MIN_SIZE,
		height: MIN_SIZE,
	};
	/** Why the ranges can't be drawn, or null */
	let problem: string | null = null;
	/** Shown instead of the diagram: the problem, or that there are no biomes to draw */
	let message: string | null = null;
	let sized = false;
	/** Where the pointer is over the diagram, so the readout follows changes; null when away */
	let hoverAt: readonly [number, number] | null = null;
	/** Indices of the biomes at the viewed position */
	let visible: number[] = [];

	const pointsMode = () => state.mode === 'points';
	const selectedBiome = (): Biome | null =>
		state.biomes[state.selected] ?? null;
	/** Whether points can be picked and dragged on the diagram */
	const interactive = () =>
		pointsMode() && state.show.points && message === null;

	// ---- drawing ---------------------------------------------------------------

	function draw() {
		const ranges = climateRanges(state.mode, state.noise[state.mode]);
		plot = { ...plot, heat: ranges.heat, humidity: ranges.humidity };
		problem = rangeProblem(ranges.heat, ranges.humidity);
		message = problem;
		visible = pointsMode() ? biomesAt(state.biomes, state.pos) : [];
		if (message === null && pointsMode() && visible.length === 0) {
			message =
				state.biomes.length === 0
					? 'No biomes.'
					: 'No biomes at this position.';
		}
		const cells =
			message === null && pointsMode()
				? voronoiCells(
						visible.map((i) => state.biomes[i]),
						ranges.heat,
						ranges.humidity,
					)
				: [];
		renderer.draw({
			plot,
			mode: state.mode,
			show: state.show,
			message,
			biomes: state.biomes,
			visible,
			cells,
			selected: state.selected,
			v6: state.v6,
		});

		// the exact ends, not rounded like the cursor readout: -37.5 … 137.5
		const exact = (v: number) => String(Number(v.toPrecision(6)));
		const range = (r: Range) => `${exact(r.min)} … ${exact(r.max)}`;
		const lines = [
			`heat      ${range(ranges.heat)}`,
			`humidity  ${range(ranges.humidity)}`,
		];
		if (pointsMode()) {
			const { x, y, z } = state.pos;
			lines.unshift(`at XYZ    ${x}, ${y}, ${z}`);
			lines.push(`biomes    ${visible.length} of ${state.biomes.length} here`);
		}
		stats.textContent = lines.join('\n');
		noiseRangeEl.textContent = `heat ${range(ranges.heat)}\nhumidity ${range(ranges.humidity)}`;
	}

	/** Fit the largest square the frame has room for */
	function resize() {
		const style = getComputedStyle(frame);
		const w =
			frame.clientWidth -
			Number.parseFloat(style.paddingLeft) -
			Number.parseFloat(style.paddingRight);
		const h =
			frame.clientHeight -
			Number.parseFloat(style.paddingTop) -
			Number.parseFloat(style.paddingBottom);
		const size = Math.max(MIN_SIZE, Math.floor(Math.min(w, h)));
		if (sized && size === plot.width) return;
		sized = true;
		plot = { ...plot, width: size, height: size };
		renderer.resize(size, size);
		draw();
	}
	new ResizeObserver(resize).observe(frame);

	// ---- panels ----------------------------------------------------------------

	function renderList() {
		const here = new Set(visible);
		const rows = state.biomes.map((b, i) => {
			const row = rowTemplate.content.firstElementChild?.cloneNode(
				true,
			) as HTMLLIElement;
			const btn = must<HTMLButtonElement>('button', row);
			must<HTMLElement>('[data-swatch]', row).style.backgroundColor =
				PALETTE[b.color];
			must('[data-name]', row).textContent = displayName(b);
			must('[data-point]', row).textContent = `${b.heat}, ${b.humidity}`;
			btn.setAttribute('aria-pressed', String(i === state.selected));
			if (!here.has(i)) {
				btn.dataset.absent = '';
				btn.title = 'Not at the viewed world position';
			}
			btn.addEventListener('click', () => select(i));
			return row;
		});
		biomeList.replaceChildren(...rows);
		biomeListEmpty.classList.toggle('hidden', state.biomes.length > 0);
		biomeList
			.querySelector('[aria-pressed="true"]')
			?.scrollIntoView({ block: 'nearest' });
	}

	function writeBiomeForm() {
		const b = selectedBiome();
		biomeForm.hidden = b === null;
		biomeNone.hidden = b !== null;
		removeBtn.disabled = b === null;
		if (!b) return;
		const field = (name: string) =>
			biomeForm.elements.namedItem(name) as HTMLInputElement;
		setValue(field('name'), b.name);
		setValue(field('heat'), b.heat);
		setValue(field('humidity'), b.humidity);
		for (const axis of ['x', 'y', 'z'] as const) {
			setValue(field(`min.${axis}`), b.min[axis]);
			setValue(field(`max.${axis}`), b.max[axis]);
		}
		for (const s of swatches) {
			s.setAttribute(
				'aria-pressed',
				String(Number(s.dataset.color) === b.color),
			);
		}
	}

	function writeSettings() {
		for (const btn of modeButtons) {
			const on = btn.dataset.mode === state.mode;
			btn.setAttribute('aria-pressed', String(on));
			btn.classList.toggle('btn-primary', on);
		}
		for (const el of document.querySelectorAll<HTMLElement>(
			'[data-mode-only]',
		)) {
			el.hidden = el.dataset.modeOnly !== state.mode;
		}
		v6Snow.checked = state.v6.snowbiomes;
		v6Jungles.checked = state.v6.snowbiomes || state.v6.jungles;
		v6Jungles.disabled = state.v6.snowbiomes;
		setValue(v6FreqDesert, state.v6.freqDesert);
		v6FreqDesert.disabled = state.v6.snowbiomes;
		for (const input of posInputs) {
			setValue(input, state.pos[input.dataset.pos as 'x' | 'y' | 'z']);
		}
		for (const input of showInputs) {
			input.checked = state.show[input.dataset.show as keyof ShowOptions];
		}
		const noise = state.noise[state.mode];
		for (const input of noiseInputs) {
			const [which, key] = (input.dataset.noise ?? '').split('.') as [
				'heat' | 'humidity',
				keyof NoiseParams,
			];
			if (key === 'absvalue') input.checked = noise[which].absvalue;
			else setValue(input, noise[which][key] as number);
		}
		for (const el of document.querySelectorAll<HTMLElement>(
			'[data-noise-setting]',
		)) {
			el.textContent =
				NOISE_SETTING[state.mode][
					el.dataset.noiseSetting as 'heat' | 'humidity'
				];
		}
	}

	function renderExport() {
		const format = exportFormat.value as ExportFormat;
		exportOutput.textContent =
			exportBiomes(format, state.biomes) || '-- no biomes';
		exportNote.textContent =
			format === 'lua'
				? 'Points and bounds only: add the nodes (node_top, node_filler...) yourself.'
				: format === 'amidst'
					? 'Amidst profiles have no X/Z bounds; those are left out.'
					: 'Includes colors, so the diagram looks the same when imported again.';
	}

	/** Redraw and save after the state changed */
	function commit({ form = false, settings = false } = {}) {
		draw();
		renderList();
		renderExport();
		if (form) writeBiomeForm();
		if (settings) writeSettings();
		if (hoverAt) showHover(...hoverAt);
		session.scheduleSave(() => state);
	}

	function renderAll() {
		commit({ form: true, settings: true });
	}

	// ---- biomes ----------------------------------------------------------------

	function select(index: number) {
		state.selected = index;
		commit({ form: true });
	}

	function addBiome(heat: number, humidity: number) {
		const color = state.biomes.length % PALETTE.length;
		const b = makeBiome(nextBiomeName(state.biomes), heat, humidity, color);
		state.biomes.push(b);
		state.selected = state.biomes.length - 1;
		commit({ form: true });
	}

	addBtn.addEventListener('click', () => {
		// somewhere random in what's drawn
		const { heat, humidity } = plot;
		const lo = (r: Range) => Math.max(-VALUE_LIMIT, r.min);
		const hi = (r: Range) => Math.min(VALUE_LIMIT, r.max);
		const pick = (r: Range) =>
			roundFor(r, lo(r) + Math.random() * (hi(r) - lo(r)));
		addBiome(pick(heat), pick(humidity));
	});

	removeBtn.addEventListener('click', () => {
		if (!selectedBiome()) return;
		state.biomes.splice(state.selected, 1);
		state.selected = Math.min(state.selected, state.biomes.length - 1);
		commit({ form: true });
	});

	biomeForm.addEventListener('submit', (e) => e.preventDefault());

	biomeForm.addEventListener('input', (e) => {
		const b = selectedBiome();
		const input = e.target as HTMLInputElement;
		if (!b) return;
		if (input.name === 'name') {
			b.name = input.value;
			commit();
			return;
		}
		const v = numberOf(input);
		if (v === null) return;
		if (input.name === 'heat' || input.name === 'humidity') {
			b[input.name] = v;
		} else {
			const [which, axis] = input.name.split('.') as [
				'min' | 'max',
				'x' | 'y' | 'z',
			];
			b[which][axis] = Math.trunc(v);
		}
		commit();
	});

	// An input left empty or out of range goes back to what the biome holds
	biomeForm.addEventListener('change', () => writeBiomeForm());
	biomeForm.addEventListener('focusout', () => queueMicrotask(writeBiomeForm));

	for (const s of swatches) {
		s.addEventListener('click', () => {
			const b = selectedBiome();
			if (!b) return;
			b.color = Number(s.dataset.color);
			commit({ form: true });
		});
	}

	// ---- mode, v6, view, noise ---------------------------------------------------

	for (const btn of modeButtons) {
		btn.addEventListener('click', () => {
			state.mode = btn.dataset.mode as BiomeMode;
			commit({ settings: true });
		});
	}

	v6Snow.addEventListener('change', () => {
		state.v6.snowbiomes = v6Snow.checked;
		commit({ settings: true });
	});
	v6Jungles.addEventListener('change', () => {
		state.v6.jungles = v6Jungles.checked;
		commit({ settings: true });
	});
	v6FreqDesert.addEventListener('input', () => {
		const v = numberOf(v6FreqDesert);
		if (v === null) return;
		state.v6.freqDesert = v;
		commit();
	});
	v6FreqDesert.addEventListener('change', () => writeSettings());

	for (const input of posInputs) {
		input.addEventListener('input', () => {
			const v = numberOf(input);
			if (v === null) return;
			state.pos[input.dataset.pos as 'x' | 'y' | 'z'] = Math.trunc(v);
			commit();
		});
		input.addEventListener('change', () => writeSettings());
	}

	for (const input of showInputs) {
		input.addEventListener('change', () => {
			state.show[input.dataset.show as keyof ShowOptions] = input.checked;
			commit();
		});
	}

	for (const input of noiseInputs) {
		const [which, key] = (input.dataset.noise ?? '').split('.') as [
			'heat' | 'humidity',
			keyof NoiseParams,
		];
		if (key === 'absvalue') {
			input.addEventListener('change', () => {
				state.noise[state.mode][which].absvalue = input.checked;
				commit();
			});
			continue;
		}
		input.addEventListener('input', () => {
			const v = numberOf(input);
			if (v === null) return;
			state.noise[state.mode][which][key] = (
				key === 'octaves' ? Math.trunc(v) : v
			) as never;
			commit();
		});
		input.addEventListener('change', () => writeSettings());
	}

	must('#noise-reset').addEventListener('click', () => {
		state.noise[state.mode] = cloneNoise(DEFAULT_NOISE[state.mode]);
		commit({ settings: true });
	});

	// ---- diagram interaction ---------------------------------------------------

	const local = (e: MouseEvent) => {
		const r = canvas.getBoundingClientRect();
		return [e.clientX - r.left, e.clientY - r.top] as const;
	};

	const visiblePoints = () => visible.map((i) => state.biomes[i]);

	/** The visible point under (x, y), as an index into state.biomes, or -1 */
	function pointAt(x: number, y: number, touch: boolean) {
		if (!interactive()) return -1;
		const hit = pickPoint(
			plot,
			visiblePoints(),
			x,
			y,
			touch ? PICK_TOUCH : PICK_MOUSE,
		);
		return hit < 0 ? -1 : visible[hit];
	}

	function hideHover() {
		hoverAt = null;
		hover.classList.add('hidden');
	}

	function showHover(x: number, y: number) {
		hoverAt = [x, y];
		if (message !== null) {
			hover.classList.add('hidden');
			return;
		}
		const [heat, humidity] = toValue(plot, x, y);
		let what: string;
		if (pointsMode()) {
			const i = nearestBiome(state.biomes, visible, heat, humidity);
			what = i < 0 ? '' : displayName(state.biomes[i]);
		} else {
			what = v6Info(v6BiomeAt(state.v6, heat, humidity)).label;
		}
		hover.textContent = `heat ${formatValue(plot.heat, heat)}  humidity ${formatValue(plot.humidity, humidity)}  →  ${what}`;
		hover.classList.remove('hidden');
	}

	function updateCursor(x: number, y: number, touch = false) {
		canvas.style.cursor = drag?.active
			? 'grabbing'
			: pointAt(x, y, touch) >= 0
				? 'grab'
				: 'crosshair';
	}

	let drag: {
		index: number;
		pointerId: number;
		x: number;
		y: number;
		active: boolean;
	} | null = null;

	canvas.addEventListener('pointerdown', (e) => {
		if (e.button !== 0) return;
		const [x, y] = local(e);
		const index = pointAt(x, y, e.pointerType === 'touch');
		if (index < 0) return;
		if (index !== state.selected) select(index);
		drag = { index, pointerId: e.pointerId, x, y, active: false };
		canvas.setPointerCapture(e.pointerId);
		e.preventDefault();
		canvas.focus({ preventScroll: true });
	});

	canvas.addEventListener('pointermove', (e) => {
		const [x, y] = local(e);
		if (drag && e.pointerId === drag.pointerId) {
			if (
				!drag.active &&
				Math.hypot(x - drag.x, y - drag.y) >= DRAG_THRESHOLD
			) {
				drag.active = true;
			}
			if (drag.active) {
				const b = state.biomes[drag.index];
				const [heat, humidity] = toValue(
					plot,
					clamp(x, 0, plot.width),
					clamp(y, 0, plot.height),
				);
				b.heat = clamp(roundFor(plot.heat, heat), -VALUE_LIMIT, VALUE_LIMIT);
				b.humidity = clamp(
					roundFor(plot.humidity, humidity),
					-VALUE_LIMIT,
					VALUE_LIMIT,
				);
				commit({ form: true });
			}
		}
		if (e.pointerType !== 'touch' || drag?.active) showHover(x, y);
		updateCursor(x, y, e.pointerType === 'touch');
	});

	const endDrag = (e: PointerEvent) => {
		if (!drag || e.pointerId !== drag.pointerId) return;
		drag = null;
		session.flush();
		const [x, y] = local(e);
		updateCursor(x, y);
		if (e.pointerType === 'touch') hideHover();
	};
	canvas.addEventListener('pointerup', endDrag);
	canvas.addEventListener('pointercancel', endDrag);
	canvas.addEventListener('pointerleave', () => {
		if (!drag) hideHover();
	});

	canvas.addEventListener('dblclick', (e) => {
		// adding also works on an empty diagram, just not one whose ranges can't be drawn
		if (!pointsMode() || problem !== null) return;
		const [x, y] = local(e);
		if (pointAt(x, y, false) >= 0) return;
		const [heat, humidity] = toValue(plot, x, y);
		addBiome(roundFor(plot.heat, heat), roundFor(plot.humidity, humidity));
	});

	canvas.addEventListener('keydown', (e) => {
		const b = selectedBiome();
		if (!b || !pointsMode()) return;
		const dirs: Record<string, [number, number]> = {
			ArrowLeft: [-1, 0],
			ArrowRight: [1, 0],
			ArrowUp: [0, 1],
			ArrowDown: [0, -1],
		};
		const dir = dirs[e.key];
		if (!dir) return;
		e.preventDefault();
		// the smallest step shown for the range
		const step = (r: Range) => 10 ** -decimalsFor(r) * (e.shiftKey ? 10 : 1);
		b.heat = clamp(
			roundFor(plot.heat, b.heat + dir[0] * step(plot.heat)),
			-VALUE_LIMIT,
			VALUE_LIMIT,
		);
		b.humidity = clamp(
			roundFor(plot.humidity, b.humidity + dir[1] * step(plot.humidity)),
			-VALUE_LIMIT,
			VALUE_LIMIT,
		);
		commit({ form: true });
	});

	// ---- import / export -------------------------------------------------------

	function runImport(text: string) {
		const result = importBiomes(text);
		importMessage.classList.toggle('text-error', !result.ok);
		importMessage.classList.toggle('text-success', result.ok);
		if (!result.ok) {
			importMessage.textContent = `Import failed. ${result.error}`;
			return;
		}
		state.biomes = result.biomes;
		state.selected = result.biomes.length > 0 ? 0 : -1;
		const n = result.biomes.length;
		importMessage.textContent = `Imported ${n} ${n === 1 ? 'biome' : 'biomes'} from ${FORMATS[result.format].label}.`;
		commit({ form: true });
	}

	must('#import-apply').addEventListener('click', () =>
		runImport(importText.value),
	);
	importFile.addEventListener('change', async () => {
		const file = importFile.files?.[0];
		importFile.value = '';
		if (!file) return;
		importText.value = await file.text();
		runImport(importText.value);
	});

	exportFormat.addEventListener('change', renderExport);

	must('#export-copy').addEventListener('click', async (e) => {
		const btn = e.currentTarget as HTMLButtonElement;
		try {
			await navigator.clipboard.writeText(exportOutput.textContent ?? '');
			btn.classList.add('btn-success');
			setTimeout(() => btn.classList.remove('btn-success'), 1000);
		} catch {
			// clipboard refused (insecure context or permissions); select it for a manual copy
			getSelection()?.selectAllChildren(exportOutput);
		}
	});

	must('#export-download').addEventListener('click', () => {
		const format = exportFormat.value as ExportFormat;
		const f = FORMATS[format];
		downloadTextFile(
			`biomes.${f.extension}`,
			exportBiomes(format, state.biomes),
			f.mime,
		);
	});

	// ---- reset -------------------------------------------------------------------

	function reset() {
		session.clear();
		state = defaultSession();
		importMessage.textContent = '';
		renderAll();
	}
	must('#session-reset').addEventListener('click', () => {
		if (isDefaultSession(state)) reset();
		else resetDialog.showModal();
	});
	must('#reset-session-confirm').addEventListener('click', () => {
		resetDialog.close();
		reset();
	});

	// ---- init --------------------------------------------------------------------

	resize();
	renderAll();
}
