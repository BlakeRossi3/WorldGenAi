/** What a list of values is: see Packed.cs. */
type Outline =
	| { o: Record<string, Outline> }
	| { a: [Outline, Outline] }
	| { n: [decimals: number, told: number, bytes: number] }
	| { j: unknown[] };

/** Reads a document in columns (Packed.cs) and what follows it in the file. */
export function unpack(file: ArrayBuffer): [document: unknown, rest: Uint8Array] {
	const bytes = new Uint8Array(file);
	let at = 4 + new DataView(file).getUint32(0, true);
	const column = (count: number, [decimals, told, wide]: [number, number, number]) => {
		const out = new Array<number>(count);
		let largest = -1;
		for (let i = 0; i < count; i++) {
			let folded = 0;
			for (let k = wide - 1; k >= 0; k--) folded = 256 * folded + bytes[at + k * count + i];
			out[i] =
				(folded % 2 ? -(folded + 1) / 2 : folded / 2) +
				(told === 4 ? largest + 1 : told && i >= told ? out[i - told] : 0);
			largest = Math.max(largest, out[i]);
		}
		at += wide * count;
		return decimals ? out.map((whole) => whole / 10 ** decimals) : out;
	};
	const list = (count: number, outline: Outline): unknown[] => {
		if ('j' in outline) return outline.j;
		if ('n' in outline) return column(count, outline.n);
		if ('a' in outline) {
			const lengths = list(count, outline.a[0]) as number[];
			const all = list(
				lengths.reduce((sum, length) => sum + length, 0),
				outline.a[1]
			);
			let from = 0;
			return lengths.map((length) => all.slice(from, (from += length)));
		}
		const out = Array.from({ length: count }, (): Record<string, unknown> => ({}));
		for (const [name, inner] of Object.entries(outline.o))
			list(count, inner).forEach((value, i) => (out[i][name] = value));
		return out;
	};
	const outline = JSON.parse(new TextDecoder().decode(bytes.subarray(4, at))) as Outline;
	return [list(1, outline)[0], bytes.subarray(at)];
}
