// What drifts unseen (`node test/health.test.js`), with keel's checks:
// CSS classes and functions nothing uses (RULES.md, "Nothing left
// behind"), the motion rules in the stylesheet (curves are tokens), long
// fixed waits in the tests, and UI text set from an English literal that
// no language table can reach.
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { unused, motion, waits, i18n, rtl, scrollbars } = require("../tools/keel-checks.js");

const ROOT = path.resolve(__dirname, "..");
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  ok - " + name); }
  catch (e) { console.log("  FAIL - " + name + "\n    " + e.message); process.exitCode = 1; }
}

const at = (dir, keep) => fs.readdirSync(path.join(ROOT, dir)).filter(keep).map((f) => path.join(ROOT, dir, f));
// Ours to keep tidy: not vendored code, not keel's (checked in keel).
const ours = [...at("src", (f) => f.endsWith(".js")), ...at("src/views", () => true)];
const page = [...ours, ...at("src/keel", (f) => f.endsWith(".js")), path.join(ROOT, "index.html"), path.join(ROOT, "sw.js")];
const css = fs.readFileSync(path.join(ROOT, "src/styles.css"), "utf8");
const short = (p) => path.relative(ROOT, p);

// Classes the code puts together, so their whole name is written nowhere,
// and MapLibre's own.
const BUILT = [
  "tint-",       // views/data.js: a trip card's "tint-" + a number from its id
  "imp-",        // map.js and views/data.js: "imp-" + a place's importance
  "maplibregl-", // MapLibre's controls, restyled
];

test("every class in styles.css is one the code or index.html uses", () => {
  assert.deepStrictEqual(unused.classes(css, page, { built: BUILT }), []);
});

test("every function in src/ is called somewhere", () => {
  assert.deepStrictEqual(unused.functions(ours, page).map((u) => short(u.file) + ":" + u.line + " " + u.name), []);
});

// The second one silently replaces the first: that is how dragging a place
// to another day came to run the map's "move this pin" and lose its location.
test("no file declares the same function twice at its top level", () => {
  const twice = ours.flatMap((f) => {
    const names = [...fs.readFileSync(f, "utf8").matchAll(/^  (?:async )?function (\w+)/gm)].map((m) => m[1]);
    return names.filter((n, i) => names.indexOf(n) !== i).map((n) => short(f) + " " + n);
  });
  assert.deepStrictEqual(twice, []);
});

// The screens are plain scripts that share through objects on
// window.Tripboard, so a name one doesn't give is only undefined, and only
// fails once someone taps the thing that uses it.
test("everything one screen's file takes from another is given there", () => {
  const names = (list) => list.replace(/get (\w+)\(\) \{[^}]*\}/g, "$1").replace(/\w+: /g, "").match(/[\w$]+/g);
  const text = new Map(ours.map((f) => [short(f), fs.readFileSync(f, "utf8")]));
  const given = { UI: names(/window\.Tripboard\.ui = \{([\s\S]*?)\n  \};/.exec(text.get("src/ui.js"))[1]), V: ["give"] };
  for (const [f, s] of text) {
    const m = /\n  V\.give\(\{([\s\S]*?)\}\);\n\}\)\(\);/.exec(s);
    if (!m) continue;
    for (const n of names(m[1])) { assert.ok(!given.V.includes(n), f + " gives " + n + ", which another file already does"); given.V.push(n); }
  }
  const missing = [...text].flatMap(([f, s]) => ["UI", "V"].flatMap((from) =>
    [...s.matchAll(new RegExp("const \\{([^}]*)\\} = " + from + ";", "g"))].flatMap((m) => m[1].match(/[\w$]+/g))
      .concat([...s.matchAll(new RegExp("\\b" + from + "\\.([\\w$]+)", "g"))].map((m) => m[1]))
      .filter((n) => !given[from].includes(n)).map((n) => f + " " + from + "." + n)));
  assert.deepStrictEqual(missing, []);
  // Loaded first (data.js, which makes V), so its names can be taken at the top.
  const base = names(/\n  V\.give\(\{([\s\S]*?)\}\);/.exec(text.get("src/views/data.js"))[1]);
  const early = [...text].flatMap(([f, s]) => [...s.matchAll(/const \{([^}]*)\} = V;/g)].flatMap((m) => m[1].match(/[\w$]+/g)).filter((n) => !base.includes(n)).map((n) => f + " " + n));
  assert.deepStrictEqual(early, [], "taken at the top of a file, but only data.js's are there that early: write V.name where it's used");
  // Read once at the top, a getter's value would never change again.
  const stale = [...text].flatMap(([f, s]) => [...s.matchAll(/const \{([^}]*)\} = (?:V|UI);/g)].flatMap((m) => m[1].match(/[\w$]+/g))
    .filter((n) => [...text.values()].some((t) => t.includes("get " + n + "() {"))).map((n) => f + " " + n));
  assert.deepStrictEqual(stale, [], "these change, so read them where they're used (V.doc)");
});

test("styles.css keeps RULES.md's motion rules", () => {
  assert.deepStrictEqual(motion.check(css), []);
});

test("styles.css uses sides that turn round in Hebrew", () => {
  // The bubbles under the chosen tab are placed in physical px by views/frame.js.
  assert.deepStrictEqual(rtl.check(css, { allowed: [/\.(seg|tab)-bubble\b/, /\[dir="rtl"\]/] }), []);
});

test("no rule brings the system's scroll bar back", () => {
  assert.deepStrictEqual(scrollbars.check(css), []);
});

test("no test waits a second or more on a fixed timer", () => {
  assert.deepStrictEqual(waits.find(at("test", (f) => f.endsWith(".js"))).map((w) => short(w.file) + ":" + w.line + " " + w.ms + "ms"), []);
});

test("no UI text is set from an English literal", () => {
  assert.deepStrictEqual(i18n.literals(ours).map((l) => short(l.file) + ":" + l.line + " " + l.text), []);
});

console.log("\n" + passed + " passed");
