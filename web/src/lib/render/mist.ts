/**
 * Mist on the floors of valleys (RENDER-031), for land, rivers and lakes; needs water.ts's library and airLibrary. `misty`
 * veils the colour `c` at `uv` of the tile and `m` metres (periodic) on ground that climbs by `rise`. It lies up to 200
 * metres deep over the nearest brook, and on level ground, in drifting banks, where more than some 400 mm of rain a year
 * falls (`rain`: / 4080 mm). The more level the look the more of it lies in the way: from straight above it is a breath,
 * close by it is nothing.
 */
export const mistLibrary = /* glsl */ `
uniform sampler2D uNear; // r metres above the brook, b shade; see prepare.ts
vec3 misty(vec3 c, vec2 uv, vec2 m, float rain, float rise) {
	float far = (1.0 - exp(-vAway * uDist / 7000.0)) * smoothstep(500.0, 150.0, mpp);
	if (far < 0.01) return c;
	vec4 near = texture(uNear, uv);
	float deep = max(smoothstep(210.0, 20.0, near.r * 255.0), smoothstep(0.1, 0.03, rise)) * smoothstep(0.6, 0.2, rise) * smoothstep(0.1, 0.22, rain);
	if (deep < 0.01) return c;
	vec2 at = m - WIND * uTime * 4.0;
	float bank = noiseAt(at, 16384.0) + 0.7 * noiseAt(at, 4096.0) + 0.4 * seenNoise(at, 1024.0) + 0.2 * seenNoise(at, 256.0);
	float thick = 0.32 * far * deep * smoothstep(-0.15, 0.5, bank) / max(normalize(vView).z, 0.15);
	return mix(mix(haze(-vView.xy), vec3(0.93, 0.95, 0.97), 0.5) * mix(0.68, 1.0, 1.0 - near.b), c, exp(-thick));
}
`;
