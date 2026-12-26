// Places from elsewhere: a Google Maps list, a pasted one, and what's shared
// into Tripboard from another app.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const SET = window.Tripboard.settings;
  const { $, el, toast, go, openSheet, closeSheet, appPlugin } = UI;
  const { today, dayLabel, rangeLabel, placesOf, mayEdit, cats, save, undoable, impFlag } = V;

  // ---------- Importing a Google Maps list (src/listimport.js) ----------
  // The places come in at once (Undo takes them all back); the ones without
  // a location are then looked up by name with Find by name, one at a time.
  // opts: { importance, category, day } for every new place (Paste a list).
  async function importList(trip, items, opts = {}) {
    const have = new Set(placesOf(trip.id).map((p) => p.name.toLowerCase()));
    const stamp = new Date().toISOString();
    const fresh = [];
    for (const it of items) {
      if (have.has(it.name.toLowerCase())) continue;
      have.add(it.name.toLowerCase());
      const p = { id: M.newId(), trip: trip.id, name: it.name, category: opts.category || "other", importance: opts.importance || "want", createdAt: stamp, updatedAt: stamp };
      if (opts.day) p.day = opts.day;
      if (it.note) p.note = it.note;
      if (it.lat != null) Object.assign(p, { lat: it.lat, lng: it.lng });
      fresh.push(p);
    }
    if (!fresh.length) { toast(items.length ? i18n.t("Those places are all in this trip already.") : i18n.t("No places found in that.")); return; }
    undoable(i18n.tn(fresh.length, "Imported 1 place.", "Imported {n} places."), () => { V.doc.places.push(...fresh); });
    await locateImported(trip, fresh.filter((p) => p.lat == null).map((p) => p.id));
  }
  // Two names for the same place: one holds the other, once accents, case
  // and punctuation are set aside ("pasteis de belem" and "Pastéis de Belém").
  const plainName = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const sameName = (a, b) => { const x = plainName(a), y = plainName(b); return !!x && !!y && (x.includes(y) || y.includes(x)); };
  // Each one is looked up and takes the first answer. One it found under
  // another name, or didn't find, is marked To check.
  async function locateImported(trip, ids) {
    if (!ids.length || navigator.onLine === false) return;
    const prov = SET.get().providers;
    const known = cats().map(([id]) => id);
    let found = 0, unsure = 0;
    for (const [i, id] of ids.entries()) {
      const p = V.doc.places.find((x) => x.id === id);
      if (!p) continue;
      toast(i18n.t("Finding {name} on the map ({at} of {total})…", { name: p.name, at: i + 1, total: ids.length }));
      const near = placesOf(trip.id).filter((x) => x.lat != null);
      let r = null, asked = false;
      try {
        const got = await V.keyedSearch(p.name + (trip.destinations[0] && !near.length ? ", " + trip.destinations[0] : ""),
          { chain: SET.chain("search"), keys: { google: prov.google.key, maptiler: prov.maptiler.key }, near });
        r = got.results[0];
        asked = true;
      } catch (e) { /* stays without a location */ }
      const cur = V.doc.places.find((x) => x.id === id);
      if (cur && cur.lat == null && asked) {
        if (r) {
          Object.assign(cur, { lat: r.lat, lng: r.lng, updatedAt: new Date().toISOString() });
          if (r.source === "google") Object.assign(cur, { placeId: r.placeId, geoAt: new Date().toISOString().slice(0, 10) });
          else if (r.address) cur.address = r.address;
          if (r.category && known.includes(r.category) && cur.category === "other") cur.category = r.category;
          found++;
        }
        if (!r || !sameName(cur.name, r.name)) { cur.check = true; cur.updatedAt = new Date().toISOString(); unsure++; }
        save();
      }
      // OpenStreetMap asks for about one search a second.
      await new Promise((ok) => setTimeout(ok, 1100));
    }
    toast(!unsure && found === ids.length ? i18n.tn(found, "Found 1 place on the map.", "Found all {n} places on the map.")
      : unsure ? i18n.tn(unsure, "Found {found} of {total} on the map. 1 is under To check: see that it's the right one.", "Found {found} of {total} on the map. {n} are under To check: see that they're the right ones.", { found, total: ids.length })
      : i18n.t("Found {found} of {total} on the map. The rest have no location yet; Find by name or Pin on map in each one.", { found, total: ids.length }));
  }

  // ---------- Paste a list ----------
  // One place a line (listimport.js's pasted), what it understood shown as
  // it's typed, and the same importance, category and day for all of them.
  let pasteTrip = null, pasteImp = "want";
  function openPaste(trip, from) {
    pasteTrip = trip;
    const f = $("pasteForm");
    f.reset();
    pasteImp = "want";
    $("pasteImp").replaceChildren(...M.IMPORTANCE.map(([id, label]) =>
      el("button.imp-" + id, { type: "button", role: "radio", "aria-checked": String(id === pasteImp),
        onclick: () => { pasteImp = id; for (const b of $("pasteImp").children) b.setAttribute("aria-checked", String(b.classList.contains("imp-" + id))); } }, impFlag(id), el("span", { text: label }))));
    $("pasteCat").replaceChildren(el("option", { value: "", text: i18n.t("From the search") }), ...cats().map(([id, label]) => el("option", { value: id, text: label })));
    V.paintCatPick($("pasteCat"));
    const days = M.tripDays(trip, placesOf(trip.id));
    $("pasteDay").hidden = !trip.start;
    $("pasteDayInput").hidden = !!trip.start;
    $("pasteDay").replaceChildren(el("option", { value: "", text: i18n.t("No date") }),
      ...days.map((d) => el("option", { value: d, text: trip.start ? i18n.t("Day {n} · {date}", { n: M.dayIndex(trip, d), date: dayLabel(d) }) : dayLabel(d) })));
    paintPaste();
    openSheet($("pasteSheet"), from);
    $("pasteText").focus();
  }
  function pastedNow() {
    const got = window.Tripboard.listImport.pasted($("pasteText").value);
    const have = new Set(placesOf(pasteTrip.id).map((p) => p.name.toLowerCase()));
    return { ...got, fresh: got.places.filter((p) => !have.has(p.name.toLowerCase())), dupes: got.places.filter((p) => have.has(p.name.toLowerCase())).length };
  }
  function paintPaste() {
    const got = pastedNow(), n = got.fresh.length;
    $("pasteFound").hidden = !got.places.length && !got.short;
    $("pasteCount").textContent = i18n.tn(n, "1 place", "{n} places");
    $("pasteList").replaceChildren(...got.fresh.map((p) => el("li", {},
      el("span.paste-ic" + (p.lat != null ? ".on" : ""), {}, icon(p.lat != null ? "pin" : p.from === "link" ? "link" : "search")),
      el("strong", { text: p.name, dir: "auto" }),
      el("span.dim", { text: p.lat != null ? i18n.t("Has a location") : i18n.t("Found by name") }))));
    const where = pasteTrip.destinations[0];
    $("pasteHow").textContent = [
      got.fresh.some((p) => p.lat == null) ? (where ? i18n.t("Names are looked up near {where} after adding, about one a second. Any it isn't sure of go under To check.", { where }) : i18n.t("Names are looked up after adding, about one a second. Any it isn't sure of go under To check.")) : "",
      got.dupes ? i18n.tn(got.dupes, "1 is in this trip already.", "{n} are in this trip already.") : "",
      got.short ? i18n.tn(got.short, "1 short link (maps.app.goo.gl) can't be read here: paste the place's name instead.", "{n} short links (maps.app.goo.gl) can't be read here: paste the places' names instead.") : "",
    ].filter(Boolean).join(" ");
    $("pasteGo").disabled = !n;
    $("pasteGoLabel").textContent = n ? i18n.tn(n, "Add 1 place", "Add {n} places") : i18n.t("Add places");
  }
  $("pasteText").addEventListener("input", paintPaste);
  $("pasteForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const got = pastedNow();
    if (!got.fresh.length) return;
    const trip = pasteTrip;
    const day = trip.start ? $("pasteDay").value : $("pasteDayInput").value;
    await closeSheet($("pasteSheet"));
    await importList(trip, got.fresh, { importance: pasteImp, category: $("pasteCat").value, day: M.isDay(day) ? day : "" });
  });
  $("placePaste").addEventListener("click", async () => {
    const trip = V.placeTrip;
    await closeSheet($("placeSheet"));
    openPaste(trip);
  });
  // ---------- Shared into Tripboard ----------
  // Android's Share (MainActivity hands it to the App plugin as a
  // tripboard-share: address) or the installed web app's share target
  // (manifest.json, ?sharetext=): pick a trip, then Add a place opens with
  // what came, searched for by its name, and its link kept to attach.
  function sharedIn(text, title) {
    const got = window.Tripboard.listImport.shared(text, title);
    if (!got) { toast(i18n.t("Nothing came with that to add.")); return; }
    // The address in its own direction, so a Hebrew "from Google Maps" doesn't get mixed into it.
    const from = got.maps ? i18n.t("from Google Maps") : got.url ? M.linkHost(got.url) : "";
    const where = [got.address ? el("bdi", { text: got.address }) : null, got.address && from ? " · " : "", from].filter(Boolean);
    $("shareInWhat").replaceChildren(el("strong", { text: got.name || (got.maps ? i18n.t("A place on Google Maps") : i18n.t("A link")) }),
      where.length ? el("span.dim", {}, ...where) : null);
    const trips = M.sortTrips(V.doc.trips, today()).filter((t) => mayEdit(t));
    // The trip under way, or else the next one, is the likely one.
    const likely = trips.find((t) => M.tripStatus(t, today()) === "now") || trips.find((t) => M.tripStatus(t, today()) === "upcoming");
    $("shareInTrips").replaceChildren(...trips.map((t) =>
      el("button.xrow" + (t === likely ? ".suggest" : ""), { type: "button", onclick: () => { closeSheet($("shareInSheet")).then(() => shareInto(t, got)); } },
        el("span.xrow-text", {}, el("span.xrow-title", { text: t.name }),
          el("span.xrow-meta", { text: [t.start ? rangeLabel(t) : "", t.destinations.join(", ")].filter(Boolean).join(" · ") || i18n.t("No dates yet") })))),
      el("button.xrow", { type: "button", onclick: async (e) => {
        await closeSheet($("shareInSheet"));
        V.openTrip(null, e.currentTarget);
        V.setShareWaiting(got);
      } }, el("span.xrow-ic", {}, icon("plus")), el("span.xrow-text", {}, el("span.xrow-title", { text: i18n.t("New trip") }))));
    openSheet($("shareInSheet"));
  }
  function shareInto(trip, got) {
    go("#/trip/" + trip.id);
    V.openPlace(null, trip, { name: got.name, ...(got.lat != null ? { lat: got.lat, lng: got.lng } : {}) });
    V.setShareLink(got.url ? { url: got.url, maps: got.maps } : null);
    if (got.name && got.lat == null) V.findThis();
    else if (!got.name) $("placeForm").name.focus();
  }
  // Android: once from the share that opened the app, then each one after.
  function takeShares() {
    if (appPlugin) appPlugin.addListener("appUrlOpen", ({ url }) => {
      if (!/^tripboard-share:/.test(url || "")) return;
      let q;
      try { q = new URL(url).searchParams; } catch (e) { return; }
      sharedIn(q.get("text"), q.get("title"));
    });
    const q = new URLSearchParams(location.search);
    if (!["sharetext", "sharetitle", "shareurl"].some((k) => q.has(k))) return;
    history.replaceState(history.state, "", location.pathname + location.hash);
    sharedIn([q.get("sharetext"), q.get("shareurl")].filter(Boolean).join("\n"), q.get("sharetitle"));
  }

  V.give({ importList, shareInto, takeShares });
})();
