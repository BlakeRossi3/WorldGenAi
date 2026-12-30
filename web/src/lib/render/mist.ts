/**
 * Mist on the floors of valleys (RENDER-031), for land, rivers and lakes; needs water.ts's library and airLibrary. `misty`
 * veils the colour `c` at `uv` of the tile and `m` metres (periodic) in drifting banks, where more than some 400 mm of
 * rain a year falls (`rain`: / 4080 mm); `low` 0 to 1 says how much gathers there: on land up to 200 metres over the
 * nearest brook, and on level ground (terrain.ts). The more level the look the more of it lies in the way: from straight
 * above it is a breath, close by it is nothing.
 */
export const mistLibrary = /* glsl */ `
uniform sampler2D uNear; // b shade; see prepare.ts
vec3 misty(vec3 c, vec2 uv, vec2 m, float low, float rain) {
	float deep = low * (1.0 - exp(-vAway * uDist / 7000.0)) * smoothstep(500.0, 150.0, mpp) * smoothstep(0.1, 0.22, rain);
	if (deep < 0.01) return c;
	float thick = 0.32 * deep * weather(m - WIND * uTime * 4.0).g / max(normalize(vView).z, 0.15);
	return mix(mix(haze(-vView.xy), vec3(0.93, 0.95, 0.97), 0.5) * mix(1.0, 0.68, texture(uNear, uv).b), c, exp(-thick));
}
`;
