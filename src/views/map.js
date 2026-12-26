// The map's screen side: what it shows, the filters it shares with the Plan,
// its panel, buttons and styles, and refreshing Google's locations. The map
// itself is src/map.js.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const TM = window.Tripboard.map;
  const SET = window.Tripboard.settings;
  const PL = window.Tripboard.places;
  const { $, el, toast, go, openSheet, closeSheet } = UI;
  const { catMark, today, dayLabel, daysLabel, timeLabel, view, remember, findTrip, placesOf, mayEdit, sees, cats,
    save, impFlag } = V;

  // ---------- The map ----------
  let mapFailed = null;
  // The map's places: the day picked on the map, and the importance and
  // category filters (the Plan's too; all when none picked).
  function shownPlaces(trip) {
    let all = placesOf(trip.id);
    if (view.mapDay) all = all.filter((p) => M.onDay(p, view.mapDay) || (M.isJourney(p) && M.landsOn(p) === view.mapDay));
    return M.filterPlaces(all, { only: view.only, categories: view.mapCats, stars: view.stars, check: view.check });
  }
  // The trip's categories, in the app's order, each with how many places.
  function tripCats(trip) {
    const n = new Map();
    for (const p of placesOf(trip.id)) n.set(p.category, (n.get(p.category) || 0) + 1);
    return cats().filter(([id]) => n.has(id)).map(([id, name]) => ({ id, name, n: n.get(id) }));
  }
  // The filters the Plan and the map share, each a chip that opens the
  // same drop-down with its choices: categories (this trip's), importance
  // and rating (one choice: that many stars and up, or not rated yet).
  function mapFacets(trip) {
    const n = (key) => placesOf(trip.id).reduce((m, p) => m.set(p[key], (m.get(p[key]) || 0) + 1), new Map());
    const imp = n("importance");
    return {
      cat: { title: i18n.t("Categories"), ico: "tag", key: "mapCats", many: (k) => i18n.tn(k, "1 category", "{n} categories"),
        items: tripCats(trip).map((c) => ({ ...c, mark: () => catMark(c.id, trip.id) })) },
      imp: { title: i18n.t("Importance"), ico: "flag", key: "only", many: (k) => i18n.tn(k, "1 level", "{n} levels"),
        items: M.IMPORTANCE.map(([id, name]) => ({ id, name, n: imp.get(id) || 0, mark: () => impFlag(id) })) },
      stars: { title: i18n.t("Rating"), ico: "star", key: "stars", one: true,
        items: STAR_CHOICES().map(([id, name, short]) => ({ id, name, short, n: placesOf(trip.id).filter((p) => !M.isJourney(p) && (!id || M.filterPlaces([p], { stars: id }).length)).length })) },
    };
  }
  // The rating filter's choices: [id, its name in the list, the chip's words when on].
  const STAR_CHOICES = () => [["", i18n.t("Any rating"), ""], ["5", i18n.t("5 stars"), i18n.t("5 stars")], ["4", i18n.t("4 stars and up"), i18n.t("4★ and up")],
    ["3", i18n.t("3 stars and up"), i18n.t("3★ and up")], ["none", i18n.t("Not rated yet"), i18n.t("Not rated")]];
  function paintFilters(trip) {
    const bar = $("mapFilters");
    bar.hidden = !placesOf(trip.id).length;
    bar.replaceChildren(...filterChips(trip));
  }
  function filterChips(trip) {
    const facets = mapFacets(trip);
    view.mapCats = view.mapCats.filter((id) => facets.cat.items.some((c) => c.id === id));
    const chip = (which) => {
      const f = facets[which];
      const on = f.one ? f.items.find((c) => c.id && c.id === view[f.key]) : null;
      const picked = f.one ? (on ? [on] : []) : f.items.filter((c) => view[f.key].includes(c.id));
      return el("button.chip.pick.filter-pick", { type: "button", "aria-pressed": String(picked.length > 0), "aria-haspopup": "menu", "data-which": which,
        "aria-expanded": String(filterMenu.open === which), onclick: (e) => filterMenu(trip, which, e.currentTarget) },
        on ? null : picked.length === 1 ? picked[0].mark() : f.ico ? icon(f.ico, "lead") : null, on ? on.short : !picked.length ? f.title : picked.length === 1 ? picked[0].name : f.many(picked.length), icon("chevron"));
    };
    // Rating only once a place has one (or the filter is on).
    const rated = view.stars || placesOf(trip.id).some((p) => p.rating);
    // To check only while a place is (a list's lookup wasn't sure of it).
    const unsure = placesOf(trip.id).filter((p) => p.check).length;
    if (!unsure && view.check) { view.check = false; remember(); }
    const check = unsure ? el("button.chip.pick.check-pick", { type: "button", "aria-pressed": String(!!view.check),
      onclick: () => { view.check = !view.check; remember(); V.render(); } }, icon("info"), i18n.t("To check · {n}", { n: unsure })) : null;
    return [check, facets.cat.items.length > 1 ? chip("cat") : null, chip("imp"), rated ? chip("stars") : null].filter(Boolean);
  }
  // A filter's drop-down, under its chip: All, then a box for each choice.
  // It stays open while boxes are ticked; the last ticked box can't be
  // unticked, since none would show nothing.
  let filterBox = null;
  function closeFilterMenu(refocus) {
    if (!filterBox) return;
    const which = filterMenu.open;
    filterBox.remove(); filterBox = null; filterMenu.open = null;
    const chip = document.querySelector('.filter-pick[aria-expanded="true"]');
    if (chip) chip.setAttribute("aria-expanded", "false");
    if (refocus) { const again = [...document.querySelectorAll(".filter-pick")].find((b) => !b.hidden && b.offsetParent && b.dataset.which === which); if (again) again.focus(); }
  }
  function filterMenu(trip, which, from) {
    const same = filterMenu.open === which;
    closeFilterMenu();
    if (same) return;
    filterMenu.open = which;
    from.setAttribute("aria-expanded", "true");
    const box = el("div.quick-menu.filter-menu", { role: "menu", "aria-label": mapFacets(trip)[which].title });
    const paint = () => {
      const f = mapFacets(trip)[which];
      if (f.one) {
        const row = (c) => el("button", { type: "button", role: "menuitemradio", "aria-checked": String(view[f.key] === c.id),
          onclick: () => { view[f.key] = c.id; remember(); paint(); V.render(); } },
          el("span.box.radio", {}, view[f.key] === c.id ? icon("check") : null), c.id ? icon("star", +c.id ? "rate-star" : "rate-star none") : el("span.box-gap"), el("span.grow", { text: c.name }), c.id ? el("span.dim", { text: String(c.n) }) : null);
        box.replaceChildren(row(f.items[0]), el("hr"), ...f.items.slice(1, -1).map(row), el("hr"), row(f.items[f.items.length - 1]));
        return;
      }
      const ids = f.items.map((x) => x.id);
      const on = (id) => !view[f.key].length || view[f.key].includes(id);
      const set = (next) => { view[f.key] = next.length === ids.length ? [] : next; remember(); paint(); V.render(); };
      const row = (checked, mark, label, n, onclick) => el("button", { type: "button", role: "menuitemcheckbox", "aria-checked": String(checked), onclick },
        el("span.box", {}, checked === "mixed" ? icon("minus") : checked ? icon("check") : null), mark, el("span.grow", { text: label }), n == null ? null : el("span.dim", { text: String(n) }));
      const all = !view[f.key].length ? true : "mixed";
      box.replaceChildren(row(all, null, i18n.t("All"), null, () => { if (all !== true) set(ids); }),
        el("hr"),
        ...f.items.map((c) => row(on(c.id), c.mark(), c.name, c.n, () => {
          const next = on(c.id) ? ids.filter((x) => x !== c.id && on(x)) : ids.filter((x) => x === c.id || on(x));
          if (next.length) set(next);
        })));
    };
    paint();
    document.body.append(box);
    filterBox = box;
    const c = from.getBoundingClientRect();
    window.Keel.place.menu(box, c);
    box.dataset.y = String(V.scrollTop());
    window.Tripboard.motion.dropIn(box, c);
    box.querySelector("button").focus({ preventScroll: true });
  }
  document.addEventListener("pointerdown", (e) => { if (filterBox && !filterBox.contains(e.target) && !e.target.closest(".filter-pick")) closeFilterMenu(); }, true);
  document.addEventListener("keydown", (e) => {
    if (!filterBox) return;
    if (e.key === "Escape") { e.preventDefault(); closeFilterMenu(true); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...filterBox.querySelectorAll("button")];
    const i = items.indexOf(document.activeElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
  });
  window.addEventListener("hashchange", () => closeFilterMenu());
  window.addEventListener("resize", () => closeFilterMenu());
  // A render can nudge the page a pixel or two; only a real scroll closes it.
  document.addEventListener("scroll", () => { if (filterBox && Math.abs(V.scrollTop() - Number(filterBox.dataset.y)) > 24) closeFilterMenu(); }, true);
  function paintDays(trip) {
    const days = M.tripDays(trip, placesOf(trip.id));
    if (view.mapDay && !days.includes(view.mapDay)) view.mapDay = null;
    const bar = $("mapDays");
    bar.hidden = !days.length;
    const pick = (day) => { view.mapDay = day; view.sel = null; view.fitDay = true; V.render(); };
    bar.replaceChildren(
      el("button.chip", { type: "button", "aria-pressed": String(!view.mapDay), text: i18n.t("All"), onclick: () => pick(null) }),
      ...days.map((d) => el("button.chip", { type: "button", "aria-pressed": String(view.mapDay === d),
        text: trip.start ? i18n.t("Day {dayIndex}", { dayIndex: M.dayIndex(trip, d) }) : dayLabel(d), title: dayLabel(d), onclick: () => pick(d) })));
    const on = bar.querySelector('[aria-pressed="true"]');
    if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  async function showMap(trip) {
    const panel = $("mapPanel");
    if (mapFailed) { mapMessage(mapFailed); return; }
    const first = !TM.ready;
    let got;
    try { got = await TM.open($("map"), { chain: SET.chain("map"), providers: SET.get().providers }); V.noteKeys(got); }
    catch (e) {
      V.noteKeys(e);
      window.Keel.errlog.note("map", String(e));
      mapFailed = navigator.onLine === false ? i18n.t("The map needs a connection the first time it opens.")
        : i18n.t("The map couldn't load. {why}", { why: e.skipped && e.skipped.length ? e.message : i18n.t("Check the connection and try again.") });
      mapMessage(mapFailed);
      return;
    }
    $("mapTools").hidden = false;
    const note = $("mapNote");
    note.hidden = !(got && got.skipped.length);
    if (got && got.skipped.length) note.textContent = i18n.t("Showing {name}: {join}", { name: SET.PROVIDERS[got.by].name, join: got.skipped.map((x) => x.reason).join(" ") });
    if (!V.mapOn() || view.trip !== trip.id) return;
    paintDays(trip);
    paintFilters(trip);
    const list = shownPlaces(trip);
    const route = view.mapDay ? M.dayRoute(list, view.mapDay) : [];
    // A journey is a line on the map, not a pin.
    // Moving a place: its pin is shown even if filtered out, picked, and draggable.
    const moving = view.pick && placesOf(trip.id).find((p) => p.id === view.pick);
    const pins = list.filter((p) => !M.isJourney(p));
    if (moving && !pins.includes(moving)) pins.push(moving);
    // Show on map: its pin even if filtered out, picked and centred.
    const shown = !moving && view.flyTo && placesOf(trip.id).find((p) => p.id === view.flyTo && p.lat != null);
    if (shown && !pins.includes(shown)) pins.push(shown);
    TM.places(pins, moving ? moving.id : view.sel, new Map(route.map((p, i) => [p.id, i + 1])));
    TM.drag(moving && moving.lat != null ? moving.id : null, (at) => {
      const p = V.doc.places.find((x) => x.id === view.pick);
      if (p) repin(p, at);
    });
    TM.route(route);
    TM.journeys(list.filter(M.isJourney));
    const ends = (l) => l.flatMap((p) => (M.isJourney(p) ? [p, M.endOf(p)].filter(Boolean) : [p]));
    // A place being moved is centred instead of framing them all.
    if (moving && moving.lat != null) {
      if (first || view.pickFly || $("map").dataset.trip !== trip.id) TM.flyTo(moving);
      $("map").dataset.trip = trip.id;
      view.pickFly = false;
    } else if (shown) {
      TM.flyTo(shown);
      $("map").dataset.trip = trip.id;
      view.flyTo = null; view.fitDay = false;
    } else if (first || view.fitDay || $("map").dataset.trip !== trip.id) { TM.fit(ends(list.length ? list : placesOf(trip.id))); $("map").dataset.trip = trip.id; view.fitDay = false; }
    paintPanel(trip);
    panel.hidden = !panel.childNodes.length;
  }
  function mapMessage(text) {
    $("mapTools").hidden = true;
    $("mapPanel").replaceChildren(el("p", { text }), el("button.btn", { type: "button", text: i18n.t("Try again"), onclick: () => { mapFailed = null; V.render(); } }));
    $("mapPanel").hidden = false;
  }
  TM.onPin = (id) => {
    if (view.pick) return;
    view.sel = view.sel === id ? null : id;
    V.render();
  };
  TM.onFocus = (id) => {
    if (view.pick) return;
    const p = V.doc.places.find((x) => x.id === id);
    view.sel = id;
    V.render();
    if (p) TM.focus(p);
  };
  TM.onTap = ({ lat, lng }) => {
    if (view.pick) {
      const p = V.doc.places.find((x) => x.id === view.pick);
      if (p) repin(p, { lat, lng });
      else { view.pick = null; V.render(); }
      return;
    }
    if (view.sel) { view.sel = null; V.render(); }
  };
  // A place moved on the map, by a tap or by dragging its pin. It stays
  // movable until Done, which opens the place again.
  function repin(p, { lat, lng }) {
    for (const k of ["address", "placeId", "geoAt", "check"]) delete p[k];
    Object.assign(p, { lat, lng, updatedAt: new Date().toISOString() });
    save();
  }
  function paintPanel(trip) {
    const panel = $("mapPanel");
    panel.classList.remove("nowhere");
    const all = placesOf(trip.id);
    if (view.pick) {
      const p = all.find((x) => x.id === view.pick);
      const placed = p && p.lat != null;
      panel.replaceChildren(el("p.pick", { text: !p ? i18n.t("Tap the map where it is.") : placed ? i18n.t("Drag {name}'s pin, or tap the map where it is.", { name: p.name }) : i18n.t("Tap the map where {name} is.", { name: p.name }) }),
        el("button.btn" + (placed ? ".primary" : ""), { type: "button", text: placed ? i18n.t("Done") : i18n.t("Cancel"), onclick: (e) => {
          view.pick = null;
          V.render();
          const back = view.pickFrom === "sheet";
          view.pickFrom = null;
          if (placed) { view.sel = p.id; if (back) V.openPlace(p, trip, null, e.currentTarget); }
        } }));
      return;
    }
    const sel = view.sel && all.find((x) => x.id === view.sel);
    if (sel) {
      const meta = [M.IMPORTANCE_LABEL.get(sel.importance), M.catName(cats(), findTrip(view.trip), sel.category)];
      if (sel.day) meta.push(daysLabel(sel));
      if (timeLabel(sel, view.mapDay)) meta.push(timeLabel(sel, view.mapDay));
      if (sel.rating) meta.push("★ " + sel.rating);
      panel.replaceChildren(el("div.sel", {},
        el("strong", { text: sel.name }), el("span.dim", { text: meta.join(" · ") }),
        sel.address ? el("span.dim.addr", { text: sel.address }) : null),
        ...(sees(trip, "files") && V.filesOn(sel.id).length ? [el("ul.attached", {}, V.fileButtons(V.filesOn(sel.id)))] : []),
        el("div.loc-actions", {},
          el("button.btn", { type: "button", text: mayEdit(trip) ? i18n.t("Edit") : i18n.t("Details"), onclick: (e) => V.openPlace(sel, trip, null, e.currentTarget) }),
          mayEdit(trip) ? el("button.btn.quiet", { type: "button", text: i18n.t("Move pin"), onclick: () => { view.pick = sel.id; view.sel = null; V.render(); } }) : null),
        openIn(sel));
      return;
    }
    const nowhere = shownPlaces(trip).filter((p) => p.lat == null);
    if (!nowhere.length || !mayEdit(trip)) { panel.replaceChildren(); return; }
    // Folded to one line by default, so the map stays in view.
    const open = view.unplacedOpen;
    panel.classList.add("nowhere");
    panel.replaceChildren(...[
      el("button.unplaced-head", { type: "button", "aria-expanded": String(open),
        onclick: () => { view.unplacedOpen = !open; remember(); V.render(); } },
        icon("pin"), el("span", { text: i18n.tn(nowhere.length, "1 place has no location yet", "{n} places have no location yet") }), icon("chevron", "fold")),
      open ? el("p.dim", { text: i18n.t("Pick one, then tap the map.") }) : null,
      open ? el("ul.unplaced", {}, nowhere.map((p) => el("li", {}, el("button.chip.imp-" + p.importance, { type: "button", "aria-pressed": "true", text: p.name,
        onclick: () => { view.pick = p.id; V.render(); } })))) : null].filter(Boolean));
  }

  // The map's style: the free maps (OpenFreeMap's), then the ones that need
  // a key. Picking one changes Settings › Services › Map: its provider
  // becomes the map, with OpenFreeMap behind it if it fails. One that needs
  // a key and has none opens that provider's setup.
  const MAP_STYLES = [
    { id: "auto", name: () => i18n.t("Auto"), sub: () => i18n.t("Follows the app"), at: [["openfreemap", "style", "light"]] },
    { id: "light", name: () => i18n.t("Light"), at: [["openfreemap", "style", "positron"]] },
    { id: "dark", name: () => i18n.t("Dark"), at: [["openfreemap", "style", "dark"]] },
    { id: "liberty", name: () => "Liberty", sub: () => i18n.t("Colourful"), at: [["openfreemap", "style", "liberty"]] },
    { id: "bright", name: () => "Bright", at: [["openfreemap", "style", "bright"]] },
    { id: "streets", name: () => i18n.t("Streets"), sub: () => "MapTiler", at: [["maptiler", "style", "streets"]], only: true },
    { id: "streets", name: () => i18n.t("Map"), sub: () => "Google", at: [["google", "mapType", "roadmap"]], only: true },
    { id: "satellite", name: () => i18n.t("Satellite"), sub: (by) => by ? SET.PROVIDERS[by].name : "MapTiler, Google", at: [["maptiler", "style", "satellite"], ["google", "mapType", "satellite"]] },
    { id: "outdoor", name: () => i18n.t("Outdoor"), sub: () => "MapTiler", at: [["maptiler", "style", "outdoor"]] },
    { id: "terrain", name: () => i18n.t("Terrain"), sub: () => "Google", at: [["google", "mapType", "terrain"]] },
  ];
  function paintMapStyles() {
    const cur = SET.get(), main = cur.map.main;
    const isOn = ([id, k, v]) => main === id && (cur.providers[id] || {})[k] === v;
    const tile = (st) => {
      const at = st.at.find(isOn) || st.at.find(([id]) => SET.ready(id));
      const on = !!st.at.find(isOn);
      const locked = !at;
      return el("button.mstyle" + (locked ? ".locked" : ""), { type: "button", "aria-pressed": String(on),
        onclick: () => {
          if (locked) { closeSheet($("mapStyleSheet")); go("#/settings/p/" + st.at[0][0]); return; }
          const [id, k, v] = at;
          SET.setProvider(id, { [k]: v });
          if (main !== id) SET.setService("map", { main: id, fallback: id === "openfreemap" ? (cur.map.fallback === "openfreemap" ? "" : cur.map.fallback) : "openfreemap" });
          closeSheet($("mapStyleSheet"));
          V.render();
        } },
        el("span.mthumb." + st.id, {}, locked ? icon("key") : null),
        st.name(), st.sub ? el("small", { text: st.sub(at && at[0] !== "openfreemap" && st.at.length > 1 ? at[0] : null) }) : null);
    };
    const free = MAP_STYLES.filter((st) => st.at[0][0] === "openfreemap");
    const keyed = MAP_STYLES.filter((st) => st.at[0][0] !== "openfreemap" && (!st.only || SET.ready(st.at[0][0])));
    const anyKey = SET.ready("maptiler") || SET.ready("google");
    $("mapStyles").replaceChildren(
      el("p.mstyle-group", { text: i18n.t("Free") }), el("div.mstyle-grid", {}, free.map(tile)),
      el("p.mstyle-group", { text: anyKey ? i18n.t("With your key") : i18n.t("With your own key") }), el("div.mstyle-grid", {}, keyed.map(tile)),
      anyKey ? null : el("p.mstyle-hint", {}, i18n.t("A free MapTiler key gives satellite and outdoor maps:") + " ",
        el("a", { href: "#/settings/p/maptiler", text: i18n.t("set it up"), onclick: (e) => { e.preventDefault(); closeSheet($("mapStyleSheet")); go("#/settings/p/maptiler"); } })));
  }
  function mapButtons() {
    $("mapZoomIn").append(icon("plus"));
    $("mapZoomOut").append(icon("minus"));
    $("mapStyleBtn").append(icon("layers"));
    $("mapFit").append(icon("fit"));
    $("mapLocate").append(icon("locate"));
    $("mapCreditIc").append(icon("info"));
    $("mapZoomIn").addEventListener("click", () => TM.zoom(1));
    $("mapZoomOut").addEventListener("click", () => TM.zoom(-1));
    $("mapStyleBtn").addEventListener("click", (e) => { paintMapStyles(); openSheet($("mapStyleSheet"), e.currentTarget); });
    $("mapStyleSheet").again = () => { if (!V.mapOn()) return false; $("mapStyleBtn").click(); };
    $("mapFit").addEventListener("click", () => {
      const trip = findTrip(view.trip);
      if (!trip) return;
      const list = shownPlaces(trip);
      TM.fit(list.some((p) => p.lat != null) ? list : placesOf(trip.id), true);
    });
    $("mapLocate").addEventListener("click", () => TM.locate());
    TM.onLocateFail = () => toast(i18n.t("Couldn't find where you are. Check that location is allowed for Tripboard."));
    $("mapCredit").addEventListener("click", () => TM.toggleCredits());
    // The buttons rise above a place's card: its height, kept current.
    const panel = $("mapPanel");
    if (window.ResizeObserver) new ResizeObserver(() => $("mapView").style.setProperty("--panel-h", (panel.hidden ? 0 : panel.offsetHeight + 8) + "px")).observe(panel);
  }

  // Links that open a place in another maps app: Google Maps by its id or
  // location, Apple Maps, and Waze (which needs a location).
  function openLinks(p) {
    const at = p.lat != null ? p.lat.toFixed(6) + "," + p.lng.toFixed(6) : "";
    const name = encodeURIComponent(p.name || "");
    const g = "https://www.google.com/maps/search/?api=1&query=" + (at && !p.placeId ? at : name) + (p.placeId ? "&query_place_id=" + encodeURIComponent(p.placeId) : "");
    const a = "https://maps.apple.com/?q=" + name + (at ? "&ll=" + at : "");
    // What's offered follows the device (keel's platform.js): Apple Maps on
    // Apple's, Waze on phones, and on Android the phone's own list of the
    // map apps it has (a geo: link).
    const dev = window.Keel.platform.device, phone = window.Keel.platform.phone;
    const links = [["Google Maps", g]];
    if (dev === "ios" || dev === "mac") links.push(["Apple Maps", a]);
    if (at && phone) links.push(["Waze", "https://waze.com/ul?ll=" + at + "&navigate=yes"]);
    // Street View is Google Maps' own; it opens there, at the place.
    if (at) links.push([i18n.t("Street View"), "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" + at]);
    if (at && dev === "android") links.push([i18n.t("Other apps…"), "geo:" + at + "?q=" + at + (p.name ? "(" + name + ")" : "")]);
    return links;
  }
  function openIn(p) {
    const links = openLinks(p);
    return el("p.open-in", {}, el("span.dim", { text: i18n.t("Open in ") }),
      links.map(([label, href], i) => [i ? el("span.dim", { text: " · " }) : null, el("a", { href, target: href.startsWith("geo:") ? null : "_blank", rel: "noopener noreferrer", text: label })]));
  }

  // ---------- Google's 30-day locations ----------
  // A location from Google is kept 30 days (its terms). Past that it's
  // fetched again by its place id, or dropped when Google can't answer;
  // a dropped one comes back the next time Google can. Offline, nothing
  // changes until there's a connection.
  let refreshing = false;
  async function refreshGoogle() {
    if (refreshing || navigator.onLine === false) return;
    // A journey's arrival from Google is kept the same way, by its to* fields.
    const due = M.staleGoogle(V.doc.places, today()).map((p) => [p, ""]).concat(M.staleGoogleTo(V.doc.places, today()).map((p) => [p, "to"])).slice(0, 50);
    if (!due.length) return;
    refreshing = true;
    const key = SET.ready("google") ? SET.get().providers.google.key : "";
    let changed = 0;
    const k = (pre, name) => (pre ? pre + name[0].toUpperCase() + name.slice(1) : name);
    for (const [p, pre] of due) {
      try {
        if (!key) throw new Error("no key");
        const at = await PL.googleLocation(p[k(pre, "placeId")], { key });
        Object.assign(p, { [k(pre, "lat")]: at.lat, [k(pre, "lng")]: at.lng, [k(pre, "geoAt")]: today() });
        changed++;
      } catch (e) {
        if (p[k(pre, "lat")] != null) { for (const n of ["lat", "lng", "geoAt"]) delete p[k(pre, n)]; changed++; }
      }
    }
    refreshing = false;
    if (changed) save();
  }
  SET.onChange(() => setTimeout(refreshGoogle, 500));
  window.addEventListener("online", () => refreshGoogle());
  SET.onChange(() => { mapFailed = null; });

  V.give({ filterChips, showMap, mapButtons, openLinks, openIn, refreshGoogle });
})();
