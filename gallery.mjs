// Opens all the sites locally. Needs Node, nothing to install.
//   node gallery.mjs            then visit http://localhost:8300
// Each site gets its own port because they link to /guide/ from their own root.
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, sep } from 'node:path';

const ROOT = import.meta.dirname, BASE = Number(process.env.PORT) || 8300;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp' };
const about = Object.fromEntries(JSON.parse(readFileSync(join(ROOT, 'docs/briefs.json'), 'utf8')).map((b) => [b.slug, b]));
const slugs = readdirSync(join(ROOT, 'sites')).filter((d) => statSync(join(ROOT, 'sites', d)).isDirectory()).sort();

function serve(dir, port, home) {
  createServer((req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (home && path === '/') { res.writeHead(200, { 'content-type': TYPES['.html'] }); return res.end(home); }
      let file = join(dir, path);
      if (file !== dir && !file.startsWith(dir + sep)) throw new Error('outside the site');
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      const data = readFileSync(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(data);
    } catch { res.writeHead(404); res.end('Not found'); }
  }).listen(port, '127.0.0.1');
}

slugs.forEach((slug, i) => serve(join(ROOT, 'sites', slug), BASE + 1 + i));
const cards = slugs.map((slug, i) => {
  const url = `http://localhost:${BASE + 1 + i}/`;
  return `<article><a href="${url}"><img src="/${slug}.webp" alt="" width="960" height="600"><h2>${about[slug].title}</h2></a><p>${about[slug].genre} · <a href="${url}guide/">Guide</a></p></article>`;
}).join('');
serve(join(ROOT, 'docs/shots'), BASE, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Website inspiration</title><style>
body{margin:0;background:#fff;color:#1b1b1b;font:16px/1.45 system-ui;padding:36px clamp(18px,4vw,56px)}h1{font-size:30px;margin:0 0 24px}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr));gap:30px 22px}img{width:100%;height:auto;display:block}
a{color:inherit}article>a{text-decoration:none}a:hover img,a:focus-visible img{outline:3px solid #1b1b1b}h2{font-size:17px;margin:10px 0 0}p{margin:0;color:#555}</style><h1>Website inspiration: ${slugs.length} sites</h1><main>${cards}</main></html>`);
console.log(`Open http://localhost:${BASE}`);
