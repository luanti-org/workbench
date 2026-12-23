// The schematic viewer's page controller. Expects the markup from Viewer.astro.
//
// Any schematic flint reads is converted to .mts in the converter's worker, then parsed here. The
// original file is kept, so export converts from it rather than from the .mts.

import { Converter } from '@workbench/convert/converter';
import {
	baseName,
	extensionOf,
	isSchematic,
	mimeType,
	outputsFor,
	SCHEMATIC_EXTENSIONS,
	stemOf,
} from '@workbench/convert/lib/formats';
import { loadColorMap } from './colormapping-loader';
import type { ColorMap } from './lib/colormapping';
import {
	colorFor,
	colorSource,
	HIDDEN_BY_DEFAULT,
	isTransparent,
} from './lib/colors';
import { EXAMPLE_NAME, exampleWorldEdit } from './lib/example';
import {
	indexOf,
	isForcePlaced,
	PROB_ALWAYS,
	parseMts,
	probabilityOf,
	type Schematic,
} from './lib/mts';
import {
	computeView,
	countByName,
	type Hit,
	raycast,
	type View,
} from './lib/scene';
import { SchematicRenderer } from './renderer';

interface Loaded {
	/** The file as opened, for export */
	fileName: string;
	source: Uint8Array;
	schematic: Schematic;
	counts: Uint32Array;
	colors: string[];
	transparent: boolean[];
	shown: boolean[];
	/** Per name index: the user picked this color, so mapped colors arriving late leave it */
	edited: boolean[];
	rows: HTMLLIElement[];
}

const nf = new Intl.NumberFormat();

function must<T extends Element>(
	selector: string,
	root: ParentNode = document,
): T {
	const el = root.querySelector<T>(selector);
	if (!el) throw new Error(`schematic viewer: missing ${selector}`);
	return el;
}

const percent = (prob: number) =>
	prob === PROB_ALWAYS
		? '100%'
		: `${Math.round((prob / PROB_ALWAYS) * 1000) / 10}%`;

function setList(ul: HTMLElement, items: string[]) {
	ul.replaceChildren(
		...items.map((text) => {
			const li = document.createElement('li');
			li.textContent = text;
			return li;
		}),
	);
}

export function mountViewer() {
	const frame = must<HTMLElement>('#viewer-frame');
	const stats = must<HTMLElement>('#stats');
	const busy = must<HTMLElement>('#busy');
	const hoverEl = must<HTMLElement>('#hover');
	const empty = must<HTMLElement>('#empty');
	const loadError = must<HTMLElement>('#load-error');
	const layer = must<HTMLInputElement>('#layer');
	const layerOutput = must<HTMLOutputElement>('#layer-output');
	const singleLayer = must<HTMLInputElement>('#single-layer');
	const layerChance = must<HTMLElement>('#layer-chance');
	const neverPlaced = must<HTMLInputElement>('#never-placed');
	const nodeList = must<HTMLUListElement>('#node-list');
	const nodeFilter = must<HTMLInputElement>('#node-filter');
	const nodeEmpty = must<HTMLElement>('#node-empty');
	const rowTemplate = must<HTMLTemplateElement>('#node-row');
	const inspect = must<HTMLElement>('#inspect');
	const inspectEmpty = must<HTMLElement>('#inspect-empty');
	const inspectFocus = must<HTMLButtonElement>('#inspect-focus');
	const exportFormat = must<HTMLSelectElement>('#export-format');
	const exportName = must<HTMLInputElement>('#export-name');
	const exportExt = must<HTMLElement>('#export-ext');
	const exportBtn = must<HTMLButtonElement>('#export');
	const exportStatus = must<HTMLElement>('#export-status');
	const exportWarnings = must<HTMLUListElement>('#export-warnings');
	const lua = must<HTMLElement>('#lua code');

	const renderer = new SchematicRenderer(must('#viewer'));
	const converter = new Converter();

	/** The colormapping data, once fetched; until then colors are guessed */
	let colorMap: ColorMap | undefined;
	loadColorMap().then((map) => {
		if (map.size === 0) return;
		colorMap = map;
		applyColorMap();
	});

	let loaded: Loaded | null = null;
	let view: View | null = null;
	let focus: number | null = null;
	let selected: Hit | null = null;
	/** Bumped per load, so a slow load can't replace a newer one */
	let loadGeneration = 0;
	let exportGeneration = 0;

	// ---- loading ---------------------------------------------------------------

	const showLoadError = (message: string | null) => {
		loadError.textContent = message ?? '';
		loadError.classList.toggle('hidden', message === null);
	};

	async function toMts(fileName: string, bytes: Uint8Array) {
		if (extensionOf(fileName) === 'mts') return { mts: bytes, warnings: [] };
		const result = await converter.convert({
			inputName: fileName,
			outputName: `${stemOf(fileName)}.mts`,
			// the converter takes ownership of what it's given
			bytes: bytes.slice().buffer,
		});
		return { mts: result.bytes, warnings: result.warnings };
	}

	async function load(name: string, bytes: Uint8Array) {
		const fileName = baseName(name);
		const generation = ++loadGeneration;
		showLoadError(null);
		if (!isSchematic(fileName)) {
			const list = SCHEMATIC_EXTENSIONS.map((e) => `.${e}`).join(', ');
			showLoadError(
				`Can't open ${fileName}: the viewer reads ${list} schematics.`,
			);
			return;
		}
		busy.classList.remove('hidden');
		try {
			const { mts, warnings } = await toMts(fileName, bytes);
			const schematic = await parseMts(mts);
			if (generation !== loadGeneration) return;
			show(fileName, bytes, schematic, warnings);
		} catch (err) {
			if (generation !== loadGeneration) return;
			const message = err instanceof Error ? err.message : String(err);
			showLoadError(`Can't open ${fileName}: ${message}`);
		} finally {
			if (generation === loadGeneration) busy.classList.add('hidden');
		}
	}

	async function loadFile(file: File) {
		await load(file.name, new Uint8Array(await file.arrayBuffer()));
	}

	function show(
		fileName: string,
		source: Uint8Array,
		schematic: Schematic,
		warnings: string[],
	) {
		const { names, size } = schematic;
		loaded = {
			fileName,
			source,
			schematic,
			counts: countByName(schematic),
			colors: names.map((n) => colorFor(n, colorMap)),
			transparent: names.map((n) => isTransparent(n, colorMap)),
			edited: names.map(() => false),
			shown: names.map((n) => !HIDDEN_BY_DEFAULT.has(n)),
			rows: [],
		};
		focus = null;
		selected = null;
		renderer.setFocus(null);
		renderer.setSelected(null);

		for (const el of document.querySelectorAll('[data-needs-schematic]')) {
			el.classList.remove('hidden');
			el.classList.add('flex');
		}
		for (const el of document.querySelectorAll('[data-placeholder]')) {
			el.classList.add('hidden');
		}
		empty.classList.add('hidden');

		const volume = size.x * size.y * size.z;
		must('#info-file').textContent = fileName;
		must<HTMLElement>('#info-file').title = fileName;
		must('#info-size').textContent = `${size.x} × ${size.y} × ${size.z}`;
		must('#info-nodes').textContent = nf.format(volume);
		must('#info-names').textContent = nf.format(names.length);
		setList(must('#load-warnings'), warnings);

		layer.max = String(size.y - 1);
		layer.value = String(size.y - 1);
		singleLayer.checked = false;
		neverPlaced.checked = false;

		buildNodeList();
		buildExport();
		showInspect(null);
		update(true);
	}

	// ---- view ----------------------------------------------------------------

	let updateQueued = false;
	/** Recomputes what's drawn, at most once a frame */
	function scheduleUpdate() {
		if (updateQueued) return;
		updateQueued = true;
		requestAnimationFrame(() => {
			updateQueued = false;
			update(false);
		});
	}

	function update(recenter: boolean) {
		if (!loaded) return;
		const { schematic, shown, transparent, colors } = loaded;
		const top = Number(layer.value);
		layerOutput.textContent = `${top} of ${schematic.size.y - 1}`;
		const slice = schematic.sliceProb[top];
		layerChance.textContent =
			slice === PROB_ALWAYS
				? ''
				: `Layer ${top} is placed with a ${percent(slice)} chance.`;

		view = computeView(schematic, {
			shown,
			// while a name is highlighted, the rest are faded and mustn't bury it
			transparent:
				focus === null ? transparent : transparent.map((_, id) => id !== focus),
			yMin: singleLayer.checked ? top : 0,
			yMax: top,
			showNeverPlaced: neverPlaced.checked,
		});
		renderer.setScene(
			{ size: schematic.size, drawn: view.drawn, colors, transparent },
			recenter,
		);
		const { size } = schematic;
		stats.textContent = `${size.x}×${size.y}×${size.z}  ${nf.format(view.shownCount)} shown  ${nf.format(view.drawnCount)} drawn`;
		stats.classList.remove('hidden');

		// a pinned node that's no longer shown can't stay pinned
		if (
			selected &&
			!view.shown[indexOf(size, selected.x, selected.y, selected.z)]
		) {
			selected = null;
			renderer.setSelected(null);
			showInspect(null);
		}
	}

	renderer.pick = (origin, dir) =>
		loaded && view
			? raycast(loaded.schematic.size, view.shown, origin, dir)
			: null;

	const describe = (hit: Hit) => {
		if (!loaded) return null;
		const { schematic } = loaded;
		const i = indexOf(schematic.size, hit.x, hit.y, hit.z);
		const p1 = schematic.param1[i];
		return {
			id: schematic.content[i],
			name: schematic.names[schematic.content[i]],
			prob: probabilityOf(p1),
			force: isForcePlaced(p1),
			param2: schematic.param2[i],
			slice: schematic.sliceProb[hit.y],
		};
	};

	renderer.onHover = (hit) => {
		const d = hit && describe(hit);
		if (!hit || !d) {
			hoverEl.classList.add('hidden');
			if (!selected) showInspect(null);
			return;
		}
		const parts = [`${d.name}`, `(${hit.x}, ${hit.y}, ${hit.z})`];
		if (d.param2) parts.push(`param2 ${d.param2}`);
		if (d.prob !== PROB_ALWAYS) parts.push(`${percent(d.prob)} chance`);
		if (d.force) parts.push('force place');
		hoverEl.textContent = parts.join('  ·  ');
		hoverEl.classList.remove('hidden');
		if (!selected) showInspect(hit);
	};

	renderer.onClick = (hit) => {
		selected = hit;
		renderer.setSelected(hit);
		showInspect(hit);
		if (hit) {
			frame
				.closest('#tool-workspace')
				?.dispatchEvent(
					new CustomEvent('tool:set-tab', { detail: { tab: 'inspect' } }),
				);
		}
	};

	function showInspect(hit: Hit | null) {
		const d = hit && describe(hit);
		inspect.classList.toggle('hidden', !d);
		inspect.classList.toggle('grid', !!d);
		inspectEmpty.classList.toggle('hidden', !!d);
		inspectFocus.classList.toggle('hidden', !d);
		if (!hit || !d) return;
		const field = (name: string, text: string) => {
			must(`[data-field="${name}"]`, inspect).textContent = text;
		};
		field('name', d.name);
		field('pos', `${hit.x}, ${hit.y}, ${hit.z}`);
		field('chance', `${percent(d.prob)} (${d.prob}/127)`);
		field('force', d.force ? 'yes' : 'no');
		field('param2', String(d.param2));
		field('slice', percent(d.slice));
		inspectFocus.dataset.id = String(d.id);
		inspectFocus.textContent =
			focus === d.id ? 'Stop highlighting' : 'Highlight this name';
	}

	inspectFocus.addEventListener('click', () => {
		const id = Number(inspectFocus.dataset.id);
		setFocus(focus === id ? null : id);
		inspectFocus.textContent =
			focus === id ? 'Stop highlighting' : 'Highlight this name';
	});

	function setFocus(id: number | null) {
		focus = id;
		renderer.setFocus(id);
		scheduleUpdate();
		loaded?.rows.forEach((row, i) => {
			const on = i === id;
			row.toggleAttribute('data-focused', on);
			must('[data-focus]', row).setAttribute('aria-pressed', String(on));
		});
	}

	layer.addEventListener('input', scheduleUpdate);
	singleLayer.addEventListener('change', scheduleUpdate);
	neverPlaced.addEventListener('change', scheduleUpdate);
	must('#fit').addEventListener('click', () => renderer.fitView());

	// ---- colors ----------------------------------------------------------------

	function describeColor(input: HTMLInputElement, name: string) {
		input.title =
			colorSource(name, colorMap) === 'mapped'
				? 'Color from luanti-golang/colormapping'
				: 'Color guessed from the name';
	}

	/** The mapped colors arrived after a schematic was shown: use them */
	function applyColorMap() {
		if (!loaded) return;
		const state = loaded;
		state.schematic.names.forEach((name, id) => {
			state.transparent[id] = isTransparent(name, colorMap);
			if (state.edited[id]) return;
			state.colors[id] = colorFor(name, colorMap);
			const input = must<HTMLInputElement>('[data-color]', state.rows[id]);
			input.value = state.colors[id];
			describeColor(input, name);
		});
		// see-through nodes changed, so what's buried may have too
		scheduleUpdate();
	}

	// ---- node list -------------------------------------------------------------

	function buildNodeList() {
		if (!loaded) return;
		const { counts, colors, shown } = loaded;
		const { names } = loaded.schematic;
		const state = loaded;
		state.rows = names.map((name, id) => {
			const fragment = rowTemplate.content.cloneNode(true) as DocumentFragment;
			const row = must<HTMLLIElement>('li', fragment);
			const visible = must<HTMLInputElement>('[data-visible]', row);
			const color = must<HTMLInputElement>('[data-color]', row);
			const label = must<HTMLButtonElement>('[data-focus]', row);
			visible.checked = shown[id];
			visible.setAttribute('aria-label', `Show ${name}`);
			color.value = colors[id];
			color.setAttribute('aria-label', `Preview color for ${name}`);
			describeColor(color, name);
			label.textContent = name;
			label.title = `Highlight ${name}`;
			must('[data-count]', row).textContent = nf.format(counts[id]);
			row.dataset.name = name.toLowerCase();

			visible.addEventListener('change', () => {
				state.shown[id] = visible.checked;
				scheduleUpdate();
			});
			color.addEventListener('input', () => {
				state.colors[id] = color.value;
				state.edited[id] = true;
				color.title = 'Your color';
				renderer.setColor(id, color.value);
			});
			label.addEventListener('click', () => setFocus(focus === id ? null : id));
			return row;
		});
		// most common first
		const order = names
			.map((_, id) => id)
			.sort((a, b) => counts[b] - counts[a]);
		nodeList.replaceChildren(...order.map((id) => state.rows[id]));
		nodeFilter.value = '';
		filterNodes();
	}

	function filterNodes() {
		const q = nodeFilter.value.trim().toLowerCase();
		let any = false;
		for (const row of loaded?.rows ?? []) {
			const match = !q || (row.dataset.name ?? '').includes(q);
			row.classList.toggle('hidden', !match);
			any ||= match;
		}
		nodeEmpty.classList.toggle('hidden', any);
	}

	/** Shows or hides every name the filter leaves visible */
	function setAllShown(on: boolean) {
		if (!loaded) return;
		loaded.rows.forEach((row, id) => {
			if (row.classList.contains('hidden') || !loaded) return;
			loaded.shown[id] = on;
			must<HTMLInputElement>('[data-visible]', row).checked = on;
		});
		scheduleUpdate();
	}

	nodeFilter.addEventListener('input', filterNodes);
	must('#show-all').addEventListener('click', () => setAllShown(true));
	must('#hide-all').addEventListener('click', () => setAllShown(false));

	// ---- export ----------------------------------------------------------------

	const currentExportName = () => {
		const stem =
			baseName(exportName.value.trim()) ||
			(loaded ? stemOf(loaded.fileName) : 'schematic');
		return `${stem}.${exportFormat.value}`;
	};

	function updateLua() {
		const stem =
			baseName(exportName.value.trim()) ||
			(loaded ? stemOf(loaded.fileName) : 'schematic');
		const size = loaded?.schematic.size;
		const sizeNote = size ? ` -- ${size.x}×${size.y}×${size.z}` : '';
		lua.textContent = [
			`local path = core.get_modpath(core.get_current_modname())`,
			`\t.. "/schematics/${stem}.mts"${sizeNote}`,
			'',
			'-- rotation "random", no replacements, force placement, centered on pos',
			`core.place_schematic(pos, path, "random", nil, true,`,
			`\t"place_center_x, place_center_z")`,
		].join('\n');
	}

	function resetExport() {
		exportGeneration++;
		exportStatus.textContent = '';
		setList(exportWarnings, []);
		exportBtn.disabled = false;
		exportExt.textContent = `.${exportFormat.value}`;
		updateLua();
	}

	function buildExport() {
		if (!loaded) return;
		const outputs = outputsFor(loaded.fileName);
		// .mts first: it's what Luanti loads
		const sorted = [...outputs].sort(
			(a, b) => Number(b.ext === 'mts') - Number(a.ext === 'mts'),
		);
		exportFormat.replaceChildren(
			...sorted.map((o) => new Option(o.label, o.ext)),
		);
		exportName.value = stemOf(loaded.fileName);
		resetExport();
	}

	async function runExport() {
		if (!loaded) return;
		resetExport();
		const generation = exportGeneration;
		const outputName = currentExportName();
		exportBtn.disabled = true;
		exportStatus.textContent = 'Converting…';
		try {
			const result = await converter.convert({
				inputName: loaded.fileName,
				outputName,
				bytes: loaded.source.slice().buffer,
			});
			if (generation !== exportGeneration) return;
			const url = URL.createObjectURL(
				new Blob([result.bytes], { type: mimeType(outputName) }),
			);
			const a = document.createElement('a');
			a.href = url;
			a.download = outputName;
			document.body.append(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			exportStatus.textContent = `Saved ${outputName}.`;
			setList(exportWarnings, result.warnings);
		} catch (err) {
			if (generation !== exportGeneration) return;
			exportStatus.textContent =
				err instanceof Error ? err.message : String(err);
		} finally {
			if (generation === exportGeneration) exportBtn.disabled = false;
		}
	}

	exportFormat.addEventListener('change', resetExport);
	exportName.addEventListener('input', resetExport);
	exportName.addEventListener('keydown', (e) => {
		if (e.key === 'Enter') runExport();
	});
	exportBtn.addEventListener('click', runExport);

	must('#copy-lua').addEventListener('click', async (e) => {
		const btn = e.currentTarget as HTMLButtonElement;
		try {
			await navigator.clipboard.writeText(lua.textContent ?? '');
			btn.classList.add('btn-success');
			setTimeout(() => btn.classList.remove('btn-success'), 1000);
		} catch {
			// clipboard refused (insecure context or permissions); the text can still be selected
		}
	});

	// ---- opening files ---------------------------------------------------------

	for (const input of document.querySelectorAll<HTMLInputElement>(
		'#file-input, [data-file-input]',
	)) {
		input.addEventListener('change', () => {
			const file = input.files?.[0];
			if (file) loadFile(file);
			input.value = '';
		});
	}

	const loadExample = () =>
		load(EXAMPLE_NAME, new TextEncoder().encode(exampleWorldEdit()));
	must('#load-example').addEventListener('click', loadExample);
	must('[data-load-example]').addEventListener('click', loadExample);

	// Drops count on the whole stage; dragleave fires for every child, so count enters
	let dragDepth = 0;
	const hasFiles = (e: DragEvent) =>
		e.dataTransfer?.types.includes('Files') ?? false;
	frame.addEventListener('dragenter', (e) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		dragDepth++;
		frame.dataset.dragging = '';
	});
	frame.addEventListener('dragover', (e) => {
		if (hasFiles(e)) e.preventDefault();
	});
	frame.addEventListener('dragleave', () => {
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) delete frame.dataset.dragging;
	});
	frame.addEventListener('drop', (e) => {
		e.preventDefault();
		dragDepth = 0;
		delete frame.dataset.dragging;
		const file = e.dataTransfer?.files[0];
		if (file) loadFile(file);
	});

	loadError.addEventListener('click', () => showLoadError(null));
}
