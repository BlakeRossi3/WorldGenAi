import type { History, Moment } from '#lib/data/history.ts';
import { clamp, smooth } from './cells.ts';

/*
 * What a year has made of the country close up (TIME-010, D-068). The tiles hold for every year: each field, house, lane and
 * tree knows how settled its place must be for it to be there, and the shaders compare that with the year's state of the land,
 * a small picture of the whole map painted by realms.ts.
 */

/** People in a cell whose land is all taken: as many as live in the villages and towns the tiles hold there. */
const FULL = 5000;
/** People in the country of the smallest town (Settlements.cs); a greater one is laid out for the most who ever lived in its cell. */
const USUAL = 5000;
/** The share of the land the tiles hold as fields where all is settled. The rest of what people clear is pasture and heath: woods felled. */
const PLOUGHED = 0.3;
/** Villages in a cell where all is settled (Settlements.cs). */
const VILLAGES = 21;

/** What each cell shows: the share of its land settled (below 0, that of the villages' sites where wanderers camp), how far its people have come over 5, the share of its woods left standing, and how much of a town at its heart is built. */
export function traces(
	now: Moment,
	{ first, most }: Pick<History, 'first' | 'most'>
): Float32Array<ArrayBuffer> {
	const out = new Float32Array(4 * now.people.length);
	now.people.forEach((people, c) => {
		const craft = now.craft[c];
		const settled = craft < 0.9 ? 0 : Math.min(1, people / FULL);
		const wild = 1 - PLOUGHED * settled;
		const woods = first.trees[c] > 0 ? clamp(now.trees[c] / first.trees[c] / wild) : 1;
		// Towns grow with their country, and as its people leave the fields.
		const town =
			settled &&
			Math.max(
				0.12,
				Math.sqrt(clamp(people / Math.max(USUAL, most[c]))) *
					(0.25 + 0.75 * smooth((craft - 1) / 3))
			);
		// Bands of some 25 wander over the land, and camp where villages will stand.
		const camps = craft < 0.9 ? -Math.min(3, people / 25) / VILLAGES : 0;
		out.set([settled || camps, craft / 5, woods, town], 4 * c);
	});
	return out;
}

/** How long a burnt house lies in ruins, years. */
export const SCARS = 40;

/** The share of each cell's houses that burnt and no one has rebuilt: most of a stormed city or of a place under an erupting volcano, less as years pass, and some where land was won; over 1 while it still smokes. `before` is SCARS years before `now`. */
export function burnt({ doc }: History, now: Moment, before: Moment): Float32Array {
	const wars = doc.wars.filter((w) => w.from <= now.year && w.to >= before.year);
	const out = Float32Array.from(now.realm, (realm, c) => {
		const lost = before.realm[c];
		const taken =
			realm !== lost &&
			wars.some((w) => {
				const [us, them] = [
					[w.attacker, ...w.with],
					[w.defender, ...w.against]
				];
				return (
					(us.includes(realm) && them.includes(lost)) || (them.includes(realm) && us.includes(lost))
				);
			});
		return taken ? 0.15 : 0;
	});
	for (const { blow, cell, year } of doc.disasters)
		if ((blow === 5 || blow === 1) && year <= now.year && year > now.year - SCARS)
			out[cell] = now.year - year < 3 ? 1.5 : 0.75 * (1 - (now.year - year) / SCARS) + 0.1;
	return out;
}

/** Share of a village's life that passes before the last of them is founded. */
const LATEST = 0.7;

/** GLSL: how far a place has grown and what is left of its fields and houses, from the year's state of the land at a spot. */
export const pastLibrary = /* glsl */ `
uniform float uYear;
uniform vec4 uHere; // see space.ts
uniform sampler2D uPast; // share of the land settled (below 0, of the villages' sites with a camp), craft / 5, woods left, how much of a town is built
uniform sampler2D uOnce; // the same 120 years ago; the share of the houses burnt in the last 40 years in place of the woods
// How far the place of this rank (tiles.ts) has grown, 0 not yet founded to 1; roads between towns (255) come with carts.
float grown(float rank, vec4 past) {
	if (rank < 1.5) return past.a;
	if (rank > 254.5) return clamp(12.0 * past.r, 0.0, 1.0) * smoothstep(0.35, 0.45, past.g);
	if (rank > 250.5 && rank < 251.5) return uHere.x; // coal
	if (rank > 251.5) return past.r > 0.0 ? clamp(2.0 * (5.0 * past.g - (rank < 252.5 ? 1.8 : rank < 253.5 ? 2.8 : 2.3)), 0.0, 1.0) : 0.0; // a mine, once its metal is known
	return clamp((past.r - ${LATEST} * rank / 251.0) / ${1 - LATEST}, 0.0, 1.0);
}
// How far a tree that falls in these years, one of 'look', is in its ten minutes: under the axe up to 0.1, then down, trimmed up to 0.2 and carted off; at the end a young one comes up.
float felling(float look, float time) { return fract(time / 600.0 + 3019.7 * look); }
// Whether wanderers camp at this village's site: they move on every few years.
bool camped(float rank, vec4 past) { return past.r < 0.0 && rank > 1.5 && rank < 250.5 && fract(rank * 0.0791 + floor(uYear / 20.0) * 0.618) < -past.r; }
// How much of the land is used where that is 'use' once its place has grown to the full: fields and houses spread from its
// middle, where that is highest. What comes out is even across the houses.
float useNow(float use, float rank, float k) {
	if (use <= 0.7) return 0.7 * max(0.0, use / 0.7 - (1.0 - k));
	float most = rank < 1.5 ? 1.0 : 0.65, built = (use - 0.7) / 0.3 / most - (1.0 - k);
	return built > 0.0 ? 0.7 + 0.3 * most * smoothstep(0.0, 0.22, built) : 0.7 * k;
}
`;

/** How far a place must have grown for its houses to stand at a spot of this `use` and `rank`: useNow, the other way round. */
export const builtFrom = (use: number, rank: number) =>
	use > 0.7 ? clamp(1 - (use - 0.7) / 0.3 / (rank > 1 ? 0.65 : 1)) : 1;
