/*
 * How the great works of a history are laid out (TIME-020, D-100): each a list of parts, metres from its middle, drawn as buildings are
 * (buildings.ts). A temple and a fort have four forms, each greater than the last; a greater one is built around the one before (works.ts).
 */

/** What a work is, by the contract's numbers. */
export const [STONES, MOUND, TEMPLE, CANAL, ROAD, HARBOUR, LIBRARY, FORT] = [
	0, 1, 2, 4, 5, 6, 7, 8
];
/** What isn't among them: a battlefield in the year of its battle (battle.ts), and the camp of an army before a city. */
export const [FIELD, CAMP] = [100, 101];
/** A cave, and one where wanderers live now. */
export const [CAVE, LAIR] = [102, 103];
/** Where a camp's stone throwers stand, metres towards the city, and how far from each other. */
export const [THROWERS, THROWN] = [48, 34];

/** One building of a work: metres east and south of its middle before the work is turned, how high its foot stands above the ground, and as raise's output has it. */
export interface Part {
	x: number;
	y: number;
	up: number;
	/** The way its longer side runs, turns. */
	turn: number;
	size: [length: number, breadth: number, height: number];
	kind: number;
	walls: number;
	roof: number;
	/** Whether it is still being built, open to the sky. */
	open?: boolean;
}

export const [
	COTTAGE,
	HOUSE,
	HALL,
	SPIRE,
	WALL,
	TOWER,
	KEEP,
	SLAB,
	ROCK,
	TURF,
	TENT,
	FIRE,
	ARM,
	MOUTH
] = [0, 1, 2, 3, 4, 5, 6, 8, 12, 14, 21, 23, 24, 37];
/** Where the fire before a cave burns, metres out from its mouth and to the side. */
export const HEARTH = [7, 1];
export const [LOG, STONE] = [1, 2];
const [THATCH, SLATE, FLAT] = [0, 2, 5];

/** What a layout is put together with. */
type Kit = ReturnType<typeof kit>;
function kit(made: number, number: number) {
	const parts: Part[] = [];
	const random = (k: number) => {
		const n = Math.sin(number * 12.9898 + k * 78.233) * 43758.5453;
		return n - Math.floor(n);
	};
	const put = (
		[x, y, up]: [number, number, number],
		turn: number,
		size: Part['size'],
		kind: number,
		walls = made,
		roof = made < 2 ? THATCH : made === 4 ? FLAT : kind === HALL || kind === SPIRE ? SLATE : 1
	) => parts.push({ x, y, up, turn, size, kind, walls, roof });
	const ring = (
		n: number,
		r: number,
		each: (x: number, y: number, turn: number, k: number) => void
	) => {
		for (let k = 0; k < n; k++) {
			const a = (2 * Math.PI * (k + 0.5)) / n;
			each(r * Math.cos(a), r * Math.sin(a), (k + 0.5) / n + 0.25, k);
		}
	};
	const hill = (x: number, y: number, wide: number, high: number) => {
		for (let k = 0; k < 16; k++) put([x, y, 0], k / 16, [wide, wide, high], TURF);
	};
	/** Square terraces, each smaller than the one below; `up`: how high the lowest lies. */
	const steps = (n: number, wide: number, each: number, [x, y] = [0, 0], up = 0) => {
		for (let k = 0; k < n; k++) {
			const side = wide * (1 - (0.75 * k) / n);
			put([x, y, up + k * each], 0, [side, side, each], SLAB, STONE);
		}
	};
	/** A tower of eight sides: four boxes across each other. */
	const tower = (x: number, y: number, side: number, high: number, up = 0, roof = FLAT) => {
		for (let k = 0; k < 4; k++)
			put([x, y, up], k / 8, [side, 0.4142 * side, high], TOWER, made, roof);
	};
	/** A wall from one point to another, in stretches that follow the ground. */
	const wall = ([ax, ay]: number[], [bx, by]: number[], high: number, thick = 2.4) => {
		const long = Math.hypot(bx - ax, by - ay);
		const n = Math.ceil(long / 10);
		const turn = Math.atan2(by - ay, bx - ax) / (2 * Math.PI);
		for (let k = 0; k < n; k++) {
			const t = (k + 0.5) / n;
			put(
				[ax + t * (bx - ax), ay + t * (by - ay), 0],
				turn,
				[long / n + 0.6, thick, high],
				WALL,
				made,
				FLAT
			);
		}
	};
	/** A ring of walls between n towers, not quite round, with a gate to the south between two more. */
	const curtain = (n: number, r: number, high: number, side: number, salt: number) => {
		const at = (k: number) => {
			const a = 2 * Math.PI * (0.25 + (k + 0.5) / n);
			const far =
				r *
				(1 + 0.1 * Math.cos(2 * a + 7 * random(salt)) + 0.07 * (random(salt + (k % n) + 1) - 0.5));
			return [far * Math.cos(a), far * Math.sin(a)];
		};
		for (let k = 0; k < n; k++) {
			const [a, b] = [at(k), at(k + 1)];
			tower(a[0], a[1], side, high + 0.45 * side + 2 * random(salt + k + 30));
			if (k < n - 1) wall(a, b, high);
			else {
				const on = (t: number) => a.map((v, i) => v + t * (b[i] - v));
				const half = (0.5 * side) / Math.hypot(b[0] - a[0], b[1] - a[1]);
				const [left, right] = [on(0.5 - 1.6 * half), on(0.5 + 1.6 * half)];
				wall(a, left, high);
				wall(right, b, high);
				for (const [x, y] of [left, right]) tower(x, y, 1.1 * side, high + 0.9 * side);
				// The passage under a room between them.
				put(
					[...on(0.5), 0.6 * high] as [number, number, number],
					Math.atan2(b[1] - a[1], b[0] - a[0]) / (2 * Math.PI),
					[0.8 * side, 0.7 * side, 0.7 * high],
					TOWER,
					made,
					FLAT
				);
			}
		}
	};
	return { parts, random, put, ring, hill, steps, tower, wall, curtain };
}

/** A castle of stone: a keep within four walls; then a ring of walls around that, and a gatehouse; then a palace, a chapel and a third ring. */
function castle({ random, put, ring, tower, wall, curtain }: Kit, form: number) {
	const half = form > 2 ? 27 : 21;
	const [high, side] = form > 2 ? [11, 10] : [7.5, 8];
	const corners = [
		[-half, half],
		[-half, -half],
		[half, -half],
		[half, half]
	];
	corners.forEach(([x, y], k) => {
		if (form > 1) tower(x, y, side, high + 5 + 3 * random(k));
		else put([x, y, 0], 0, [side, side, 12], TOWER);
		if (k < 3) wall([x, y], corners[k + 1], high);
	});
	for (const s of [-1, 1]) {
		wall([s * half, half], [6 * s, half], high);
		put([5.5 * s, half, 0], 0, [5.6, 6, high + 3], TOWER);
	}
	if (form < 3) {
		put([-5, -8, 0], 0, [14, 12, form > 1 ? 23 : 18], KEEP);
		if (form > 1)
			for (const [x, y] of [
				[-12, -14],
				[2, -14],
				[2, -2],
				[-12, -2]
			])
				tower(x, y, 4, 26);
		put([12, -2, 0], 0.25, [16, 7, 4.2], HOUSE);
		put([-13, 9, 0], 0.25, [11, 5.5, 2.8], COTTAGE);
	} else {
		// The great tower, the hall with its high roof, the chapel and the rooms along the walls.
		tower(-14, -13, 17, 33);
		tower(-14, -13, 6, 40);
		put([10, -17, 0], 0, [30, 12, 12], HALL);
		put([20, 4, 0], 0.25, [24, 9, 9.5], HOUSE);
		put([-19, 9, 0], 0.25, [19, 8, 9], HALL);
		put([-19, 20.5, 0], 0, [5, 5, 12], SPIRE);
		for (const s of [-1, 1]) put([15 * s, 21, 0], 0, [12, 7, 6], HOUSE);
	}
	if (form > 1) {
		curtain(form > 2 ? 11 : 9, form > 2 ? 56 : 46, form > 2 ? 9 : 7, form > 2 ? 9 : 8, 100);
		ring(9, form > 2 ? 44 : 35, (x, y, turn, k) => {
			if (y < 0.75 * Math.hypot(x, y))
				put(
					[x, y, 0],
					turn,
					[9 + 5 * random(k + 60), 6, 3.4],
					random(k + 80) < 0.4 ? HOUSE : COTTAGE
				);
		});
	}
	if (form > 2) {
		curtain(17, 88, 6, 8, 200);
		// A small town of those who serve it, between the outer walls.
		for (const [n, r] of [
			[26, 68],
			[30, 77]
		])
			ring(n, r, (x, y, turn, k) => {
				if (random(k + r) < 0.7 && y < 0.93 * r)
					put(
						[x, y, 0],
						turn,
						[7 + 4 * random(k + r + 1), 6, 3 + 2 * random(k + r + 2)],
						random(k + r + 3) < 0.5 ? HOUSE : COTTAGE
					);
			});
	}
}

/** A great church, abbey or shrine with a nave: longer and higher with each form, then with aisles and two towers, in the end with chapels, a wall and a town of its own. */
function nave({ random, put, ring, tower, curtain }: Kit, form: number) {
	const [long, wide, high, side, tall] = [
		[44, 12, 13, 7, 21],
		[82, 16, 23, 10, 38],
		[122, 21, 33, 13.5, 56]
	][form - 1];
	const [west, east] = [-0.5 * long, 0.5 * long];
	const up = 1.2;
	const broad = wide * (form > 1 ? 2.1 : 1);
	put([0.04 * long, 0, 0], 0, [1.25 * long, broad + 14, up], SLAB, STONE);
	put([0, 0, up], 0, [long, wide, high], HALL);
	// Where the two ways cross.
	const cross = 0.2 * long;
	put([cross, 0, up], 0.25, [2.9 * wide, 0.95 * wide, high], HALL);
	if (form > 1) {
		put([-0.02 * long, 0, up], 0, [0.94 * long, broad, 0.45 * high], HALL);
		put([cross, 0, up], 0, [0.9 * wide, 0.9 * wide, high + 0.7 * wide], TOWER, undefined, FLAT);
		put([cross, 0, up], 0, [0.7 * wide, 0.7 * wide, high + 1.1 * wide], SPIRE);
		// Buttresses along the aisles.
		const n = Math.round(long / 8);
		for (let k = 0; k <= n; k++)
			for (const s of [-1, 1]) {
				const x = west + 3 + ((long - 6) * k) / n;
				if (Math.abs(x - cross) > 0.6 * wide)
					put([x, s * (0.5 * broad + 1.2), up], 0.25, [3.2, 1.3, 0.62 * high], SLAB, STONE);
			}
	}
	// The round east end, with chapels about it.
	for (const turn of [0, 0.125, 0.25])
		put([east, 0, up], turn, [0.92 * wide, 0.92 * wide, 0.86 * high], HALL);
	if (form > 1)
		for (let k = -2; k <= 2; k++) {
			const a = (k * Math.PI) / 5;
			put(
				[east + 0.8 * wide * Math.cos(a), 0.8 * wide * Math.sin(a), up],
				a / (2 * Math.PI),
				[0.5 * wide, 0.36 * wide, 0.4 * high],
				HALL
			);
		}
	for (const s of [-1, 1])
		put(
			[west, s * 0.5 * (form > 1 ? broad - side : wide + 0.6 * side), up],
			0,
			[side, side, tall],
			SPIRE
		);
	// The court where its priests walk, and their halls around it.
	const court = [26, 38, 50][form - 1];
	const [cx, cy] = [-0.12 * long, 0.5 * broad + 6 + 0.5 * court];
	for (const s of [-1, 1]) {
		put(
			[cx, cy + 0.5 * s * court, 0],
			0,
			[court + 6, 6, 4 + form],
			form > 1 && s > 0 ? HALL : HOUSE
		);
		put([cx + 0.5 * s * court, cy, 0], 0.25, [court - 6, 6, 4 + form], HOUSE);
	}
	if (form < 3) return;
	curtain(16, 132, 5, 6.5, 300);
	for (const [n, r] of [
		[40, 108],
		[46, 119]
	])
		ring(n, r, (x, y, turn, k) => {
			if (random(k + r) < 0.65 && y < 0.95 * r)
				put(
					[x, y, 0],
					turn,
					[8 + 4 * random(k + r + 1), 6.5, 3 + 2.5 * random(k + r + 2)],
					random(k + r + 3) < 0.6 ? HOUSE : COTTAGE
				);
		});
	// A bell tower of its own, and a guest house for pilgrims.
	tower(-0.3 * long, -0.5 * broad - 26, 10, 44);
	put([0.15 * long, -0.5 * broad - 28, 0], 0, [40, 11, 8], HALL);
}

/** Terraces towards the mountain, the sun or the sky, each time built over the older ones. */
function pyramid({ put, steps, ring, tower, curtain, random }: Kit, form: number) {
	const [wide, n, each] = [
		[62, 7, 4],
		[100, 9, 5],
		[156, 13, 5.6]
	][form - 1];
	steps(n, wide, each);
	const top = n * each;
	put([0, 0, top], 0, [0.16 * wide, 0.12 * wide, 0.07 * wide], HALL);
	// Stairs up its east side, over which its people climb.
	for (let k = 0; k < n; k++) {
		const edge = 0.5 * wide * (1 - (0.75 * k) / n);
		for (let step = 0; step < 3; step++)
			put(
				[edge + 0.8 * (2 - step), 0, k * each],
				0.25,
				[0.13 * wide, 1.8, (each * (step + 1)) / 3.2],
				SLAB,
				STONE
			);
	}
	if (form < 2) return;
	// A court before and around it, with halls along its sides.
	const court = 0.86 * wide;
	for (const [x, y, turn] of [
		[0, -1, 0],
		[0, 1, 0],
		[-1, 0, 0.25]
	])
		for (const s of [-1, 0, 1])
			put(
				[x * court + (turn ? 0 : s * 0.52 * wide), y * court + (turn ? s * 0.52 * wide : 0), 0],
				turn,
				[0.4 * wide, 8, 5.5],
				HALL
			);
	for (const s of [-1, 1]) tower(court, 0.2 * s * wide, 0.12 * wide, 0.16 * wide);
	if (form < 3) return;
	for (const [x, y] of [
		[1, 1],
		[1, -1],
		[-1, -1],
		[-1, 1]
	])
		steps(5, 42, 4.5, [0.98 * court * x, 0.98 * court * y]);
	// The way in, between pillars.
	for (let k = 0; k < 9; k++)
		for (const s of [-1, 1]) put([court + 12 + 9 * k, 14 * s, 0], 0, [2.4, 2.4, 9], SLAB, STONE);
	ring(54, 1.32 * wide, (x, y, turn, k) => {
		if (random(k) < 0.7 && Math.abs(y) > 24)
			put([x, y, 0], turn, [9 + 4 * random(k + 60), 6.5, 3 + 2 * random(k + 120)], COTTAGE);
	});
	curtain(18, 1.5 * wide, 5, 7, 400);
}

/** Terraces with rings of pillars, then towers within towers, and the fire that never goes out on top. */
function beacon({ put, ring, tower, curtain, random }: Kit, form: number) {
	const tiers = [
		[
			[44, 4],
			[30, 4]
		],
		[
			[70, 5],
			[42, 14],
			[30, 14],
			[19, 13]
		],
		[
			[118, 7],
			[74, 18],
			[54, 18],
			[37, 18],
			[22, 20]
		]
	][form - 1];
	let up = 0;
	tiers.forEach(([side, high], k) => {
		for (const turn of [0, 0.125])
			put([0, 0, up], turn, [side, side, high], k ? (form > 1 ? HALL : SLAB) : SLAB, STONE, FLAT);
		up += high;
		// Pillars along the edge of each terrace.
		if (k < 2)
			ring(8 + 8 * form, 0.46 * side, (x, y, turn) =>
				put([x, y, up], turn, [1.3, 1.3, 5 + form], SLAB, STONE)
			);
	});
	const fire = 3 + 1.5 * form;
	put([0, 0, up], 0.05, [fire, fire, 0.3 * fire], FIRE);
	if (form < 2) return;
	ring(4, 0.85 * tiers[0][0], (x, y) => {
		tower(x, y, 6, 15 * form - 12);
		put([x, y, 15 * form - 12], 0, [2.4, 2.4, 1], FIRE);
	});
	if (form < 3) return;
	curtain(15, 125, 5, 7, 500);
	ring(44, 108, (x, y, turn, k) => {
		if (random(k) < 0.7 && y < 100)
			put(
				[x, y, 0],
				turn,
				[9 + 4 * random(k + 60), 6.5, 3 + 2 * random(k + 120)],
				random(k + 180) < 0.5 ? HOUSE : COTTAGE
			);
	});
}

/** How far around a work nothing grows and no one ploughs, metres; less when it is a ruin. */
export function roomFor(what: number, form: number, reveres: number, ruin: boolean): number {
	if (what >= CAVE) return 22;
	if (what >= FIELD) return 90;
	if (what === FORT) return (ruin ? [45, 45, 60, 95] : [75, 75, 85, 120])[form];
	return [45, 70, 125, STEPPED.includes(reveres) ? 280 : 175][form];
}
/** Those who revere the mountains, the sun or the sky build up towards them. */
const STEPPED = [2, 5, 6];

/** Lays out a work of this kind; `made`: what there is to build of; `form`: how much greater than at first, 0 to 3, or whether a camp has stone throwers; `reveres`: what the faith of a temple does; `number`: its own. */
export function layout(
	what: number,
	made: number,
	form: number,
	reveres: number,
	number: number
): Part[] {
	// For the greatest, stone is fetched from afar; a castle is built of what there is.
	const tools = kit(
		what === TEMPLE && form ? STONE : what === FORT && form ? Math.max(made, STONE) : made,
		number
	);
	const { parts, random, put, ring, hill, steps } = tools;
	if (what === STONES) {
		const n = 12 + Math.floor(8 * random(1));
		ring(n, 13 + 6 * random(2), (x, y, turn, k) => {
			if (random(k + 10) < 0.12) return; // fallen, and carried off
			put(
				[x, y, 0],
				turn + 0.02 * (random(k + 40) - 0.5),
				[1.9, 0.9, 2.4 + 1.4 * random(k + 70)],
				ROCK
			);
		});
		put([0, 0, 0], random(3), [3.2, 1.4, 0.5], ROCK);
	} else if (what === MOUND) {
		const wide = 20 + 12 * random(1);
		hill(0, 0, wide, 0.24 * wide);
		ring(14, 0.52 * wide, (x, y, turn, k) => {
			if (random(k + 10) < 0.7) put([x, y, 0], turn, [1.8, 1.1, 0.35], ROCK);
		});
		// Two uprights at the way in, and a stone set on top.
		for (const s of [-1, 1]) put([0.5 * wide, 1.3 * s, 0], 0, [1.6, 0.8, 2.1], ROCK);
		put([0, 0, 0.23 * wide], 0, [1, 0.7, 2.4], ROCK);
	} else if (what === TEMPLE && form) {
		(reveres === 3 ? beacon : STEPPED.includes(reveres) ? pyramid : nave)(tools, form);
	} else if (what === TEMPLE) {
		if (reveres === 2 || reveres === 5 || reveres === 6) {
			// Nearer to the mountain, the sun or the sky.
			steps(5, 38, 3);
			put([0, 0, 15], 0, [6.5, 5, 3.6], HALL);
		} else if (reveres === 3) {
			steps(2, 26, 1.6);
			put([0, 0, 3.2], 0.05, [4.2, 4.2, 1], FIRE);
			ring(8, 8.4, (x, y, turn) => put([x, y, 1.6], turn, [1.1, 1.1, 5.5], SLAB, STONE));
		} else {
			steps(2, 34, 1);
			put([0, 0, 2], 0, [22, 10, 7], HALL);
			// The sea and the river have towers for a light; the forest and the dead a ring of posts or stones.
			if (reveres < 2) for (const s of [-1, 1]) put([13, 7.5 * s, 1], 0, [4.6, 4.6, 13], TOWER);
			else
				ring(22, 24, (x, y, turn) =>
					reveres === 4
						? put([x, y, 0], turn, [0.7, 0.7, 5], WALL, LOG)
						: put([x, y, 0], turn, [1.6, 0.8, 1.9], ROCK)
				);
		}
	} else if (what === HARBOUR) {
		// A light for ships: three storeys, each slighter than the one below, and a fire on top.
		put([0, 0, 0], 0, [24, 24, 1.6], SLAB, STONE);
		for (const [side, high] of [
			[11, 15],
			[7.5, 25],
			[4.6, 32]
		])
			put([0, 0, 0], 0, [side, side, high], TOWER, STONE, FLAT);
		put([0, 0, 32], 0.05, [2.4, 2.4, 1], FIRE);
	} else if (what === LIBRARY) {
		// Halls around a court, and pillars along its open side.
		steps(1, 40, 1);
		put([0, -13, 1], 0, [30, 9, 8], HALL, STONE);
		for (const s of [-1, 1])
			put(
				[13, 4, 1].map((v, k) => (k ? v : s * v)) as [number, number, number],
				0.25,
				[22, 7, 5],
				HOUSE,
				STONE
			);
		for (let k = 0; k < 7; k++) put([2.6 * (k - 3), 15, 1], 0, [0.9, 0.9, 5], SLAB, STONE);
		put([0, 15, 6], 0, [18, 1.6, 0.8], SLAB, STONE);
	} else if (what === FIELD) return parts;
	else if (what === CAVE || what === LAIR) {
		// A crag that opens to the east; what fell from it lies before it.
		put([-8, 0, 0], 0, [26, 31, 9.5], MOUTH);
		for (let k = 0; k < 9; k++) {
			const wide = 0.5 + 2.2 * random(k + 30) ** 3;
			const [x, y] = [4 + 9 * random(k + 10), 24 * (random(k + 20) - 0.5)];
			if (Math.hypot(x - HEARTH[0], y - HEARTH[1]) > 4)
				put([x, y, 0], random(k), [wide, 0.8 * wide, 0.6 * wide], ROCK);
		}
		if (what === LAIR) {
			put([HEARTH[0], HEARTH[1], 0], random(7), [1.2, 1.2, 0.15], FIRE, LOG, THATCH);
			put([8, -8, 0], random(8), [4.4, 4, 0.12], TENT);
		}
	} else if (what === CAMP) {
		// Tents in rows behind a fence of stakes, and the leaders' larger ones; the city lies to the east.
		for (let k = 0; k < 42; k++) {
			const [row, place] = [Math.floor(k / 14), k % 14];
			const [x, y] = [-14 * row - 6 + 3 * random(k), 7.5 * (place - 6.5) + 3 * random(k + 50)];
			if (Math.hypot(x + 20, y) < 11 || random(k + 100) < 0.12) continue;
			if (random(k + 150) < 0.16) put([x, y, 0], 0, [1.1, 1.1, 0.12], FIRE);
			else put([x, y, 0], random(k + 200), [4.4, 4, 0.12], TENT);
		}
		for (const s of [-1, 0, 1]) put([-20 - 3 * s * s, 7 * s, 0], 0.25, [7.5, 5.5, 0.9], TENT);
		for (let k = 0; k < 13; k++)
			if (k % 5 !== 2) put([14, 8.6 * (k - 6), 0], 0.25, [8, 0.4, 1.9], WALL, LOG);
		// Stone throwers, and a tower on wheels.
		if (form) {
			for (const s of [-1, 0, 1]) {
				for (const [x, y] of [
					[-1.2, -1.1],
					[1.2, -1.1],
					[1.2, 1.1],
					[-1.2, 1.1]
				])
					put([THROWERS + x, THROWN * s + y, 0], 0, [0.45, 0.4, 6.8], WALL, LOG);
				put([THROWERS, THROWN * s, 0], 0, [11, 0.4, 0.4], ARM, LOG);
				put([THROWERS - 9, THROWN * s + 5, 0], random(s + 300), [2.4, 1.8, 0.9], ROCK);
			}
			// On a broad foot, and higher than the walls.
			for (const [side, high] of [
				[6.4, 1.5],
				[5, 8.5],
				[4, 12]
			])
				put([THROWERS + 12, THROWN / 2, 0], 0, [side, side, high], TOWER, LOG, FLAT);
		}
	} else if (form) castle(tools, form);
	else {
		// A palisade around a yard, and a tower on a hill of its own.
		ring(20, 26, (x, y, turn, k) => {
			if (k !== 19) put([x, y, 0], turn, [8.4, 0.5, 3.4], WALL, LOG);
		});
		hill(-10, 0, 24, 6);
		put([-10, 0, 5], 0, [6, 6, 6.5], TOWER, LOG, THATCH);
		put([11, -9, 0], 0.1, [15, 6.5, 3], COTTAGE, LOG, THATCH);
		put([10, 11, 0], -0.12, [8, 5.5, 2.4], COTTAGE, LOG, THATCH);
	}
	// Slabs are too slight to see from afar where they are fences (inYard): never last, so they stay.
	return parts.sort((a, b) => Number(b.kind === SLAB) - Number(a.kind === SLAB));
}

/** What is left of a work whose stones were carried off: the lowest courses of its walls, and of the outermost of its steps. */
export function footings(parts: Part[]): Part[] {
	return parts.flatMap((part) => {
		const [side, , high] = part.size;
		if (part.kind !== SLAB)
			return [{ ...part, up: 0, size: [side, part.size[1], Math.min(high, 2.2)] as Part['size'] }];
		if (part.up) return [];
		return [0, 0.25, 0.5, 0.75].map((turn) => {
			const [out, along] = [-Math.sin(2 * Math.PI * turn), Math.cos(2 * Math.PI * turn)];
			return {
				...part,
				x: 0.5 * side * out,
				y: 0.5 * side * along,
				turn,
				size: [side, 1, 1.6] as Part['size'],
				kind: WALL
			};
		});
	});
}
