import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect } from "../../fixtures";
import { Board } from "../../support/board";
import { fetchAsset, icoSizes, pngSize, previewTagSpecs } from "../../support/branding";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const BRAND = join(ROOT, "web", "public", "brand");

const PNG_LINKS: Record<string, number> = {
  "/favicon-16x16.png": 16,
  "/favicon-32x32.png": 32,
  "/favicon-48x48.png": 48,
  "/apple-touch-icon.png": 180,
  "/icon-192.png": 192,
  "/icon-512.png": 512,
};

test.describe("icons and manifest", () => {
  test("the page links the icon set, the manifest and a theme colour", async ({ page }) => {
    await page.goto("/");
    const href = (sel: string) => page.locator(`head link${sel}`).getAttribute("href");
    expect(await href('[rel="icon"][type="image/svg+xml"]')).toBe("/brand/circle-green.svg");
    for (const size of [16, 32, 48]) expect(await href(`[rel="icon"][sizes="${size}x${size}"]`)).toBe(`/favicon-${size}x${size}.png`);
    expect(await href('[rel="shortcut icon"]')).toBe("/favicon.ico");
    expect(await href('[rel="apple-touch-icon"]')).toBe("/apple-touch-icon.png");
    expect(await href('[rel="manifest"]')).toBe("/site.webmanifest");
    await expect(page.locator('head meta[name="theme-color"]')).toHaveAttribute("content", "#0f7a57");
  });

  test("every icon URL the HTML links resolves with the right type and size", async ({ page, request }) => {
    await page.goto("/");
    const hrefs = await page.locator("head link[rel~='icon'], head link[rel='apple-touch-icon'], head link[rel='manifest']").evaluateAll((els) => els.map((e) => (e as HTMLLinkElement).getAttribute("href")!));
    expect(hrefs.length).toBeGreaterThanOrEqual(7);
    for (const href of hrefs) {
      const { res, body, type } = await fetchAsset(request, href);
      expect(res.status(), href).toBe(200);
      if (href.endsWith(".svg")) expect(type).toBe("image/svg+xml");
      else if (href.endsWith(".png")) {
        expect(type, href).toBe("image/png");
        const px = PNG_LINKS[href];
        expect(pngSize(body), href).toEqual({ width: px, height: px });
      } else if (href.endsWith(".ico")) expect(["image/x-icon", "image/vnd.microsoft.icon"]).toContain(type);
      else expect(type).toBe("application/manifest+json");
    }
  });

  test("/favicon.ico is served at the root and holds 16, 32 and 48 px images", async ({ request }) => {
    const { res, body, type } = await fetchAsset(request, "/favicon.ico");
    expect(res.status()).toBe(200);
    expect(["image/x-icon", "image/vnd.microsoft.icon"]).toContain(type);
    expect(icoSizes(body)).toEqual([16, 32, 48]);
  });

  test("the manifest names the app and its 192 and 512 icons", async ({ request }) => {
    const { res, type } = await fetchAsset(request, "/site.webmanifest");
    expect(res.status()).toBe(200);
    expect(type).toBe("application/manifest+json");
    const m = await res.json();
    expect(m.name).toBe("Mindmaps");
    expect(m.short_name).toBeTruthy();
    expect(m.start_url).toBeTruthy();
    expect(m.display).toBe("standalone");
    expect(m.theme_color).toBe("#0f7a57");
    expect(m.background_color).toBe("#0f7a57");
    const sizes = m.icons.map((i: { sizes: string }) => i.sizes).sort();
    expect(sizes).toEqual(["192x192", "512x512"]);
    for (const icon of m.icons) {
      const { res: r, body } = await fetchAsset(request, icon.src);
      expect(r.status()).toBe(200);
      expect(icon.type).toBe("image/png");
      const px = Number(icon.sizes.split("x")[0]);
      expect(pngSize(body)).toEqual({ width: px, height: px });
    }
  });
});

previewTagSpecs("main Worker", "http://127.0.0.1:" + (process.env.E2E_PORT ?? 8788));

test.describe("header logo", () => {
  test("the landing nav shows the green mark beside the name, once in the accessibility tree", async ({ page }) => {
    await page.goto("/");
    const brand = page.locator("header.lp-nav a.lp-brand");
    const mark = brand.locator("img.brand-logo");
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute("src", "/brand/square-green.svg");
    await expect(mark).toHaveAttribute("aria-hidden", "true");
    await expect(mark).toHaveAttribute("alt", "");
    await expect(page.getByRole("link", { name: "mindmaps", exact: true }).first()).toBeVisible();
    // sized to the text, and loaded (not a broken image)
    const box = await mark.boundingBox();
    expect(box!.width).toBeGreaterThan(14);
    expect(box!.width).toBeLessThan(32);
    expect(await mark.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    // left of the name
    const text = await brand.boundingBox();
    expect(box!.x).toBeLessThanOrEqual(text!.x + 1);
  });

  test("the app rail shows the green mark beside the name", async ({ page, account }) => {
    void account;
    await Board.create(page).then(({ board }) => board.open());
    const mark = page.locator(".rail-brand img.brand-logo");
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute("src", "/brand/square-green.svg");
    await expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(await mark.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator(".rail-brand")).toContainText("mindmaps");
  });

  test("the sign-in page shows the green mark beside the name", async ({ page }) => {
    await page.goto("/login");
    const mark = page.locator("a.auth-brand img.brand-logo");
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute("src", "/brand/square-green.svg");
  });
});

test.describe("brand sources", () => {
  // sha256 of every path's d attribute (joined by newlines), taken from the
  // supplied artwork; proves the clean-up did not touch the geometry.
  const PATHS: Record<string, string> = {
    "circle-green.svg": "4362dc3321460f6be737e29599827c36acb665488cb10108cf18ff5c51019e62",
    "circle-mint.svg": "b30e9a718b6906d0e486074ddf1cda2dce3f0676e0496e29d68bdf289aba0666",
    "square-green.svg": "a1063abea61cf23bec689f17ce22ba85c005561e71793b050338a6980d8982f3",
    "square-mint.svg": "509a4a4f4b3b0b8a22e7246b4b7ccca4a567846786d93caf6a1216298aff043c",
  };
  const FILL: Record<string, [string, string]> = {
    "circle-green.svg": ["#0f7a57", "#e3f1ea"],
    "circle-mint.svg": ["#e3f1ea", "#0f7a57"],
    "square-green.svg": ["#0f7a57", "#e3f1ea"],
    "square-mint.svg": ["#e3f1ea", "#0f7a57"],
  };

  test("there are exactly the four approved SVGs", () => {
    expect(readdirSync(BRAND).sort()).toEqual(Object.keys(PATHS).sort());
  });

  for (const [file, hash] of Object.entries(PATHS)) {
    test(`${file} is clean and keeps the original path data`, () => {
      const svg = readFileSync(join(BRAND, file), "utf8");
      expect(svg).not.toMatch(/<\?xml|<defs|<style|\sclass=|\sid=|\sstyle=|data-name/);
      expect(svg.startsWith("<svg ")).toBe(true);
      const d = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
      expect(createHash("sha256").update(d.join("\n")).digest("hex")).toBe(hash);
      const fills = [...svg.matchAll(/fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
      expect(fills).toEqual(FILL[file]);
    });
  }
});

test.describe("README", () => {
  test("every local file it references exists", () => {
    const md = readFileSync(join(ROOT, "README.md"), "utf8");
    const refs = [...md.matchAll(/(?:\]\(|src="|srcset=")(?!https?:|#|mailto:)([^)"#\s]+)/g)].map((m) => m[1]);
    expect(refs).toContain("docs/screenshot.png");
    expect(refs).toContain("web/public/brand/square-green.svg");
    expect(refs).toContain("web/public/brand/square-mint.svg");
    for (const ref of refs) expect(existsSync(join(ROOT, ref)), ref).toBe(true);
    const shot = readFileSync(join(ROOT, "docs", "screenshot.png"));
    expect(pngSizeOf(shot).width).toBeGreaterThanOrEqual(1600);
  });
});

function pngSizeOf(b: Buffer) {
  const s = pngSize(b);
  if (!s) throw new Error("not a PNG");
  return s;
}
