// WCAG contrast checks for the public pages, from computed styles in a real
// browser. Buttons and button-styled links are found on the page, their text and
// background colours read (compositing translucent backgrounds and walking up to
// the first opaque ancestor when a button is transparent), and the ratios
// computed with the WCAG 2.x relative-luminance formula.
//
// Checked per button, in each state it can be put in:
//   default / hover   text colour against its own background: 4.5:1, or 3:1 for
//                     large text (>= 24px, or >= 18.66px and bold)
//   focus-visible     a visible outline that is 3:1 against what is behind it
//   boundary          where a button has a fill or border, that edge against the
//                     surrounding background: 3:1
//   disabled          reported, not asserted (WCAG exempts inactive controls)
import type { Locator, Page } from "@playwright/test";

export const BUTTONS =
  'button, [role="button"], a[class*="btn"], input[type="button"], input[type="submit"]';

export interface Reading {
  label: string;
  selector: string;
  state: "default" | "hover" | "focus" | "disabled";
  fg: string;
  bg: string;
  ratio: number;
  fontPx: number;
  bold: boolean;
  large: boolean;
  /** contrast of the fill/border edge against what surrounds the button; null when it has neither */
  boundary: number | null;
  /** focus only: outline colour against what is behind it; null when there is no outline */
  outline: number | null;
  disabled: boolean;
  gradient: boolean;
}

export const required = (r: Pick<Reading, "large">) => (r.large ? 3 : 4.5);

/** Runs in the page: everything it needs is inside, so it can be serialised. */
function measure(el: Element, state: string) {
  type RGBA = [number, number, number, number];
  const parse = (c: string): RGBA => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return [0, 0, 0, 0];
    const p = m[1].split(/[,/ ]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const over = (top: RGBA, under: RGBA): RGBA => {
    const a = top[3] + under[3] * (1 - top[3]);
    if (a === 0) return [0, 0, 0, 0];
    const ch = (i: number) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a;
    return [ch(0), ch(1), ch(2), a];
  };
  const lum = ([r, g, b]: RGBA) => {
    const f = (v: number) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a: RGBA, b: RGBA) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const hex = (c: RGBA) => `#${[0, 1, 2].map((i) => Math.round(c[i]).toString(16).padStart(2, "0")).join("")}${c[3] < 1 ? `@${c[3].toFixed(2)}` : ""}`;
  /** the colour behind `node`'s own background: its ancestors composited down to an opaque one */
  const behind = (node: Element | null): RGBA => {
    const layers: RGBA[] = [];
    for (let n = node; n; n = n.parentElement) {
      layers.push(parse(getComputedStyle(n).backgroundColor));
      if (layers[layers.length - 1][3] === 1) break;
    }
    let acc: RGBA = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) acc = over(layers[i], acc);
    return acc;
  };

  const cs = getComputedStyle(el);
  const outside = behind(el.parentElement);
  const own = parse(cs.backgroundColor);
  const bg = over(own, outside);
  const fg = over(parse(cs.color), bg);
  const fontPx = parseFloat(cs.fontSize);
  const bold = Number(cs.fontWeight) >= 700;
  const edges: number[] = [];
  for (const side of ["Top", "Right", "Bottom", "Left"]) {
    const width = parseFloat((cs as unknown as Record<string, string>)[`border${side}Width`]);
    const c = parse((cs as unknown as Record<string, string>)[`border${side}Color`]);
    if (width > 0 && c[3] > 0 && cs.getPropertyValue(`border-${side.toLowerCase()}-style`) !== "none") edges.push(ratio(over(c, outside), outside));
  }
  if (own[3] > 0.5) edges.push(ratio(bg, outside));
  const outlineOn = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
  const text = (el as HTMLElement).innerText?.trim() || el.getAttribute("aria-label") || el.getAttribute("title") || "";
  return {
    label: text.replace(/\s+/g, " ").slice(0, 40),
    selector: `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""}`,
    state,
    fg: hex(fg),
    bg: hex(bg),
    ratio: Math.round(ratio(fg, bg) * 100) / 100,
    fontPx,
    bold,
    large: fontPx >= 24 || (fontPx >= 18.66 && bold),
    // the edge counts as "the" boundary when any of them clears 3:1
    boundary: edges.length ? Math.round(Math.max(...edges) * 100) / 100 : null,
    outline: outlineOn ? Math.round(ratio(over(parse(cs.outlineColor), outside), outside) * 100) / 100 : null,
    disabled: (el as HTMLButtonElement).disabled === true || el.getAttribute("aria-disabled") === "true",
    gradient: cs.backgroundImage !== "none",
  };
}

/** Every visible button on the page, read in default, hover and focus-visible. */
export async function readButtons(page: Page): Promise<Reading[]> {
  const out: Reading[] = [];
  const all = page.locator(BUTTONS);
  const n = await all.count();
  for (let i = 0; i < n; i++) {
    const el: Locator = all.nth(i);
    if (!(await el.isVisible())) continue;
    await el.scrollIntoViewIfNeeded();
    const disabled = await el.evaluate((e) => (e as HTMLButtonElement).disabled === true || e.getAttribute("aria-disabled") === "true");
    await page.mouse.move(0, 0);
    await el.evaluate((e) => (e as HTMLElement).blur());
    out.push((await el.evaluate(measure, disabled ? "disabled" : "default")) as Reading);
    if (disabled) continue;
    await el.hover();
    out.push((await el.evaluate(measure, "hover")) as Reading);
    await page.mouse.move(0, 0);
    // a key press first, so the browser treats the focus that follows as keyboard focus
    await page.keyboard.press("Shift");
    await el.focus();
    out.push((await el.evaluate(measure, "focus")) as Reading);
    await el.evaluate((e) => (e as HTMLElement).blur());
  }
  return out;
}

/** Problems with a set of readings, as readable strings (empty when all pass). */
export function problems(readings: Reading[]): string[] {
  const bad: string[] = [];
  for (const r of readings) {
    const tag = `"${r.label}" ${r.selector} [${r.state}] fg ${r.fg} on ${r.bg}`;
    if (r.gradient) bad.push(`${tag}: background-image in use, colour cannot be measured`);
    if (r.state === "disabled") continue;
    if (r.ratio < required(r)) bad.push(`${tag}: text ${r.ratio}:1 < ${required(r)}:1 (${r.fontPx}px${r.bold ? " bold" : ""})`);
    if (r.state === "default" && r.boundary !== null && r.boundary < 3) bad.push(`${tag}: boundary ${r.boundary}:1 < 3:1`);
    if (r.state === "focus" && (r.outline === null || r.outline < 3)) bad.push(`${tag}: focus outline ${r.outline ?? "missing"} (needs 3:1)`);
  }
  return bad;
}

export function table(page: string, readings: Reading[]): string {
  return readings
    .map((r) => `${page}\t${r.state}\t${JSON.stringify(r.label)}\t${r.selector}\tfg ${r.fg}\tbg ${r.bg}\ttext ${r.ratio}:1\t${r.fontPx}px${r.bold ? " bold" : ""}${r.large ? " large" : ""}\tboundary ${r.boundary ?? "none"}\toutline ${r.state === "focus" ? (r.outline ?? "none") : "-"}`)
    .join("\n");
}
