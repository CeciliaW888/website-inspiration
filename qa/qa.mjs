// QA harness: for each site dir, serve it, load in headless Chrome (rAF fires there),
// collect console errors / pageerrors, measure FPS, screenshot home (2 moments) + guide.
// Usage: node qa.mjs [slug ...]   (default: all dirs in ../sites)
import puppeteer from 'puppeteer-core';
import { createServer } from 'http';
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync, existsSync } from 'fs';
import { join, extname } from 'path';

const SITES = join(import.meta.dirname, '..', 'sites');
const OUT = join(import.meta.dirname, 'out');
mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

function serve(dir, port) {
  return new Promise((resolve) => {
    const srv = createServer((req, res) => {
      try {
        let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        if (p.endsWith('/')) p += 'index.html';
        let file = join(dir, p);
        if (!existsSync(file) && !extname(file)) file = join(dir, p, 'index.html'); // cleanUrls-ish
        if (!existsSync(file) && !extname(file)) file = join(dir, p + '.html');
        const data = readFileSync(file);
        res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
        res.end(data);
      } catch { res.writeHead(404); res.end('nf'); }
    });
    srv.listen(port, () => resolve(srv));
  });
}

const slugs = process.argv.slice(2).length ? process.argv.slice(2)
  : readdirSync(SITES).filter(d => statSync(join(SITES, d)).isDirectory());

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--hide-scrollbars', '--force-device-scale-factor=1', '--use-gl=angle'],
});

const report = [];
// Random base so concurrent harness runs (agents verify their own work) don't collide.
let port = 8200 + Math.floor(Math.random() * 1200);
for (const slug of slugs) {
  const dir = join(SITES, slug);
  const srv = await serve(dir, ++port);
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  page.on('pageerror', e => errors.push('pageerror: ' + String(e).slice(0, 300)));
  page.on('requestfailed', r => errors.push('reqfail: ' + r.url().slice(0, 200) + ' ' + (r.failure()?.errorText || '')));
  const entry = { slug, errors, fps: null, guide: null, files: readdirSync(dir).join(',') };
  try {
    await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle0', timeout: 30000 });
    await new Promise(r => setTimeout(r, 2500));
    await page.screenshot({ path: join(OUT, `${slug}-hero.png`) });
    entry.fps = await page.evaluate(() => new Promise(res => {
      let n = 0; const t0 = performance.now();
      const tick = () => { n++; (performance.now() - t0 < 2000) ? requestAnimationFrame(tick) : res(Math.round(n / 2)); };
      requestAnimationFrame(tick); setTimeout(() => res(0), 6000);
    }));
    // mid-page moment
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight * 0.45, behavior: 'instant' }));
    await new Promise(r => setTimeout(r, 1800));
    await page.screenshot({ path: join(OUT, `${slug}-mid.png`) });
    // bottom (footer/credit)
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    await new Promise(r => setTimeout(r, 1200));
    await page.screenshot({ path: join(OUT, `${slug}-end.png`) });
    // guide
    const g = await page.goto(`http://localhost:${port}/guide/`, { waitUntil: 'networkidle0', timeout: 20000 });
    entry.guide = g.status();
    await new Promise(r => setTimeout(r, 800));
    await page.screenshot({ path: join(OUT, `${slug}-guide.png`) });
    entry.guideWords = await page.evaluate(() => (document.body.innerText.match(/\S+/g) || []).length);
    // mobile check
    await page.setViewport({ width: 375, height: 812 });
    await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle0', timeout: 20000 });
    await new Promise(r => setTimeout(r, 1500));
    entry.hOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2);
    await page.screenshot({ path: join(OUT, `${slug}-mobile.png`) });
  } catch (e) { entry.errors.push('HARNESS: ' + String(e).slice(0, 200)); }
  await page.close();
  srv.close();
  report.push(entry);
  console.log(JSON.stringify(entry));
}
await browser.close();
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
