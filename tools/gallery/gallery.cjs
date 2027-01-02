// Gallery contact sheet (QA-004): the whole map of 24 fixed and 24 random seeds on one sheet.
//
//   node tools/gallery/gallery.cjs [webUrl] [outDir]      default http://localhost:5173 and artifacts/gallery
//
// Needs the API and a web server running (dev or preview) and `npm install` in web/ (Playwright comes from there).
// Writes gallery.html (self-contained) and gallery.png; prints each seed's load time. Random seeds change per run and
// are printed, so a bad one can be reopened at /w/<seed>. Exits 1 if any world failed to load or a shader didn't compile.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(path.join(__dirname, '../../web/node_modules/playwright'));

const [url = 'http://localhost:5173', out = path.join(__dirname, '../../artifacts/gallery')] = process.argv.slice(2);
// The fixed set: the four seeds used since M0, some spread over the range, and word seeds (CORE-004).
const fixed = ['1', '7', '42', '1337', '2', '3', '5', '8', '13', '21', '99', '256', '1000', '4096', '65535', '123456',
  '9999999', '31415926', '271828182', '4294967295', 'dragonfall', 'the grey marches', 'saltmoor', 'emberfold'];
const random = Array.from({ length: 24 }, () => String(Math.floor(Math.random() * 2 ** 32)));

(async () => {
  // The real GPU on Windows; software WebGL elsewhere (CI has no GPU).
  const gl = process.platform === 'win32' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader'];
  const launch = () => chromium.launch({ args: [...gl, '--enable-unsafe-swiftshader'] });
  const shots = [];
  const queue = [...fixed, ...random];
  // A browser draws all its pages on one thread without a GPU, so each worker has its own.
  async function worker() {
    const browser = await launch();
    for (let seed; (seed = queue.shift()) !== undefined; ) {
      const page = await browser.newPage({ viewport: { width: 960, height: 600 } }); // its own, so a slow world can't hold up the next
      let error = '';
      page.on('console', (m) => m.text().includes('Shader Error') && (error = m.text().split('\n')[0]));
      const started = Date.now();
      let note = '';
      let failed = true;
      let image = '';
      try {
        await page.goto(`${url}/w/${encodeURIComponent(seed)}`, { timeout: 240000 });
        await page.waitForSelector('[data-settled=true], [role=alert]', { timeout: 240000 });
        // The whole map without what lies over it.
        await page.keyboard.press('Escape');
        await page.keyboard.press('0');
        await page.addStyleTag({ content: '.world > :not(.map, [role=alert]) { display: none !important }' });
        await page.waitForTimeout(3000);
        await page.waitForSelector('[data-settled=true], [role=alert]', { timeout: 240000 });
        image = (await page.screenshot({ type: 'jpeg', quality: 80, timeout: 240000 })).toString('base64');
        failed = (await page.locator('[role=alert]').count()) > 0;
        note = failed ? await page.locator('[role=alert] p').innerText() : (await page.title()).split(' · ')[1];
        if (error) [failed, note] = [true, error];
      } catch (e) {
        note = e.message.split('\n')[0];
      }
      await page.close();
      const ms = Date.now() - started;
      shots.push({ seed, note, ms, image, failed, random: random.includes(seed) });
      console.log(`${seed.padEnd(18)} ${String(ms).padStart(6)} ms  ${note}`);
    }
    await browser.close();
  }
  await Promise.all([worker(), worker()]); // more would starve each other where the maps are drawn in software

  const order = [...fixed, ...random];
  shots.sort((a, b) => order.indexOf(a.seed) - order.indexOf(b.seed));
  const cell = (s) => `<figure><img src="data:image/jpeg;base64,${s.image}"><figcaption${s.failed ? ' style="color:#a33"' : ''}><b>${s.seed}</b>${s.random ? ' (random)' : ''} · ${s.note} · ${(s.ms / 1000).toFixed(1)} s</figcaption></figure>`;
  const html = `<!doctype html><meta charset="utf-8"><title>Chronicler gallery</title>
<style>body{margin:0;padding:12px;background:#efe3c8;font:12px system-ui;color:#3b2f24}
main{display:grid;grid-template-columns:repeat(6,320px);gap:10px}figure{margin:0}img{width:320px;height:200px;display:block}
figcaption{padding:3px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}</style>
<main>${shots.map(cell).join('')}</main>`;
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'gallery.html'), html);
  const browser = await launch();
  const sheet = await browser.newPage({ viewport: { width: 2010, height: 800 } });
  await sheet.setContent(html);
  await sheet.screenshot({ path: path.join(out, 'gallery.png'), fullPage: true });
  await browser.close();
  console.log(`wrote ${path.join(out, 'gallery.html')} and gallery.png`);
  const failures = shots.filter((s) => s.failed);
  if (failures.length) {
    console.log(`${failures.length} failed: ${failures.map((s) => s.seed).join(', ')}`);
    process.exitCode = 1;
  }
})();
