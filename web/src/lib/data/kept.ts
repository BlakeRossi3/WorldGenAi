/** What this browser remembers under `name`, or `other` if nothing. */
export function kept<T>(name: string, other: T): T {
	try {
		return (JSON.parse(localStorage.getItem(`chronicler:${name}`) ?? 'null') as T) ?? other;
	} catch {
		return other;
	}
}

/** Has this browser remember something. */
export function keep(name: string, value: unknown): void {
	try {
		localStorage.setItem(`chronicler:${name}`, JSON.stringify(value));
	} catch {
		// A private window may refuse: then it is forgotten.
	}
}

/** A view someone saved: the hash of its address says where and when. */
export interface Saved {
	seed: string;
	name: string;
	hash: string;
}
/** A world someone has been to. */
export interface Visited {
	seed: string;
	kind: string;
}

/** Puts a world first among those one has been to, of which the last eight are kept. */
export function visited(seed: string, kind: string): void {
	const others = kept<Visited[]>('worlds', []).filter((world) => world.seed !== seed);
	keep('worlds', [{ seed, kind }, ...others].slice(0, 8));
}
