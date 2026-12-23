// A small example scene, written as a WorldEdit (.we) file so it loads through flint like any
// file the user opens.

export const EXAMPLE_NAME = 'example_cottage.we';

type Node = [x: number, y: number, z: number, name: string, param2?: number];

function buildNodes(): Node[] {
	const nodes = new Map<string, Node>();
	const set = (x: number, y: number, z: number, name: string, param2 = 0) => {
		nodes.set(`${x},${y},${z}`, [x, y, z, name, param2]);
	};
	const W = 15;
	const D = 13;

	// Ground, with a pond dug into it
	for (let x = 0; x < W; x++) {
		for (let z = 0; z < D; z++) {
			set(x, 0, z, 'default:dirt');
			set(x, 1, z, 'default:dirt_with_grass');
		}
	}
	for (let x = 10; x <= 13; x++) {
		for (let z = 8; z <= 11; z++) {
			const edge = x === 10 || x === 13 || z === 8 || z === 11;
			set(x, 1, z, edge ? 'default:sand' : 'default:water_source');
		}
	}

	// Cottage: cobble floor, log corners, plank walls with windows and a door, brick roof
	const [x0, x1, z0, z1] = [1, 7, 1, 6];
	for (let x = x0; x <= x1; x++) {
		for (let z = z0; z <= z1; z++) set(x, 1, z, 'default:cobble');
	}
	for (let y = 2; y <= 4; y++) {
		for (let x = x0; x <= x1; x++) {
			for (let z = z0; z <= z1; z++) {
				const wallX = x === x0 || x === x1;
				const wallZ = z === z0 || z === z1;
				if (!wallX && !wallZ) {
					set(x, y, z, 'air');
					continue;
				}
				if (wallX && wallZ) {
					set(x, y, z, 'default:tree');
				} else if (z === z0 && x === 4 && y <= 3) {
					set(x, y, z, 'air'); // doorway
				} else if (y === 3 && (x === 2 || x === 6 || z === 3 || z === 4)) {
					set(x, y, z, 'default:glass');
				} else {
					set(x, y, z, 'default:wood');
				}
			}
		}
	}
	for (let layer = 0; layer <= 3; layer++) {
		const y = 5 + layer;
		for (let x = x0 - 1 + layer; x <= x1 + 1 - layer; x++) {
			for (let z = z0 - 1; z <= z1 + 1; z++) {
				const edge = x === x0 - 1 + layer || x === x1 + 1 - layer;
				if (edge || layer === 3) set(x, y, z, 'default:brick');
				else if (z === z0 - 1 || z === z1 + 1) set(x, y, z, 'default:wood');
			}
		}
	}
	set(4, 3, 5, 'default:torch_wall', 4);
	set(2, 2, 5, 'default:bookshelf', 0);
	set(6, 2, 5, 'default:chest', 0);

	// Tree
	const [tx, tz] = [11, 3];
	for (let y = 2; y <= 6; y++) set(tx, y, tz, 'default:tree');
	for (let y = 5; y <= 8; y++) {
		const r = y === 8 ? 1 : 2;
		for (let dx = -r; dx <= r; dx++) {
			for (let dz = -r; dz <= r; dz++) {
				if (Math.abs(dx) === r && Math.abs(dz) === r && y !== 6) continue;
				if (dx === 0 && dz === 0 && y <= 6) continue;
				const apple = (dx + dz + y) % 7 === 0;
				set(tx + dx, y, tz + dz, apple ? 'default:apple' : 'default:leaves');
			}
		}
	}

	// A path of flowers to the door
	for (let z = 0; z < z0; z++) set(4, 1, z, 'default:gravel');
	set(2, 2, 0, 'flowers:rose');
	set(6, 2, 0, 'flowers:dandelion_yellow');
	set(9, 2, 9, 'flowers:tulip');

	return [...nodes.values()];
}

/** The example scene as a WorldEdit file */
export function exampleWorldEdit(): string {
	const entries = buildNodes().map(([x, y, z, name, param2]) => {
		const p2 = param2 ? `, ["param2"] = ${param2}` : '';
		return `{["x"] = ${x}, ["y"] = ${y}, ["z"] = ${z}, ["name"] = "${name}"${p2}}`;
	});
	return `5:return {${entries.join(', ')}}`;
}
