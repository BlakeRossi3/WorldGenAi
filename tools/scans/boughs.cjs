// Photographs Poly Haven's scanned trees and grasses (CC0) into web/src/lib/render/scans/boughs.webp and grass.webp (D-107, D-122).
// and a meadow from above into CACHE_FOLDER/meadow, where pack.py looks for it.
//   node tools/scans/boughs.cjs CACHE_FOLDER boughs|grass|meadow      needs Playwright, api.polyhaven.com and dl.polyhaven.org
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const [cache, kind] = process.argv.slice(2);
const web = path.join(__dirname, '../../web');
const ball = (name, count, spread, more) =>
	Array.from({ length: count }, (_, k) => {
		const [a, down] = [2.4 * k, 1 - (2 * (k + 0.5)) / count];
		const flat = Math.sqrt(1 - down * down) * spread;
		return { name, at: [flat * Math.cos(a), down * spread, flat * Math.sin(a)], turn: [0.5 * Math.sin(5 * k), 1.7 * k, 0.5 * Math.cos(3 * k)], ...more(k) };
	});
/** The boughs, in the order trees.ts has them: broad leaves, small ones, pine, fir (from the trunk on the left to its tip), scrub, and bare ones. */
const BOUGHS = [
	{ half: 1.35, copies: [0, 0.8, 1.6, 2.3, 3.1, 3.8, 4.4, 5.4].map((y) => ({ name: 'island_tree_01', centre: [0.9 * Math.cos(2 * y), 3.4, 0.9 * Math.sin(2 * y)], turn: [0, y, 0], skip: /branches|01$/, scale: 2 })) },
	{ half: 1.15, copies: [0.4, 2.2].map((y) => ({ name: 'tree_small_02', centre: [0.1, 3.3, 0.9], turn: [0, y, 0], skip: /trunk/ })) },
	{ half: 1.15, copies: ball('pine_sapling_small', 14, 0.6, (k) => ({ only: `pine_sapling_small_${'abc'[k % 3]}`, centre: [0, 0.7, 0] })) },
	{ half: 0.62, round: false, copies: [0, 1.1, 2.3].map((x) => ({ name: 'fir_sapling', only: 'fir_sapling_a', centre: [0, 0.64, 0], turn: [x, 0, -Math.PI / 2] })) },
	{ half: 1, copies: ball('searsia_lucida', 5, 0.3, (k) => ({ only: `searsia_lucida_${'ab'[k % 2]}_LOD0`, centre: [0, 1.2, 0], turn: [0, 1.3 * k, 0] })) },
	{ half: 1.5, round: false, copies: [0.4, 1.7, 3.2].map((y) => ({ name: 'tree_small_02', centre: [0.1, 3.05, 0.7], turn: [0, y, 0], skip: /leaves|trunk/ })) }
];

/** The cards of grass, in the order grass.ts has them: meadow, meadow with herbs, grazed turf, grass in seed, wheat and barley. */
const [blades, herbs, turf, seed] = [['grass_medium_01', /tall|large|mid/], ['dandelion_01', /./], ['grass_bermuda_01', /medium/], ['grass_medium_02', /./]].map(([name, only]) => ({ name, only }));
const GRASS = [
	{ wide: 1, tall: 0.4, kinds: [{ ...blades, count: 46 }, { ...seed, count: 10 }] },
	{ wide: 1, tall: 0.4, kinds: [{ ...blades, count: 30 }, { ...herbs, count: 12, high: 1.5 }, { ...seed, count: 8 }] },
	{ wide: 0.6, tall: 0.15, kinds: [{ ...turf, count: 90 }, { ...blades, count: 26, scale: 0.4 }] },
	{ wide: 1, tall: 0.42, kinds: [{ ...seed, count: 24 }, { ...blades, count: 24 }] },
	{ wide: 1.4, tall: 1.25, kinds: [{ name: 'corn', count: 100 }] },
	{ wide: 1.4, tall: 1.25, kinds: [{ name: 'barley', count: 100 }] }
];
/** What grows on 16 m of meadow, and how much of each. */
const MEADOW = {
	count: 90000,
	plants: [
		{ name: 'grass_medium_01', only: /tall|small|mid_b/, much: 5, scale: 1.5 },
		{ name: 'grass_medium_02', only: /_[abc]$/, much: 2.5, scale: 1.5 },
		{ name: 'dandelion_01', only: /_[cde]_/, much: 0.5, scale: 1.3 },
		{ name: 'weed_plant_02', only: /_[bc]_/, much: 0.4, scale: 1.3 }
	]
};
const SHEET = { boughs: BOUGHS, grass: GRASS, meadow: MEADOW }[kind];

const get = async (url) => {
	const answer = await fetch(url, { headers: { 'user-agent': 'curl/8' } });
	if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
	return Buffer.from(await answer.arrayBuffer());
};

async function fetchModel(name) {
	const at = path.join(cache, name);
	if (fs.existsSync(path.join(at, `${name}.gltf`))) return;
	const files = JSON.parse(await get(`https://api.polyhaven.com/files/${name}`)), { url, include } = files.gltf['1k'].gltf;
	const mask = kind !== 'boughs' ? [['mask.png', files.Alpha['1k'].png.url]] : []; // what the model itself leaves out
	for (const [file, from] of [...Object.entries(include).map(([f, { url }]) => [f, url]), ...mask, [`${name}.gltf`, url]]) {
		const to = path.join(at, path.normalize(file));
		if (!to.startsWith(at)) throw new Error(file);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.writeFileSync(to, await get(from));
	}
}

(async () => {
	for (const name of new Set((SHEET.plants ?? SHEET.flatMap(({ copies, kinds }) => copies ?? kinds)).map((one) => one.name)))
		if (name.includes('_')) await fetchModel(name);
	const roots = { three: path.join(web, 'node_modules/three'), models: path.resolve(cache) };
	const server = http
		.createServer((request, answer) => {
			const [, top, ...rest] = request.url.split('/');
			const file = roots[top] ? path.join(roots[top], ...rest) : path.join(__dirname, `${kind}.html`);
			answer.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' : 'application/octet-stream' });
			fs.createReadStream(file).pipe(answer);
		})
		.listen(0);
	const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
	const page = await browser.newPage();
	page.on('console', (line) => /error|log/.test(line.type()) && console.log(line.text()));
	await page.goto(`http://localhost:${server.address().port}/`);
	await page.waitForFunction(() => window.make);
	// Expressions do not survive the way into the page as they are.
	const sheet = await page.evaluate(
		(text) => window.make(JSON.parse(text, (key, value) => (/skip|only/.test(key) && value.startsWith('/') ? new RegExp(value.slice(1)) : value))),
		JSON.stringify(SHEET, (key, value) => (value instanceof RegExp ? `/${value.source}` : value))
	);
	const pictures = kind === 'meadow' ? Object.entries(sheet).map(([name, url]) => [path.join(cache, kind, `${name}.jpg`), url]) : [[path.join(web, `src/lib/render/scans/${kind}.webp`), sheet]];
	for (const [out, url] of pictures) {
		fs.mkdirSync(path.dirname(out), { recursive: true });
		fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
		console.log(out, fs.statSync(out).size, 'bytes');
	}
	await browser.close();
	server.close();
})();
