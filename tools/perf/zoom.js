// Zoom benchmark (docs/PLAN-seamless-zoom.md, baseline and targets).
//
//   node zoom.js <seed> <mapX> <mapY> [cpuThrottle]      e.g. node zoom.js 1 365.76 470 4
//
// Opens /w/<seed> at phone size (390 x 780, DPR 2), centres the map point, pans, then zooms from the whole map to the
// deepest zoom in steps, and prints per step: frame rate, worst frame, long-task time, tiles fetched and their latency.
// Needs both servers running (API :5080, web :5173) and Playwright, kept outside the repo: in a scratch folder run
// `npm i playwright` and `npx playwright install chromium` once, then point NODE_PATH at its node_modules.
// The optional cpuThrottle (4 is roughly a phone) slows the page's CPU. Set SHOTS=name to save a screenshot per step.
// Uses the real GPU when Chromium can; the GPU in use is printed first.
const { chromium } = require('playwright');
const [seed, mx, my, throttle] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
  const tiles = [];
  const started = new Map();
  let aborted = 0;
  page.on('request', (r) => r.url().includes('/tiles/') && started.set(r, Date.now()));
  page.on('requestfailed', (r) => r.url().includes('/tiles/') && aborted++);
  page.on('requestfinished', async (r) => {
    if (!started.has(r)) return;
    const size = (await r.sizes().catch(() => null))?.responseBodySize ?? 0;
    tiles.push({ ms: Date.now() - started.get(r), size, z: Number(r.url().split('/tiles/')[1].split('/')[0]) });
  });
  if (throttle) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(throttle) });
  }
  await page.goto(`http://localhost:5173/w/${seed}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  console.log('GPU:', await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  }));

  // Frames, the worst frame and long-task time since the last read().
  await page.evaluate(() => {
    window.__m = { frames: 0, worst: 0, long: 0, last: performance.now() };
    const tick = (t) => {
      const m = window.__m;
      m.frames++;
      m.worst = Math.max(m.worst, t - m.last);
      m.last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__m.long += e.duration;
    }).observe({ entryTypes: ['longtask'] });
  });
  const read = () => page.evaluate(() => {
    const m = { ...window.__m };
    Object.assign(window.__m, { frames: 0, worst: 0, long: 0, last: performance.now() });
    return m;
  });
  const report = (label, m, since, extra = '') =>
    console.log(`${label}: ${(m.frames * 1000 / (Date.now() - since)).toFixed(0).padStart(3)} fps, worst frame ` +
      `${m.worst.toFixed(0).padStart(4)} ms, long tasks ${m.long.toFixed(0).padStart(5)} ms${extra}`);

  const box = await page.locator('canvas').boundingBox();
  const fit = 0.92 * Math.min(box.width / 1600, box.height / 1000); // MapRenderer.fit
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const px = cx + (Number(mx) - 800) * fit, py = cy + (Number(my) - 500) * fit;

  // Pan the whole-map view in circles.
  await read();
  let t0 = Date.now();
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 0; i < 60; i++) await page.mouse.move(cx + 60 * Math.sin(i / 5), cy + 60 * Math.cos(i / 5));
  await page.mouse.up();
  report('whole-map pan', await read(), t0);

  // Centre the map point (hold still before letting go, so momentum doesn't fling the map).
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Fit' }).click();
  await page.waitForTimeout(500);
  await page.mouse.move(px, py);
  await page.mouse.down();
  await page.mouse.move((px + cx) / 2, (py + cy) / 2, { steps: 5 });
  await page.mouse.move(cx, cy, { steps: 5 });
  await page.waitForTimeout(400);
  await page.mouse.up();
  await page.waitForTimeout(1000);
  await read();

  // Zoom in two wheel notches at a time until three steps past the deepest tile zoom (13).
  let top = 0;
  for (let step = 0, extra = 0; extra < 3 && step < 40; step++) {
    const before = tiles.length;
    t0 = Date.now();
    for (let i = 0; i < 2; i++) {
      await page.mouse.wheel(0, -300);
      await page.waitForTimeout(350);
    }
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(700);
    const got = tiles.slice(before);
    top = Math.max(top, ...got.map((t) => t.z));
    if (top >= 13) extra++;
    const mean = got.length ? got.reduce((s, t) => s + t.ms, 0) / got.length : 0;
    report(`step ${String(step).padStart(2)}`, await read(), t0,
      `, tiles ${String(got.length).padStart(3)} (z${[...new Set(got.map((t) => t.z))].join(',')}) ` +
      `mean ${mean.toFixed(0)} ms, ${(got.reduce((s, t) => s + t.size, 0) / 1024).toFixed(0)} KB`);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}-${String(step).padStart(2, '0')}.png` });
  }

  // Zoom all the way back out in one go.
  t0 = Date.now();
  for (let i = 0; i < 20; i++) {
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(60);
  }
  report('zoom out', await read(), t0);
  console.log(`total: ${tiles.length} tiles fetched, ${aborted} requests aborted, ` +
    `${(tiles.reduce((s, t) => s + t.size, 0) / 1048576).toFixed(1)} MB`);
  await browser.close();
})();
