// The app itself, in a browser (`node test/ui.test.js`). Starts server.js
// on a spare port, gives the app a demo trip, and opens Home, the trip's
// tabs and every Settings page at phone and desktop width, in English and
// Hebrew, failing on any error the page logs or throws. Other sites can't
// be reached from a test machine (map tiles, weather), so a failed
// request to another origin isn't an error here. Needs Playwright with a
// Chromium; where there is none it says so and passes, since the app has
// no dependencies and this is a check for a machine that has it.
const assert = require("assert");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok - " + name); }
  catch (e) { process.exitCode = 1; console.log("  FAIL - " + name + "\n    " + (e && e.message || e)); }
}

function playwright() {
  try { return require("playwright"); } catch (e) { return null; }
}

const today = new Date();
const day = (n) => new Date(today.getTime() + n * 864e5).toISOString().slice(0, 10);
const DEMO = {
  trips: [{ id: "t1", name: "Kyoto", start: day(-1), end: day(3), destinations: ["Kyoto"] }],
  places: [
    { id: "p1", trip: "t1", name: "Fushimi Inari", category: "sights", importance: "must", day: day(0), time: "08:00", lat: 34.9671, lng: 135.7727 },
    { id: "p2", trip: "t1", name: "Nishiki Market", category: "food", importance: "want", day: day(1), lat: 35.005, lng: 135.7649, rating: 4 },
    { id: "p3", trip: "t1", name: "Somewhere later", category: "sights", importance: "maybe" },
  ],
  expenses: [{ id: "e1", trip: "t1", title: "Train", amount: 1200, currency: "JPY", day: day(0) }],
  files: [],
  deleted: {},
};
const SCREENS = ["#/", "#/trip/t1", "#/trip/t1/today", "#/trip/t1/map", "#/trip/t1/expenses", "#/trip/t1/files",
  "#/settings", "#/settings/appearance", "#/settings/categories", "#/settings/services", "#/settings/map", "#/settings/search",
  "#/settings/weather", "#/settings/ai", "#/settings/sharing", "#/settings/server", "#/settings/data", "#/settings/about", "#/settings/changelog", "#/settings/p/maptiler"];

(async () => {
  const pw = playwright();
  if (!pw) {
    // CI installs it (tests.yml), so a skip there would hide a broken install.
    if (process.env.REQUIRE_UI) { process.exitCode = 1; console.log("  FAIL - REQUIRE_UI is set but Playwright isn't installed"); return; }
    console.log("  skip - no Playwright here, so the app wasn't opened in a browser");
    return;
  }
  const port = 5300 + Math.floor(Math.random() * 500);
  const server = spawn(process.execPath, [path.join(ROOT, "server.js")], { cwd: ROOT, env: { ...process.env, PORT: String(port) }, stdio: "pipe" });
  await new Promise((ok) => server.stdout.on("data", (d) => { if (String(d).includes("running")) ok(); }));
  const base = "http://localhost:" + port + "/";
  let browser;
  try {
    browser = await pw.chromium.launch();
    for (const [w, h, size] of [[390, 844, "phone"], [1280, 820, "desktop"]]) {
      for (const lang of ["en", "he"]) {
        await test(size + ", " + (lang === "en" ? "English" : "Hebrew") + ": every screen opens with no errors", async () => {
          const ctx = await browser.newContext({ viewport: { width: w, height: h } });
          await ctx.addInitScript((l) => { localStorage.setItem("tripboard.lang", l); }, lang);
          const page = await ctx.newPage();
          const errors = [];
          page.on("pageerror", (e) => errors.push(e.message));
          page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push(m.text()); });
          await page.goto(base);
          await page.waitForFunction(() => window.Tripboard && window.Tripboard.views && window.Tripboard.views.doc);
          await page.evaluate((d) => window.Tripboard.views.adopt(d), DEMO);
          if (lang === "he") assert.strictEqual(await page.evaluate(() => document.documentElement.dir), "rtl");
          for (const hash of SCREENS) {
            await page.evaluate((h) => { location.hash = h; }, hash);
            await page.waitForFunction((h) => location.hash === h.replace(/^#\/$/, "#/"), hash);
            await page.waitForTimeout(150);
            assert.ok(await page.evaluate(() => document.body.innerText.trim().length > 0), hash + " is blank");
          }
          await page.evaluate(() => { location.hash = "#/trip/t1"; });
          await page.waitForTimeout(150);
          assert.ok(await page.getByText("Fushimi Inari").first().isVisible(), "the demo place isn't on the Plan");
          await ctx.close();
          assert.deepStrictEqual(errors, []);
        });
      }
    }
    await test("dragging a place to another day moves it and keeps its location, and Undo puts it back", async () => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block" });
      const page = await ctx.newPage(), errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base);
      await page.waitForFunction(() => window.Tripboard && window.Tripboard.views && window.Tripboard.views.doc);
      await page.evaluate((d) => { window.Tripboard.views.adopt(d); location.hash = "#/trip/t1"; }, DEMO);
      await page.locator(".card[data-id=p1]").waitFor();
      const place = () => page.evaluate(() => { const p = window.Tripboard.views.doc.places.find((x) => x.id === "p1"); return [p.day, p.lat, p.lng]; });
      await page.evaluate((to) => {
        const dataTransfer = new DataTransfer(), card = document.querySelector(".card[data-id=p1]"), group = document.querySelector('[data-drop="' + to + '"]');
        for (const [n, type] of [[card, "dragstart"], [group, "dragover"], [group, "drop"]]) n.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
      }, day(1));
      assert.deepStrictEqual(await place(), [day(1), 34.9671, 135.7727]);
      await page.locator("#toast button").click();
      await page.getByText("Undone.").waitFor();
      assert.deepStrictEqual(await place(), [day(0), 34.9671, 135.7727]);
      assert.deepStrictEqual(errors, []);
      await ctx.close();
    });
    await test("the phone's Google backup: no token or key in the copy, and a new phone starts from it", async () => {
      const COPY = "DATA:keel-backup/copy.json", errors = [];
      const phone = async (files) => {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
        await ctx.addInitScript((seed) => {
          const files = (window.__files = seed), at = (d, p) => d + ":" + p;
          const need = (k) => { if (!(k in files)) throw Object.assign(new Error("does not exist"), { code: "OS-PLUG-FILE-0008" }); return k; };
          window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { Filesystem: {
            readFile: async ({ path, directory }) => ({ data: files[need(at(directory, path))] }),
            writeFile: async ({ path, data, directory }) => { files[at(directory, path)] = data; return {}; },
            deleteFile: async ({ path, directory }) => { delete files[need(at(directory, path))]; },
            rename: async ({ from, to, directory }) => { files[at(directory, to)] = files[need(at(directory, from))]; delete files[at(directory, from)]; },
            readdir: async () => ({ files: [] }),
          } } };
        }, files);
        const page = await ctx.newPage();
        page.on("pageerror", (e) => errors.push(e.message));
        await page.goto(base);
        await page.waitForFunction(() => window.Tripboard && window.Tripboard.views && window.Tripboard.views.doc);
        return page;
      };
      const leave = (page) => page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        delete document.visibilityState;
      });
      const old = await phone({});
      await old.waitForFunction(() => localStorage.getItem("tripboard.phoneBackup"));
      await leave(old);
      await old.waitForTimeout(200);
      assert.deepStrictEqual(await old.evaluate(() => window.__files), {}, "an empty app wrote a copy");
      await old.evaluate((d) => {
        const T = window.Tripboard;
        T.settings.setTheme("dark");
        T.settings.setProvider("google", { key: "SECRET-google" });
        T.settings.setAi(true);
        localStorage.setItem("tripboard.drive-token", "SECRET-drive");
        T.views.adopt(d);
      }, DEMO);
      await leave(old);
      const copy = await (await old.waitForFunction((k) => window.__files[k], COPY, { timeout: 5000 })).jsonValue();
      assert.ok(copy.includes("Fushimi Inari") && !/SECRET|"sync"|providers|deleting/.test(copy), copy);

      const now = await phone({ [COPY]: copy });
      await now.waitForFunction(() => window.Tripboard.views.doc.trips.length === 1, null, { timeout: 5000 });
      await now.waitForFunction(() => localStorage.getItem("tripboard.phoneBackup") === "1", null, { timeout: 5000 });
      assert.deepStrictEqual(await now.evaluate(() => [window.Tripboard.settings.get().appearance.theme, window.Tripboard.settings.get().ai.deleting, window.Tripboard.settings.get().me.id]),
        ["dark", false, await old.evaluate(() => window.Tripboard.settings.get().me.id)]);
      assert.deepStrictEqual(errors, []);
      await old.context().close(); await now.context().close();
    });
    await test("a phone app's Save a backup goes to the share sheet, since a download link does nothing there", async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
      await ctx.addInitScript(() => {
        window.__wrote = []; window.__shared = [];
        window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: {
          Filesystem: {
            readFile: async () => { throw Object.assign(new Error("does not exist"), { code: "OS-PLUG-FILE-0008" }); },
            writeFile: async (f) => { window.__wrote.push(f); return { uri: "file:///cache/" + f.path }; },
            deleteFile: async () => {}, rename: async () => {}, readdir: async () => ({ files: [] }),
          },
          Share: { share: async (what) => { window.__shared.push(what); } },
        } };
      });
      const page = await ctx.newPage(), errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base);
      await page.waitForFunction(() => window.Tripboard && window.Tripboard.views && window.Tripboard.views.doc);
      await page.evaluate((d) => { window.Tripboard.views.adopt(d); location.hash = "#/settings/data"; }, DEMO);
      await page.getByRole("button", { name: "Save a backup" }).click();
      await page.waitForFunction(() => window.__shared.length);
      const [wrote, shared] = await page.evaluate(() => [window.__wrote.filter((f) => f.directory === "CACHE"), window.__shared]);
      assert.strictEqual(wrote.length, 1);
      assert.ok(/\.json$/.test(wrote[0].path) && wrote[0].data.includes("Fushimi Inari"), wrote[0].path);
      assert.deepStrictEqual(shared[0].files, ["file:///cache/" + wrote[0].path]);
      assert.deepStrictEqual(errors, []);
      await ctx.close();
    });
    await test("a setup link leaves the address bar and waits for a yes", async () => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
      const page = await ctx.newPage(), asked = [];
      page.on("request", (r) => { if (/api\.github\.com/.test(r.url())) asked.push(r.url()); });
      await page.goto(base + "#t=SECRET-gh&o=someone&r=trips");
      await page.waitForFunction(() => location.hash === "#/settings/data");
      await page.getByText("someone/trips").first().waitFor({ timeout: 5000 });
      assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes("SECRET-gh"), "the token was kept before a yes");
      assert.deepStrictEqual(asked, []);
      await ctx.close();
    });
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
  console.log("\n" + passed + " passed");
})();
