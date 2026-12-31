// Photographs boughs of Poly Haven's scanned trees (CC0) into web/src/lib/render/scans/boughs.webp (D-107).
//   node tools/scans/boughs.cjs CACHE_FOLDER      needs Playwright, api.polyhaven.com and dl.polyhaven.org
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const [cache] = process.argv.slice(2);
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

const get = async (url) => {
	const answer = await fetch(url, { headers: { 'user-agent': 'curl/8' } });
	if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
	return Buffer.from(await answer.arrayBuffer());
};

async function fetchModel(name) {
	const at = path.join(cache, name);
	if (fs.existsSync(path.join(at, `${name}.gltf`))) return;
	const { url, include } = JSON.parse(await get(`https://api.polyhaven.com/files/${name}`)).gltf['1k'].gltf;
	for (const [file, from] of [...Object.entries(include).map(([f, { url }]) => [f, url]), [`${name}.gltf`, url]]) {
		const to = path.join(at, path.normalize(file));
		if (!to.startsWith(at)) throw new Error(file);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.writeFileSync(to, await get(from));
	}
}

(async () => {
	for (const name of new Set(BOUGHS.flatMap(({ copies }) => copies.map((copy) => copy.name)))) await fetchModel(name);
	const roots = { three: path.join(web, 'node_modules/three'), models: path.resolve(cache) };
	const server = http
		.createServer((request, answer) => {
			const [, top, ...rest] = request.url.split('/');
			const file = roots[top] ? path.join(roots[top], ...rest) : path.join(__dirname, 'boughs.html');
			answer.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' : 'application/octet-stream' });
			fs.createReadStream(file).pipe(answer);
		})
		.listen(0);
	const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
	const page = await browser.newPage();
	page.on('console', (line) => line.type() === 'error' && console.log(line.text()));
	await page.goto(`http://localhost:${server.address().port}/`);
	await page.waitForFunction(() => window.make);
	// Expressions do not survive the way into the page as they are.
	const sheet = await page.evaluate(
		(text) => window.make(JSON.parse(text, (key, value) => (key === 'skip' ? new RegExp(value) : value))),
		JSON.stringify(BOUGHS, (key, value) => (value instanceof RegExp ? value.source : value))
	);
	const out = path.join(web, 'src/lib/render/scans/boughs.webp');
	fs.writeFileSync(out, Buffer.from(sheet.split(',')[1], 'base64'));
	console.log(out, fs.statSync(out).size, 'bytes');
	await browser.close();
	server.close();
})();
