// The place sheet: adding and editing a place or a journey, and finding
// where it is.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const SET = window.Tripboard.settings;
  const { $, el, go, openSheet, closeSheet, openQuick } = UI;
  const { catMark, dayLabel, view, findTrip, placesOf, mayEdit, lockForm, cats, save, undoable, againOn, impFlag,
    starsLabel } = V;

  // A category <select> shown as a button and a menu with each category's
  // icon; the select stays the form's value, so the rest reads it as before.
  function paintCatPick(sel) {
    let btn = sel.nextElementSibling;
    if (!btn || !btn.classList.contains("cat-pick")) {
      btn = el("button.cat-pick", { type: "button", "aria-haspopup": "menu", onclick: (e) => openCatPick(sel, e.currentTarget, e.detail === 0) });
      sel.after(btn);
      sel.hidden = true;
      sel.addEventListener("change", () => paintCatPick(sel));
    }
    const o = sel.selectedOptions[0];
    btn.setAttribute("aria-label", (sel.labels[0] ? sel.labels[0].textContent + ": " : "") + (o ? o.text : ""));
    btn.replaceChildren(o && o.value ? catMark(o.value, placeTrip && placeTrip.id) : icon("search"), el("span", { text: o ? o.text : "" }), icon("chevron"));
  }
  function openCatPick(sel, btn, keyboard) {
    const c = btn.getBoundingClientRect();
    openQuick(btn, sel.labels[0] ? sel.labels[0].textContent : "", [...sel.options].map((o) => [o.value ? catMark(o.value, placeTrip && placeTrip.id) : "search", o.text,
      () => { sel.value = o.value; sel.dispatchEvent(new Event("change")); btn.focus(); }]), i18n.dir === "rtl" ? c.right : c.left, c.bottom + 4, keyboard);
    [...UI.qBox.children][sel.selectedIndex].classList.add("on");
  }

  // Place sheet
  // The link that came with a place shared into Tripboard, attached once it's saved.
  let shareLink = null;
  const setShareLink = (link) => { shareLink = link; };
  let editingPlace = null, placeTrip = null, importance = "want", rating = 0, loc, categoryTouched = false, checkedOk = false;
  // A journey in the sheet: its kind, mode and where it goes (toLoc as loc).
  let journey = false, mode = "flight", toLoc;
  // The place's location in the sheet: undefined unchanged, null cleared,
  // or { lat, lng, address } found by name.
  function paintWhere() {
    const p = loc === undefined ? editingPlace : loc;
    const has = p && p.lat != null;
    const expired = !has && loc === undefined && editingPlace && editingPlace.placeId;
    $("placeWhere").textContent = expired ? i18n.t("Google's location expired after 30 days. It comes back when Google answers again (Settings → Services).") : !has ? i18n.t("Not set") : p.address || (p.placeId || p.source === "google" ? i18n.t("On Google Maps") + " · " : "") + p.lat.toFixed(5) + ", " + p.lng.toFixed(5);
    const named = $("placeForm").name.value || (editingPlace && editingPlace.name);
    const menu = $("placeOpenIn");
    menu.open = false;
    menu.hidden = !(has || named);
    if (!menu.hidden) menu.replaceChildren(el("summary.btn", {}, icon("external"), el("span", { text: i18n.t("Open") }), icon("chevron", "chev")),
      el("div.open-menu-list", {}, ...V.openLinks({ name: named, ...(has ? p : {}) }).map(([label, href]) =>
        el("a", { href, target: href.startsWith("geo:") ? null : "_blank", rel: "noopener noreferrer", text: label, onclick: () => { menu.open = false; } }))));
    $("placeWhere").classList.toggle("dim", !has);
    $("placeClear").hidden = !has;
    $("placeFindLabel").textContent = has ? i18n.t("Change") : i18n.t("Find by name");
    $("placeFind").hidden = !has && !journey;
    const unsure = !!(editingPlace && editingPlace.check) && loc === undefined && !checkedOk;
    $("placeCheck").hidden = !unsure || !mayEdit(placeTrip);
    $("placePinLabel").textContent = has ? i18n.t("On map") : i18n.t("Pin on map");
  }
  // The Open menu opens toward whichever side has room for it.
  $("placeOpenIn").addEventListener("toggle", (e) => {
    const menu = e.currentTarget;
    if (!menu.open) return;
    const r = menu.getBoundingClientRect(), list = menu.querySelector(".open-menu-list");
    const room = i18n.dir === "rtl" ? r.right : innerWidth - r.left;
    menu.classList.toggle("to-end", !!list && room < list.offsetWidth + 16);
  });
  // The Open menu closes when anything else is clicked.
  document.addEventListener("click", (e) => {
    const menu = $("placeOpenIn");
    if (menu.open && !menu.contains(e.target)) menu.open = false;
  });
  $("categorySelect").addEventListener("change", () => { categoryTouched = true; paintTimes(); paintBadge(); paintUntilRow(); });
  // A stay's From and To are its check-in and check-out.
  function paintTimes() {
    const stay = $("categorySelect").value === "stay";
    // A stay's two times get a row each: Check-in, then Check-out.
    $("timesLabel").textContent = stay ? i18n.t("Check-in") : i18n.t("Time");
    $("timeDash").hidden = stay;
    $("checkOutRow").hidden = !stay;
    if (stay) $("checkOutSlot").append($("placeEndTime"));
    else $("placeTimeSlot").append($("placeEndTime"));
    $("timeLabel").textContent = stay ? i18n.t("Check-in") : i18n.t("From", { _: "time" });
    $("endTimeLabel").textContent = stay ? i18n.t("Check-out") : i18n.t("To", { _: "time" });
  }
  // The header's icon: the place's category, or the journey's mode.
  function paintBadge() {
    $("placeBadge").replaceChildren(journey ? icon(V.MODE_ICON[mode]) : catMark($("categorySelect").value, placeTrip && placeTrip.id));
    paintCatPick($("categorySelect"));
  }
  // A journey's header: where it leaves from and where it goes.
  function paintRoute() {
    const f = $("placeForm");
    const from = f.name.value.trim(), to = f.toName.value.trim();
    $("placeRoute").textContent = from && to ? from + " → " + to : from || to || (editingPlace ? i18n.t("Edit journey") : i18n.t("Add a journey"));
  }
  $("placeForm").name.addEventListener("input", () => { if (journey) paintRoute(); });
  $("toName").addEventListener("input", paintRoute);
  // "Until" waits behind "Lasts more than one day", unless the place already
  // lasts several days or is a stay.
  let untilWanted = false;
  function paintUntilRow() {
    const day = placeTrip.start ? $("daySelect").value : $("dayInput").value;
    const until = placeTrip.start ? $("untilSelect").value : $("untilInput").value;
    const show = !!day && !journey && (untilWanted || !!until || $("categorySelect").value === "stay");
    $("untilField").hidden = !show;
    $("untilOpen").hidden = !day || show || journey || !mayEdit(placeTrip);
  }
  $("untilOpen").addEventListener("click", () => {
    untilWanted = true;
    paintUntilRow();
    (placeTrip.start ? $("untilSelect") : $("untilInput")).focus();
  });
  $("placeClear").addEventListener("click", () => { loc = null; $("placeResults").replaceChildren(); $("placeFindNote").textContent = ""; paintWhere(); });
  let searching = 0;
  function findThis() {
    return findPlace($("placeForm").name, $("placeFindNote"), $("placeResults"), (r) => {
      const f = $("placeForm");
      // "Just this name": no location for now.
      if (!r) { f.name.blur(); return; }
      loc = { lat: r.lat, lng: r.lng, address: r.address, placeId: r.placeId, source: r.source };
      // A place found by a shortened name takes the found one's name.
      if (!journey && !editingPlace && r.name) f.name.value = r.name;
      if (r.category && !journey && !categoryTouched && !editingPlace && cats().some(([id]) => id === r.category)) { f.category.value = r.category; paintTimes(); paintBadge(); paintUntilRow(); }
      paintWhere();
    }, !journey);
  }
  $("placeFind").addEventListener("click", findThis);
  $("placeCheckOk").addEventListener("click", () => { checkedOk = true; paintWhere(); });
  // Enter in a place's name searches for it, until it has a location.
  $("placeForm").name.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || journey) return;
    const has = loc === undefined ? editingPlace && editingPlace.lat != null : !!loc;
    if (has || !e.target.value.trim()) return;
    e.preventDefault();
    findThis();
  });
  // Add another: this one is kept, and an empty sheet takes the next.
  $("placeAnother").addEventListener("click", async () => {
    const f = $("placeForm");
    if (!f.name.value.trim()) { f.name.focus(); f.name.setAttribute("aria-invalid", "true"); return; }
    const p = await commitPlace();
    openPlace(null, findTrip(p.trip) || placeTrip, p.day ? { day: p.day } : null);
    $("placeForm").name.focus();
  });
  // Where a journey goes: found by name like the place, under the same
  // Google rule (its id kept, its location 30 days, its address never).
  $("toFind").addEventListener("click", () => findPlace($("placeForm").toName, $("toFindNote"), $("toResults"), (r) => {
    toLoc = { lat: r.lat, lng: r.lng, address: r.address, placeId: r.placeId, source: r.source };
    paintTo();
  }));
  $("toClear").addEventListener("click", () => { toLoc = null; $("toResults").replaceChildren(); $("toFindNote").textContent = ""; paintTo(); });
  function paintTo() {
    const p = toLoc === undefined ? (editingPlace && editingPlace.toLat != null ? { lat: editingPlace.toLat, lng: editingPlace.toLng, address: editingPlace.toAddress, placeId: editingPlace.toPlaceId } : null) : toLoc;
    const has = !!(p && p.lat != null);
    $("toWhere").textContent = has ? p.address || (p.placeId || p.source === "google" ? i18n.t("On Google Maps") + " · " : "") + p.lat.toFixed(5) + ", " + p.lng.toFixed(5) : i18n.t("Not set");
    $("toWhere").classList.toggle("dim", !has);
    $("toClear").hidden = !has;
  }
  async function findPlace(input, note, out, onpick, plain) {
    const q = input.value.trim();
    if (!q) { note.textContent = i18n.t("Type the place's name first."); input.focus(); return; }
    const me = ++searching;
    note.textContent = i18n.t("Searching…");
    out.replaceChildren();
    const near = placesOf(placeTrip.id).filter((p) => p.lat != null);
    const dest = placeTrip.destinations[0];
    const prov = SET.get().providers;
    const opts = { chain: SET.chain("search"), keys: { google: prov.google.key, maptiler: prov.maptiler.key }, near };
    try {
      let got = await V.keyedSearch(q, opts);
      // Nothing for the bare name: try it with the trip's first destination.
      if (!got.results.length && dest && !q.toLowerCase().includes(dest.toLowerCase())) got = await V.keyedSearch(q + ", " + dest, opts);
      if (me !== searching) return;
      const list = got.results;
      const via = SET.PROVIDERS[got.by] ? SET.PROVIDERS[got.by].name : got.by;
      const fell = got.skipped.length ? " " + i18n.t("({why} Used {via}.)", { why: got.skipped.map((x) => x.reason).join(" "), via }) : "";
      note.textContent = (list.length ? i18n.t("From {via}", { via }) : i18n.t("Nothing found on {via}. Try another spelling, or pin it on the map.", { via })) + fell;
      const done = () => { out.replaceChildren(); note.textContent = ""; };
      out.replaceChildren(...list.map((r) => el("li", {}, el("button", { type: "button", onclick: () => { done(); onpick(r, via); } },
        el("strong", { text: r.name }), el("span.dim", { text: r.address })))),
        plain ? el("li.plain", {}, el("button", { type: "button", onclick: () => { done(); onpick(null); } },
          el("strong", { text: i18n.t("Just “{name}”", { name: q }) }), el("span.dim", { text: i18n.t("No location for now") }))) : null);
    } catch (e) {
      if (me !== searching) return;
      window.Keel.errlog.note("search", String(e));
      note.textContent = navigator.onLine === false ? i18n.t("Searching needs a connection.") : e.message || i18n.t("The search didn't work. Try again in a moment.");
    }
  }
  $("placePin").addEventListener("click", async () => {
    const f = $("placeForm");
    if (!f.name.value.trim()) { f.name.focus(); f.name.setAttribute("aria-invalid", "true"); return; }
    const p = await commitPlace();
    view.pick = p.id;
    view.pickFly = true;
    view.pickFrom = "sheet";
    view.sel = null;
    go("#/trip/" + placeTrip.id + "/map");
    V.render();
  });
  function paintImportance() {
    $("importanceSeg").replaceChildren(...M.IMPORTANCE.map(([id, label]) =>
      el("button.imp-" + id, { type: "button", role: "radio", "aria-checked": String(importance === id),
        onclick: () => { importance = id; paintImportance(); } }, impFlag(id), el("span", { text: label }))));
  }
  // Your rating: tap a star to give that many, tap the same one again to take it away.
  function paintRating() {
    $("ratingSeg").replaceChildren(...[1, 2, 3, 4, 5].map((n) =>
      el("button.star" + (n <= rating ? ".on" : ""), { type: "button", role: "radio", "aria-checked": String(rating === n), "aria-label": starsLabel(n), text: "★",
        onclick: () => { rating = rating === n ? 0 : n; paintRating(); } })));
    $("ratingClear").hidden = !rating;
  }
  $("ratingClear").addEventListener("click", () => { rating = 0; paintRating(); });
  // Place or journey: one sheet, the fields of the other hidden (styles.css).
  function paintKind() {
    const f = $("placeForm");
    f.classList.toggle("is-journey", journey);
    // One name field and one start time, moved to where this kind shows them.
    $(journey ? "placeFromSlot" : "placeNameSlot").append(f.name);
    if (journey) $("leaveTimeSlot").append($("placeTime"));
    else $("placeTimeSlot").prepend($("placeTime"));
    $("kindSeg").hidden = !mayEdit(placeTrip);
    // A place's search answers show under its name; a journey's under where it leaves from.
    (journey ? $("placeFoundHome") : $("placeFoundSlot")).append($("placeFindNote"), $("placeResults"));
    const adding = !editingPlace && mayEdit(placeTrip);
    $("placePaste").hidden = !adding;
    $("placeDone").hidden = $("placeAnother").hidden = !adding || journey;
    $("kindSeg").replaceChildren(...[[false, i18n.t("Place")], [true, i18n.t("Journey")]].map(([j, label]) =>
      el("button", { type: "button", role: "radio", "aria-checked": String(journey === j), text: label,
        onclick: () => { journey = j; paintKind(); paintUntilRow(); } })));
    $("modeSeg").replaceChildren(...M.MODES.map(([id, label]) =>
      el("button", { type: "button", role: "radio", "aria-checked": String(mode === id), onclick: () => { mode = id; paintKind(); } },
        icon(V.MODE_ICON[id], ""), label)));
    if (mayEdit(placeTrip)) $("placeSheetTitle").textContent = editingPlace ? (journey ? i18n.t("Edit journey") : i18n.t("Edit place")) : journey ? i18n.t("Add a journey") : i18n.t("Add a place");
    f.name.placeholder = journey ? "Zurich (ZRH)" : "Fushimi Inari";
    paintBadge();
    paintRoute();
  }
  // When a journey arrives: the day it leaves, or one of the next three.
  function paintArrive(keep) {
    const dated = !!placeTrip.start;
    const day = dated ? $("daySelect").value : $("dayInput").value;
    $("arriveSelect").hidden = !dated;
    $("arriveInput").hidden = dated;
    const later = day ? [1, 2, 3].map((n) => M.addDays(day, n)) : [];
    $("arriveSelect").replaceChildren(el("option", { value: "", text: i18n.t("Same day") }),
      ...later.map((d) => el("option", { value: d, text: i18n.t("Day {n} · {date}", { n: M.dayIndex(placeTrip, d), date: dayLabel(d) }) })));
    $("arriveSelect").value = later.includes(keep) ? keep : "";
    $("arriveInput").min = day || "";
    $("arriveInput").value = keep > day ? keep : "";
  }
  function openPlace(place, trip, preset, from) {
    againOn($("placeSheet"), "places", place, trip, (p, t) => openPlace(p, t, p ? null : preset));
    editingPlace = place;
    placeTrip = trip;
    shareLink = null;
    untilWanted = false;
    checkedOk = false;
    const f = $("placeForm");
    f.reset();
    const p = place || { category: cats()[0][0], importance: "want", ...(preset || {}) };
    journey = M.isJourney(p);
    mode = p.mode || "flight";
    $("placeSheetTitle").textContent = place ? i18n.t("Edit place") : i18n.t("Add a place");
    f.name.value = p.name || "";
    // Your categories, and the place's own if it isn't one of them (a shared trip's).
    const list = cats();
    if (!list.some(([id]) => id === p.category)) list.push([p.category, M.catName(list, trip, p.category)]);
    $("categorySelect").replaceChildren(...list.map(([id, label]) => el("option", { value: id, text: label })));
    f.category.value = p.category;
    // A trip with a choice of destinations: this place's, or the nearest.
    const dests = trip.destinations;
    $("destField").hidden = !(dests.length >= 2 || M.hasDestDates(trip));
    const near = M.destOf(trip, { ...p, dest: null });
    $("destSelect").replaceChildren(el("option", { value: "", text: near ? i18n.t("{name} (nearest)", { name: near }) : i18n.t("None nearby") }),
      ...dests.map((d) => el("option", { value: d, text: d })));
    $("destSelect").value = p.dest && dests.includes(p.dest) ? p.dest : "";
    importance = p.importance;
    paintImportance();
    rating = p.rating || 0;
    paintRating();
    // A dated trip offers its days; one without dates takes any date.
    const days = M.tripDays(trip, placesOf(trip.id));
    const dated = !!trip.start;
    $("daySelect").hidden = !dated;
    $("dayInput").hidden = dated;
    $("daySelect").replaceChildren(el("option", { value: "", text: i18n.t("No date") }),
      ...days.map((d) => el("option", { value: d, text: trip.start ? i18n.t("Day {n} · {date}", { n: M.dayIndex(trip, d), date: dayLabel(d) }) : dayLabel(d) })));
    $("daySelect").value = p.day || "";
    $("dayInput").value = p.day || "";
    paintUntil(days, p.endDay || "");
    f.time.value = p.time || "";
    f.endTime.value = p.endTime || "";
    paintTimes();
    f.note.value = p.note || "";
    // The next leg starts where the last one arrived, location and all.
    loc = !place && p.lat != null ? { lat: p.lat, lng: p.lng, address: p.address, placeId: p.placeId, geoAt: p.geoAt } : undefined;
    categoryTouched = false;
    searching++;
    $("placeResults").replaceChildren();
    $("placeFindNote").textContent = "";
    paintWhere();
    f.toName.value = p.toName || "";
    toLoc = undefined;
    $("toResults").replaceChildren();
    $("toFindNote").textContent = "";
    paintTo();
    paintArrive(p.arriveDay || "");
    f.arriveTime.value = p.arriveTime || "";
    f.number.value = p.number || "";
    paintKind();
    $("placeDelete").hidden = !place;
    // Adding is a sheet from below over the trip; editing a place is a page.
    $("placeSheet").classList.toggle("page", !!place);
    V.paintPlaceFiles();
    lockForm(f, !mayEdit(trip));
    if (!mayEdit(trip)) $("placeSheetTitle").textContent = p.name;
    // One tap: the toast's Undo brings it back.
    if (place) $("placeDelete").onclick = () => {
      closeSheet($("placeSheet"));
      undoable(i18n.t("Deleted {name}.", { name: place.name }), () => { V.doc.places = V.doc.places.filter((x) => x !== place); });
    };
    openSheet($("placeSheet"), from);
  }
  // "Until": for a place that lasts several days, the last of them. Offered
  // once there's a day; the days after it, or any later date.
  function paintUntil(days, keep) {
    const dated = !!placeTrip.start;
    const day = dated ? $("daySelect").value : $("dayInput").value;
    $("untilSelect").hidden = !dated;
    $("untilInput").hidden = dated;
    $("untilSelect").replaceChildren(el("option", { value: "", text: i18n.t("Just that day") }),
      ...(days || M.tripDays(placeTrip, placesOf(placeTrip.id))).filter((d) => d > day).map((d) => el("option", { value: d,
        text: i18n.t("Day {n} · {date}", { n: M.dayIndex(placeTrip, d), date: dayLabel(d) }) })));
    $("untilSelect").value = keep > day ? keep : "";
    $("untilInput").min = day ? M.addDays(day, 1) : "";
    $("untilInput").value = keep > day ? keep : "";
    paintUntilRow();
  }
  async function commitPlace() {
    const f = $("placeForm");
    f.name.removeAttribute("aria-invalid");
    const stamp = new Date().toISOString();
    const day = placeTrip.start ? $("daySelect").value : $("dayInput").value;
    const until = placeTrip.start ? $("untilSelect").value : $("untilInput").value;
    const p = editingPlace || { id: M.newId(), trip: placeTrip.id, createdAt: stamp };
    const raw = editingPlace && JSON.stringify(p);
    const same = (a, b) => JSON.stringify(M.sanitizePlace({ ...a, updatedAt: 0 })) === JSON.stringify(M.sanitizePlace({ ...b, updatedAt: 0 }));
    if (day && until > day) p.endDay = until; else delete p.endDay;
    if (day !== p.day) delete p.order;
    if (rating) p.rating = rating; else delete p.rating;
    Object.assign(p, { name: f.name.value, category: f.category.value, importance, day, time: f.time.value, endTime: f.endTime.value, note: f.note.value, updatedAt: stamp });
    if (journey) {
      const arrive = placeTrip.start ? $("arriveSelect").value : $("arriveInput").value;
      // A new journey (or a place made one) goes under Getting around, unless a category was picked.
      if (!(editingPlace && M.isJourney(JSON.parse(raw))) && !categoryTouched) p.category = "transport";
      delete p.endDay; delete p.endTime;
      Object.assign(p, { kind: "journey", mode, toName: f.toName.value.trim(), arriveTime: f.arriveTime.value, number: f.number.value.trim() });
      if (day && arrive > day) p.arriveDay = arrive; else delete p.arriveDay;
      for (const k of ["toName", "arriveTime", "number"]) if (!p[k]) delete p[k];
      if (toLoc === null) { for (const k of ["toLat", "toLng", "toAddress", "toPlaceId", "toGeoAt"]) delete p[k]; }
      else if (toLoc) {
        for (const k of ["toAddress", "toPlaceId", "toGeoAt"]) delete p[k];
        Object.assign(p, { toLat: toLoc.lat, toLng: toLoc.lng });
        if (toLoc.source === "google") Object.assign(p, { toPlaceId: toLoc.placeId, toGeoAt: new Date().toISOString().slice(0, 10) });
        else if (toLoc.address) p.toAddress = toLoc.address;
      }
    } else {
      for (const k of ["kind", "mode", "toName", "toLat", "toLng", "toAddress", "toPlaceId", "toGeoAt", "arriveDay", "arriveTime", "number"]) delete p[k];
    }
    // A location set here, or Looks right, settles To check.
    if (loc !== undefined || checkedOk) delete p.check;
    if (loc === null) { for (const k of ["lat", "lng", "address", "placeId", "geoAt"]) delete p[k]; }
    else if (loc) {
      for (const k of ["address", "placeId", "geoAt"]) delete p[k];
      Object.assign(p, { lat: loc.lat, lng: loc.lng });
      // Google's terms: its place id kept for good, its location for 30 days
      // (geoAt says when), its address not at all.
      if (loc.source === "google") Object.assign(p, { placeId: loc.placeId, geoAt: new Date().toISOString().slice(0, 10) });
      // Carried from the leg before: Google's id with the day it was fetched.
      else if (loc.placeId && loc.geoAt) Object.assign(p, { placeId: loc.placeId, geoAt: loc.geoAt });
      else if (loc.address) p.address = loc.address;
    }
    if (!$("destField").hidden) M.setDest(placeTrip, p, $("destSelect").value || null);
    const closing = closeSheet($("placeSheet"));
    // Forward after Back opens the place just added, not a new empty one.
    if (!editingPlace) againOn($("placeSheet"), "places", p, placeTrip, (x, t) => openPlace(x, t));
    // What came with a share: its link goes on the new place's Attachments.
    const link = !editingPlace && shareLink;
    shareLink = null;
    if (!editingPlace) undoable(i18n.t("Added {name}.", { name: p.name }), () => {
      V.doc.places.push(p);
      if (link) V.doc.files = (V.doc.files || []).concat(M.sanitizeFile({ id: M.newId(), trip: placeTrip.id, kind: "link", url: link.url,
        name: link.maps ? "Google Maps" : M.linkHost(link.url), place: p.id, createdAt: stamp, updatedAt: stamp }));
    });
    else if (!same(p, JSON.parse(raw))) save();
    // Opened and left without a change: nothing to sync.
    else { for (const k of Object.keys(p)) delete p[k]; Object.assign(p, JSON.parse(raw)); }
    await closing;
    return p;
  }
  // There's no Save: leaving the sheet keeps what's in it. A new place
  // without a name is let go; an edited one keeps its old name.
  $("placeSheet").onLeave = () => {
    const f = $("placeForm");
    if (!mayEdit(placeTrip) || (!editingPlace && !f.name.value.trim())) return closeSheet($("placeSheet"));
    if (!f.name.value.trim()) f.name.value = editingPlace.name;
    return commitPlace();
  };
  for (const id of ["daySelect", "dayInput"]) $(id).addEventListener("change", () => {
    paintUntil(null, placeTrip.start ? $("untilSelect").value : $("untilInput").value);
    paintArrive(placeTrip.start ? $("arriveSelect").value : $("arriveInput").value);
  });
  // Add the next leg: this one is kept, and a new one starts where it arrives.
  $("nextLeg").addEventListener("click", async () => {
    const f = $("placeForm");
    if (!f.name.value.trim()) { f.name.focus(); f.name.setAttribute("aria-invalid", "true"); return; }
    const p = await commitPlace();
    const trip = placeTrip;
    openPlace(null, trip, { kind: "journey", mode: p.mode, category: p.category, name: p.toName || "", day: p.arriveDay || p.day || "",
      ...(p.toLat != null ? { lat: p.toLat, lng: p.toLng, address: p.toAddress, placeId: p.toPlaceId, geoAt: p.toGeoAt } : {}) });
  });
  $("placeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    if (!f.name.value.trim()) { f.name.focus(); f.name.setAttribute("aria-invalid", "true"); return; }
    await commitPlace();
  });

  V.give({
    paintCatPick, setShareLink, get editingPlace() { return editingPlace; },
    get placeTrip() { return placeTrip; }, findThis, openPlace,
  });
})();
