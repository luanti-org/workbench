import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Size } from './lib/mts';
import type { Hit } from './lib/scene';

export interface SceneData {
	size: Size;
	/** Per name index: x, y, z triples to draw */
	drawn: Int32Array[];
	/** Per name index: #rrggbb */
	colors: string[];
	/** Per name index: drawn see-through */
	transparent: boolean[];
}

type Picker = (
	origin: [number, number, number],
	dir: [number, number, number],
) => Hit | null;

const TRANSPARENT_OPACITY = 0.45;
const UNFOCUSED_OPACITY = 0.07;

export class SchematicRenderer {
	/** Called when the pointer moves onto a node, or off all of them (null) */
	onHover: (hit: Hit | null) => void = () => {};
	/** Called on a click (not a drag) on a node, or on empty space (null) */
	onClick: (hit: Hit | null) => void = () => {};
	/** Finds the node along a ray in schematic coordinates; set by the page */
	pick: Picker = () => null;

	private renderer: THREE.WebGLRenderer;
	private scene = new THREE.Scene();
	private camera: THREE.PerspectiveCamera;
	private controls: OrbitControls;
	private geometry = new THREE.BoxGeometry(1, 1, 1);
	private materials: THREE.MeshLambertMaterial[] = [];
	private transparent: boolean[] = [];
	private meshes: THREE.InstancedMesh[] = [];
	private focus: number | null = null;
	private size: Size | null = null;
	private raycaster = new THREE.Raycaster();
	private pointer = new THREE.Vector2();
	private hovered: Hit | null = null;
	private hoverBox: THREE.LineSegments;
	private selectBox: THREE.LineSegments;
	private grid: THREE.GridHelper | null = null;
	private pendingPointer: PointerEvent | null = null;
	private downAt: { x: number; y: number } | null = null;
	private resizeObserver: ResizeObserver;
	private frame = 0;
	private needsRender = true;
	/** Refit on resize until the user moves the camera */
	private autoFit = false;

	constructor(private container: HTMLElement) {
		this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
		this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		// setSize(..., false) only sizes the pixel buffer, so the displayed size comes from CSS
		Object.assign(this.renderer.domElement.style, {
			display: 'block',
			width: '100%',
			height: '100%',
		});
		container.appendChild(this.renderer.domElement);

		this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 5000);
		this.camera.position.set(20, 15, 20);

		this.controls = new OrbitControls(this.camera, this.renderer.domElement);
		this.controls.enableDamping = true;
		this.controls.addEventListener('change', () => {
			this.needsRender = true;
		});
		this.controls.addEventListener('start', () => {
			this.autoFit = false;
		});

		this.scene.add(new THREE.HemisphereLight(0xffffff, 0x556655, 1.5));
		const sun = new THREE.DirectionalLight(0xffffff, 1.5);
		sun.position.set(0.5, 1, 0.3);
		this.scene.add(sun);

		const box = (color: number, scale: number) => {
			const lines = new THREE.LineSegments(
				new THREE.EdgesGeometry(new THREE.BoxGeometry(scale, scale, scale)),
				new THREE.LineBasicMaterial({ color, depthTest: false }),
			);
			lines.renderOrder = 2;
			lines.visible = false;
			this.scene.add(lines);
			return lines;
		};
		this.hoverBox = box(0xffffff, 1.04);
		this.selectBox = box(0xffb000, 1.08);

		const canvas = this.renderer.domElement;
		canvas.addEventListener('pointermove', (e) => {
			this.pendingPointer = e.buttons === 0 ? e : null;
		});
		canvas.addEventListener('pointerleave', () => {
			this.pendingPointer = null;
			this.setHovered(null);
		});
		canvas.addEventListener('pointerdown', (e) => {
			this.downAt = { x: e.clientX, y: e.clientY };
		});
		canvas.addEventListener('pointerup', (e) => {
			if (!this.downAt) return;
			const moved = Math.hypot(
				e.clientX - this.downAt.x,
				e.clientY - this.downAt.y,
			);
			this.downAt = null;
			if (moved < 4) this.onClick(this.pickAt(e));
		});

		this.resizeObserver = new ResizeObserver(() => this.resize());
		this.resizeObserver.observe(container);
		this.resize();
		this.loop();
	}

	/** Replaces what's drawn. With `recenter`, also points the camera at it. */
	setScene(data: SceneData, recenter: boolean) {
		for (const mesh of this.meshes) {
			this.scene.remove(mesh);
			mesh.dispose();
		}
		this.meshes = [];
		// whatever was under the pointer may be gone
		this.setHovered(null);

		const sizeChanged =
			!this.size ||
			this.size.x !== data.size.x ||
			this.size.y !== data.size.y ||
			this.size.z !== data.size.z;
		this.size = data.size;
		this.transparent = data.transparent;

		while (this.materials.length < data.colors.length) {
			this.materials.push(new THREE.MeshLambertMaterial());
		}
		data.colors.forEach((c, id) => {
			this.materials[id].color.set(c);
		});
		this.applyMaterials();

		const matrix = new THREE.Matrix4();
		data.drawn.forEach((xyz, id) => {
			const count = xyz.length / 3;
			if (count === 0) return;
			const mesh = new THREE.InstancedMesh(
				this.geometry,
				this.materials[id],
				count,
			);
			for (let i = 0; i < count; i++) {
				matrix.makeTranslation(
					xyz[i * 3] + 0.5,
					xyz[i * 3 + 1] + 0.5,
					-xyz[i * 3 + 2] - 0.5,
				);
				mesh.setMatrixAt(i, matrix);
			}
			mesh.instanceMatrix.needsUpdate = true;
			// See-through boxes draw after the solid ones so they blend over them
			mesh.renderOrder = data.transparent[id] ? 1 : 0;
			this.scene.add(mesh);
			this.meshes.push(mesh);
		});

		if (sizeChanged) this.buildGrid(data.size);
		if (recenter) this.fitView();
		this.needsRender = true;
	}

	setColor(id: number, color: string) {
		this.materials[id]?.color.set(color);
		this.needsRender = true;
	}

	/** Shows one name normally and fades the rest; null shows all normally */
	setFocus(id: number | null) {
		this.focus = id;
		this.applyMaterials();
		this.needsRender = true;
	}

	/** Outlines a node, or nothing with null */
	setSelected(hit: Hit | null) {
		this.placeBox(this.selectBox, hit);
	}

	/** Points the camera at the whole schematic, sized to fit the canvas */
	fitView() {
		if (!this.size) return;
		const { x, y, z } = this.size;
		const center = new THREE.Vector3(x / 2, y / 2, -z / 2);
		const half = [x, y, z].map((v) => Math.max(v / 2, 2));

		const toCam = new THREE.Vector3(1, 0.75, 1.3).normalize();
		const right = new THREE.Vector3()
			.crossVectors(this.camera.up, toCam)
			.normalize();
		const up = new THREE.Vector3().crossVectors(toCam, right);
		const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 0.9;
		const tanH = tanV * this.camera.aspect;

		// Smallest distance along toCam that keeps every box corner inside the frustum
		let dist = 0;
		const corner = new THREE.Vector3();
		for (const sx of [-1, 1])
			for (const sy of [-1, 1])
				for (const sz of [-1, 1]) {
					corner.set(sx * half[0], sy * half[1], sz * half[2]);
					const depth = corner.dot(toCam);
					dist = Math.max(
						dist,
						depth + Math.abs(corner.dot(right)) / tanH,
						depth + Math.abs(corner.dot(up)) / tanV,
					);
				}

		this.controls.target.copy(center);
		this.camera.position.copy(center).addScaledVector(toCam, dist);
		this.camera.far = Math.max(5000, dist * 4);
		this.camera.updateProjectionMatrix();
		this.controls.update();
		this.autoFit = true;
		this.needsRender = true;
	}

	private applyMaterials() {
		this.materials.forEach((m, id) => {
			const faded = this.focus !== null && this.focus !== id;
			// a highlighted name is drawn solid, even glass, so it stands out
			const seeThrough = faded || (this.transparent[id] && this.focus !== id);
			m.transparent = seeThrough;
			m.opacity = faded
				? UNFOCUSED_OPACITY
				: seeThrough
					? TRANSPARENT_OPACITY
					: 1;
			m.depthWrite = !seeThrough;
			m.needsUpdate = true;
		});
	}

	private buildGrid(size: Size) {
		if (this.grid) {
			this.scene.remove(this.grid);
			this.grid.dispose();
		}
		// Even cell count around a whole-number center keeps the lines on node edges
		const cells = 2 * Math.ceil((Math.max(size.x, size.z) + 8) / 2);
		const grid = new THREE.GridHelper(cells, cells, 0x888888, 0x888888);
		const m = grid.material as THREE.Material;
		m.transparent = true;
		m.opacity = 0.3;
		grid.position.set(Math.round(size.x / 2), -0.001, -Math.round(size.z / 2));
		this.scene.add(grid);
		this.grid = grid;
	}

	private placeBox(box: THREE.LineSegments, hit: Hit | null) {
		if (hit) {
			box.position.set(hit.x + 0.5, hit.y + 0.5, -hit.z - 0.5);
			box.visible = true;
		} else {
			box.visible = false;
		}
		this.needsRender = true;
	}

	private pickAt(e: { clientX: number; clientY: number }): Hit | null {
		const rect = this.renderer.domElement.getBoundingClientRect();
		this.pointer.set(
			((e.clientX - rect.left) / rect.width) * 2 - 1,
			-((e.clientY - rect.top) / rect.height) * 2 + 1,
		);
		this.raycaster.setFromCamera(this.pointer, this.camera);
		const { origin, direction } = this.raycaster.ray;
		return this.pick(
			[origin.x, origin.y, -origin.z],
			[direction.x, direction.y, -direction.z],
		);
	}

	private setHovered(hit: Hit | null) {
		const h = this.hovered;
		if (
			h === hit ||
			(h && hit && h.x === hit.x && h.y === hit.y && h.z === hit.z)
		) {
			return;
		}
		this.hovered = hit;
		this.placeBox(this.hoverBox, hit);
		this.onHover(hit);
	}

	private resize() {
		const { clientWidth: w, clientHeight: h } = this.container;
		if (w === 0 || h === 0) return;
		this.renderer.setSize(w, h, false);
		this.camera.aspect = w / h;
		this.camera.updateProjectionMatrix();
		if (this.autoFit) this.fitView();
		this.needsRender = true;
	}

	private loop = () => {
		this.frame = requestAnimationFrame(this.loop);
		this.controls.update();
		// Pick at most once per frame, and only while not dragging
		if (this.pendingPointer) {
			this.setHovered(this.pickAt(this.pendingPointer));
			this.pendingPointer = null;
		}
		if (this.needsRender) {
			this.needsRender = false;
			this.renderer.render(this.scene, this.camera);
		}
	};

	dispose() {
		cancelAnimationFrame(this.frame);
		this.resizeObserver.disconnect();
		this.controls.dispose();
		this.renderer.dispose();
	}
}
