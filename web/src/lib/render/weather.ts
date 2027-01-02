import { LinearMipmapLinearFilter, RepeatWrapping, WebGLRenderTarget } from 'three';
import { cellLibrary } from './cellular.ts';
import { picture, type Easel } from './easel.ts';
import { library } from './water.ts';

/** Side of the weather map, pixels: 128 metres each. */
const SIDE = 1024;

/**
 * The slow, wide patterns of the air, worked out once instead of at every pixel of every frame (PERF-005): r how thick the
 * clouds are, g the banks of mist, b slicks on the sea, a groups of waves and gusts; b and a average a half.
 */
const weatherFragment = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUV;
out vec4 outColour;
${library}
float wrap;
${cellLibrary('mod(i + o, wrap)')}
void main() {
	vec2 m = vUV * PERIOD;
	// Heaps upon heaps, round on the outside, in loose fields askew to the noise's squares.
	vec2 bent = m + 1500.0 * vec2(noiseAt(m, 8192.0), noiseAt(m + 911.0, 8192.0));
	float cloud = 0.9 * pnoise(vec2(2.0 * m.x + m.y, 2.0 * m.y - m.x) / 65536.0, 2.0), mist = pnoise(m / 16384.0, 8.0), weight = 0.36;
	for (float s = 8192.0; s > 600.0; s *= 0.5) {
		wrap = PERIOD / s;
		cloud += 1.5 * weight * (0.45 - length(cells(bent / s).yz));
		mist += 1.9 * weight * noiseAt(m, 0.5 * s);
		weight *= 0.6;
	}
	float slick = noiseAt(m, 8192.0) + 0.5 * noiseAt(m, 4096.0), gust = 0.5 * noiseAt(m, 4096.0) + 0.7 * noiseAt(m, 1024.0) + 0.8 * noiseAt(m, 512.0);
	outColour = vec4(smoothstep(0.05, 0.3, cloud), smoothstep(-0.15, 0.5, mist), 0.5 + 0.5 * vec2(slick, gust));
}
`;

/** The weather map, drawn once. */
export function weatherTexture(easel: Easel): WebGLRenderTarget {
	const target = new WebGLRenderTarget(SIDE, SIDE, {
		depthBuffer: false,
		generateMipmaps: true,
		minFilter: LinearMipmapLinearFilter,
		wrapS: RepeatWrapping,
		wrapT: RepeatWrapping
	});
	const material = picture(weatherFragment);
	easel.paint(material, target);
	material.dispose();
	return target;
}
