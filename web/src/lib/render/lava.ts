import { DataTexture, FloatType, RGBAFormat } from 'three';

/** Side of a volcano's map of lava, texels, and how far it reaches from the crater, metres. */
const SIDE = 384;
const REACH = 5500;
/** Radius of the lake of lava, metres; the engine's crater floor is a little wider (TerrainDetail.Volcanoes.cs). */
export const LAKE = 150;
/** Where the melt wells up in the lake, metres east and south of its middle. */
export const SPRING = [-55, -45];

/**
 * Where lava lies around the crater at (x, y), for lavaAt (RENDER-032). `flows` are lines of x, y in map units, the longest
 * first: the first two run, the second not as far; the others have cooled. Of the nearest running one, a texel holds how
 * far off its middle lies (metres; again, below 0 on its right) and how far down it is (share of its length); then the
 * metres to the edge of the nearest cold one, below 0 on it.
 */
export function lavaMap(
	flows: number[][],
	x: number,
	y: number,
	metresPerUnit: number
): DataTexture {
	const data = new Float32Array(SIDE * SIDE * 4);
	for (let i = 0; i < data.length; i += 4) data[i] = data[i + 3] = 1000;
	const texel = (2 * REACH) / SIDE;
	flows.forEach((line, k) => {
		const points: [number, number][] = [];
		for (let i = 0; i < line.length; i += 2)
			points.push([(line[i] - x) * metresPerUnit, (line[i + 1] - y) * metresPerUnit]);
		// The steepest way turns sharply; lava does not.
		for (let pass = 0; pass < 6; pass++)
			for (let i = 1; i < points.length - 1; i++)
				for (const axis of [0, 1])
					points[i][axis] = (points[i - 1][axis] + 2 * points[i][axis] + points[i + 1][axis]) / 4;
		if (k === 1) points.length = Math.ceil(0.7 * points.length);
		const lengths = points.map((p, i) =>
			i ? Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) : 0
		);
		const total = lengths.reduce((sum, l) => sum + l, 0);
		let down = 0;
		for (let i = 1; i < points.length; i++) {
			const [ax, ay] = points[i - 1];
			const [dx, dy] = [points[i][0] - ax, points[i][1] - ay];
			const first = (at: number) => Math.max(0, Math.floor((at - 300 + REACH) / texel));
			const last = (at: number) => Math.min(SIDE - 1, Math.ceil((at + 300 + REACH) / texel));
			for (let row = first(Math.min(ay, ay + dy)); row <= last(Math.max(ay, ay + dy)); row++)
				for (
					let column = first(Math.min(ax, ax + dx));
					column <= last(Math.max(ax, ax + dx));
					column++
				) {
					const px = (column + 0.5) * texel - REACH - ax;
					const py = (row + 0.5) * texel - REACH - ay;
					const t = Math.min(1, Math.max(0, (px * dx + py * dy) / lengths[i] ** 2));
					const away = Math.hypot(px - t * dx, py - t * dy);
					const at = 4 * (row * SIDE + column);
					const s = down + t * lengths[i];
					if (k > 1) {
						const wide =
							(50 + (110 * s) / total) * Math.sqrt(Math.min(1, s / 300, (total - s) / 250)); // round at its foot
						data[at + 3] = Math.min(data[at + 3], away - wide);
					} else if (away < data[at]) {
						data[at] = away;
						data[at + 1] = dx * py - dy * px < 0 ? -away : away;
						data[at + 2] = s / total;
					}
				}
			down += lengths[i];
		}
	});
	const texture = new DataTexture(data, SIDE, SIDE, RGBAFormat, FloatType);
	texture.needsUpdate = true;
	return texture;
}

/** Reads lavaMap `p` metres from the middle of the nearest active crater, for land and trees. */
export const lavaMapLibrary = /* glsl */ `
uniform vec3 uFire; // the crater: metres east and south of the point looked at; its rim's height, 0 if there is none
uniform highp sampler2D uLava;
uniform vec2 uFlame; // how hot its lava is, 0 cold rock to 1; how much of what it burnt nothing has grown over
bool nearFire(vec2 p) { return uFire.z > 0.0 && max(abs(p.x), abs(p.y)) < ${REACH - 40}.0; }
vec4 lavaAt(vec2 p) {
	vec2 at = (p / ${2 * REACH}.0 + 0.5) * ${SIDE}.0 - 0.5; // floats don't blend on every phone
	ivec2 i = ivec2(at);
	vec2 f = at - vec2(i);
	return mix(mix(texelFetch(uLava, i, 0), texelFetch(uLava, i + ivec2(1, 0), 0), f.x),
		mix(texelFetch(uLava, i + ivec2(0, 1), 0), texelFetch(uLava, i + ivec2(1, 1), 0), f.x), f.y);
}
// Half the width of a running flow at this share of its length.
float flowWidth(float share) { return 34.0 * sqrt(min(50.0 * share, 1.0) * clamp(5.0 * (1.0 - share), 0.0, 1.0)); }
`;

/** Light given off by melt, 0 (dark) to 1 (as it wells up): from dull red over orange to yellow, linear. */
export const meltLibrary = /* glsl */ `
vec3 melt(float heat) { return vec3(3.0, 1.1, 0.35) * pow(vec3(clamp(heat, 0.0, 1.1)), vec3(2.0, 3.2, 6.0)); }
`;

/**
 * What an active volcano does to the ground's colour `c` at `p`, metres from the middle of its crater, on ground rising by
 * `rise` (RENDER-030, RENDER-032): soot and ash, a lake of lava in the crater, flows on the flanks, and their light.
 */
export const lavaLibrary = /* glsl */ `
${lavaMapLibrary}
${meltLibrary}
// Lava at 'at' (metres, moving with it), its skin torn open by 'open' (1 all melt, 0 closed but for a few cracks): rafts
// of all sizes, ragged, the cracks between them hottest in the middle. Linear light.
vec3 skin(vec2 at, float open, float sun) {
	float mean = (0.12 + 0.5 * clamp(open, 0.0, 1.0)) * (1.0 + 0.9 * noiseAt(at, 256.0) + 0.9 * noiseAt(at, 128.0)), seen = resolved(48.0), heat = mean;
	vec2 tilt = vec2(0.0);
	if (seen > 0.0) {
		vec2 bent = at + 22.0 * vec2(noiseAt(at, 64.0), noiseAt(at + 50.0, 64.0)) + 7.0 * vec2(seenNoise(at, 16.0), seenNoise(at + 9.0, 16.0))
			+ 2.0 * vec2(seenNoise(at, 4.0), seenNoise(at + 5.0, 4.0));
		vec4 raft = cells(bent / 74.0), slab = cells(bent / 21.0 + 7.0);
		float gape = 24.0 * open - 5.0 + 16.0 * noiseAt(at + 31.0, 128.0); // how wide the cracks stand, metres
		float off = 40.0 * raft.x - gape, blur = max(0.8, mpp);
		heat = (0.68 + 0.25 * smoothstep(-3.0, -20.0, off) * noiseAt(bent * vec2(0.4, 1.0), 16.0)) * (1.0 - smoothstep(-6.0, blur, off)) + 0.34 * exp(-max(off, 0.0) / 5.0);
		// Some rafts have broken up; the cracks between their slabs are younger, thin and red.
		float broken = smoothstep(0.0, 0.4, 1.6 * noiseAt(at + 70.0, 128.0) + open - 0.1) * resolved(14.0);
		heat = max(heat, broken * (0.62 * (1.0 - smoothstep(0.0, 0.5 + blur, 11.0 * slab.x - 0.4)) + 0.2 * exp(-5.0 * slab.x)));
		heat *= 1.0 + 0.35 * noiseAt(bent, 32.0) + 0.5 * seenNoise(bent * vec2(1.0, 0.4), 8.0) + 0.3 * seenNoise(bent, 2.0);
		heat = mix(mean, heat, seen);
		// Each raft lies a little askew, its skin wrinkled into ropes.
		tilt = 0.4 * vec2(raft.w, fract(7.3 * raft.w) - 0.5) + 0.2 * vec2(slab.w, fract(5.1 * slab.w) - 0.5) * broken;
		vec2 rope = bent + 5.0 * vec2(seenNoise(at, 8.0), seenNoise(at + 3.0, 8.0));
		tilt += 1.5 * vec2(seenNoise(rope * vec2(1.0, 0.4), 4.0), seenNoise(rope * vec2(0.4, 1.0) + 20.0, 4.0)) + 0.8 * vec2(seenNoise(rope, 16.0), seenNoise(rope + 20.0, 16.0));
		tilt += 0.9 * vec2(seenNoise(rope, 1.0), seenNoise(rope + 20.0, 1.0)) * seen;
	}
	heat *= uFlame.x;
	vec3 n = normalize(vec3(tilt, 1.0)), eye = normalize(vView);
	vec3 crust = vec3(0.045, 0.041, 0.04) * daylight(dot(n, SUN), n.z, sun, 0.8) + 0.4 * skyGlint(n, eye, 0.42, 0.06);
	return crust * smoothstep(0.55, 0.2, heat) + melt(heat);
}

// The lake, 'shore' metres in from its edge: rafts drift from where the melt wells up to the far shore, where they sink.
vec3 lake(vec2 p, float shore) {
	vec2 spring = p - vec2(${SPRING.join('.0, ')}.0);
	const vec2 WAY = vec2(0.78, 0.63);
	float open = 1.1 * smoothstep(75.0, 15.0, length(spring) + 20.0 * noiseAt(p + 2.0 * uTime, 32.0)) + 0.16 * smoothstep(120.0, 0.0, length(spring));
	// Along the shore the skin tears; on the far side it goes down in a boil.
	open += (0.35 + 0.5 * smoothstep(0.0, 0.8, dot(normalize(p + 0.01), WAY))) * smoothstep(16.0, 2.0, shore + 14.0 * noiseAt(p - 3.0 * uTime, 32.0));
	for (int k = 0; k < 3; k++) { // here and there gas bursts through, and the skin closes again
		float beat = uTime / 9.0 + float(k) / 3.0, age = fract(beat);
		open += 1.6 * smoothstep(0.0, 0.05, age) * (1.0 - age) * smoothstep(30.0, 0.0, length(p - 95.0 * hash22(vec2(floor(beat), float(k)))));
	}
	return skin(p - 1.6 * WAY * uTime, open, 0.35);
}

// Flows on the flanks, cold and running.
vec3 flows(vec3 c, vec2 p, vec2 rise, float ragged) {
	vec4 flow = lavaAt(p);
	float rough = 11.0 * noiseAt(p, 64.0) + 5.0 * seenNoise(p, 16.0) + 2.0 * seenNoise(p, 4.0);

	// Black rock: cold flows, and the banks the running ones have built.
	float half_ = flowWidth(flow.z) * (1.0 + 0.9 * noiseAt(p, 256.0) + 0.5 * noiseAt(p, 128.0)), off = abs(flow.x + 1.2 * rough);
	float bank = min(flow.w + rough + 80.0 * seenNoise(p, 256.0) + 80.0 * seenNoise(p, 512.0), off - 2.7 * half_ - 1.5 * rough);
	float black = smoothstep(10.0 + mpp, -10.0 - mpp, bank);
	if (black > 0.0) {
		vec2 tilt = 1.3 * vec2(seenNoise(p, 16.0) + seenNoise(p, 4.0) + seenNoise(p, 1.0), seenNoise(p + 40.0, 16.0) + seenNoise(p + 40.0, 4.0) + seenNoise(p + 40.0, 1.0));
		vec3 n = normalize(vec3(tilt - rise, 1.0));
		c = mix(c, sqrt(vec3(0.034, 0.03, 0.028) * (1.0 + ragged) * daylight(dot(n, SUN), n.z, 1.0, 0.9)), 0.88 * black);
	}
	vec3 lum = c * c;
	// The running ones: open melt below the source, closing to cracks in black crust towards the foot.
	float wide = max(half_, step(0.5, half_) * 1.1 * mpp * uFlame.x);
	if (off < 6.0 * wide) {
		float open = 0.95 - 0.95 * flow.z - 0.35 * smoothstep(0.5, 1.0, off / max(wide, 1.0));
		vec3 stream = skin(vec2(1.5 * flow.y, 2700.0 * flow.z - 2.2 * uTime), open, 1.0);
		lum += uFlame.x * lum * 7.0 * melt(0.55 * (1.0 - 0.7 * flow.z)) * exp(-max(off - wide, 0.0) / (0.6 * wide + 4.0)); // on its banks
		lum = mix(lum, stream, smoothstep(0.7 * mpp + 1.0, -0.7 * mpp - 1.0, off - wide));
	}
	return sqrt(lum);
}

vec3 scorched(vec3 c, vec2 p, vec2 rise) {
	float r = length(p);
	float shore = ${LAKE}.0 + 60.0 * noiseAt(p, 128.0) + 14.0 * noiseAt(p, 32.0) + 4.0 * seenNoise(p, 8.0) - r;
	if (shore > mpp) return sqrt(lake(p, shore));
	float ragged = seenNoise(p, 256.0) + 0.6 * seenNoise(p, 64.0);
	// Ash, warm enough to melt the snow around the crater.
	float light = dot(c, vec3(0.3, 0.6, 0.1));
	c = mix(c, vec3(0.3, 0.27, 0.26) * (0.45 + 0.8 * light), 0.9 * smoothstep(1500.0, 500.0, r + 500.0 * ragged));
	if (r > 520.0) c = flows(c, p, rise, ragged);
	vec3 lum = c * c;
	// The crater: sooty, in beds one on the other, lit by the lake where its walls face it.
	float high = max(vHigh - uFire.z + 240.0, 0.0), inside = smoothstep(560.0, 380.0, r);
	if (inside > 0.0) {
		float beds = noiseAt(vec2(high + 0.08 * p.x, 0.05 * p.y), 32.0) + 0.7 * seenNoise(vec2(high - 0.05 * p.y, 0.05 * p.x), 8.0);
		lum *= mix(1.0, (0.28 + 0.4 * high / 240.0) * (1.0 + 0.8 * beds), inside);
		vec3 way = vec3(-p, -high);
		float facing = max(dot(normalize(vec3(-rise, 1.0)), normalize(way)) + 0.12, 0.0);
		float flicker = 0.9 + 0.35 * noiseAt(vec2(9.0 * uTime, 0.0), 16.0);
		lum += uFlame.x * inside * (0.05 + lum) * vec3(1.0, 0.2, 0.025) * 6.0 * flicker * facing * 22500.0 / (dot(way, way) + 9000.0) * (1.0 + 0.8 * beds);
	}

	if (shore > -52.0) {
		float rough = 9.0 * noiseAt(p, 64.0) + 4.0 * seenNoise(p, 16.0);
		lum = mix(lum, 0.016 * vec3(1.0, 0.9, 0.85) * (1.0 + 1.1 * seenNoise(p, 8.0) + 0.6 * seenNoise(p, 2.0)), 0.9 * smoothstep(-36.0, -12.0, shore + rough)); // a bench of older crust
		if (shore > -mpp) lum = mix(lum, lake(p, shore), smoothstep(-mpp, mpp, shore));
	}
	return sqrt(lum);
}

// The same once plants have come back over part of it, in patches.
vec3 burnt(vec3 c, vec2 p, vec2 rise) {
	float bare = smoothstep(-0.12, 0.12, 1.24 * uFlame.y - 0.62 + 0.35 * noiseAt(p, 512.0) + 0.25 * noiseAt(p, 128.0) + 0.15 * seenNoise(p, 16.0));
	bare *= 1.0 - (1.0 - uFlame.x) * smoothstep(0.55, 0.8, c.b); // snow lies on it as soon as it is cold
	return bare > 0.0 ? mix(c, scorched(c, p, rise), bare) : c;
}
`;
