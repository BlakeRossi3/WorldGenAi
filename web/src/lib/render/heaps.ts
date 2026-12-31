import { noise } from './vegetation.ts';
import { airLibrary, lightLibrary } from './space.ts';
import { stoneLibrary } from './rock.ts';
import { scanLibrary } from './scans.ts';

/*
 * Heaps of what was dug up and tipped, and of salt: slumped cones, as steep as loose stone lies, one rough shape turned and
 * stretched so that no two look alike.
 */

const [AROUND, ROWS] = [22, 6];

/** Its corners, as those of masonry.ts: across it, -1 to 1, then their share of its height. */
export const heap = (() => {
	const [position, out, normal, index]: number[][] = [[], [], [], []];
	const high = (x: number, y: number) => {
		const far = Math.hypot(x, y);
		const rough =
			noise(x * 2.6 + 9, y * 2.6 + 9, 81) + 0.5 * noise(x * 6 + 9, y * 6 + 9, 82) - 0.75;
		return 1.1 - Math.sqrt(1.21 * far * far + 0.02) + 0.26 * rough * Math.min(1, 1.5 - far);
	};
	for (let j = 0; j <= ROWS; j++)
		for (let i = 0; i <= AROUND; i++) {
			const [turn, far] = [(2 * Math.PI * (i % AROUND)) / AROUND, j / (ROWS - 1)];
			const [x, y] = [far * Math.cos(turn), far * Math.sin(turn)];
			// Its foot reaches into the ground.
			position.push(x, y, j < ROWS ? high(x, y) : -1, 0);
			out.push(0, 0, 0);
			normal.push(
				high(x - 0.05, y) - high(x + 0.05, y),
				high(x, y - 0.05) - high(x, y + 0.05),
				0.1
			);
			const [a, b] = [j * (AROUND + 1) + i, (j + 1) * (AROUND + 1) + i];
			if (i < AROUND && j < ROWS) index.push(a, a + 1, b + 1, a, b + 1, b);
		}
	return { position, out, normal, index };
})();

/** Follows vertexHead of buildings.ts, whose raised() says what stands this year. */
export const heapVertex = /* glsl */ `
out vec3 vAt; // metres from its middle, east and south, and up
out vec3 vNormal;
flat out vec4 vLook; // look, what it is made of; which stone the country has, how dry it is
flat out vec3 vLight; // shares of the sun and the sky; snow
void main() {
	float stands = raised();
	gl_Position = vec4(0.0);
	if (stands == 0.0) return;
	float turn = 40.0 * aGround.x, high = 0.36 * size.y, c = cos(turn), s = sin(turn);
	vec2 along = aPlace.zw, across = vec2(-along.y, along.x), half_ = 0.55 * size.xy;
	vec2 at = vec2(c * aPosition.x - s * aPosition.y, s * aPosition.x + c * aPosition.y) * half_, n = vec2(c * aNormal.x - s * aNormal.y, s * aNormal.x + c * aNormal.y) / half_;
	vAt = vec3(at.x * along + at.y * across, aPosition.z * high);
	vNormal = normalize(vec3(n.x * along + n.y * across - aGround.zw * aNormal.z / high, aNormal.z / high));
	vLook = vec4(aGround.x, abs(aSince.x - 251.0) < 0.5 ? 9.0 : made.x, made.zw); // of coal
	vLight = vec3(aLight.xy, snowed(aLight.z - uSeason.x * aLight.w, 1000.0));
	gl_Position = place(uCorner + aPlace.xy + vAt.xy, aGround.y + dot(aGround.zw, vAt.xy) + uGrown * stands * vAt.z / uLift);
}
`;

export const heapFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec3 vAt;
in vec3 vNormal;
flat in vec4 vLook;
flat in vec3 vLight;
out vec4 outColour;
uniform float uMpp;
uniform vec4 uCast;
uniform sampler2D uRock;
${lightLibrary}
${airLibrary}
${stoneLibrary}
${scanLibrary}
void main() {
	if (uCast.w > 0.0) {
		outColour = vec4(0.0);
		return;
	}
	// Broken rock, stained by what is in it, the finest at the top.
	int made = int(vLook.y + 0.5);
	vec3 stone = mix(countryStone(vLook.z, vLook.w), vec3(0.72, 0.68, 0.6), 0.2), stain = made == 9 ? vec3(0.07) : made == 10 ? vec3(0.93, 0.92, 0.89) : vLook.w > 0.5 ? vec3(0.62, 0.5, 0.38) : vec3(0.42, 0.37, 0.32);
	vec2 at = vAt.xy + 90.0 * vLook.x;
	float broad = texture(uRock, at / 19.0).b - 0.5;
	vec3 c = mix(0.8 * stone, stain, clamp((made > 8 ? 0.85 : 0.35 + 0.4 * fract(7.0 * vLook.x)) + 1.2 * broad, 0.0, 1.0)) * (1.0 + 0.6 * broad);
	vec3 loose = reliefOf(at, GRIT), lumps = reliefOf(3.0 * at, GRIT);
	c *= mix(vec3(1.0), scanned(at, GRIT) * scanned(3.0 * at, GRIT), made == 10 ? 0.25 : 0.8);
	vec3 n = normalize(normalize(vNormal) + vec3(loose.xy * vec2(1.0, -1.0) + 0.7 * lumps.xy * vec2(1.0, -1.0), 0.0));
	c = mix(c, vec3(0.88, 0.91, 0.95), 0.8 * vLight.z);
	float sky = vLight.y * (0.6 + 0.6 * loose.z) * mix(0.6, 1.0, smoothstep(0.0, 1.0, vAt.z));
	outColour = vec4(air(shown(lit(c, daylight(dot(n, SUN), n.z, vLight.x, sky), vec3(0.0))), uMpp), unsunned(dot(n, SUN), n.z, vLight.x, sky));
}
`;
