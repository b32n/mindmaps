// Renders every raster brand asset from the SVG sources in web/public/brand/.
//
//   npm run build:icons
//
// The SVGs are the single source; the PNGs and favicon.ico they produce are
// committed, so a normal build never runs this. Re-run it only when the art or
// the OG layout changes. It drives Playwright's Chromium (already a dev
// dependency), so there is nothing extra to install beyond `npm run e2e:install`.
//
// Outputs (all under web/public/):
//   favicon-16x16.png, favicon-32x32.png, favicon-48x48.png   circle-green
//   favicon.ico                                                16/32/48, PNG-compressed
//   apple-touch-icon.png (180)                                 square-green on a full-bleed green square
//   icon-192.png, icon-512.png                                 square-green (web manifest)
//   og-image.png (1200x630)                                    mint mark, wordmark and tagline on green

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "web", "public");
const brand = (name) => readFileSync(join(PUBLIC, "brand", `${name}.svg`), "utf8").trim();

const GREEN = "#0f7a57";
const MINT = "#e3f1ea";

// The tagline is the site's own og:description, read from the HTML so the image
// and the tags cannot drift apart.
function tagline() {
  const html = readFileSync(join(ROOT, "web", "index.html"), "utf8");
  const m = /property="og:description"\s+content="([^"]+)"/.exec(html);
  if (!m) throw new Error("og:description not found in web/index.html");
  return m[1];
}

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const scaled = (svg, size) => svg.replace("<svg ", `<svg width="${size}" height="${size}" `);

const page = (w, h, body, bg = "transparent") =>
  `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;width:${w}px;height:${h}px;background:${bg};overflow:hidden}svg{display:block}</style>${body}`;

async function shot(browser, w, h, body, bg) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await p.setContent(page(w, h, body, bg));
  await p.evaluate(() => document.fonts.ready);
  const png = await p.screenshot({ omitBackground: bg === undefined, clip: { x: 0, y: 0, width: w, height: h } });
  await p.close();
  return png;
}

/** A .ico holding PNG-compressed images (supported since Vista). */
function ico(images) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const dir = images.map(({ size, png }) => {
    const e = Buffer.alloc(16);
    e[0] = size;
    e[1] = size;
    e.writeUInt16LE(1, 4); // planes
    e.writeUInt16LE(32, 6); // bit depth
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([head, ...dir, ...images.map((i) => i.png)]);
}

const out = (name, data) => {
  writeFileSync(join(PUBLIC, name), data);
  console.log(`wrote web/public/${name}`);
};

const browser = await chromium.launch();
try {
  const circle = brand("circle-green");
  const square = brand("square-green");

  const fav = {};
  for (const size of [16, 32, 48]) {
    fav[size] = await shot(browser, size, size, scaled(circle, size));
    out(`favicon-${size}x${size}.png`, fav[size]);
  }
  out("favicon.ico", ico([16, 32, 48].map((size) => ({ size, png: fav[size] }))));

  // iOS fills transparent corners with black, so the touch icon is the same art
  // on a full-bleed green square.
  out("apple-touch-icon.png", await shot(browser, 180, 180, scaled(square, 180), GREEN));
  out("icon-192.png", await shot(browser, 192, 192, scaled(square, 192)));
  out("icon-512.png", await shot(browser, 512, 512, scaled(square, 512)));

  const og = `<div style="box-sizing:border-box;width:1200px;height:630px;background:${GREEN};color:${MINT};
      font-family:Inter,'Helvetica Neue',Arial,'Liberation Sans','DejaVu Sans',sans-serif;
      padding:0 96px;display:flex;flex-direction:column;justify-content:center;gap:40px">
    <div style="display:flex;align-items:center;gap:36px">
      ${scaled(brand("square-mint"), 150)}
      <div style="font-size:110px;font-weight:700;letter-spacing:-0.03em;line-height:1">Mindmaps</div>
    </div>
    <div style="font-size:38px;line-height:1.35;font-weight:400;max-width:1000px">${esc(tagline())}</div>
  </div>`;
  out("og-image.png", await shot(browser, 1200, 630, og, GREEN));
} finally {
  await browser.close();
}
