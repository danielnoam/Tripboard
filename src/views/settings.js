// Settings: its list and search, and its pages. Categories, GitHub sync and
// Google Drive are in files of their own.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const icon = window.Tripboard.icon;
  const SHARE = window.Tripboard.share;
  const TM = window.Tripboard.map;
  const SET = window.Tripboard.settings;
  const PL = window.Tripboard.places;
  const SYNC = window.Tripboard.sync;
  const { $, el, toast } = UI;
  const { view, cats } = V;

  // ---------- Settings ----------
  const STEPS = {
    google: [
      [i18n.t("Make a project in Google Cloud and turn on billing. Google asks for it even inside the free monthly allowance."), "https://console.cloud.google.com/projectcreate"],
      [i18n.t("Turn on Places API (New), for Find by name."), "https://console.cloud.google.com/apis/library/places.googleapis.com"],
      [i18n.t("Turn on Map Tiles API, for Google's map."), "https://console.cloud.google.com/apis/library/tile.googleapis.com"],
      [i18n.t("Create an API key. Restrict it to those two APIs, and to this site: {site}", { site: location.origin + "/*" }), "https://console.cloud.google.com/apis/credentials"],
      [i18n.t("Set a budget under Billing › Budgets & caps for this project, with a spend cap of a small real amount (not 0, or Maps stops at once) and email alerts, so a leaked key can't run up a bill."), "https://console.cloud.google.com/billing/budgets"],
      [i18n.t("Paste the key into Key, above, and press Test.")],
    ],
    maptiler: [
      [i18n.t("Sign up for a free MapTiler account."), "https://cloud.maptiler.com/auth/widget?mode=register"],
      [i18n.t("Copy a key from API keys, and restrict it to this site: {site}", { site: location.origin }), "https://cloud.maptiler.com/account/keys/"],
      [i18n.t("Paste the key into Key, above, and press Test.")],
    ],
  };
  const SERVICES = [["map", i18n.t("Map")], ["search", i18n.t("Find by name")]];

  const P_ICON = { openfreemap: "layers", osm: "globe", google: "key", maptiler: "mountain" };
  const S_ICON = { map: "map", search: "search" };
  const svcName = (svc) => SERVICES.find(([s]) => s === svc)[1];

  // A map or search run tells each key how it went: refused, or worked.
  function noteKeys(r) {
    if (!r) return;
    for (const x of r.skipped || []) if (x.refused) SET.setCheck(x.id, false);
    if (r.by) SET.setCheck(r.by, true);
  }
  function keyedSearch(q, o) { return PL.search(q, o).then((r) => { noteKeys(r); return r; }, (e) => { noteKeys(e); throw e; }); }

  // A line under each row: what it's set to, or what needs you.
  function serviceStatus(svc, cfg) {
    const main = cfg[svc].main, fb = cfg[svc].fallback, name = (id) => SET.PROVIDERS[id].name;
    if (!SET.ready(main)) return { text: name(main) + " needs a key" + (fb ? ", so " + name(fb) + " is used" : ""), tone: "warn" };
    return { text: name(main) + (fb ? ", then " + name(fb) : "") };
  }
  function providerStatus(id) {
    const P = SET.PROVIDERS[id];
    if (!P.key) return { text: i18n.t("Free, no key") };
    return SET.ready(id) ? { text: i18n.t("Key set") } : { text: i18n.t("Needs a key") };
  }

  function srow(href, ico, title, status) {
    return el("a.srow", { href },
      el("span.srow-ic", {}, icon(ico)),
      el("span.srow-text", {}, el("span.srow-title", { text: title }), status ? el("span.srow-status", { text: status.text, "data-tone": status.tone || "" }) : null),
      el("span.srow-chev", { "aria-hidden": "true", text: "›" }));
  }
  const sgroup = (label, rows) => el("section.sgroup", {}, el("h2.sgroup-label", { text: label }), el("div.sgroup-card", {}, rows));

  // Everything search can find: each page, and what's on it.
  function settingsIndex() {
    const out = [
      { ico: "palette", title: i18n.t("Display"), where: i18n.t("Settings"), href: "#/settings/appearance", words: "appearance theme dark light system mode colours" },
      { ico: "globe", title: i18n.t("Language"), where: i18n.t("Display"), href: "#/settings/appearance", words: "language english hebrew rtl right to left שפה עברית אנגלית" },
      { ico: "cloudSun", title: i18n.t("Temperature"), where: i18n.t("Display"), href: "#/settings/appearance", words: "temperature celsius fahrenheit units degrees" },
      { ico: "clock", title: i18n.t("Clock"), where: i18n.t("Display"), href: "#/settings/appearance", words: "clock time 12 24 hour am pm format" },
      { ico: "calendar", title: i18n.t("Dates"), where: i18n.t("Display"), href: "#/settings/appearance", words: "dates date format order day month" },
      { ico: "tag", title: i18n.t("Categories"), where: i18n.t("Settings"), href: "#/settings/categories", words: "categories category kinds types places add rename remove order sights food stays" },
      { ico: "plug", title: i18n.t("Services"), where: i18n.t("Settings"), href: "#/settings/services", words: "connections providers map search keys google maptiler openstreetmap openfreemap" },
      { ico: "map", title: i18n.t("Map"), where: i18n.t("Services"), href: "#/settings/map", words: "map tiles use fallback if it fails provider" },
      { ico: "search", title: i18n.t("Find by name"), where: i18n.t("Services"), href: "#/settings/search", words: "search find places geocoding use fallback if it fails provider" },
      { ico: "cloudSun", title: i18n.t("Weather"), where: i18n.t("Services"), href: "#/settings/weather", words: "weather forecast rain open-meteo sunrise sunset" },
      { ico: "key", title: i18n.t("AI tools"), where: i18n.t("Services"), href: "#/settings/ai", words: "ai chat claude chatgpt mcp cli connector delete deleting allow permission" },
      { ico: "users", title: i18n.t("Sharing"), where: i18n.t("Settings"), href: "#/settings/sharing", words: "you name me profile person shared trips paid by who" },
      { ico: "users", title: i18n.t("Sharing server"), where: i18n.t("Sharing"), href: "#/settings/server", words: "sharing server own self host cloudflare worker deploy address invite" },
      { ico: "database", title: i18n.t("Data"), where: i18n.t("Settings"), href: "#/settings/data", words: "data sync backup storage" },
      { ico: "refresh", title: i18n.t("GitHub sync"), where: i18n.t("Data"), href: "#/settings/data", words: "sync devices github repo token connect disconnect backup cloud phone computer" },
      ...(V.driveOn() ? [{ ico: "cloud", title: i18n.t("Google Drive"), where: i18n.t("Data"), href: "#/settings/drive", words: "drive google backup backups restore automatic cloud copy" }] : []),
      { ico: "database", title: i18n.t("Storage and backup"), where: i18n.t("Data"), href: "#/settings/data", words: "storage space used trips places photos covers persistent keep safe delete browser backup restore file export import save json" },
      { ico: "info", title: i18n.t("About"), where: i18n.t("Settings"), href: "#/settings/about", words: "version credits licences privacy" },
      { ico: "list", title: i18n.t("Changelog"), where: i18n.t("About"), href: "#/settings/changelog", words: "changelog changes what's new whats new versions releases unreleased" },
      ...(window.Tripboard.channels() ? [{ ico: "refresh", title: i18n.t("Updates"), where: i18n.t("About"), href: "#/settings/about", words: "updates unreleased builds channel releases newest" }] : []),
    ];
    for (const [id, P] of Object.entries(SET.PROVIDERS)) {
      const href = "#/settings/p/" + id;
      out.push({ ico: P_ICON[id], title: P.name, where: i18n.t("Services"), href, words: P.services.map(svcName).join(" ") });
      if (P.key) out.push({ ico: P_ICON[id], title: i18n.t("Key"), where: P.name, href, words: "api key paste test remove how to get a key" });
      for (const [opt, choices] of Object.entries(P.options || {})) {
        out.push({ ico: P_ICON[id], title: opt === "mapType" ? i18n.t("Map type") : i18n.t("Style"), where: P.name, href, words: choices.map((c) => c[1]).join(" ") });
      }
    }
    out.push({ ico: "key", title: i18n.t("Sync keys"), where: i18n.t("Services"), href: "#/settings/services", words: "sync keys api key github devices share keys.json" });
    return out;
  }
  function searchSettings(q) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return settingsIndex().filter((e) => {
      const hay = (e.title + " " + e.where + " " + e.words).toLowerCase();
      return words.every((w) => hay.includes(w));
    }).sort((a, b) => (a.title.toLowerCase().startsWith(words[0]) ? 0 : 1) - (b.title.toLowerCase().startsWith(words[0]) ? 0 : 1));
  }

  // Settings' pages, and the page each one steps back to.
  const SETTINGS_PARENT = { map: "services", search: "services", p: "services", weather: "services", ai: "services",
    server: "sharing", drive: "data", changelog: "about" };
  const settingsParent = (page) => SETTINGS_PARENT[String(page).split("/")[0]] || "";

  // On a computer Settings has two panes: its list (and search) on one side,
  // the page open on the other, Display when none is.
  const SETTINGS_SECTION = { display: "appearance", you: "sharing", sync: "data", storage: "data" };
  function renderSettings(main, page) {
    if (!V.DESK.matches) return settingsPage(main, page) || settingsHome(main);
    const open = page || "appearance";
    const top = settingsParent(open) || SETTINGS_SECTION[open] || open.split("/")[0];
    const nav = el("nav.settings-nav", { "aria-label": i18n.t("Settings") }), pane = el("div.settings-pane");
    main.append(nav, pane);
    settingsHome(nav);
    for (const a of nav.querySelectorAll(".sgroup > .sgroup-card > .srow")) {
      if (a.getAttribute("href") === "#/settings/" + top) a.setAttribute("aria-current", "page");
    }
    if (!settingsPage(pane, open)) settingsPage(pane, "appearance");
  }
  function settingsPage(main, page) {
    if (page === "map" || page === "search") return (renderService(main, page), true);
    if (page === "services") return (renderServices(main), true);
    if (page === "drive") return (V.renderDrive(main), true);
    if (page === "you" || page === "sharing") return (renderSharing(main), true);
    if (page === "data" || page === "sync" || page === "storage") return (renderData(main), true);
    if (page === "categories") return (V.renderCategories(main), true);
    if (page === "appearance" || page === "display") return (renderAppearance(main), true);
    if (page === "about") return (renderAbout(main), true);
    if (page === "changelog") return (renderChangelog(main), true);
    if (page === "weather") return (renderWeather(main), true);
    if (page === "server") return (renderServer(main), true);
    if (page === "ai") return (renderAi(main), true);
    const pm = /^p\/(\w+)$/.exec(page || "");
    if (pm && SET.PROVIDERS[pm[1]]) return (renderProvider(main, pm[1]), true);
    return false;
  }
  function settingsHome(main) {
    $("title").textContent = i18n.t("Settings");
    const cfg = SET.get();
    const input = el("input", { type: "search", placeholder: i18n.t("Search settings"), "aria-label": i18n.t("Search settings"), autocomplete: "off", spellcheck: false, value: view.settingsQ || "" });
    const results = el("div.settings-results");
    const needs = SERVICES.map(([svc]) => serviceStatus(svc, cfg)).find((st) => st.tone === "warn");
    const home = el("div.sgroup", {}, el("div.sgroup-card", {},
      srow("#/settings/appearance", "palette", i18n.t("Display"), { text: i18n.t("Theme, language, temperature and clock") }),
      srow("#/settings/categories", "tag", i18n.t("Categories"), { text: cats().map(([, n]) => n).slice(0, 4).join(", ") + (cats().length > 4 ? "…" : "") }),
      srow("#/settings/services", "plug", i18n.t("Services"), needs || { text: i18n.t("Map, search, weather and AI tools") }),
      srow("#/settings/sharing", "users", i18n.t("Sharing"), { text: i18n.join([cfg.me.name || i18n.t("No name yet"), SHARE.server() === SHARE.DEFAULT ? i18n.t("Tripboard's server") : SHARE.host(SHARE.server())]) }),
      srow("#/settings/data", "database", i18n.t("Data"), dataSummary()),
      srow("#/settings/about", "info", i18n.t("About"), { text: i18n.t("Version {version} · credits", { version: window.Tripboard.version }) })));
    const paint = () => {
      const q = input.value.trim();
      view.settingsQ = input.value;
      home.hidden = !!q;
      results.hidden = !q;
      if (!q) return;
      const hits = searchSettings(q);
      results.replaceChildren(sgroup(hits.length ? i18n.tn(hits.length, "1 result", "{n} results") : i18n.t("No results"),
        hits.length ? hits.map((h) => srow(h.href, h.ico, h.title, { text: h.where }))
          : [el("p.srow-empty", { text: i18n.t("Nothing matches. Try “key”, “dark” or “fallback”.") })]));
    };
    input.addEventListener("input", paint);
    main.append(el("label.settings-search", {}, icon("search"), input), results, home);
    paint();
  }

  // The map and search providers: which each service uses, then each one's setup.
  function renderServices(main) {
    $("title").textContent = i18n.t("Services");
    const cfg = SET.get();
    main.append(el("p.dim.hint.page-hint", { text: i18n.t("What Tripboard uses from outside this device: the map, place search, the weather and AI tools. For the map and search, pick one provider and one to fall back on.") }),
      sgroup(i18n.t("Use"), SERVICES.map(([svc, title]) => srow("#/settings/" + svc, S_ICON[svc], title, serviceStatus(svc, cfg))).concat(
        srow("#/settings/weather", "cloudSun", i18n.t("Weather"), { text: V.wxOn() ? i18n.t("On, from Open-Meteo") : i18n.t("Off") }),
        srow("#/settings/ai", "key", i18n.t("AI tools"), { text: cfg.ai.deleting ? i18n.t("Can delete") : i18n.t("Can't delete") }))),
      sgroup(i18n.t("Providers"), Object.entries(SET.PROVIDERS).map(([id, P]) => srow("#/settings/p/" + id, P_ICON[id], P.name, providerStatus(id)))),
      keySyncPanel());
  }
  // Sync keys: the Google and MapTiler keys in the sync repo's keys.json.
  function keySyncPanel() {
    const on = SET.get().keySync.on, linked = SYNC && SYNC.connected();
    return el("section.panel", {},
      el("fieldset.field", {}, el("legend", { text: i18n.t("Sync keys") }),
        el("div.seg", { role: "radiogroup" }, [["off", i18n.t("Off")], ["on", i18n.t("On")]].map(([id, label]) => el("button", { type: "button", role: "radio", "aria-checked": String((on ? "on" : "off") === id), text: label,
          onclick: () => { if ((id === "on") === on) return; SET.setKeySync(id === "on"); if (linked) SYNC.soon(); V.render(); } })))),
      el("p.hint.dim", { text: i18n.t("On, your Google and MapTiler keys go to your GitHub sync repo (keys.json), so your other devices get them, and a key you change or remove changes everywhere. Anything that can read that repo can read them, and its history keeps old keys: if one leaks, make a new one. Tripboard's AI tools never read it.") }),
      on && !linked ? el("p.hint", { "data-tone": "warn", text: i18n.t("GitHub sync is off, so keys stay on this device until it's on.") }) : null);
  }

  const THEMES = [["system", i18n.t("Same as this device")], ["light", i18n.t("Light")], ["dark", i18n.t("Dark")]];
  // Display: how things look and read on this device.
  function renderAppearance(main) {
    $("title").textContent = i18n.t("Display");
    const dp = SET.get().display;
    const seg = (legend, opts, cur, pick) => el("fieldset.field", {}, el("legend", { text: legend }),
      el("div.seg", { role: "radiogroup" }, opts.map(([id, label]) => el("button", { type: "button", role: "radio", dir: "auto", "aria-checked": String(cur === id), text: label, onclick: () => { pick(id); V.render(); } }))));
    const at = new Date(2026, 10, 21, 13, 0);
    const sample = (opts, lang) => new Intl.DateTimeFormat(lang || i18n.lang, opts).format(at);
    const cur = SET.get().appearance.theme;
    main.append(el("section.panel", {}, el("fieldset.field", {}, el("legend", { text: i18n.t("Theme") }),
      el("div.seg", { role: "radiogroup" }, THEMES.map(([id, label]) => el("button", { type: "button", role: "radio", "aria-checked": String(cur === id), text: id === "system" ? i18n.t("System") : label,
        onclick: () => { SET.setTheme(id); V.render(); } })))),
      el("fieldset.field", {}, el("legend", { text: i18n.t("Language") }),
        el("div.seg", { role: "radiogroup" }, [["", i18n.t("System")], ...i18n.list().map((l) => [l.code, l.name])].map(([code, label]) => el("button", { type: "button", role: "radio", "aria-checked": String((i18n.choice || "") === code), text: label,
          onclick: () => { if (i18n.set(code)) location.reload(); } })))),
      seg(i18n.t("Temperature"), [["c", "°C"], ["f", "°F"]], V.wxUnit(), (id) => SET.setWeather({ unit: id })),
      seg(i18n.t("Clock"), [["", i18n.t("System")], ["12", sample({ hour: "numeric", minute: "2-digit", hour12: true })], ["24", sample({ hour: "2-digit", minute: "2-digit", hour12: false })]], dp.clock, (id) => SET.setDisplay({ clock: id })),
      i18n.lang === "en" ? seg(i18n.t("Dates"), [["", i18n.t("System")], ["md", sample({ day: "numeric", month: "short" }, "en-US")], ["dm", sample({ day: "numeric", month: "short" }, "en-GB")]], dp.dates, (id) => SET.setDisplay({ dates: id })) : null));
  }

  // Storage and backup, on the Data page.
  function storageParts() {
    const trips = V.doc.trips.length, places = V.doc.places.length, covers = V.doc.trips.filter((t) => t.cover).length, files = (V.doc.files || []).length;
    const used = el("p.hint.dim", { text: i18n.t("Working it out…") });
    const keep = el("p.hint.dim");
    const keepBtn = el("button.btn", { type: "button", text: i18n.t("Keep my trips safe"), hidden: true });
    const S = navigator.storage;
    (async () => {
      if (S && S.estimate) {
        try { const e = await S.estimate(); used.textContent = (e.quota ? i18n.t("About {mb} used, of {quota} this browser allows.", { mb: mb(e.usage), quota: mb(e.quota) }) : i18n.t("About {mb} used.", { mb: mb(e.usage) })); }
        catch (err) { used.textContent = ""; }
      } else used.textContent = "";
      const persisted = S && S.persisted ? await S.persisted().catch(() => false) : false;
      keep.textContent = persisted ? i18n.t("The browser won't clear Tripboard's data to free up space.")
        : i18n.t("The browser may clear Tripboard's data when the device runs short of space. Asking it to keep the data stops that.");
      keepBtn.hidden = persisted || !(S && S.persist);
      keepBtn.onclick = async () => {
        const ok = await S.persist().catch(() => false);
        if (ok) V.render(); else keep.textContent = i18n.t("The browser said no. Installing Tripboard (Add to Home screen) usually lets it keep the data.");
      };
    })();
    return [el("section.panel", {},
      el("p", { text: i18n.join([i18n.tn(trips, "1 trip", "{n} trips"), i18n.tn(places, "1 place", "{n} places"), i18n.tn(covers, "1 cover photo", "{n} cover photos"), i18n.tn(files, "1 file", "{n} files")]) + "." }),
      used, keep, el("div.loc-actions", {}, keepBtn)),
    el("section.panel", {}, el("h2", { text: i18n.t("Backup") }),
      el("p.hint.dim", { text: i18n.t("A file with your trips, places, expenses, cover photos and files. Restoring it adds its trips here, and replaces a trip that's already here.") }),
      el("div.loc-actions", {},
        el("button.btn", { type: "button", text: i18n.t("Save a backup"), disabled: !trips, onclick: () => V.saveBackup() }),
        el("label.btn.quiet", {}, i18n.t("Restore from a file"), el("input.visually-hidden", { type: "file", accept: ".json,application/json",
          onchange: (e) => { const f = e.target.files && e.target.files[0]; if (f) V.restoreBackup(f); e.target.value = ""; } }))))];
  }
  const mb = (bytes) => (bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + " GB" : Math.max(0.1, bytes / 1e6).toFixed(1) + " MB");

  function renderService(main, svc) {
    $("title").textContent = svcName(svc);
    const cfg = SET.get();
    const ids = Object.keys(SET.PROVIDERS).filter((id) => SET.PROVIDERS[id].services.includes(svc));
    const label = (id) => SET.PROVIDERS[id].name + (SET.ready(id) ? "" : " (needs a key)");
    const mainSel = el("select", { onchange: (e) => { SET.setService(svc, { main: e.target.value }); V.render(); } },
      ids.map((id) => el("option", { value: id, text: label(id), selected: cfg[svc].main === id })));
    const fbSel = el("select", { onchange: (e) => { SET.setService(svc, { fallback: e.target.value }); V.render(); } },
      el("option", { value: "", text: i18n.t("None"), selected: !cfg[svc].fallback }),
      ids.filter((id) => id !== cfg[svc].main).map((id) => el("option", { value: id, text: label(id), selected: cfg[svc].fallback === id })));
    const st = serviceStatus(svc, cfg);
    main.append(el("section.panel", {},
      el("label.field", {}, i18n.t("Use"), mainSel),
      el("label.field", {}, i18n.t("If it fails, use"), fbSel),
      st.tone === "warn" ? el("p.hint.warn", { text: st.text + "." }) : null,
      el("p.hint.dim", { text: svc === "map" ? i18n.t("If the first can't answer (no key, a refused key, a used-up quota), the second is used and the map says why.") : i18n.t("If the first can't answer (no key, a refused key, a used-up quota), the second is used and the search says why.") })),
      sgroup(i18n.t("Set up"), ids.map((id) => srow("#/settings/p/" + id, P_ICON[id], SET.PROVIDERS[id].name, providerStatus(id)))));
  }

  // "Key", with how it last went: a dot and a word, once there's a key.
  const KEY_STATE = { unchecked: () => i18n.t("not checked yet"), ok: () => i18n.t("works"), refused: () => i18n.t("refused") };
  function keyLabel(id) {
    const st = SET.keyState(id);
    if (st === "none") return el("span.key-label", { text: i18n.t("Key") });
    return el("span.key-label", { "data-state": st }, el("span.key-dot", { "aria-hidden": "true" }), i18n.t("Key") + " · " + KEY_STATE[st]());
  }

  function renderProvider(main, id) {
    const P = SET.PROVIDERS[id], conf = SET.get().providers[id];
    $("title").textContent = P.name;
    const status = el("p.hint", { role: "status" });
    const kids = [el("p.dim", { text: P.note }), el("p.hint.dim", { text: i18n.t("Used for: {join}.", { join: P.services.map(svcName).join(", ") }) })];
    for (const [opt, choices] of Object.entries(P.options || {})) {
      kids.push(el("label.field", {}, opt === "mapType" ? i18n.t("Map type") : i18n.t("Style"),
        el("select", { onchange: (e) => SET.setProvider(id, { [opt]: e.target.value }) },
          choices.map(([v, t]) => el("option", { value: v, text: t, selected: conf[opt] === v })))));
    }
    if (P.key) {
      const input = el("input", { type: "password", value: conf.key || "", autocomplete: "off", spellcheck: false, placeholder: i18n.t("Paste your key"),
        onchange: (e) => { SET.setProvider(id, { key: e.target.value.trim() }); V.render(); } });
      const eye = el("button.key-eye", { type: "button", "aria-label": i18n.t("Show key"), "aria-pressed": "false", onclick: () => {
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        eye.setAttribute("aria-pressed", String(show));
        eye.setAttribute("aria-label", show ? i18n.t("Hide key") : i18n.t("Show key"));
        eye.replaceChildren(icon(show ? "eyeOff" : "eye"));
      } }, icon("eye"));
      kids.push(el("label.field", {}, keyLabel(id), el("span.key-wrap", {}, input, eye)),
        el("div.loc-actions", {},
          el("button.btn", { type: "button", text: i18n.t("Test"), onclick: () => testProvider(id, status) }),
          conf.key ? el("button.btn.danger", { type: "button", text: i18n.t("Remove key"), onclick: () => { SET.setProvider(id, { key: "" }); V.render(); } }) : null),
        status);
    } else {
      kids.push(el("div.loc-actions", {}, el("button.btn", { type: "button", text: i18n.t("Test"), onclick: () => testProvider(id, status) })), status);
    }
    main.append(el("section.panel", {}, kids));
    if (STEPS[id]) main.append(el("section.panel", {}, el("h2", { text: i18n.t("How to get a key") }),
      el("ol.steps", {}, STEPS[id].map(([t, href]) => el("li", {}, t, href ? [" ", el("a", { href, target: "_blank", rel: "noopener noreferrer", text: i18n.t("Open") })] : null)))));
    if (P.key) main.append(el("p.dim.hint", { text: SET.get().keySync.on
      ? i18n.t("Sync keys is on: the key is also in your GitHub sync repo, so your other devices get it. It's sent only to {name} when it's used.", { name: P.name })
      : i18n.t("The key is kept in this browser only, and sent only to {name} when it's used.", { name: P.name }) }));
  }

  // Sharing server: Tripboard's, or one the person runs (server/README.md).
  // A new address works after a reload, once sw.js adds it to the CSP.
  const SERVER_GUIDE = "https://github.com/danielnoam/Tripboard/blob/main/server/README.md";
  function renderServer(main) {
    $("title").textContent = i18n.t("Sharing server");
    const saved = SHARE.server() === SHARE.DEFAULT ? null : SHARE.server();
    const own = view.ownServer !== undefined ? view.ownServer : !!saved;
    const seg = el("fieldset.field", {}, el("legend", { text: i18n.t("Server") }),
      el("div.seg", { role: "radiogroup" }, [["main", i18n.t("Tripboard's")], ["own", i18n.t("Your own")]].map(([id, label]) =>
        el("button", { type: "button", role: "radio", "aria-checked": String((own ? "own" : "main") === id), text: label, onclick: async () => {
          view.ownServer = id === "own";
          if (id === "main" && saved) await SHARE.setServer(null);
          V.render();
        } }))));
    const kids = [seg];
    if (own) {
      const input = el("input", { type: "url", inputmode: "url", value: saved || "", placeholder: "https://tripboard.you.workers.dev", autocomplete: "off", spellcheck: false, "aria-label": i18n.t("Server address") });
      const status = el("p.hint");
      const use = el("button.btn.primary", { type: "button", text: i18n.t("Use this server"), onclick: async () => {
        if (!SHARE.canUseOwn()) { toast(i18n.t("Your own server works in the web app for now.")); return; }
        try {
          const r = await SHARE.setServer(input.value);
          if (r.reload) { toast(i18n.t("Opening Tripboard again to reach it…")); setTimeout(() => location.reload(), 600); return; }
          V.render();
        } catch (e) { toast(e.message); }
      } });
      const same = () => saved && SHARE.origin(input.value) === saved && SHARE.allowed(saved);
      use.hidden = same();
      input.addEventListener("input", () => { use.hidden = same(); });
      kids.push(el("label.field", {}, i18n.t("Server address"), input), status, use);
      if (saved && !SHARE.allowed(saved)) status.textContent = i18n.t("Open Tripboard again to reach it.");
      else if (saved) {
        status.textContent = i18n.t("Checking…");
        SHARE.check(saved).then((ok) => { status.textContent = ok ? i18n.t("✓ Reached it: a Tripboard sharing server.") : i18n.t("Couldn't reach a Tripboard sharing server there. Check the address, and that the server is deployed."); });
      }
      kids.push(el("p.hint.dim", { text: i18n.t("Trips you share from now on, and Google Maps list links, go to this server. A new address needs Tripboard to open again once. Trips you already share stay on the server they started on.") }));
    } else {
      kids.push(el("p.hint.dim", { text: i18n.t("Shared trips and Google Maps list links go to Tripboard's server, which its maker runs on Cloudflare. Whoever runs a server can read the trips shared through it.") }));
    }
    main.append(el("section.panel", {}, kids),
      el("section.panel", {}, el("h2", { text: i18n.t("Run your own") }),
        el("p.hint.dim", { text: i18n.t("It takes free GitHub and Cloudflare accounts and about 15 minutes: copy Tripboard on GitHub, and its setup makes the server and its database. Then paste the server's address here. People you invite join your trips through your server.") }),
        el("a.btn", { href: SERVER_GUIDE, target: "_blank", rel: "noopener noreferrer", text: i18n.t("How to set it up") })));
  }

  // Weather: on or off on this device, and °C or °F.
  function renderWeather(main) {
    $("title").textContent = i18n.t("Weather");
    const w = SET.get().weather;
    const seg = (legend, opts, cur, pick) => el("fieldset.field", {}, el("legend", { text: legend }),
      el("div.seg", { role: "radiogroup" }, opts.map(([id, label]) => el("button", { type: "button", role: "radio", "aria-checked": String(cur === id), text: label, onclick: () => { pick(id); V.render(); } }))));
    main.append(el("section.panel", {},
      seg(i18n.t("Show the weather"), [["on", i18n.t("On")], ["off", i18n.t("Off")]], w.on ? "on" : "off", (id) => { SET.setWeather({ on: id === "on" }); if (id === "off") try { localStorage.removeItem(V.WX_KEY); } catch (e) { /* private window */ } }),
      el("p.hint.dim", { text: i18n.t("°C or °F is in Settings › Display.") }),
      el("p.hint.dim", { text: i18n.t("The forecast for each day of a trip, on Today and on the Plan's days, up to 16 days ahead. It comes from Open-Meteo, a free weather service, which gets each day's rough location (about a kilometre) and the dates, nothing else. The last forecast stays on this device for when there's no signal.") }),
      el("p.hint.dim", {}, i18n.t("Weather data: "), el("a", { href: "https://open-meteo.com", target: "_blank", rel: "noopener noreferrer", text: "Open-Meteo.com" }), " (CC BY 4.0)")));
  }

  // Whether AI tools (the CLI, its MCP, the cloud connector) may delete.
  // GitHub sync carries it to them in ai.json, which they never write.
  function renderAi(main) {
    $("title").textContent = i18n.t("AI tools");
    const on = SET.get().ai.deleting;
    main.append(el("p.dim.hint.page-hint", { text: i18n.t("AI chats and the Tripboard command line reach your trips through your GitHub sync repo. They can always read, add and change.") }),
      el("section.panel", {},
        el("fieldset.field", {}, el("legend", { text: i18n.t("Let AI tools delete") }),
          el("div.seg", { role: "radiogroup" }, [["off", i18n.t("Off")], ["on", i18n.t("On")]].map(([id, label]) => el("button", { type: "button", role: "radio", "aria-checked": String((on ? "on" : "off") === id), text: label,
            onclick: () => { if ((id === "on") === on) return; SET.setAi(id === "on"); if (SYNC && SYNC.connected()) SYNC.soon(); V.render(); } })))),
        el("p.hint.dim", { text: i18n.t("On, they can also delete trips, places, expenses, files and categories, take people off a trip, and restore a backup over your trips. Only this app can turn it on, and your other devices follow.") }),
        !SYNC || !SYNC.connected() ? el("p.hint", { "data-tone": "warn", text: i18n.t("GitHub sync is off, so AI tools can't reach your trips yet.") }) : null),
      el("section.panel", {}, el("h2", { text: i18n.t("What it guards") }),
        el("p.hint.dim", { text: i18n.t("It stops a chat that only has Tripboard's tools. It isn't a lock: anything with your sync token can still change the repo directly. What's deleted stays in the repo's history on GitHub.") })));
  }

  // About's Check for updates (app.js's checkUpdates). In the apps an
  // update is offered right here, with keel's Update / Install button.
  function updateCheck() {
    const text = el("p.update-status", { "aria-live": "polite" });
    const btn = el("button.btn", { type: "button", text: i18n.t("Check for updates") });
    const box = el("div.update-check", {}, text, btn);
    const say = (msg, label, onclick) => { text.textContent = msg; btn.textContent = label; btn.disabled = false; btn.onclick = onclick; };
    const check = async () => {
      text.textContent = i18n.t("Checking…");
      btn.disabled = true;
      try {
        const r = await window.Tripboard.checkUpdates();
        if (r.offer) r.offer({ bar: box, text, btn });
        else if (r.reload) say(i18n.t("A new version is ready."), i18n.t("Reload"), () => location.reload());
        else say(i18n.t("You have the latest version."), i18n.t("Check again"), check);
      } catch (e) {
        say(i18n.t("Couldn't check for updates. Are you online?"), i18n.t("Try again"), check);
      }
    };
    btn.onclick = check;
    return box;
  }

  // Which builds Check for updates offers, on this device: releases, or
  // also the newest build of main (keel's unreleased channel).
  function channelField() {
    const T = window.Tripboard;
    if (!T.channels()) return null;
    const on = T.releases.channel() === "unreleased";
    return el("div.channel", {},
      el("fieldset.field", {}, el("legend", { text: i18n.t("Updates") }),
        el("div.seg", { role: "radiogroup" }, [["release", i18n.t("Releases")], ["unreleased", i18n.t("Unreleased builds")]].map(([id, label]) => el("button", { type: "button", role: "radio", "aria-checked": String((on ? "unreleased" : "release") === id), text: label,
          onclick: () => { if ((id === "unreleased") === on) return; T.releases.setChannel(id); V.render(); } })))));
  }

  // Settings › About › Changelog: CHANGELOG.md as this copy of the app has
  // it, in English only (the items say which way they read: dir="auto").
  // A build of main or a test build has what's merged since its
  // version on top (tools/build-www.js), shown as Not released yet.
  function renderChangelog(main) {
    $("title").textContent = i18n.t("Changelog");
    const C = window.Keel.changelog, v = window.Tripboard.version;
    const box = el("div.changelog", {}, el("p.dim", { text: i18n.t("Loading…") }));
    main.append(box);
    C.load("CHANGELOG.md?v=" + v).then((entries) => {
      if (!entries || !entries.length) return box.replaceChildren(el("p.hint", { "data-tone": "warn", text: i18n.t("The changelog didn't load. It's on GitHub as CHANGELOG.md.") }));
      const mine = C.mine(entries, v);
      const day = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? i18n.date(new Date(d + "T12:00:00")) : d);
      box.replaceChildren(...entries.map((e) => el("section.panel.change", { "aria-current": e === mine ? "true" : null },
        el("h2", {}, e.version === "Unreleased" ? i18n.t("Not released yet") : e.version,
          e === mine ? el("span.change-you", { text: i18n.t("You have this") }) : null),
        e.date ? el("p.dim.change-date", { text: day(e.date) }) : null,
        ...e.sections.map((sec) => el("div.change-part", {},
          sec.title ? el("h3", { text: KINDS[sec.title] ? KINDS[sec.title]() : sec.title }) : null,
          el("ul", {}, sec.items.map((t) => el("li", { dir: "auto", text: t }))))))));
    });
  }
  const KINDS = { Added: () => i18n.t("Added"), Changed: () => i18n.t("Changed"), Fixed: () => i18n.t("Fixed"), Removed: () => i18n.t("Removed") };

  function renderAbout(main) {
    $("title").textContent = i18n.t("About");
    const link = (text, href) => el("a", { href, target: "_blank", rel: "noopener noreferrer", text });
    main.append(el("section.panel", {}, el("h2", { text: i18n.t("Tripboard {version}", { version: window.Tripboard.version }) }),
      el("p.dim", { text: i18n.t("Your trips stay on this device, and in your own private GitHub repo if you turn on sync. Keys and tokens you add are kept in this browser and sent only to their own service.") }),
      updateCheck(), channelField()),
    sgroup(i18n.t("Changes"), [srow("#/settings/changelog", "list", i18n.t("Changelog"), { text: i18n.t("What changed in each version") })]),
    sgroup(i18n.t("Credits"), [el("ul.credits", {},
      el("li", {}, i18n.t("Icons: "), link("Lucide", "https://lucide.dev"), " (ISC)"),
      el("li", {}, i18n.t("Map: "), link("MapLibre GL JS", "https://maplibre.org"), " (BSD-3), ", link("OpenFreeMap", "https://openfreemap.org"), ", © ", link("OpenMapTiles", "https://www.openmaptiles.org")),
      el("li", {}, i18n.t("Map data and Find by name: © "), link("OpenStreetMap", "https://www.openstreetmap.org/copyright"), i18n.t(" contributors, "), link("Nominatim", "https://nominatim.org")),
      el("li", {}, i18n.t("Weather data: "), link("Open-Meteo.com", "https://open-meteo.com"), " (CC BY 4.0)"),
      el("li", {}, i18n.t("Hebrew and Arabic map labels: "), link("mapbox-gl-rtl-text", "https://github.com/mapbox/mapbox-gl-rtl-text"), " (BSD-2)"),
      el("li", {}, i18n.t("With your own key: "), link("Google Maps Platform", "https://developers.google.com/maps"), ", ", link("MapTiler", "https://www.maptiler.com")))]));
  }

  // ---------- You ----------
  // Sharing: your name on shared trips, and the server they go through.
  function renderSharing(main) {
    $("title").textContent = i18n.t("Sharing");
    const me = SET.get().me;
    const name = el("input", { value: me.name, autocomplete: "name", maxlength: "60", placeholder: i18n.t("Your name"),
      onchange: (e) => { SET.setMe({ name: e.target.value }); toast(i18n.t("Saved.")); } });
    main.append(el("section.panel", {}, el("label.field", {}, i18n.t("Your name"), name),
      el("p.hint.dim", { text: i18n.t("Shown to people you share a trip with, next to what you add and what you paid. Your devices that sync share one id for you, kept in the sync repo.") })),
    sgroup(i18n.t("Server"), [srow("#/settings/server", "users", i18n.t("Sharing server"), { text: SHARE.server() === SHARE.DEFAULT ? i18n.t("Tripboard's server") : SHARE.host(SHARE.server()) })]));
  }

  // Data: where your trips are kept, on this device and elsewhere.
  function dataSummary() {
    const sync = V.syncSummary();
    if (sync.tone === "warn") return sync;
    return { text: SYNC && SYNC.connected() ? i18n.t("GitHub sync on · backups") : i18n.t("On this device · backups") };
  }
  // Data: GitHub sync, storage and backups, all on one page.
  function renderData(main) {
    $("title").textContent = i18n.t("Data");
    const label = (t) => el("h2.sgroup-label.data-label", { text: t });
    main.append(label(i18n.t("GitHub sync")), ...V.syncParts(),
      ...(V.driveOn() ? [sgroup(i18n.t("Backups elsewhere"), [srow("#/settings/drive", "cloud", i18n.t("Google Drive"), V.driveSummary())])] : []),
      label(i18n.t("On this device")), ...storageParts(),
      el("p.dim.hint.page-hint", { text: SYNC && SYNC.connected() ? i18n.t("Your trips are also in your GitHub repo, so clearing this site's data loses only what hasn't synced yet.")
        : i18n.t("Without GitHub sync, trips live in this browser only. Clearing this site's data deletes them.") }));
    if (V.syncPaint) V.syncPaint();
  }

  async function testProvider(id, status) {
    status.textContent = i18n.t("Testing…");
    const conf = SET.get().providers[id];
    const P = SET.PROVIDERS[id];
    const lines = [];
    let worked = 0, refused = false;
    if (P.services.includes("search")) {
      try { const r = await PL.providers[id].search("Eiffel Tower", { key: conf.key }); worked++; lines.push(r.length ? i18n.t("Find by name works.") : i18n.t("Find by name works, though it found nothing for a test search.")); }
      catch (e) { refused = refused || !!e.refused; lines.push(i18n.t("Find by name: {why}", { why: e.message })); }
    }
    if (P.services.includes("map")) {
      try { await TM.SOURCES[id](conf, false); worked++; lines.push(i18n.t("The map works.")); }
      catch (e) { refused = refused || !!e.refused; lines.push(i18n.t("Map: {why}", { why: e.message })); }
    }
    if (refused) SET.setCheck(id, false);
    else if (worked) SET.setCheck(id, true);
    const label = status.parentNode && status.parentNode.querySelector(".key-label");
    if (label) label.replaceWith(keyLabel(id));
    status.textContent = navigator.onLine === false ? i18n.t("Testing needs a connection.") : lines.join(" ");
  }

  V.give({ noteKeys, keyedSearch, settingsParent, renderSettings, mb });
})();
