// The trip sheet: a trip's name, dates, cover and destinations, the list of
// places it can start with or take in, saving its map for no signal, and
// duplicating or deleting it.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const OFF = window.Tripboard.offline;
  const SHARE = window.Tripboard.share;
  const SET = window.Tripboard.settings;
  const { $, el, toast, go, openSheet, closeSheet, armDelete } = UI;
  const { fmt, rangeLabel, destRange, covers, view, findTrip, placesOf, mayEdit, save, undoable, artUrl, coverUrl } = V;

  // Trip sheet
  // pendingCover: a new photo (a blob), null to drop it, undefined to keep it;
  // pendingArt the same for a drawing's name.
  let editingTrip = null, pendingCover, pendingArt;
  // Something shared into Tripboard, waiting for the new trip it goes in: a
  // trip made for it gets it; one left unmade lets it go.
  let shareWaiting = null;
  const setShareWaiting = (got) => { shareWaiting = got; };
  $("tripSheet").addEventListener("close", () => { shareWaiting = null; });
  function showCoverPreview(url, art) {
    const src = url || artUrl(art);
    $("coverShow").replaceChildren(...(src ? [el("img", { src, alt: "" })] : [icon("image"), el("span", { text: i18n.t("Add a cover photo") })]));
    $("coverPreview").classList.toggle("has-photo", !!src);
    $("coverRemove").hidden = !src;
    for (const b of $("coverArt").querySelectorAll("[data-art]")) b.setAttribute("aria-pressed", String(!url && b.dataset.art === art));
  }
  async function openTrip(trip, from) {
    $("tripSheet").again = () => { const t = trip && findTrip(trip.id); if (trip && !t) return false; openTrip(t || null); };
    editingTrip = trip;
    shareWaiting = null;
    pendingCover = pendingArt = undefined;
    const f = $("tripForm");
    f.reset();
    delete f.dataset.busy;
    $("tripSheetTitle").textContent = trip ? i18n.t("Edit trip") : i18n.t("New trip");
    if (trip) {
      f.name.value = trip.name;
      f.start.value = trip.start || "";
      f.end.value = trip.end || "";
    }
    destRows = trip ? M.destsOf(trip).map((d) => ({ ...d, orig: d.name, at: d.lat != null ? d.name : undefined })) : [];
    if (!destRows.length) destRows.push({ name: "" });
    paintDests();
    showCoverPreview(trip ? await coverUrl(trip) : null, trip && trip.art);
    $("tripDelete").hidden = $("tripDup").hidden = !trip;
    $("tripFileRow").hidden = !trip;
    $("tripExport").onclick = () => trip && V.saveBackup([trip.id]);
    $("tripOfflineRow").hidden = !trip;
    $("tripImportLink").value = "";
    $("tripImportRow").hidden = false;
    $("tripImportLabel").textContent = trip ? i18n.t("Import places") : i18n.t("Start with places");
    showLinkRow(false);
    pendingList = null;
    paintList();
    if (trip) armDelete($("tripDelete"), i18n.t("Delete trip"), () => deleteTrip(trip));
    $("tripDup").onclick = trip ? async () => { await closeSheet($("tripSheet")); openDup(trip); } : null;
    openSheet($("tripSheet"), from);
    paintOffline();
  }
  // Offline, in Edit trip: OpenFreeMap's map around the trip's places,
  // kept on this device (offline.js).
  function paintOffline() {
    const trip = editingTrip, box = $("offlineCard");
    if (!trip || !$("tripSheet").open) return;
    const st = OFF.status(trip.id);
    const points = OFF.pointsOf(placesOf(trip.id));
    const where = trip.destinations.length ? i18n.join(trip.destinations) : "";
    const mb = (n) => Math.max(1, Math.round(n / 1e6));
    const go = (force) => OFF.save(trip, OFF.pointsOf(placesOf(trip.id)), { style: (SET.get().providers.openfreemap || {}).style, force })
      .catch((e) => toast(e.message));
    const wifi = el("label.check", {}, el("input", { type: "checkbox", checked: OFF.wifiOnly, onchange: (e) => { OFF.wifiOnly = e.target.checked; } }),
      el("span", { text: i18n.t("Only on Wi-Fi") }));
    const kids = [];
    if (st && st.state === "saving") {
      kids.push(el("p.offline-title", { text: i18n.t("Saving for no signal…") }),
        el("progress", { max: st.total || 1, value: st.done, "aria-label": i18n.t("Saving for no signal…") }),
        el("p.dim", { text: st.waiting === "wifi" ? i18n.t("Waiting for Wi-Fi. It goes on by itself on Wi-Fi, or untick Only on Wi-Fi.")
          : st.waiting === "offline" ? i18n.t("Waiting for a connection. It goes on by itself once there is one.")
          : !st.total ? i18n.t("Getting ready…")
          : i18n.t("Map tiles {done} of {total} · about {mb} MB so far. You can keep using the app.", { done: fmtNum(st.done), total: fmtNum(st.total), mb: mb(st.bytes) }) }),
        el("div.offline-actions", {}, el("button.btn.quiet", { type: "button", text: i18n.t("Stop"), onclick: () => OFF.stop() })),
        st.waiting === "wifi" ? wifi : null);
    } else if (st && st.state === "saved") {
      const gone = OFF.missing(st.points, points);
      const at = new Date(st.at);
      const when = fmt(at.toDateString() === new Date().toDateString() ? { hour: "2-digit", minute: "2-digit" } : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(at);
      kids.push(el("p.offline-title", { text: i18n.t("Saved for no signal") }),
        el("p.dim", { text: (where ? i18n.t("The map of {where} (zoomed in to street level), every place, cover and synced file.", { where })
          : i18n.t("The map around this trip's places (zoomed in to street level), every place, cover and synced file.")) + " "
          + i18n.t("{mb} MB on this device. Updated {when}.", { mb: mb(st.bytes), when }) }),
        gone ? el("p", { text: i18n.tn(gone, "1 place added since isn't on the saved map. Update now to add it.", "{n} places added since aren't on the saved map. Update now to add them.") }) : null,
        el("div.offline-actions", {}, el("button.btn", { type: "button", text: i18n.t("Update now"), onclick: () => go(true) }),
          el("button.btn.quiet", { type: "button", text: i18n.t("Remove"), onclick: () => OFF.remove(trip.id) })));
    } else {
      const partial = st && st.state === "partial";
      kids.push(el("p.offline-title", { text: partial ? i18n.t("Not finished") : i18n.t("Not saved for offline") }),
        el("p.dim", { text: !points.length ? i18n.t("Add places with a location first. The map is saved around them.")
          : partial ? (st.error ? st.error + " " : "") + i18n.t("{done} of {total} map files saved. Save for offline picks up where it stopped.", { done: fmtNum(st.saved || 0), total: fmtNum(st.total || 0) })
          : where ? i18n.t("Saves the map around this trip's places ({where}, about {mb} MB). Places, covers and synced files are already on this device, so it all works with no signal.", { where, mb: mb(OFF.estimate(points)) })
          : i18n.t("Saves the map around this trip's places (about {mb} MB). Places, covers and synced files are already on this device, so it all works with no signal.", { mb: mb(OFF.estimate(points)) }) }),
        el("div.offline-actions", {}, el("button.btn.primary", { type: "button", text: i18n.t("Save for offline"), disabled: !points.length, onclick: () => go(false) }),
          partial ? el("button.btn.quiet", { type: "button", text: i18n.t("Remove"), onclick: () => OFF.remove(trip.id) }) : null),
        wifi);
    }
    box.replaceChildren(...kids.filter(Boolean));
  }
  const fmtNum = (n) => new Intl.NumberFormat(i18n.lang).format(n);
  OFF.onChange(() => { paintOffline(); paintOfflineBadge(); });
  function paintOfflineBadge() {
    const st = view.trip && OFF.status(view.trip);
    $("offlineBadge").hidden = !(st && st.state === "saved") || view.mode === "share";
  }

  // A photo is made at most 1600 px wide as a JPEG before it's kept.
  async function shrink(file) {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / img.width);
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
  }
  $("coverFile").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      pendingCover = await shrink(file);
      pendingArt = null;
      showCoverPreview(URL.createObjectURL(pendingCover));
    } catch (err) {
      window.Keel.errlog.note("cover", String(err));
      showCoverPreview(null);
      $("coverShow").replaceChildren(el("span.error", { text: i18n.t("That file couldn't be read as a photo.") }));
    }
  });
  $("coverRemove").addEventListener("click", () => { pendingCover = pendingArt = null; showCoverPreview(null); $("coverFile").value = ""; });
  const ART_NAMES = { mountains: i18n.t("Mountains"), beach: i18n.t("Beach"), city: i18n.t("City"), desert: i18n.t("Desert"),
    forest: i18n.t("Forest"), snow: i18n.t("Snow"), lake: i18n.t("Lake"), countryside: i18n.t("Countryside") };
  $("coverPhotoTile").append(icon("camera"));
  $("coverArt").append(...M.COVER_ART.map((name) => el("button", { type: "button", "data-art": name, "aria-pressed": "false",
    "aria-label": ART_NAMES[name], title: ART_NAMES[name],
    onclick: () => { pendingArt = name; pendingCover = null; $("coverFile").value = ""; showCoverPreview(null, name); } },
  el("img", { src: artUrl(name), alt: "" }))));
  // Edit trip's destinations: a row each, with its dates under it when
  // opened. A row remembers the name it came with (orig), so a rename
  // carries the places put in it by hand.
  let destRows = [];
  function paintDests() {
    const f = $("tripForm");
    $("tripDests").replaceChildren(...destRows.map((d, i) => {
      const chip = el("button.dest-when" + (d.start ? "" : ".none"), { type: "button", "aria-expanded": String(!!d.open), text: destRange(d),
        onclick: () => { d.open = !d.open; paintDests(); if (d.open) $("tripDests").children[i].querySelector("input[type=date]").focus(); } });
      const from = el("input", { type: "date", value: d.start || "", min: f.start.value || null, max: f.end.value || null });
      const to = el("input", { type: "date", value: d.end || "", min: d.start || f.start.value || null, max: f.end.value || null });
      const dated = () => { chip.textContent = destRange(d); chip.classList.toggle("none", !d.start); to.min = d.start || f.start.value || ""; };
      from.addEventListener("change", () => { d.start = from.value || undefined; if (d.start && (!d.end || d.end < d.start)) to.value = d.end = d.start; if (!d.start) { d.end = undefined; to.value = ""; } dated(); });
      to.addEventListener("change", () => { d.end = to.value || d.start; if (d.end && !d.start) from.value = d.start = d.end; if (d.end < d.start) [d.start, d.end] = [d.end, d.start]; from.value = d.start || ""; to.value = d.end || ""; dated(); });
      return el("li.dest-row", {},
        el("div.dest-line", {},
          el("input.dest-name", { type: "text", value: d.name, autocomplete: "off", maxlength: "80", placeholder: i18n.t("Tokyo"), "aria-label": i18n.t("Destination"),
            oninput: (e) => { d.name = e.target.value; } }),
          chip,
          el("button.icon-btn.small", { type: "button", "aria-label": d.name ? i18n.t("Remove {name}", { name: d.name }) : i18n.t("Remove"),
            onclick: () => { destRows.splice(i, 1); if (!destRows.length) destRows.push({ name: "" }); paintDests(); } }, icon("x"))),
        el("div.dest-dates", { hidden: !d.open },
          el("label.field", {}, el("span", { text: i18n.t("From") }), from),
          el("label.field", {}, el("span", { text: i18n.t("To") }), to),
          d.start ? el("button.btn.quiet", { type: "button", text: i18n.t("No dates"), onclick: () => { d.start = d.end = undefined; d.open = false; paintDests(); } }) : null,
          destRows.length > 1 ? partOf(d) : null));
    }));
    const stays = editingTrip && placesOf(editingTrip.id).some((p) => p.category === "stay" && p.day);
    $("tripDestStays").hidden = !stays;
  }
  // Where it sits in Plan › Destination: by its dates, on its own, or
  // inside another (a day trip from it). Rows are matched by the name they
  // came with, so a rename keeps it.
  const rowKey = (d) => d.orig || d.name.trim();
  function partOf(d) {
    const others = destRows.filter((o) => o !== d && o.name.trim());
    const pick = el("select", { onchange: (e) => { d.in = e.target.value === "auto" ? undefined : e.target.value === "own" ? "" : e.target.value; } },
      el("option", { value: "auto", text: i18n.t("By its dates") }),
      el("option", { value: "own", text: i18n.t("On its own") }),
      ...others.map((o) => el("option", { value: rowKey(o), text: i18n.t("Inside {name}", { name: o.name.trim() }) })));
    pick.value = d.in === undefined ? "auto" : d.in === "" ? "own" : others.some((o) => rowKey(o) === d.in) ? d.in : "auto";
    return el("label.field.dest-part", {}, el("span", { text: i18n.t("In Plan › Destination") }), pick);
  }
  $("tripDestAdd").prepend(icon("plus"));
  $("tripDestStays").prepend(icon("bed"));
  $("tripDestAdd").addEventListener("click", () => {
    destRows.push({ name: "" });
    paintDests();
    $("tripDests").lastElementChild.querySelector(".dest-name").focus();
  });
  // The rows as the trip will keep them: names, and destInfo for those with dates or a place.
  // Dated ones in date order, then the rest as they were.
  const byDates = (list) => list.slice().sort((a, b) => (a.start ? 0 : 1) - (b.start ? 0 : 1) || (a.start || "").localeCompare(b.start || "") || (a.end || "").localeCompare(b.end || ""));
  function destsFromRows() {
    const names = [], info = {};
    for (const d of byDates(destRows)) {
      const name = d.name.trim();
      if (!name || names.includes(name)) continue;
      names.push(name);
      const r = {};
      if (d.start) Object.assign(r, { start: d.start, end: d.end || d.start });
      if (d.lat != null && name === d.at) Object.assign(r, { lat: d.lat, lng: d.lng });
      if (d.in === "") r.in = "";
      else if (d.in) { const up = destRows.find((o) => rowKey(o) === d.in); if (up && up.name.trim() && up !== d) r.in = up.name.trim(); }
      if (Object.keys(r).length) info[name] = r;
    }
    return { destinations: names, destInfo: info };
  }
  function keepDests(trip) {
    const { destinations, destInfo } = destsFromRows();
    const renamed = new Map(destRows.filter((d) => d.orig && d.name.trim() && d.name.trim() !== d.orig).map((d) => [d.orig, d.name.trim()]));
    for (const p of placesOf(trip.id)) {
      if (!p.dest) continue;
      const to = renamed.get(p.dest) || p.dest;
      if (!destinations.includes(to)) { delete p.dest; p.updatedAt = trip.updatedAt; }
      else if (to !== p.dest) { p.dest = to; p.updatedAt = trip.updatedAt; }
    }
    trip.destinations = destinations;
    if (Object.keys(destInfo).length) trip.destInfo = destInfo; else delete trip.destInfo;
  }
  // Finds each destination on the map once (the search provider in
  // Settings gets its name, as with Find by name), so places can go with
  // the nearest. Only once there's a choice to make: two or more, or dates.
  async function findDest(name) {
    const prov = SET.get().providers;
    const got = await V.keyedSearch(name, { chain: SET.chain("search"), keys: { google: prov.google.key, maptiler: prov.maptiler.key } });
    const r = got.results[0];
    return r ? { lat: r.lat, lng: r.lng } : null;
  }
  const destsWanted = (list) => list.length >= 2 || list.some((d) => d.start);
  async function locateDests(tripId) {
    const trip = findTrip(tripId);
    if (!trip || !mayEdit(trip) || navigator.onLine === false || !destsWanted(M.destsOf(trip))) return;
    let first = true;
    for (const d of M.destsOf(trip)) {
      if (d.lat != null) continue;
      if (!first) await new Promise((ok) => setTimeout(ok, 1100));
      first = false;
      let at = null;
      try { at = await findDest(d.name); } catch (e) { /* stays unlocated; the next save tries again */ }
      const cur = findTrip(tripId);
      if (!at || !cur || !cur.destinations.includes(d.name)) continue;
      cur.destInfo = { ...(cur.destInfo || {}), [d.name]: { ...((cur.destInfo || {})[d.name] || {}), ...at } };
      cur.updatedAt = new Date().toISOString();
      save();
    }
  }
  $("tripDestStays").addEventListener("click", async () => {
    const btn = $("tripDestStays");
    btn.disabled = true;
    try {
      const rows = destRows.filter((d) => d.name.trim());
      for (const [i, d] of rows.entries()) {
        const name = d.name.trim();
        if (d.lat != null && name === d.at) continue;
        toast(i18n.t("Finding {name} on the map…", { name }));
        if (i) await new Promise((ok) => setTimeout(ok, 1100));
        const at = await findDest(name).catch(() => null);
        if (at) Object.assign(d, at, { at: name });
      }
      const got = M.datesFromStays({ id: editingTrip.id, ...destsFromRows() }, placesOf(editingTrip.id));
      let n = 0;
      for (const d of rows) { const r = got[d.name.trim()]; if (r) { Object.assign(d, r); n++; } }
      destRows = byDates(destRows);
      paintDests();
      toast(n ? i18n.tn(n, "Dates for 1 destination, from your stays.", "Dates for {n} destinations, from your stays.") : i18n.t("No stay is near one of these destinations."));
    } finally { btn.disabled = false; }
  });
  $("tripForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    if (!f.name.value.trim()) { f.name.focus(); f.name.setAttribute("aria-invalid", "true"); return; }
    f.name.removeAttribute("aria-invalid");
    // Saving a cover photo waits on the device's storage: a second tap meanwhile isn't a second trip.
    if (f.dataset.busy) return;
    f.dataset.busy = "1";
    const stamp = new Date().toISOString();
    const trip = editingTrip || M.ownTrip({ id: M.newId(), createdAt: stamp }, SET.get().me);
    Object.assign(trip, { name: f.name.value, start: f.start.value, end: f.end.value, updatedAt: stamp });
    keepDests(trip);
    if (pendingCover !== undefined) {
      if (covers.get(trip.id)) URL.revokeObjectURL(covers.get(trip.id));
      covers.delete(trip.id);
      if (pendingCover) { await V.store.setCover(trip.id, pendingCover); trip.cover = true; }
      else { await V.store.dropCover(trip.id); trip.cover = false; }
      trip.coverAt = stamp;
    }
    if (pendingArt !== undefined) { if (pendingArt) trip.art = pendingArt; else delete trip.art; }
    if (!editingTrip) V.doc.trips.push(trip);
    const shared = !editingTrip && shareWaiting;
    const closing = closeSheet($("tripSheet"));
    save();
    if (!editingTrip) go("#/trip/" + trip.id);
    await closing;
    const list = !editingTrip && pendingList;
    pendingList = null;
    if (list) await V.importList(V.doc.trips.find((t) => t.id === trip.id) || trip, list.places);
    locateDests(trip.id);
    if (shared) V.shareInto(findTrip(trip.id) || trip, shared);
  });
  async function deleteTrip(trip) {
    const blob = trip.cover ? await V.store.cover(trip.id) : null;
    if (blob) V.store.dropCover(trip.id);
    closeSheet($("tripSheet"));
    go("#/");
    undoable(i18n.t("Deleted {name}.", { name: trip.name }), () => { V.doc.trips = V.doc.trips.filter((t) => t !== trip); },
      async () => { if (blob) await V.store.setCover(trip.id, blob); });
  }

  // Duplicate trip: a copy that's yours alone, with what the sheet keeps.
  // pub: a published trip being copied ({ doc, id, host, dates }), whose
  // plan comes from its own doc instead of this device's.
  let dupOf = null, dupPub = null;
  function openDup(trip, from, pub) {
    dupOf = trip;
    dupPub = pub || null;
    const f = $("dupForm");
    f.reset();
    delete f.dataset.busy;
    const src = pub ? pub.doc : V.doc;
    $("dupTitle").textContent = pub ? i18n.t("Copy {name} to my trips", { name: trip.name }) : i18n.t("Duplicate {name}", { name: trip.name });
    f.name.value = pub ? trip.name : i18n.t("{name} (copy)", { name: trip.name });
    const n = src.places.filter((p) => p.trip === trip.id).length;
    $("dupWhat").textContent = i18n.tn(n, "Copy its 1 place, with", "Copy its {n} places, with");
    f.querySelector("button[type=submit]").textContent = pub ? i18n.t("Copy") : i18n.t("Duplicate");
    $("dupNever").textContent = pub ? i18n.t("The copy is yours alone: change anything. Whoever published it never sees it or who copied it.")
      : i18n.t("Names, categories, importance, descriptions and destinations always come along. Ratings, been there, expenses and the people it's shared with never do: the copy is yours alone.");
    const files = (src.files || []).filter((x) => x.trip === trip.id), bytes = files.filter(M.hasBytes);
    const size = bytes.reduce((a, x) => a + (x.size || 0), 0);
    $("dupFilesRow").hidden = !files.length;
    $("dupFilesHint").textContent = !bytes.length ? i18n.tn(files.length, "1 link or note.", "{n} links and notes.")
      : files.length === bytes.length ? i18n.tn(bytes.length, "1 file ({size}).", "{n} files ({size}).", { size: V.sizeLabel(size) })
      : i18n.t("{links} links and notes, {files} files ({size}).", { links: files.length - bytes.length, files: bytes.length, size: V.sizeLabel(size) });
    f.start.value = pub && !pub.dates ? "" : trip.start || "";
    paintDup();
    openSheet($("dupSheet"), from);
    f.name.select();
  }
  // The new start only matters with dates, on a trip that has them.
  function paintDup() {
    const f = $("dupForm"), trip = dupOf;
    $("dupStartRow").hidden = !(trip.start && f.dates.checked);
    // A trip published without its dates has no start to keep: pick one.
    const hidden = dupPub && !dupPub.dates;
    if (hidden && !M.isDay(f.start.value)) { if (trip.start) $("dupStartHint").textContent = i18n.t("Pick its first day. Without one, every place goes to No date."); return; }
    if (!f.start.value) f.start.value = trip.start || "";
    if (!trip.start) return;
    const start = M.isDay(f.start.value) ? f.start.value : trip.start;
    const shift = Math.round((Date.parse(start) - Date.parse(trip.start)) / 864e5);
    $("dupStartHint").textContent = rangeLabel({ start, end: trip.end ? M.addDays(trip.end, shift) : start }) + ". " + i18n.t("Every planned day moves with it: Day 2 stays Day 2.");
  }
  $("dupForm").addEventListener("change", paintDup);
  $("dupForm").addEventListener("input", (e) => { if (e.target.name === "start") paintDup(); });
  $("dupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, trip = dupOf;
    if (!f.name.value.trim()) { f.name.focus(); f.name.setAttribute("aria-invalid", "true"); return; }
    f.name.removeAttribute("aria-invalid");
    // Copying covers and files takes a moment: a second tap meanwhile isn't a second copy.
    if (f.dataset.busy) return;
    f.dataset.busy = "1";
    const pub = dupPub;
    const dates = f.dates.checked && !(pub && !pub.dates && !M.isDay(f.start.value));
    const got = M.duplicateTrip(pub ? pub.doc : V.doc, trip, { name: f.name.value, start: f.start.value, locations: f.locations.checked, dates, attachments: f.attachments.checked }, SET.get().me);
    if (pub) SHARE.copiedPublished(pub.id, pub.host);
    // A cover photo and each file's bytes are copied on this device; a file
    // that hasn't come here yet stays behind.
    const blob = got.trip.cover && !pub ? await V.store.cover(trip.id) : null;
    if (got.trip.cover && blob) await V.store.setCover(got.trip.id, blob);
    else if (got.trip.cover) { got.trip.cover = false; delete got.trip.coverAt; }
    const missing = new Set();
    for (const [from, to] of got.fileIds) {
      const b = await V.store.file(from);
      if (b) await V.store.setFile(to, b); else missing.add(to);
    }
    const files = got.files.filter((x) => !missing.has(x.id));
    await closeSheet($("dupSheet"));
    undoable(missing.size ? i18n.tn(missing.size, "Made {name}. 1 file isn't on this device yet, so it stayed behind.", "Made {name}. {n} files aren't on this device yet, so they stayed behind.", { name: got.trip.name }) : i18n.t("Made {name}.", { name: got.trip.name }), () => {
      V.doc.trips.push(got.trip);
      V.doc.places.push(...got.places);
      if (files.length) V.doc.files = (V.doc.files || []).concat(files);
    }, async () => {
      await V.store.dropCover(got.trip.id);
      for (const x of files) if (M.hasBytes(x)) await V.store.dropFile(x.id);
    });
    go("#/trip/" + got.trip.id);
    locateDests(got.trip.id);
  });

  // In New trip the list waits for Create (pendingList); in Edit trip its
  // places come in at once.
  let pendingList = null;
  async function gotList(list) {
    if (editingTrip) {
      await closeSheet($("tripSheet"));
      await V.importList(editingTrip, list.places);
      return;
    }
    if (!list.places.length) { toast(i18n.t("No places found in that.")); return; }
    const f = $("tripForm");
    if (list.title && !f.name.value.trim()) f.name.value = list.title;
    pendingList = list;
    paintList();
  }
  function paintList() {
    const list = pendingList, n = list ? list.places.length : 0;
    const located = list ? list.places.filter((p) => p.lat != null).length : 0;
    $("tripListCard").hidden = !list;
    $("tripImportPick").hidden = $("tripImportHint").hidden = !!list;
    if (list) showLinkRow(false);
    if (list) {
      $("tripListCount").textContent = list.title ? i18n.tn(n, "1 place from {name}", "{n} places from {name}", { name: list.title }) : i18n.tn(n, "1 place", "{n} places");
      $("tripListHow").textContent = located === n ? i18n.t("All of them have a location.")
        : !located ? i18n.t("They're found on the map by name once the trip is made.")
        : i18n.tn(located, "1 has a location; the rest are found on the map by name once the trip is made.", "{n} have a location; the rest are found on the map by name once the trip is made.");
    }
    $("tripDestHint").textContent = list && located < n ? i18n.t("With a list, add its city as a destination too, so places are found in the right one.") : i18n.t("Places go with the nearest destination by themselves. One without dates suits a day trip.");
    $("tripSave").textContent = editingTrip ? i18n.t("Save") : list ? i18n.tn(n, "Create trip with 1 place", "Create trip with {n} places") : i18n.t("Create trip");
  }
  // Add from link opens the link's box under the two buttons, and closes it.
  function showLinkRow(on) {
    $("tripImportLinkRow").hidden = !on;
    $("tripFromLink").setAttribute("aria-expanded", String(on));
    $("tripImportHint").textContent = on ? i18n.t("The link from Share on a Google Maps list.")
      : editingTrip ? i18n.t("A list from Google Takeout (Saved, as CSV), a map from My Maps (Export to KML), or Saved Places.json.")
      : i18n.t("A trip saved from Tripboard, or a Google Maps list: Takeout (CSV), My Maps (KML) or Saved Places.json.");
  }
  $("tripFromFile").prepend(icon("file"));
  $("tripFromLink").prepend(icon("link"));
  $("coverRemove").append(icon("x"));
  $("tripFromLink").addEventListener("click", () => {
    const on = $("tripImportLinkRow").hidden;
    showLinkRow(on);
    if (on) $("tripImportLink").focus();
  });
  $("tripListRemove").addEventListener("click", () => {
    const f = $("tripForm");
    if (pendingList && pendingList.title && f.name.value === pendingList.title) f.name.value = "";
    pendingList = null;
    paintList();
  });
  $("tripImportFile").addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (/\.kmz$/i.test(file.name)) { toast(i18n.t("That's a KMZ. In My Maps, tick Export to a .KML file and try again.")); return; }
    const text = await file.text();
    // A trip saved from Tripboard (or a backup) comes in whole, as Restore does.
    let data = null;
    if (/\.json$/i.test(file.name)) { try { data = JSON.parse(text); } catch (err) { /* not JSON: a list's parser says so */ } }
    if (data && data.app === "tripboard") {
      if (editingTrip) { toast(i18n.t("That's a whole trip saved from Tripboard. Open it with Import from file in New trip.")); return; }
      if (await V.restoreData(data)) await closeSheet($("tripSheet"));
      return;
    }
    const LI = window.Tripboard.listImport;
    await gotList({ title: LI.title(text, file.name), places: LI.parse(text, file.name) });
  });
  $("tripImportGo").addEventListener("click", async () => {
    const btn = $("tripImportGo");
    const url = $("tripImportLink").value.trim();
    if (!url) return;
    btn.disabled = true;
    try {
      const got = await SHARE.googleList(url);
      await gotList({ title: got.title || "", places: got.places || [] });
    } catch (err) { toast(err.message); }
    finally { btn.disabled = false; }
  });

  V.give({ setShareWaiting, openTrip, paintOfflineBadge, deleteTrip, openDup });
})();
