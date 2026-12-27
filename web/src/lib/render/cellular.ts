/** GLSL for cells: `at` names the lattice point that seeds a cell. */
export const cellLibrary = (at = 'i + o') => /* glsl */ `
// Cells around scattered points: x the distance to the nearest edge between two, yz the way to its point, w its number.
vec4 cells(vec2 p) {
	vec2 i = floor(p), f = p - i;
	vec2 best = vec2(0.0);
	float d1 = 9.0, d2 = 9.0, id = 0.0;
	for (int y = -1; y <= 1; y++)
		for (int x = -1; x <= 1; x++) {
			vec2 o = vec2(x, y);
			vec2 h = hash22(${at});
			vec2 r = o + 0.5 + 0.42 * h - f;
			float d = dot(r, r) + 0.12 * (1.0 + h.y); // some cells large, some small
			if (d < d1) { d2 = d1; d1 = d; best = r; id = h.x; }
			else if (d < d2) d2 = d;
		}
	return vec4(sqrt(d2) - sqrt(d1), best, id);
}
`;
