import { test, expect, type Page } from "@playwright/test";
import { problems, readButtons, required } from "../../support/contrast";

// The public pages: the landing page and /brain (the `.lp` pages), the sign-in
// and email-link pages, and the legal pages. Every one is light, and every
// button on it, in every state, meets WCAG AA (see support/contrast.ts).
const PAGES = ["/", "/brain", "/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/privacy", "/terms"];

async function settle(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("#root > *").first()).toBeVisible();
}

/** Relative luminance of a computed `rgb()` colour. */
const lum = (css: string) => {
  const [r, g, b] = (css.match(/[\d.]+/g) ?? ["0", "0", "0"]).slice(0, 3).map((v) => {
    const s = Number(v) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

for (const width of [1280, 375]) {
  test.describe(`public pages at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const path of PAGES) {
      test(`${path}: every button meets WCAG AA contrast in each state`, async ({ page }) => {
        await settle(page, path);
        const readings = await readButtons(page);
        // the page has buttons to check (the email-link pages show only a message on an instance without email, or when opened bare)
        if (["/", "/brain", "/login", "/register"].includes(path)) expect(readings.length).toBeGreaterThan(0);
        for (const r of readings) expect(r.ratio, `${r.label} [${r.state}]`).toBeGreaterThanOrEqual(required(r));
        expect(problems(readings)).toEqual([]);
      });

      test(`${path}: buttons and form controls use the page font, Inter`, async ({ page }) => {
        await settle(page, path);
        const fonts = await page.locator('button, input, select, textarea, [role="button"], a[class*="btn"]').evaluateAll((els) =>
          els
            .filter((e) => (e as HTMLElement).offsetParent !== null && (e as HTMLInputElement).type !== "hidden")
            .map((e) => ({ what: `${e.tagName.toLowerCase()} ${(e.textContent || (e as HTMLInputElement).type || "").trim().slice(0, 30)}`, family: getComputedStyle(e).fontFamily })),
        );
        for (const f of fonts) expect(f.family, f.what).toMatch(/^"?Inter Variable"?,/);
      });

      test(`${path}: is a light page`, async ({ page }) => {
        await settle(page, path);
        const colours = await page.evaluate(() => {
          const root = document.querySelector("#root > *") as HTMLElement;
          // the first opaque background from the page root down is what the eye sees as the ground
          const ground = (e: Element | null): string => {
            for (let n = e; n; n = n.parentElement) {
              const c = getComputedStyle(n).backgroundColor;
              if (!/rgba\(.*, 0\)|transparent/.test(c)) return c;
            }
            return "rgb(255, 255, 255)";
          };
          return { ground: ground(root), text: getComputedStyle(root).color, scheme: getComputedStyle(document.documentElement).colorScheme };
        });
        expect(lum(colours.ground), `ground ${colours.ground}`).toBeGreaterThan(0.85);
        expect(lum(colours.text), `text ${colours.text}`).toBeLessThan(0.2);
      });
    }
  });
}

test.describe("landing page look", () => {
  test("the Get started button is white on the logo green with a visible focus ring", async ({ page }) => {
    await page.goto("/");
    const btn = page.locator("header.lp-nav a.lp-btn-primary");
    await expect(btn).toBeVisible();
    await expect(btn).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(btn).toHaveCSS("background-color", "rgb(15, 122, 87)");
    await page.keyboard.press("Tab");
    await btn.focus();
    await expect(btn).toHaveCSS("outline-style", "solid");
    await btn.hover();
    await expect(btn).toHaveCSS("background-color", "rgb(12, 100, 72)");
  });

  test("the header shows the green mark and the page is not dark", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("header.lp-nav img.brand-logo")).toHaveAttribute("src", "/brand/square-green.svg");
    await expect(page.locator(".lp")).toHaveCSS("background-color", "rgb(247, 248, 251)");
    await expect(page.locator(".lp-h1")).toHaveCSS("color", "rgb(12, 18, 34)");
  });

  test("fonts are self-hosted: no request leaves this origin, and the headings use Space Grotesk", async ({ page, baseURL }) => {
    const foreign: string[] = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (/^https?:$/.test(u.protocol) && u.origin !== new URL(baseURL!).origin) foreign.push(r.url());
    });
    const fontFiles: string[] = [];
    page.on("response", (r) => r.url().endsWith(".woff2") && fontFiles.push(r.url()));
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    expect(foreign).toEqual([]);
    expect(fontFiles.length).toBeGreaterThan(0);
    expect(await page.locator(".lp-h1").evaluate((e) => getComputedStyle(e).fontFamily)).toContain("Space Grotesk");
    expect(await page.evaluate(() => document.fonts.check('16px "Inter Variable"'))).toBe(true);
  });

  test("the signed-in app keeps its own look: the shared tokens are untouched outside the public pages", async ({ page }) => {
    await page.goto("/login");
    const app = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--bg").trim());
    expect(app).toBe("#f6f8f7");
    await expect(page.locator(".auth-page")).toHaveCSS("background-color", "rgb(247, 248, 251)");
  });
});
