// Re-takes docs/screenshot.png: seeds a demo mindmap on a local Worker and
// captures it.
//
//   npm run build && E2E_PORT=8788 npm run e2e:serve     # in one terminal
//   E2E_PORT=8788 node scripts/screenshot.mjs [out.png]  # in another
//
// It registers a throwaway account through the real sign-up API (the local
// instance has sign-up open) and writes only to that local database. The content
// is generic on purpose: no real names, addresses or data.

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, request as pwRequest } from "@playwright/test";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE = `http://127.0.0.1:${process.env.E2E_PORT ?? 8788}`;
const OUT = process.argv[2] ?? join(ROOT, "docs", "screenshot.png");

const api = await pwRequest.newContext({ baseURL: BASE });
const must = async (res, what) => {
  if (!res.ok()) throw new Error(`${what}: ${res.status()} ${await res.text()}`);
  return res.json();
};

const tag = Math.random().toString(36).slice(2, 8);
await must(
  await api.post("/api/auth/register", {
    data: { email: `demo-${tag}@example.com`, password: `Demo-${tag}-passphrase-42`, name: "Demo" },
  }),
  "register",
);

const board = await must(await api.post("/api/boards", { data: { name: "Learning Rust" } }), "board");

// x/y are the card's top-left on the canvas.
const W = 270;
const spec = [
  ["goal", "Learn Rust by shipping a CLI", "Four weeks, an hour a day. The deliverable is a small command-line tool I actually use.\n\n- [x] Pick the project\n- [x] Install the toolchain\n- [ ] Ship v0.1", 530, 40],
  ["book", "Read The Book", "Chapters 1 to 10 first. Skip the macros chapter until it is needed.\n\n- [x] Ownership\n- [x] Structs and enums\n- [ ] Error handling\n- [ ] Generics and traits", 80, 40],
  ["own", "Ownership and borrowing", "Every value has one owner. Borrow with &, mutate with &mut, never both at once.", 80, 330],
  ["errs", "Errors with Result", "Return Result, use ? to propagate, reach for thiserror once there is more than one error type.", 80, 520],
  ["cli", "Build the CLI", "Argument parsing with clap, config from a TOML file, output that pipes well.\n\n- [x] Parse arguments\n- [ ] Read config\n- [ ] Colour only on a terminal", 990, 40],
  ["crates", "Crates to try", "clap, serde, anyhow, tokio (later). Check download counts and the last release date.", 990, 350],
  ["test", "Testing", "Unit tests live beside the code. Put integration tests in tests/ and run them with cargo test.", 530, 440],
  ["ci", "Set up CI", "cargo fmt --check, cargo clippy, cargo test on every push.", 990, 560],
  ["ex", "Exercises", "Rustlings in the morning, one small kata after lunch.", 530, 660],
  ["ask", "Questions to ask", "When is clone() fine? How do lifetimes show up in a struct? Box<dyn Trait> or generics?", 80, 710],
];
const ids = {};
for (const [key, title, body, x, y] of spec) {
  const n = await must(await api.post("/api/nodes", { data: { board_id: board.id, type: "card", title, body, x, y, w: W } }), `card ${key}`);
  ids[key] = n.id;
}

const links = [
  ["goal", "book", "starts with", "left", "right"],
  ["book", "own", "chapter 4", "bottom", "top"],
  ["own", "errs", "then", "bottom", "top"],
  ["goal", "cli", "ships as", "right", "left"],
  ["cli", "crates", "uses", "bottom", "top"],
  ["goal", "test", "needs", "bottom", "top"],
  ["test", "ci", "runs in", "right", "left"],
  ["test", "ex", "practised with", "bottom", "top"],
  ["errs", "ask", "raises", "bottom", "top"],
];
for (const [a, b, label, sh, th] of links) {
  await must(
    await api.post("/api/edges", { data: { source_id: ids[a], target_id: ids[b], label, source_handle: sh, target_handle: th } }),
    `link ${a} to ${b}`,
  );
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, colorScheme: "light", storageState: await api.storageState() });
  const page = await context.newPage();
  await page.goto(`/app/${board.id}`.replace(/^/, BASE));
  await page.locator(".react-flow__node").first().waitFor();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: OUT });
  console.log(`wrote ${OUT}`);
} finally {
  await browser.close();
}
