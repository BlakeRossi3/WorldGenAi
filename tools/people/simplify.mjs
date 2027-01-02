// Makes bodies.bin of what pack.py leaves in a folder: twice the same body, for right before the eye and for near by. See pack.py.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const folder = resolve(process.argv[2]) + "/";
const { MeshoptSimplifier } = createRequire(folder)("meshoptimizer");
await MeshoptSimplifier.ready;
const read = (name) => new Uint8Array(readFileSync(folder + name)).buffer;
const whole = new Uint32Array(read("triangles"));

/** Floats a corner in pack.py's output: place and facing on a man, the same on a woman, and the part. */
const ALL = 13;
const WEIGHTS = [0.03, 0.03, 0.03, 1, 1, 1, 0.03, 0.03, 0.03, 5];
const [counts, parts] = [[], []];
for (const [name, triangles] of Object.entries({ near: 3600, mid: 1100 })) {
  const from = new Float32Array(read(`${name}.corners`));
  const count = from.length / ALL;
  const [places, rest] = [
    new Float32Array(3 * count),
    new Float32Array((ALL - 3) * count),
  ];
  for (let k = 0; k < count; k++) {
    const corner = from.subarray(ALL * k, ALL * (k + 1));
    // Heads count double, for that is where one looks.
    const above = Math.max(0, corner[2] - 1.5);
    const large = 1 + Math.min(1, above / 0.06);
    places.set(
      [large * corner[0], large * corner[1], corner[2] + above],
      3 * k,
    );
    rest.set(corner.subarray(3), (ALL - 3) * k);
  }
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(
    whole,
    places,
    3,
    rest,
    ALL - 3,
    WEIGHTS,
    null,
    3 * triangles,
    1,
  );
  const used = [...new Set(kept)];
  const at = new Map(used.map((corner, k) => [corner, k]));
  const [where, facing] = [
    new Int16Array(6 * used.length),
    new Int8Array(8 * used.length),
  ];
  used.forEach((corner, k) => {
    const c = from.subarray(ALL * corner, ALL * (corner + 1));
    where.set(
      [c[0], c[1], c[2], c[6], c[7], c[8]].map((v) => Math.round(16000 * v)),
      6 * k,
    );
    facing.set(
      [c[3], c[4], c[5], c[9], c[10], c[11]].map((v) => Math.round(127 * v)),
      8 * k,
    );
    facing[8 * k + 6] = Math.round(c[12]);
  });
  counts.push(used.length, kept.length);
  parts.push(
    where,
    facing,
    Uint16Array.from(kept, (corner) => at.get(corner)),
  );
}
// The counts of corners and of corners of triangles, twice; then, twice: places (1/16000 m), facing with the part, triangles.
writeFileSync(
  folder + "bodies.bin",
  Buffer.concat(
    [new Uint32Array(counts), ...parts].map((a) => new Uint8Array(a.buffer)),
  ),
);
