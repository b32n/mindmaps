// Checks on the brand assets and the tags that point at them. Shared by the
// branding spec (main Worker) and the PUBLIC_ORIGIN spec, so the image URLs are
// held to the same standard whichever way the Worker learns its address.
import { expect, test, type APIRequestContext } from "@playwright/test";

/** Width and height from a PNG's IHDR chunk, or null if it is not a PNG. */
export function pngSize(buf: Buffer): { width: number; height: number } | null {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 24 || !buf.subarray(0, 8).equals(sig) || buf.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** The sizes in an .ico's directory, or null if it is not one. */
export function icoSizes(buf: Buffer): number[] | null {
  if (buf.length < 6 || buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return null;
  const n = buf.readUInt16LE(4);
  return Array.from({ length: n }, (_, i) => buf[6 + i * 16] || 256);
}

export async function fetchAsset(request: APIRequestContext, url: string) {
  const res = await request.get(url);
  return { res, body: await res.body(), type: (res.headers()["content-type"] ?? "").split(";")[0].trim() };
}

/** Link-preview tags on the landing page, which must name this instance's own `origin`. */
export function previewTagSpecs(label: string, origin: string) {
  test.describe(`link-preview tags, ${label}`, () => {
    test("og:image and twitter:image are absolute and on this instance's origin", async ({ page, request }) => {
      await page.goto("/");
      const meta = (sel: string) => page.locator(`head meta[${sel}]`).getAttribute("content");
      const want = `${origin}/og-image.png`;
      expect(await meta('property="og:image"')).toBe(want);
      expect(await meta('name="twitter:image"')).toBe(want);
      expect(await meta('property="og:image:width"')).toBe("1200");
      expect(await meta('property="og:image:height"')).toBe("630");
      expect(await meta('property="og:image:type"')).toBe("image/png");
      expect(await meta('property="og:image:alt"')).toMatch(/Mindmaps/);
      expect(await meta('name="twitter:card"')).toBe("summary_large_image");
      // what a crawler sees: the same tags in the HTML before any script runs
      const html = await (await request.get("/")).text();
      expect(html).toContain(`<meta property="og:image" content="${want}" />`);
      expect(html).not.toContain("mindmaps.b32n.io");
    });

    test("the image the tag names is a 1200x630 PNG", async ({ request }) => {
      const { res, body, type } = await fetchAsset(request, "/og-image.png");
      expect(res.status()).toBe(200);
      expect(type).toBe("image/png");
      expect(pngSize(body)).toEqual({ width: 1200, height: 630 });
    });

    test("the landing HTML is still the app shell, served as HTML, with the tags only on /", async ({ request }) => {
      const res = await request.get("/");
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toMatch(/^text\/html/);
      const html = await res.text();
      expect(html).toContain('<div id="root">');
      expect(html).toContain('<script type="module"');
      // the static tags are untouched and not duplicated
      expect(html.match(/property="og:image"/g)).toHaveLength(1);
      expect(html.match(/name="twitter:image"/g)).toHaveLength(1);
      expect(html.match(/name="twitter:card"/g)).toHaveLength(1);
      expect(html).toContain('<link rel="manifest" href="/site.webmanifest"');
      // HEAD answers too, without a body
      const head = await request.head("/");
      expect(head.status()).toBe(200);
      expect(head.headers()["content-type"]).toMatch(/^text\/html/);
    });

    test("other paths are unaffected: SPA routes get the plain shell, API and assets are untouched", async ({ request }) => {
      for (const path of ["/login", "/brain", "/app", "/privacy"]) {
        const res = await request.get(path);
        expect(res.status(), path).toBe(200);
        const html = await res.text();
        expect(html, path).toContain('<div id="root">');
        // Only "/" is rewritten with absolute image URLs. No other route may carry an
        // image tag at all, least of all a relative or wrong-origin one. (Match meta
        // elements, not the words: index.html's comment mentions og:image.)
        expect(html.match(/<meta[^>]*(?:og:image|twitter:image)[^>]*>/g) ?? [], path).toEqual([]);
      }
      expect((await request.get("/api/boards")).status()).toBe(401);
      const me = await request.get("/api/auth/me");
      expect((await me.json()).user).toBeNull();
      const robots = await request.get("/robots.txt");
      expect(robots.status()).toBe(200);
      expect(robots.headers()["content-type"]).toMatch(/^text\/plain/);
      // a query string does not change what "/" is
      const q = await (await request.get("/?ref=card")).text();
      expect(q).toContain(`content="${origin}/og-image.png"`);
    });

    test("a POST to / is not answered with the page", async ({ request }) => {
      const res = await request.post("/", { data: {} });
      expect(res.headers()["content-type"] ?? "").not.toMatch(/^text\/html/);
    });
  });
}
