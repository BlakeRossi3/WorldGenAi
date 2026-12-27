/* Seasons (RENDER-034): the year as it changes the land. Summer is the land as the climate paints it. */
import { cellLibrary } from './cellular.ts';


/** What each season is: how far the year stands from its mean towards the depth of winter, and 1 as it wanes, -1 as it waxes. */
export const SEASONS = {
	summer: [-1, 0],
	autumn: [0.15, 1],
	winter: [1, 1],
	spring: [0.25, -1]
} as const;
export type Season = keyof typeof SEASONS;

/**
 * Half the difference (°C) between the warmest month and the coldest, where the snowline stands at `line` metres and `rain`
 * mm fall in a year. It grows with the sine of the latitude, and with the distance from the sea as Gorczynski's index of
 * continentality has it (range = (K + 20.4) sin / 1.7), here told from the rain, which comes from the sea.
 */
export function swing(line: number, rain: number): number {
	const latitude = Math.sqrt(Math.max(0, 33 - 0.0065 * line) / 0.0072); // Climate.AtSeaLevel, turned round
	const continental = 45 - 30 * Math.min(1, rain / 1500);
	return ((continental + 20.4) / 3.4) * Math.sin((latitude * Math.PI) / 180);
}

/** What the season does to a place where it is `now` °C this month; swing() is the function above. */
export const seasonLibrary = /* glsl */ `
uniform vec2 uSeason; // see SEASONS
float swing(float line, float rain) {
	return (65.4 - 30.0 * min(1.0, rain / 1500.0)) / 3.4 * sin(radians(sqrt(max(0.0, 33.0 - 0.0065 * line) / 0.0072)));
}
// The share of the leaves of trees that shed them which have come down, or are not out yet.
float leafless(float now) {
	return uSeason.y == 0.0 ? 0.0 : clamp(((uSeason.y > 0.0 ? 4.0 + 6.0 * uSeason.x : 7.0) - now) / 3.0, 0.0, 1.0);
}
// The colour c of their crowns: gold, orange and russet by 'pick' (0 to 1) in autumn, twigs in winter, fresh in spring.
vec3 turning(vec3 c, float now, float pick) {
	float light = (c.r + c.g + c.b) / 0.78;
	vec3 turned = pick < 0.5 ? mix(vec3(0.62, 0.53, 0.22), vec3(0.58, 0.39, 0.18), 2.0 * pick) : mix(vec3(0.58, 0.39, 0.18), vec3(0.43, 0.27, 0.17), 2.0 * pick - 1.0);
	c = mix(c, turned * light, 0.9 * max(uSeason.y, 0.0) * clamp((13.0 - now) / 4.0, 0.0, 1.0));
	c = mix(c, vec3(0.4, 0.47, 0.2) * light, 0.6 * max(-uSeason.y, 0.0) * clamp((16.0 - now) / 4.0, 0.0, 1.0));
	return mix(c, vec3(0.36, 0.31, 0.27) * light, leafless(now));
}
// The share of the ground that lies under this season's snow.
float snowed(float now, float rain) {
	return uSeason.y == 0.0 ? 0.0 : clamp((0.5 - now) / 3.0, 0.0, 1.0) * min(1.0, rain / 300.0);
}
`;

/** Ice on lakes and rivers; for shaders with the water library. */
export const iceLibrary = /* glsl */ `
${seasonLibrary}
${cellLibrary()}
// How hard still water is frozen, 0 to 1, 'down' the tile and 'metres' above the sea.
uniform vec2 uLine; // the snowline at the tile's top and bottom edge, m
float frozen(float down, float metres, float rain) {
	float line = mix(uLine.x, uLine.y, down);
	return uSeason.y == 0.0 ? 0.0 : clamp((uSeason.x * swing(line, rain) + 4.0 - 0.0065 * (line - metres)) / 3.0, 0.0, 1.0);
}
// Its ice at m: swept bare and dark, or under snow, and cracked.
vec3 iceAt(vec2 m) {
	float drift = noiseAt(m, 512.0) + 0.6 * seenNoise(m, 128.0) + 0.4 * seenNoise(m, 32.0) + 0.3 * seenNoise(m, 8.0);
	float crack = cells(m / 70.0 + 0.12 * vec2(noiseAt(m, 32.0), noiseAt(m + 77.0, 32.0))).x * 70.0, wide = max(0.5, mpp);
	crack = (1.0 - smoothstep(0.0, wide, crack)) * min(1.0, 1.5 / wide) * smoothstep(-0.1, 0.2, noiseAt(m + 311.0, 256.0));
	vec3 c = mix(vec3(0.5, 0.62, 0.68), vec3(0.86, 0.9, 0.94), smoothstep(-0.35, 0.15, drift));
	return mix(c, vec3(0.9, 0.95, 0.97), 0.6 * crack);
}
`;
