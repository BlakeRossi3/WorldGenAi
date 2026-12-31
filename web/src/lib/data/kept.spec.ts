import { beforeEach, expect, it } from 'vitest';
import { kept, visited } from './kept.ts';

beforeEach(() => {
	const items = new Map<string, string>();
	globalThis.localStorage = {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value)
	} as Storage;
});

it('remembers the last eight worlds, each once, the latest first', () => {
	for (const seed of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '4'])
		visited(seed, 'archipelago');
	expect(
		kept<{ seed: string }[]>('worlds', [])
			.map((w) => w.seed)
			.join('')
	).toBe('49876532');
});

it('does without where the browser refuses', () => {
	globalThis.localStorage = {
		getItem: () => {
			throw new Error('no');
		}
	} as unknown as Storage;
	expect(kept('saving', true)).toBe(true);
});
