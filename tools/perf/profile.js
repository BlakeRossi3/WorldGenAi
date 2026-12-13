// CPU profile of a zoom-in (docs/PLAN-seamless-zoom.md): which functions block the page.
//
//   node profile.js <seed> <mapX> <mapY>                 e.g. node profile.js 1 624.465 853.619
//
// Opens /w/<seed> at phone size, centres the map point, zooms from the whole map to the deepest zoom, and prints the
// script time and the top functions by self time. Setup as for zoom.js.
const { chromium } = require('playwright');
const [seed, mx, my] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
  await page.goto(`http://localhost:5173/w/${seed}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  const box = await page.locator('canvas').boundingBox();
  const fit = 0.92 * Math.min(box.width / 1600, box.height / 1000); // MapRenderer.fit
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const px = cx + (Number(mx) - 800) * fit, py = cy + (Number(my) - 500) * fit;
  await page.mouse.move(px, py);
  await page.mouse.down();
  await page.mouse.move((px + cx) / 2, (py + cy) / 2, { steps: 5 });
  await page.mouse.move(cx, cy, { steps: 5 });
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.waitForTimeout(1000);

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  for (let i = 0; i < 36; i++) {
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(350);
  }
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  const wall = Date.now() - t0;
  const { profile } = await cdp.send('Profiler.stop');

  const nodes = new Map(profile.nodes.map((n) => [n.id, n.callFrame]));
  const self = new Map();
  profile.samples.forEach((id, i) => {
    const f = nodes.get(id);
    const key = `${f.functionName || '(anonymous)'} ${f.url.split('/').pop().split('?')[0]}`;
    self.set(key, (self.get(key) || 0) + profile.timeDeltas[i] / 1000);
  });
  const script = [...self].filter(([k]) => !/^\((idle|program)\)/.test(k)).reduce((s, [, ms]) => s + ms, 0);
  console.log(`wall ${wall} ms, script ${script.toFixed(0)} ms`);
  for (const [key, ms] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 28))
    console.log(ms.toFixed(0).padStart(7), 'ms ', key);
  await browser.close();
})();
