// Tripboard's screens: Home (new trip, my trips) and a trip's board, the
// trip and place sheets, and the routing between them all. app.js starts it
// with the loaded data. It loads after src/views/, whose files hold the rest.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const W = window.Tripboard.weather;
  const OFF = window.Tripboard.offline;
  const SHARE = window.Tripboard.share;
  const TM = window.Tripboard.map;
  const SET = window.Tripboard.settings;
  const DRIVE = window.Tripboard.drive;
  const { $, el, radioKeys, toast, TAB_PAGE, TAB_BUBBLE, PAGE_OUT, onSpring, lessMotion, segBubble, swell, go, stamp,
    openSheet, closeSheet, confirmDelete, pressBounce, onHold, qHeld, openQuick, quickMenus } = UI;
  const { catMark, today, asDate, fmt, dayLabel, rangeLabel, whenLabel, daysLabel, hm, timeLabel, destRange, view,
    remember, findTrip, placesOf, mayEdit, sees, version, cats, begin, save, undoable, coverBox, adopt, unshared,
    coverChanged, underWay, starsLabel } = V;

  // ---------- Home ----------
  function renderHome(main) {
    $("title").textContent = "Tripboard"; // en-only: the app's name
    const trips = M.sortTrips(V.doc.trips, today());
    if (!trips.length) {
      main.append(el("div.empty", {}, el("p", { text: i18n.t("No trips yet.") }), el("p.dim", { text: i18n.t("Make one with + at the top, then add the places you want to see.") })));
    } else {
      main.append(el("h2.section", { text: i18n.t("My trips") }));
      main.append(el("ul.trips", {}, trips.map((t) => {
        const n = placesOf(t.id).length;
        const when = whenLabel(t);
        return el("li", {}, el("a.trip-card", { href: "#/trip/" + t.id + (M.tripStatus(t, today()) === "now" ? "/today" : ""), "data-trip": t.id },
          coverBox(t, "trip-cover"),
          el("div.trip-text", {},
            el("strong", { text: t.name }),
            el("span.dim", { text: [rangeLabel(t), i18n.tn(n, "1 place", "{n} places")].join(" · ") }),
            t.destinations.length ? el("span.dim", { text: t.destinations.join(", ") }) : null),
          when ? el("span.badge", { text: when }) : null));
      }),
      // On a computer, a last card that starts a new trip (the top button does the same; this one only for the mouse).
      el("li.new-card-item", {}, el("button.new-card", { type: "button", tabindex: "-1", "aria-hidden": "true", onclick: (e) => V.openTrip(null, e.currentTarget) },
        icon("plus"), el("span", { text: i18n.t("New trip") })))));
    }
    if (!V.store.persistent) main.append(el("p.note", { text: i18n.t("This browser isn't keeping data: trips last until the tab closes.") }));
    main.append(el("p.dim.version", { text: i18n.t("Version {version}", { version: window.Tripboard.version }) }));
  }
  // ---------- A trip's board ----------
  const SORTS = [["time", i18n.t("Time"), "calendar"], ["area", i18n.t("Destination"), "pin"]];
  const sortsOf = (trip) => SORTS.filter(([id]) => id !== "area" || trip.destinations.length);
  function pickSort(id, seg) {
    segWas = segSpot(seg);
    view.sort = id;
    remember();
    render();
  }
  function renderBoard(main, trip) {
    $("title").textContent = trip.name;
    const places = placesOf(trip.id);
    // By destination needs destinations; without, the Plan goes by time.
    if (view.sort === "area" && !trip.destinations.length) view.sort = "time";
    const hero = coverBox(trip, "hero");
    hero.append(el("div.hero-text", {},
      el("span", { text: rangeLabel(trip) + (whenLabel(trip) ? " · " + whenLabel(trip) : "") }),
      trip.destinations.length ? el("ul.chips", {}, trip.destinations.map((d) => el("li", { text: d }))) : null));
    if (!document.body.classList.contains("land")) main.append(hero);

    const controls = el("div.controls", {},
      el("div.seg.sorts", { role: "tablist", "aria-label": i18n.t("Sort places by") }, segBubble(), sortsOf(trip).map(([id, label, ico]) =>
        el("button", { type: "button", role: "tab", "aria-selected": String(view.sort === id),
          onclick: (e) => pickSort(id, e.currentTarget.parentNode) }, icon(ico), el("span", { text: label })))),
      places.length ? el("div.filters", { role: "group", "aria-label": i18n.t("Show") }, V.filterChips(trip)) : null);
    if (document.body.classList.contains("land")) $("title").after(controls);
    else main.append(controls);
    slideSeg(controls.firstChild);
    const ask = wxAsk(trip);
    if (ask) main.append(ask);

    if (!places.length) {
      main.append(el("div.empty", {}, el("p", { text: i18n.t("Nothing planned yet.") }), el("p.dim", { text: i18n.t("Add the first place with +.") })));
      return;
    }
    const kept = M.filterPlaces(places, { only: view.only, categories: view.mapCats, stars: view.stars, check: view.check });
    if (view.sort === "area") {
      const wrap = el("div.groups.areas");
      const blocks = M.board(trip, kept, "area");
      if (canDrag() && blocks.some((g) => g.dest)) {
        wireAreaDrag(wrap, trip);
      }
      for (const g of blocks) wrap.append(area(trip, g, blocks.length === 1));
      main.append(wrap);
      return;
    }
    const groups = M.board(trip, kept, "time");
    const wrap = el("div.groups");
    if (canDrag()) wireDrag(wrap);
    const wx = wxDays(trip);
    for (const g of groups) {
      if (g.day) g.lands = M.arrivals(kept, g.day);
      wrap.append(group(trip, g, wx));
    }
    main.append(wrap);
    // Today's "Show all" opens the Plan at that destination's list.
    if (view.focus) {
      const at = wrap.querySelector('[data-drop="' + CSS.escape(view.focus) + '"]');
      view.focus = null;
      if (at) requestAnimationFrame(() => at.scrollIntoView({ block: "start" }));
    }
  }

  // A trip's tabs, in the bar's order: Today sits in the middle while the
  // trip is under way (and leads back to today), or as Day while one day
  // opened from the Plan is showing.
  const tripTabs = (trip) => {
    const now = underWay(trip);
    return [["board", "list", i18n.t("Plan"), ""], ["map", "map", i18n.t("Map"), "/map"], ["today", "sun", now ? i18n.t("Today") : i18n.t("Day"), now ? "/today" : "/today/" + view.day],
      ["expenses", "wallet", i18n.t("Expenses"), "/expenses"], ["files", "paperclip", i18n.t("Attachments"), "/files"]].filter(([mode]) => (mode === "today" ? now || view.mode === "today" : sees(trip, mode)));
  };
  // One day's page, from a day's heading on the Plan.
  const dayHref = (trip, day) => "#/trip/" + trip.id + "/today" + (day === today() && underWay(trip) ? "" : "/" + day);
  // On a computer's wide screen a trip is laid out for it: its tabs in a
  // side bar at the start instead of the pill at the bottom, and the map
  // beside the Plan, Today, Expenses and Files (folded away with the handle
  // on its edge, kept on this device), or the map alone from the side
  // bar's Map. A phone, and a narrow window, keep the bottom bar.
  const DESK = window.matchMedia("(min-width: 1100px)");
  const desk = () => DESK.matches;
  const deskTrip = () => desk() && !!view.trip && view.mode !== "share";
  // A phone on its side is short and wide: a trip's tabs go to a rail at
  // the start, the Plan's switch and filters into the top bar, and the
  // Plan is laid out in columns as on a computer.
  const LAND = window.matchMedia("(orientation: landscape) and (max-height: 500px)");
  const land = () => LAND.matches && !desk();
  const sideMap = () => deskTrip() && view.deskMap && view.mode !== "map";
  const mapOn = () => view.mode === "map" || sideMap();
  // On a computer a trip's page scrolls by itself, beside the side bar and the map.
  const scrollTop = () => (document.body.classList.contains("desk") ? $("app").scrollTop : window.scrollY);
  // The line between the page and the map drags to share the width between
  // them. view.split is the page's share of what the side bar leaves (0: the
  // CSS default), kept to at least 380 px for the page and 320 for the map.
  const SPLIT_MIN = 380, MAP_MIN = 320;
  const splitRoom = () => window.innerWidth - $("side").offsetWidth;
  function applySplit() {
    const room = splitRoom(), split = $("deskSplit");
    if (!view.split || room <= SPLIT_MIN + MAP_MIN) document.body.style.removeProperty("--panel");
    else document.body.style.setProperty("--panel", Math.round(Math.min(Math.max(view.split * room, SPLIT_MIN), room - MAP_MIN)) + "px");
    const w = $("app").offsetWidth;
    split.setAttribute("aria-valuemin", String(Math.round(SPLIT_MIN / room * 100)));
    split.setAttribute("aria-valuemax", String(Math.round((room - MAP_MIN) / room * 100)));
    split.setAttribute("aria-valuenow", String(Math.round(w / room * 100)));
  }
  function setSplit(px) {
    const room = splitRoom();
    view.split = Math.min(Math.max(px, SPLIT_MIN), room - MAP_MIN) / room;
    applySplit();
    TM.resize();
  }
  function wireSplit() {
    const split = $("deskSplit");
    const rtl = () => document.documentElement.dir === "rtl";
    const at = (e) => (rtl() ? window.innerWidth - e.clientX : e.clientX) - $("side").offsetWidth;
    let frame = 0;
    split.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("#deskFold")) return;
      e.preventDefault();
      split.setPointerCapture(e.pointerId);
      document.body.classList.add("splitting");
    });
    split.addEventListener("pointermove", (e) => {
      if (!split.hasPointerCapture(e.pointerId)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setSplit(at(e)));
    });
    const done = (e) => {
      if (!split.hasPointerCapture(e.pointerId)) return;
      split.releasePointerCapture(e.pointerId);
      document.body.classList.remove("splitting");
      remember();
    };
    split.addEventListener("pointerup", done);
    split.addEventListener("pointercancel", done);
    // A double click goes back to the usual width.
    split.addEventListener("dblclick", (e) => { if (e.target.closest("#deskFold")) return; view.split = 0; applySplit(); TM.resize(); remember(); });
    split.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -40, ArrowRight: 40 }[e.key];
      if (!step || e.target !== split) return;
      e.preventDefault();
      setSplit($("app").offsetWidth + (rtl() ? -step : step));
      remember();
    });
    window.addEventListener("resize", () => { if (!split.hidden) applySplit(); });
  }
  // The folded map's handle keeps clear of the page's scroll bar.
  function fitFold() {
    const main = $("app");
    document.body.style.setProperty("--bar-w", Math.max(0, main.offsetWidth - main.clientWidth) + "px");
  }
  // Folding the map slides it out past the window's edge while the page
  // widens into its room, and back. The fold happens at once; only the look follows.
  const FOLD_MS = 220, FOLD_EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
  function foldMap() {
    const main = $("app"), map = $("mapView"), fold = $("deskFold");
    const opening = !view.deskMap, w0 = main.offsetWidth, f0 = fold.getBoundingClientRect(), m0 = map.getBoundingClientRect();
    view.deskMap = !view.deskMap;
    remember();
    render();
    fitFold();
    if (lessMotion() || !main.animate) return;
    const rtl = document.documentElement.dir === "rtl", out = rtl ? "-100%" : "100%";
    const at = { duration: FOLD_MS, easing: FOLD_EASE };
    const w1 = main.offsetWidth, f1 = fold.getBoundingClientRect();
    if (w0 !== w1) main.animate([{ width: w0 + "px" }, { width: w1 + "px" }], at);
    if (!fold.hidden) fold.animate([{ transform: `translate(${f0.left - f1.left}px, ${f0.top - f1.top}px)` }, { transform: "none" }], at);
    if (opening) {
      if (!map.hidden) map.animate([{ transform: `translateX(${out})` }, { transform: "none" }], at);
      return;
    }
    if (!m0.width) return;
    // The map is hidden by now; a moment more on screen lets it slide away.
    map.hidden = false;
    map.classList.add("map-leaving");
    map.style.setProperty("inset-inline", "auto");
    map.style.setProperty("left", m0.left + "px");
    map.style.setProperty("width", m0.width + "px");
    map.animate([{ transform: "none" }, { transform: `translateX(${out})` }], at).finished.catch(() => {}).then(() => {
      map.classList.remove("map-leaving");
      for (const k of ["inset-inline", "left", "width"]) map.style.removeProperty(k);
      map.hidden = !mapOn();
    });
  }
  function paintSide(trip) {
    const side = $("side"), fold = $("deskFold"), split = $("deskSplit");
    side.hidden = !trip;
    fold.hidden = !trip || view.mode === "map";
    split.hidden = !trip || !sideMap();
    if (!split.hidden) applySplit();
    if (!trip) { side.replaceChildren(); delete side.dataset.trip; return; }
    const label = view.deskMap ? i18n.t("Hide the map") : i18n.t("Show the map");
    fold.setAttribute("aria-label", label);
    fold.title = label;
    fold.setAttribute("aria-expanded", String(view.deskMap));
    // Its cover and name stay as they are while moving between tabs.
    if (side.dataset.trip !== trip.id + "|" + trip.name + "|" + (trip.coverAt || "") + (trip.art || "")) {
      side.dataset.trip = trip.id + "|" + trip.name + "|" + (trip.coverAt || "") + (trip.art || "");
      side.replaceChildren(
        el("a.side-back", { href: "#/", onclick: (e) => { e.preventDefault(); goUp("#/"); } }, icon("back", "icon-back"), el("span", { text: i18n.t("All trips") })),
        coverBox(trip, "side-cover"),
        el("h1.side-name", { text: trip.name }),
        el("p.side-when"),
        el("nav.side-nav", { "aria-label": i18n.t("Show") }),
        el("button.btn.primary.side-add", { type: "button", onclick: (e) => addHere(e.currentTarget) }, icon("plus"), el("span")),
        el("p.side-dests"));
    }
    side.querySelector(".side-when").textContent = rangeLabel(trip) + (whenLabel(trip) ? " · " + whenLabel(trip) : "");
    const n = placesOf(trip.id).length;
    side.querySelector(".side-nav").replaceChildren(...tripTabs(trip).map(([mode, ico, label, path]) =>
      el("a.side-tab", { href: "#/trip/" + trip.id + path, "aria-current": view.mode === mode ? "page" : "false", onclick: () => { view.pick = null; } },
        icon(ico), el("span", { text: label }), mode === "board" && n ? el("span.count", { text: String(n) }) : null)));
    const add = side.querySelector(".side-add");
    add.hidden = !mayEdit(trip) || !!view.pick;
    add.lastChild.textContent = view.mode === "expenses" ? i18n.t("Add an expense") : view.mode === "files" ? i18n.t("Add an attachment") : i18n.t("Add a place");
    const dests = side.querySelector(".side-dests");
    dests.hidden = !trip.destinations.length;
    dests.textContent = trip.destinations.join(" · ");
  }
  // A trip's floating pill at the bottom: Plan, Map, Expenses, Files, as icons.
  function paintTripBar(trip) {
    const bar = $("tripBar");
    const was = !$("bottomBar").hidden && bubble.isConnected && !bubble.hidden ? new DOMMatrix(getComputedStyle(bubble).transform)[document.body.classList.contains("land") ? "m42" : "m41"] : null;
    $("bottomBar").hidden = !trip;
    document.body.classList.toggle("with-tabbar", !!trip);
    if (!trip) return;
    const tabs = tripTabs(trip);
    const same = bar.dataset.tabs === trip.id + tabs.map(([m, , label]) => m + label).join();
    // The same tabs keep their nodes, so a repaint mid-move doesn't cut the hop short.
    if (same) [...bar.querySelectorAll(".tab")].forEach((a, i) => a.setAttribute("aria-current", view.mode === tabs[i][0] ? "page" : "false"));
    else {
      bar.dataset.tabs = trip.id + tabs.map(([m, , label]) => m + label).join();
      bar.replaceChildren(bubble, ...tabs.map(([mode, ico, label, path]) =>
        el("a.tab", { href: "#/trip/" + trip.id + path, "aria-label": label, title: label, "aria-current": view.mode === mode ? "page" : "false",
          onclick: () => { view.pick = null; } }, icon(ico))));
    }
    slideBubble(bar, same ? was : null);
  }

  // ---------- Moving between a trip's tabs, and between screens ----------
  // The new tab pushes in from its side of the bar (mirrored right to
  // left, as the swipe is) and the old one leaves the other way, both on
  // one spring that settles a little past its place; the bar's circle
  // slides over on a bouncier spring, stretching as it goes but never past
  // the first or last tab (so never out of the pill), and the icon it lands
  // under swells, settles back and turns white.
  // Going deeper (Home to a trip, a trip to Sharing or Settings, Settings
  // to one of its pages) pushes the next screen in from the end edge with
  // the same small bounce while the one under it drifts a quarter the
  // other way and dims; Back sends it out to the end edge without one.
  // Under reduced motion the screens cross-fade and the circle jumps.
  const bubble = el("span.tab-bubble", { "aria-hidden": "true" });
  let tabMove = null;

  function slideBubble(bar, was) {
    const tabs = [...bar.querySelectorAll(".tab")];
    const on = tabs.find((t) => t.getAttribute("aria-current") === "page");
    bubble.hidden = !on;
    if (!on) return;
    // On the landscape rail the tabs stand in a column, so the circle moves down it.
    const axis = document.body.classList.contains("land") ? "Y" : "X", at = (n) => (axis === "Y" ? n.offsetTop : n.offsetLeft);
    const x = at(on);
    if (bubble.dataset.x === axis + x && bubble.getAnimations().length) return;
    bubble.getAnimations().forEach((a) => a.cancel());
    if (bubble.dataset.x && bubble.dataset.x[0] !== axis) was = null;
    bubble.dataset.x = axis + x;
    bubble.style.transform = "translate" + axis + "(" + x + "px)";
    if (was == null || Math.abs(was - x) < 1 || lessMotion() || !bubble.animate) return;
    const t = onSpring(TAB_BUBBLE), reach = Math.min(1, Math.abs(x - was) / 100);
    const lo = Math.min(...tabs.map(at)), hi = Math.max(...tabs.map(at));
    bubble.animate(TAB_BUBBLE.pts.map((k) => ({ transform: "translate" + axis + "(" + Math.min(hi, Math.max(lo, was + (x - was) * k)) + "px)" })),
      { duration: t.duration, easing: "linear" });
    const stretch = axis === "Y" ? (1 - 0.1 * reach) + " " + (1 + 0.28 * reach) : (1 + 0.28 * reach) + " " + (1 - 0.1 * reach);
    bubble.animate([{ scale: "1 1" }, { scale: stretch, offset: 0.22 }, { scale: "1 1", offset: 0.6 }, { scale: "1 1" }],
      { duration: t.duration, easing: "ease-out" });
    const off = tabs.find((n) => n !== on), dim = off ? getComputedStyle(off).color : null, white = getComputedStyle(on).color;
    if (dim) {
      on.animate([{ color: dim }, { color: dim, offset: 0.3 }, { color: white }], { duration: 260, easing: "linear" });
      const left = tabs.reduce((a, n) => (Math.abs(at(n) - was) < Math.abs(at(a) - was) ? n : a), tabs[0]);
      if (left !== on) left.animate([{ color: white }, { color: dim }], { duration: 160, easing: "linear" });
    }
    swell(on.firstChild, 60);
  }
  // The Plan's Time / Category / Importance switch: its white pill slides
  // to the picked one on the bar's spring, stretching on the way, as the
  // bar's circle does. The switch is drawn again on each pick, so where
  // the pill was is kept from the tap.
  let segWas = null;
  function segSpot(seg) {
    const b = seg && seg.querySelector(".seg-bubble");
    if (!b) return null;
    const r = b.getBoundingClientRect(), o = seg.getBoundingClientRect();
    return { x: r.left - o.left + seg.scrollLeft, w: r.width, of: seg.className };
  }
  function slideSeg(seg) {
    const was = segWas && segWas.of === seg.className ? segWas : null;
    if (was) segWas = null;
    const b = seg.querySelector(".seg-bubble"), on = seg.querySelector("[aria-selected=true]");
    b.hidden = !on;
    if (!on) return;
    const x = on.offsetLeft, w = on.offsetWidth;
    b.style.transform = "translateX(" + x + "px)";
    b.style.width = w + "px";
    if (x < seg.scrollLeft || x + w > seg.scrollLeft + seg.clientWidth) seg.scrollLeft = x - (seg.clientWidth - w) / 2;
    if (!was || Math.abs(was.x - x) < 1 || lessMotion() || !b.animate) return;
    const t = onSpring(TAB_BUBBLE), reach = Math.min(1, Math.abs(x - was.x) / 100);
    b.animate(TAB_BUBBLE.pts.map((k) => ({ transform: "translateX(" + (was.x + (x - was.x) * k) + "px)", width: Math.max(0, was.w + (w - was.w) * k) + "px" })),
      { duration: t.duration, easing: "linear" });
    b.animate([{ scale: "1 1" }, { scale: (1 + 0.12 * reach) + " " + (1 - 0.08 * reach), offset: 0.22 }, { scale: "1 1", offset: 0.6 }, { scale: "1 1" }],
      { duration: t.duration, easing: "ease-out" });
  }

  // What's on screen before a render, so the tab that leaves can be moved.
  let shownHash = null;
  // How deep a screen is: Home 0, a trip 1, its Sharing 2, Settings 1 and
  // each of its pages one more.
  function depthOf(hash) {
    const sm = /^#\/settings(?:\/(.+))?$/.exec(hash);
    if (sm) { let d = 1; for (let pg = sm[1]; pg; pg = V.settingsParent(pg)) d++; return d; }
    if (/^#\/trip\/[\w-]+\/share/.test(hash)) return 2;
    return /^#\/(trip|join|p)\//.test(hash) ? 1 : 0;
  }
  function tabBefore() {
    const main = $("app"), map = $("mapView");
    return { hash: shownHash, trip: view.trip, mode: view.mode, kids: [...main.childNodes], cls: main.className,
      box: main.getBoundingClientRect(), map: map.hidden ? null : map.getBoundingClientRect(), bar: document.querySelector(".bar").getBoundingClientRect(), scroll: main.scrollTop, desk: document.body.classList.contains("desk") };
  }
  function tabAfter(b) {
    const hash = location.hash || "#/";
    shownHash = hash;
    if (tabMove && tabMove.to === hash) { tabMove.hold(); return; }
    // A saved sheet slides away while what it changed is already drawn
    // under it; the screen under it doesn't move as well.
    const sheetUp = !!document.querySelector("dialog[open]");
    // A move cut short by the next one: the screen it was bringing in
    // leaves from where it got to, not from its place, so nothing jumps.
    const cut = tabMove ? { into: tabMove.into, x: new DOMMatrix(getComputedStyle(tabMove.into).transform).m41 } : null;
    if (tabMove) tabMove.end();
    if (sheetUp || b.hash == null || b.hash === hash || !document.body.animate) return;
    const trip = view.trip === b.trip && b.mode !== view.mode && findTrip(view.trip);
    const modes = trip ? tripTabs(trip).map(([m]) => m) : [], i = modes.indexOf(b.mode), j = modes.indexOf(view.mode);
    const d0 = depthOf(b.hash), d1 = depthOf(hash);
    const kind = i >= 0 && j >= 0 ? "tab" : d1 > d0 ? "push" : d1 < d0 ? "pop" : null;
    if (!kind) return;
    // The top bar is as wide as the screen under it (Home, a trip and
    // Settings differ): rather than jump to its new width, it fades in there.
    const bar = document.querySelector(".bar"), nb = bar.getBoundingClientRect();
    if (kind !== "tab" && b.bar && (Math.abs(b.bar.left - nb.left) > 1 || Math.abs(b.bar.width - nb.width) > 1) && !lessMotion())
      bar.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
    if (desk() && (kind === "tab" || b.trip || view.trip)) { deskFade(b, hash, kind !== "tab"); return; }
    const map = $("mapView"), main = $("app");
    let out;
    // A repaint while the map leaves hides it again (paint()); hold() shows it until the move ends.
    const hold = () => { if (out === map) map.hidden = false; };
    if (b.mode === "map") {
      if (!b.map) return;
      out = map;
      map.hidden = false;
      map.classList.add("tab-leaving");
      Object.assign(map.style, { top: b.map.top + "px", left: b.map.left + "px", width: b.map.width + "px", height: b.map.height + "px" });
    } else {
      out = document.createElement("main");
      out.className = b.cls;
      out.classList.add("tab-leaving");
      out.setAttribute("aria-hidden", "true");
      out.inert = true;
      // Pinned where it was: its width comes from the body's class, which
      // is already the next screen's (Home 960, a trip 1200, Settings 640),
      // and a scrollbar that comes or goes would move it off centre.
      Object.assign(out.style, { top: b.box.top + "px", left: b.box.left + "px", width: b.box.width + "px" });
      out.append(...b.kids);
      document.body.append(out);
    }
    const into = view.mode === "map" && out !== map ? map : main;
    const w = window.innerWidth * (i18n.dir === "rtl" ? -1 : 1);
    const fx = cut && cut.into === (out === map ? map : main) ? cut.x : 0;
    const at = (k, x = 0) => "translateX(" + (k * w + x) + "px)";
    const DIM = "brightness(0.9)";
    // The screen on top during the move: the new one on a push, the old one on Back.
    if (kind === "push") { out.classList.add("tab-under"); into.classList.add("tab-over"); }
    let anims;
    if (lessMotion()) anims = [into.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120 }), out.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" })];
    else if (kind === "tab") {
      const k = j > i ? 1 : -1;
      anims = [into.animate([{ transform: at(k, fx) }, { transform: "none" }], onSpring(TAB_PAGE)),
        out.animate([{ transform: at(0, fx) }, { transform: at(-k) }], { ...onSpring(TAB_PAGE), fill: "forwards" })];
    } else if (kind === "push") {
      anims = [into.animate([{ transform: at(1) }, { transform: "none" }], onSpring(TAB_PAGE)),
        out.animate([{ transform: at(0, fx), filter: "none" }, { transform: at(-0.25), filter: DIM }], { ...onSpring(TAB_PAGE), fill: "forwards" })];
    } else {
      anims = [into.animate([{ transform: at(-0.25), filter: DIM }, { transform: "none", filter: "none" }], onSpring(PAGE_OUT)),
        out.animate([{ transform: at(0, fx) }, { transform: at(1) }], { ...onSpring(PAGE_OUT), fill: "forwards" })];
    }
    document.documentElement.classList.add("tab-moving");
    const end = () => {
      if (!tabMove || tabMove.end !== end) return;
      tabMove = null;
      anims.forEach((a) => a.cancel());
      document.documentElement.classList.remove("tab-moving");
      into.classList.remove("tab-over");
      if (out === map) {
        map.classList.remove("tab-leaving", "tab-under");
        ["top", "left", "width", "height"].forEach((k) => map.style.removeProperty(k));
        map.hidden = !mapOn();
      } else out.remove();
    };
    tabMove = { to: hash, end, hold, into };
    Promise.all(anims.map((a) => a.finished)).then(end, end);
  }


  // A computer's trip tabs: the side bar and the map beside stay, and only
  // the page changes, fading over in place; a slide across a wide window
  // reads as the whole app moving. Into or out of a trip the side bar and
  // the map come or go, so the new screen fades in whole.
  function deskFade(b, hash, whole) {
    const main = $("app");
    if (lessMotion() || !main.animate) return;
    let out = null;
    const anims = [];
    // The old page is drawn by the layout it had; into or out of a trip that's gone, so it isn't kept.
    if (b.mode !== "map" && b.kids.length && view.mode !== "map" && b.desk === document.body.classList.contains("desk")) {
      out = document.createElement("main");
      out.className = b.cls;
      out.classList.add("tab-leaving", "tab-under");
      out.setAttribute("aria-hidden", "true");
      out.inert = true;
      Object.assign(out.style, { top: b.box.top + "px", left: b.box.left + "px", width: b.box.width + "px" });
      out.append(...b.kids);
      document.body.append(out);
      out.scrollTop = b.scroll;
      anims.push(out.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "ease-in", fill: "forwards" }));
    }
    const rise = [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], at = { duration: 240, delay: out ? 60 : 0, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)", fill: "backwards" };
    if (!main.hidden) anims.push(main.animate(rise, at));
    if (whole) for (const n of [$("side"), $("mapView"), $("deskFold")]) if (!n.hidden) anims.push(n.animate([{ opacity: 0 }, { opacity: 1 }], at));
    if (!anims.length) return;
    const end = () => {
      if (!tabMove || tabMove.end !== end) return;
      tabMove = null;
      anims.forEach((a) => a.cancel());
      if (out) out.remove();
    };
    tabMove = { to: hash, end, hold: () => {}, into: main };
    Promise.all(anims.map((a) => a.finished)).then(end, end);
  }

  // ---------- Weather ----------
  // Open-Meteo's forecast (src/weather.js) on Today and each day heading,
  // once the person says yes: their places' rough locations go to it.
  // The last forecast is kept on this device (localStorage
  // "tripboard.weather"), so a trip with no signal shows it, never synced.
  const WX_KEY = "tripboard.weather";
  const WX_ICON = { clear: "sun", partly: "cloudSun", cloudy: "cloud", fog: "cloudFog", drizzle: "cloudDrizzle", rain: "cloudRain", snow: "cloudSnow", storm: "cloudLightning" };
  const WX_WORDS = { clear: i18n.t("Clear"), partly: i18n.t("Partly cloudy"), cloudy: i18n.t("Cloudy"), fog: i18n.t("Fog"), drizzle: i18n.t("Drizzle"), rain: i18n.t("Rain"), snow: i18n.t("Snow"), storm: i18n.t("Thunderstorms") };
  const wxOn = () => SET.get().weather.on === true;
  const wxUnit = () => SET.get().weather.unit || W.localUnit(navigator.language);
  const wxBusy = new Map();
  function wxKept() { try { return JSON.parse(localStorage.getItem(WX_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function wxKeep(tripId, f) {
    const all = wxKept();
    if (f) all[tripId] = f; else delete all[tripId];
    for (const id of Object.keys(all)) if (!findTrip(id)) delete all[id];
    try { localStorage.setItem(WX_KEY, JSON.stringify(all)); } catch (e) { /* private window: this visit only */ }
  }
  // Can this trip have a forecast: a located place, and a day in reach?
  function wxCan(trip) {
    const pts = W.points(trip, placesOf(trip.id));
    return W.reachable(Object.keys(pts), today()).length > 0;
  }
  // The kept forecast's days for a trip, asking Open-Meteo again when it's
  // stale; the screen redraws when the new one comes.
  function wxDays(trip) {
    if (!wxOn()) return null;
    const kept = wxKept()[trip.id] || null;
    const busy = wxBusy.get(trip.id);
    if (navigator.onLine !== false && !(busy && (busy.p || Date.now() - busy.failed < 10 * 60e3))) {
      const job = { p: null, failed: 0 };
      job.p = W.forecast(trip, placesOf(trip.id), { today: today(), cached: kept })
        .then((f) => {
          wxBusy.delete(trip.id);
          if (!f || f === kept) return;
          wxKeep(trip.id, f);
          if (view.trip === trip.id && (view.mode === "today" || (view.mode === "board" && view.sort === "time"))) render();
        })
        .catch((e) => { job.p = null; job.failed = Date.now(); window.Keel.errlog.note("weather", String(e)); });
      wxBusy.set(trip.id, job);
    }
    return kept ? kept.days : null;
  }
  const deg = (c) => W.degrees(c, wxUnit()) + "°";
  const wxSay = (w) => i18n.t("{kind}, high {max}, low {min}", { kind: WX_WORDS[w.kind], max: deg(w.max), min: deg(w.min) });
  // A day's weather, small: its icon, the high and the low.
  const wxChip = (w) => el("span.wx", { role: "img", "aria-label": wxSay(w), title: wxSay(w) },
    icon(WX_ICON[w.kind]), el("span.wx-max", { text: deg(w.max) }), el("span.wx-min", { text: deg(w.min) }));
  const clock = (hm) => fmt({ hour: "numeric", minute: "2-digit" }).format(new Date("2000-01-01T" + hm + ":00"));
  // Asked once, on Today or the Plan: weather sends the places' rough
  // locations to Open-Meteo, so it's off until the person says yes.
  function wxAsk(trip) {
    if (SET.get().weather.on !== null || !wxCan(trip)) return null;
    return el("section.panel.wx-ask", {},
      el("span.wx-ask-ic", {}, icon("cloudSun")),
      el("div.wx-ask-text", {},
        el("h2", { text: i18n.t("See the weather for each day?") }),
        el("p.dim", { text: i18n.t("The forecast comes from Open-Meteo, a free weather service. It gets your places' rough locations and the trip's dates, nothing else.") }),
        el("div.loc-actions", {},
          el("button.btn.primary", { type: "button", text: i18n.t("Show the weather"), onclick: () => { SET.setWeather({ on: true }); render(); } }),
          el("button.btn.quiet", { type: "button", text: i18n.t("Not now"), onclick: () => { SET.setWeather({ on: false }); toast(i18n.t("You can turn the weather on in Settings.")); render(); } }))));
  }

  // ---------- Today ----------
  // While a trip is under way: today's places in order, the way between
  // each two (a guess from the straight line, M.leg), and Navigate on the
  // first one not yet been to.
  function distLabel(km) {
    const m = km < 1;
    return new Intl.NumberFormat(i18n.lang, { style: "unit", unit: m ? "meter" : "kilometer", unitDisplay: "short", maximumFractionDigits: m ? 0 : 1 })
      .format(m ? Math.max(10, Math.round(km * 100) * 10) : km);
  }
  function legLabel(l) {
    const dist = distLabel(l.km);
    if (l.km > 50) return dist;
    const time = l.min < 60 ? i18n.t("{n} min", { n: l.min }) : i18n.t("{h} h {m} min", { h: Math.floor(l.min / 60), m: l.min % 60 });
    return l.mode === "walk" ? i18n.t("about {time} walk · {dist}", { time, dist }) : i18n.t("about {time} drive · {dist}", { time, dist });
  }
  // Google Maps' directions to a place, from wherever the phone is.
  function directions(p, mode) {
    const at = p.lat != null ? p.lat.toFixed(6) + "," + p.lng.toFixed(6) : "";
    return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(at || p.name)
      + (p.placeId ? "&destination_place_id=" + encodeURIComponent(p.placeId) : "")
      + (mode ? "&travelmode=" + (mode === "walk" ? "walking" : "driving") : "");
  }

  function renderToday(main, trip) {
    $("title").textContent = trip.name;
    const day = view.day;
    const isToday = day === today();
    const all = placesOf(trip.id);
    const booked = M.dayPlan(all, day);
    const plan = booked.filter((p) => !M.awayStay(trip, p, day));
    const away = booked.filter((p) => M.awayStay(trip, p, day));
    const next = isToday ? M.nextOf(plan) : null;
    const done = plan.filter((p) => p.visited).length;
    const total = trip.end ? M.dayIndex(trip, trip.end) : null;
    const here = M.dayDest(trip, day);
    const n = M.dayIndex(trip, day);
    const inTrip = total && n >= 1 && n <= total;
    const kicker = isToday ? (inTrip ? i18n.t("Today · day {n} of {total}", { n, total }) : i18n.t("Today")) : inTrip ? i18n.t("Day {n} of {total}", { n, total }) : "";
    // The trip's days, one step at a time, and back to today while under way.
    const days = M.tripDays(trip, all);
    const at = days.indexOf(day);
    const before = at > 0 ? days[at - 1] : at < 0 ? days.filter((d) => d < day).pop() : null;
    const after = at >= 0 ? days[at + 1] : days.find((d) => d > day);
    const step = (to, label, ico) => el("a.icon-btn.day-step" + (to ? "" : ".off"), to ? { href: dayHref(trip, to), "aria-label": label, title: label } : { "aria-label": label, "aria-disabled": "true" }, icon(ico));
    main.append(el("header.today-head", {},
      el("div.today-top", {},
        el("p.today-kicker", { text: [kicker, here].filter(Boolean).join(" · ") }),
        el("nav.day-steps", { "aria-label": i18n.t("Days") },
          step(before, i18n.t("The day before"), "prev"),
          !isToday && underWay(trip) ? el("a.btn.quiet.day-back", { href: dayHref(trip, today()), text: i18n.t("Today") }) : null,
          step(after, i18n.t("The day after"), "next"))),
      el("h2.today-date", { text: fmt({ weekday: "long", day: "numeric", month: "long" }).format(asDate(day)) }),
      plan.length ? el("p.dim.today-done", { text: i18n.t("{n} of {total} done", { n: done, total: plan.length }) }) : null));
    const wx = wxDays(trip);
    const w = wx && wx[day];
    if (w) {
      const sun = [w.sunrise ? i18n.t("Sunrise {time}", { time: clock(w.sunrise) }) : null, w.sunset ? i18n.t("Sunset {time}", { time: clock(w.sunset) }) : null].filter(Boolean);
      const at = wxKept()[trip.id].at;
      const old = Date.now() - Date.parse(at) > 12 * 3600e3;
      main.append(el("section.panel.wx-today", { "aria-label": i18n.t("Weather") },
        el("span.wx-today-ic", {}, icon(WX_ICON[w.kind])),
        el("div.wx-today-text", {},
          el("p.wx-today-kind", { text: WX_WORDS[w.kind] }),
          el("p.wx-today-temps", { "aria-label": i18n.t("High {max}, low {min}", { max: deg(w.max), min: deg(w.min) }) }, el("span.wx-max", { text: deg(w.max) }), el("span.wx-min", { text: deg(w.min) })),
          w.rain != null ? el("p.wx-today-more.dim", { text: i18n.t("Rain {n}%", { n: w.rain }) }) : null,
          sun.length ? el("p.wx-today-more.dim", { text: sun.join(" · ") }) : null,
          el("p.wx-today-src.dim", { text: old ? i18n.t("Weather from Open-Meteo, as of {when}.", { when: fmt({ weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(at)) }) : i18n.t("Weather from Open-Meteo.") }))));
    } else {
      const ask = wxAsk(trip);
      if (ask) main.append(ask);
    }

    // An overnight journey landing today goes in among the places by time.
    const lands = M.arrivals(all, day);
    const items = [];
    const left = lands.slice();
    for (const p of plan) {
      while (left.length && (left[0].arriveTime || "99") <= (M.timeOn(p, day) || "99")) items.push({ land: left.shift() });
      items.push(p);
    }
    items.push(...left.map((j) => ({ land: j })));
    if (!items.length) {
      main.append(el("div.empty", {}, el("p", { text: isToday ? i18n.t("Nothing planned for today.") : i18n.t("Nothing planned for this day.") }),
        el("p.dim", { text: !mayEdit(trip) ? i18n.t("The whole trip is on the Plan.") : isToday ? i18n.t("Add a place for today with +, or give one today's date on the Plan.") : i18n.t("Add a place for this day with +, or give one this day's date on the Plan.") })));
    } else {
      const list = el("ol.today");
      const now = new Date();
      const nowMin = now.getHours() * 60 + now.getMinutes();
      items.forEach((p, i) => {
        // Between two legs, the change; after a journey, from where it lands.
        const prev = i ? items[i - 1].land || items[i - 1] : null;
        if (i && !p.land) {
          const c = M.connection(prev, p);
          const l = c ? null : M.leg(prev, p);
          list.append(el("li.leg", { "aria-hidden": l || c ? null : "true" },
            c ? i18n.t("Change at {place} · {time}", { place: iso(c.at), time: durLabel(c.min) }) : l ? legLabel(l) : ""));
        }
        if (p.land) { list.append(landRow(p.land, trip)); return; }
        const isNext = p === next;
        const journey = M.isJourney(p);
        const meta = catWords() ? [M.catName(cats(), trip, p.category)] : [];
        if (p.endDay && !["in", "out"].includes(M.stayPart(p, day))) meta.push(i18n.t("{n} of {total} days", { n: M.daySpan({ day: p.day, endDay: day }) + 1, total: M.daySpan(p) + 1 }));
        if (timeLabel(p, day)) meta.push(timeLabel(p, day));
        const toHere = isNext && prev && !journey ? M.leg(prev, p) : null;
        const until = journey && isNext && p.day === day && p.time ? +p.time.slice(0, 2) * 60 + +p.time.slice(3) - nowMin : null;
        list.append(el("li.card" + (journey ? ".journey" : ".imp-" + p.importance) + (p.visited ? ".visited" : "") + (isNext ? ".next" : ""), { "data-id": p.id },
          el("div.card-row", {},
            el("button.tick", { type: "button", disabled: !mayEdit(trip), "aria-pressed": String(!!p.visited), "aria-label": p.visited ? i18n.t("Been to {name}", { name: p.name }) : i18n.t("Mark as been to {name}", { name: p.name }),
              onclick: () => { p.visited = !p.visited; p.updatedAt = new Date().toISOString(); save(); } }, icon("check")),
            el("button.card-body", { type: "button", onclick: (e) => V.openPlace(p, trip, null, e.currentTarget) },
              ...(journey ? journeyParts(p) : [
                el("span.card-name", {}, catMark(p.category, p.trip, "cat"), p.name, ratingBadge(p)),
                el("span.card-meta", {}, ...metaParts(p, meta))]),
              p.note ? el("span.card-note", { text: p.note }) : null)),
          isNext ? el("div.next-row", {},
            el("span.next-label", { text: i18n.t("Next") }),
            until != null && until > 0 && until < 24 * 60 ? el("span.jsoon", { text: i18n.t("Leaves in {time}", { time: durLabel(until) }) }) : null,
            el("a.btn.primary", { href: directions(p, toHere && toHere.mode), target: "_blank", rel: "noopener noreferrer", text: i18n.t("Navigate"),
              "aria-label": i18n.t("Navigate to {name}", { name: p.name }) })) : null));
      });
      main.append(list);
      if (plan.some((p) => p.lat != null)) main.append(el("p.hint.dim", { text: i18n.t("Times are guesses from the straight line between places.") }));
    }
    if (away.length) {
      main.append(el("section.also-booked", { "aria-label": i18n.t("Also booked") },
        el("span.also-booked-ic", {}, icon("bed")),
        el("div", {},
          el("p.dim.also-booked-label", { text: i18n.t("Also booked") }),
          ...away.map((p) => el("button.also-booked-name", { type: "button", onclick: (e) => V.openPlace(p, trip, null, e.currentTarget) },
            el("span", { text: p.name }), el("span.dim", { text: " · " + i18n.t("{n} of {total} nights", { n: M.daySpan({ day: p.day, endDay: day }) + 1, total: M.daySpan(p) }) }))))));
    }

    // The destination's places with no day yet, to fit in while there.
    const rank = (p) => M.IMPORTANCE.findIndex(([x]) => x === p.importance);
    const open = here ? all.filter((p) => !p.day && !p.visited && M.destOf(trip, p) === here).sort((a, b) => rank(a) - rank(b)) : [];
    if (open.length) {
      main.append(el("section.panel.also", {},
        el("div.also-head", {}, el("h2", { text: i18n.t("Also in {name}", { name: here }) }), el("span.dim", { text: String(open.length) })),
        el("p.dim", { text: i18n.t("No day yet, most important first.") }),
        cards(trip, open.slice(0, 3), {}),
        open.length > 3 ? el("button.btn.quiet", { type: "button", text: i18n.t("Show all {n}", { n: open.length }), onclick: () => {
          const k = destKey(trip, here);
          if (view.destShut.includes(k)) { view.destShut = view.destShut.filter((x) => x !== k); remember(); }
          view.focus = "any:" + here;
          go("#/trip/" + trip.id);
        } }) : null));
    }

    const tomorrow = M.addDays(day, 1);
    const later = trip.end && tomorrow <= trip.end ? M.dayPlan(all, tomorrow).filter((p) => !M.awayStay(trip, p, tomorrow)) : [];
    if (later.length) {
      main.append(el("a.panel.tomorrow", { href: dayHref(trip, tomorrow) },
        el("span.tomorrow-head", {}, el("h2", { text: isToday ? i18n.t("Tomorrow") : i18n.t("The day after") }), wx && wx[tomorrow] ? wxChip(wx[tomorrow]) : null, el("span.dim", { text: String(later.length) })),
        el("p.dim", { text: later.map((p) => p.name).join(", ") })));
    }
  }

  // ---------- By destination ----------
  // A destination's block, as in a sheet with a block for each city: its
  // stays, its days, then what has no day yet; trips out of it (a day in
  // Hiroshima from Osaka) sit beside it on a wide screen, under it on a phone.
  function area(trip, g, lone) {
    const k = destKey(trip, "area:" + (g.dest || g.id));
    // A computer has the room to show every block, so they don't fold there,
    // and a block alone on the board has nothing to fold away for.
    const folds = !desk() && !land() && !lone;
    const open = !folds || !view.destShut.includes(k);
    const flip = () => {
      view.destShut = open ? view.destShut.concat(k).slice(-50) : view.destShut.filter((x) => x !== k);
      remember();
      render();
    };
    const all = (g.places || []).concat(g.stays || [], ...(g.side || []).map((s) => s.places.concat(s.stays)));
    const been = all.filter((p) => p.visited && !M.isJourney(p) && !M.isStay(p)).length;
    const counted = all.filter((p) => !M.isJourney(p) && !M.isStay(p)).length;
    const title = g.kind === "travel" ? i18n.t("On the way") : g.dest ? g.dest : i18n.t("No destination");
    const head = el("div.area-head", { draggable: canDrag() && g.dest ? "true" : null, "data-dest": g.dest || null },
      el(folds ? "button.fold" : "div.fold", folds ? { type: "button", "aria-expanded": String(open), onclick: flip } : {},
        icon(g.kind === "travel" ? "plane" : "pin"),
        el("span.area-name", {}, el("h2", { text: title }), el("span.dim", { text: areaWhen(g) })),
        counted ? el("span.area-count", { text: been ? i18n.t("{been} of {n} been", { been, n: counted }) : i18n.tn(counted, "1 place", "{n} places") }) : null,
        folds ? icon("chevron") : null),
      mayEdit(trip) && g.dest ? el("button.icon-btn.small", { type: "button", "aria-label": i18n.t("Add a place to {title}", { title }),
        onclick: (e) => V.openPlace(null, trip, { dest: g.dest }, e.currentTarget) }, icon("plus")) : null);
    const box = el("section.area" + (open ? ".open" : "") + (g.kind === "travel" ? ".travel" : ""), { "data-area": g.dest || g.id, "data-into": g.dest || null }, head);
    if (!open) {
      if (g.side && g.side.length) box.append(el("p.dim.area-peek", { text: i18n.t("Including {names}", { names: g.side.map((x) => x.dest).join(" · ") }) }));
      return box;
    }
    const cols = el("div.area-cols", {}, areaCol(trip, g, false));
    for (const s of g.side || []) cols.append(areaCol(trip, s, true));
    box.append(cols);
    // On a wide screen blocks share a row by how many columns each needs.
    const n = [...cols.children].reduce((sum, c) => sum + (c.classList.contains("wide") ? 2 : 1), 0);
    box.style.setProperty("--cols", String(n));
    return box;
  }
  // With a mouse: a block's name dragged onto another block puts it inside
  // that one (a day trip from it, dates or not); a column's name dragged
  // onto the strip at the top gives it a block of its own. A place dragged
  // onto a block or column goes with that destination.
  function wireAreaDrag(wrap, trip) {
    let what = null;
    // A destination dropped on empty space between the blocks gets a block of its own.
    const into = (e) => (e.target.closest && e.target.closest("[data-into]")) || (what && what.dest && e.target === wrap ? wrap : null);
    const clear = () => { wrap.classList.remove("drop-over"); wrap.querySelectorAll(".drop-over").forEach((n) => n.classList.remove("drop-over")); };
    wrap.addEventListener("dragstart", (e) => {
      const head = e.target.closest && e.target.closest("[data-dest][draggable=true]");
      const card = !head && e.target.closest && e.target.closest(".card[draggable=true]");
      if (!head && !card) return;
      what = head ? { dest: head.dataset.dest } : { place: card.dataset.id };
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", head ? head.dataset.dest : card.querySelector(".card-name").textContent);
      requestAnimationFrame(() => document.body.classList.add(head ? "dragging-dest" : "dragging"));
    });
    wrap.addEventListener("dragend", () => { what = null; clear(); document.body.classList.remove("dragging-dest", "dragging"); });
    const fits = (t) => {
      if (!t || !what) return false;
      const name = t.dataset.into || "";
      if (what.place) return !!name;
      return name !== what.dest;
    };
    wrap.addEventListener("dragover", (e) => {
      const t = into(e);
      clear();
      if (!fits(t)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      t.classList.add("drop-over");
    });
    wrap.addEventListener("drop", (e) => {
      const t = into(e);
      if (!fits(t)) return;
      e.preventDefault();
      const name = t.dataset.into || "", w = what;
      const stamp = new Date().toISOString();
      if (w.place) {
        const p = V.doc.places.find((x) => x.id === w.place);
        if (!p) return;
        undoable(i18n.t("Moved {name} to {to}.", { name: p.name, to: name }), () => { M.setDest(trip, p, name); p.updatedAt = stamp; });
        return;
      }
      undoable(name ? i18n.t("{name} is inside {to} now.", { name: w.dest, to: name }) : i18n.t("{name} has a block of its own now.", { name: w.dest }), () => {
        const t2 = findTrip(trip.id);
        t2.destInfo = { ...(t2.destInfo || {}), [w.dest]: { ...((t2.destInfo || {})[w.dest] || {}), in: name } };
        // Whatever was inside the one moved in comes along.
        if (name) for (const [k, v] of Object.entries(t2.destInfo)) if (v.in === w.dest) t2.destInfo[k] = { ...v, in: name };
        t2.updatedAt = stamp;
      });
    });
  }
  function areaWhen(g) {
    if (!g.start) return g.kind === "area" ? i18n.t("No dates yet") : "";
    const nights = M.daySpan({ day: g.start, endDay: g.end });
    return destRange(g) + (nights ? " · " + i18n.tn(nights, "1 night", "{n} nights") : "");
  }
  // One column: a trip out (with its own name and dates) or the destination's own.
  function areaCol(trip, g, side) {
    const col = el("div.area-col" + (side ? ".trip-out" : ""), { "data-into": side ? g.dest : null });
    if (side) {
      const nights = g.start ? M.daySpan({ day: g.start, endDay: g.end }) : 0;
      col.append(el("div.area-col-head", { draggable: canDrag() ? "true" : null, "data-dest": g.dest }, el("h3", { text: g.dest }),
        el("span.dim", { text: !g.start ? i18n.t("No dates yet") : destRange(g) + " · " + (nights ? i18n.tn(nights, "1 night", "{n} nights") : i18n.t("Day trip")) })));
    }
    const ctx = { area: true };
    // One stay over the destination's own dates: its dates would only repeat
    // the heading's, so under it go just its check-in and check-out.
    const one = g.stays && g.stays.length === 1 && g.stays[0].day === g.start && (g.stays[0].endDay || g.stays[0].day) === g.end;
    if (g.stays && g.stays.length) col.append(el("h4.slot", { text: i18n.t("Stay") }), cards(trip, g.stays, one ? { area: true, sameDates: true } : ctx));
    const byDay = new Map();
    for (const p of g.places.filter((x) => x.day)) byDay.set(p.day, (byDay.get(p.day) || []).concat(p));
    for (const [day, list] of byDay) col.append(el("h4.slot", {}, el("a.day-open", { href: dayHref(trip, day), title: i18n.t("Open this day") }, el("span", { text: dayLabel(day) }), icon("next", "day-open-ic"))), cards(trip, list, { area: true, day }));
    const rest = g.places.filter((x) => !x.day);
    if (rest.length) col.append(el("h4.slot", { text: byDay.size || (g.stays && g.stays.length) ? i18n.t("Any day") : i18n.t("Places") }), cards(trip, rest, ctx));
    if (col.childElementCount === (side ? 1 : 0)) col.append(el("p.dim.slot-empty", { text: i18n.t("Nothing here yet.") }));
    if (!side && g.side && g.side.length) col.classList.add("main");
    if (!side && rest.length > 14) col.classList.add("wide");
    return col;
  }

  // A destination's run of days starts with its name and dates.
  function destBand(g) {
    const nights = g.start ? M.daySpan({ day: g.start, endDay: g.end }) : 0;
    return el("div.dest-band", {}, icon("pin"),
      el("h2", { text: g.again ? i18n.t("{name}, again", { name: g.dest }) : g.dest }),
      el("span.dim", { text: destRange(g) + (nights ? " · " + i18n.tn(nights, "1 night", "{n} nights") : "") }));
  }
  // Its places with no day yet, folded to a line until opened (kept on this device).
  const destKey = (trip, name) => trip.id + "|" + name;
  function anyDay(trip, g) {
    // They start open, as a spreadsheet's columns.
    const k = destKey(trip, g.dest);
    const open = !view.destShut.includes(k);
    const flip = () => {
      view.destShut = open ? view.destShut.concat(k).slice(-50) : view.destShut.filter((x) => x !== k);
      remember();
      render();
    };
    const n = g.places.length;
    const head = el("div.group-head", {},
      n ? el("h2", {}, el("button.fold", { type: "button", "aria-expanded": String(open), onclick: flip }, el("span.fold-title", { text: g.title }), el("span.count", { text: String(n) }), icon("chevron")))
        : el("h2", { text: g.title }),
      mayEdit(trip) ? el("button.icon-btn.small", { type: "button", "aria-label": i18n.t("Add a place to {title}", { title: g.title }),
        onclick: (e) => V.openPlace(null, trip, { dest: g.dest }, e.currentTarget) }, icon("plus")) : null);
    const box = el("section.group.dest-any" + (open ? ".open" : ""), { "data-drop": g.id }, head);
    if (!n) box.append(el("p.dim.slot-empty", { text: i18n.t("Places near {name} without a day show here.", { name: g.dest }) }));
    else if (open) box.append(cards(trip, g.places, g));
    else {
      const names = g.places.slice(0, 3).map((p) => p.name);
      box.append(el("p.dim.peek", { text: n > 3 ? i18n.tn(n - 3, "{names} and 1 more", "{names} and {n} more", { names: names.join(", ") }) : names.join(", ") }));
    }
    return box;
  }
  function group(trip, g, wx) {
    if (g.kind === "dest") return destBand(g);
    if (g.kind === "any") return anyDay(trip, g);
    const isDay = !!g.day;
    const title = isDay ? (trip.start ? i18n.t("Day {n} · {date}", { n: M.dayIndex(trip, g.day), date: dayLabel(g.day) }) : dayLabel(g.day)) : g.title;
    const head = el("div.group-head", {},
      isDay ? el("h2", {}, el("a.day-open", { href: dayHref(trip, g.day), title: i18n.t("Open this day") }, el("span", { text: title }), icon("next", "day-open-ic"))) : el("h2", {}, title),
      isDay && wx && wx[g.day] ? wxChip(wx[g.day]) : null,
      el("span.count", { text: String(g.places.length) }),
      mayEdit(trip) ? el("button.icon-btn.small", { type: "button", "aria-label": i18n.t("Add a place to {title}", { title: title }),
        onclick: (e) => V.openPlace(null, trip, { day: g.day || "" }, e.currentTarget) }, icon("plus")) : null);
    const box = el("section.group", {}, head);
    // On a wide screen days run on without a band for each destination, so each day names its own.
    if (isDay && g.dest) box.prepend(el("p.group-dest", { text: g.dest }));
    box.dataset.drop = g.id;
    if (isDay) {
      const lands = g.lands || [];
      if (!g.slots.length && !lands.length) box.append(el("p.dim.slot-empty", { text: i18n.t("Free day") }));
      // Every slot is drawn, so a place can be dropped into an empty one;
      // the empty ones show only while dragging.
      const have = new Map(g.slots.map((s) => [s.id, s]));
      for (const [id, t] of M.SLOTS.concat([["any", i18n.t("Any time")]])) {
        const s = have.get(id);
        const here = lands.filter((j) => (j.arriveTime ? M.slotOf({ time: j.arriveTime }) : "any") === id);
        box.append(el("div.slot-box" + (s || here.length ? "" : ".drop-only"), { "data-slot": id }, el("h3.slot", { text: t }), cards(trip, s ? s.places : [], g, here)));
      }
    } else if (g.parts) {
      for (const part of g.parts) box.append(el("h3.slot", { text: part.dest || i18n.t("No destination") }), cards(trip, part.places, g));
    } else if (g.places.length) {
      box.append(cards(trip, g.places, g));
    } else {
      box.append(el("p.dim.slot-empty", { text: i18n.t("Places without a day land here.") }));
    }
    return box;
  }

  // ---------- Drag and drop (mouse) ----------
  // Dropping a card on another group changes its day (and time slot), or
  // in Destination, its destination.
  const canDrag = () => window.matchMedia("(pointer: fine)").matches && mayEdit(findTrip(view.trip));
  const SLOT_TIME = { morning: "09:00", afternoon: "14:00", evening: "19:00" };
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
  const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
  function movePlace(p, groupId, slot) {
    const before = JSON.stringify([p.day, p.endDay, p.time, p.endTime, p.dest]);
    undoable(i18n.t("Moved {name}.", { name: p.name }), () => shift(p, groupId, slot));
    if (JSON.stringify([p.day, p.endDay, p.time, p.endTime, p.dest]) === before) $("toast").hidden = true;
  }
  function shift(p, groupId, slot) {
    if (groupId !== p.day) delete p.order;
    // "any:<name>": no day, in that destination.
    if (groupId === "nodate" || groupId.startsWith("any:")) {
      delete p.day; delete p.endDay; delete p.time; delete p.endTime;
      if (groupId !== "nodate") M.setDest(findTrip(p.trip), p, groupId.slice(4));
    } else {
      // A place over several days moves as a whole: it starts on the day it's dropped on.
      if (p.endDay) p.endDay = M.addDays(groupId, M.daySpan(p));
      p.day = groupId;
      // A stay keeps its check-out; the slot sets its check-in.
      if (M.isStay(p)) { if (slot === "any") delete p.time; else if (slot && (!p.time || M.slotOf(p) !== slot)) p.time = SLOT_TIME[slot]; }
      else if (slot === "any") { delete p.time; delete p.endTime; }
      else if (slot && (!p.time || M.slotOf(p) !== slot)) {
        const len = p.time && p.endTime ? mins(p.endTime) - mins(p.time) : 0;
        p.time = SLOT_TIME[slot];
        if (len > 0 && mins(p.time) + len < 24 * 60) p.endTime = hhmm(mins(p.time) + len); else delete p.endTime;
      }
    }
    p.updatedAt = new Date().toISOString();
  }
  let dragging = null;
  function wireDrag(main) {
    main.addEventListener("dragstart", (e) => {
      const card = e.target.closest && e.target.closest(".card[draggable=true]");
      if (!card) return;
      dragging = card.dataset.id;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", card.querySelector(".card-name").textContent);
      requestAnimationFrame(() => { document.body.classList.add("dragging"); card.classList.add("lifted"); });
    });
    main.addEventListener("dragend", () => {
      dragging = null;
      document.body.classList.remove("dragging");
      main.querySelectorAll(".lifted, .drop-over").forEach((n) => n.classList.remove("lifted", "drop-over"));
    });
    const target = (e) => e.target.closest && (e.target.closest(".slot-box") || e.target.closest("[data-drop]"));
    main.addEventListener("dragover", (e) => {
      if (!dragging) return;
      const t = target(e);
      main.querySelectorAll(".drop-over").forEach((n) => { if (n !== t) n.classList.remove("drop-over"); });
      if (!t) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      t.classList.add("drop-over");
    });
    main.addEventListener("drop", (e) => {
      const t = dragging && target(e);
      if (!t) return;
      e.preventDefault();
      const p = V.doc.places.find((x) => x.id === dragging);
      const grp = t.closest("[data-drop]");
      if (p && grp && picked && picked.has(p.id) && picked.size > 1) moveMany(grp.dataset.drop, t.dataset.slot || "");
      else if (p && grp) movePlace(p, grp.dataset.drop, t.dataset.slot || "");
    });
  }

  // Settings' View sheet: a card's category as an icon, its name or both;
  // its importance as the colour on its edge, its name or both.
  const catWords = () => SET.get().view.cat !== "icon";
  function metaParts(p, meta) {
    const parts = SET.get().view.imp === "color" ? [] : [el("span.imp", { text: M.IMPORTANCE_LABEL.get(p.importance) })];
    if (meta.length) parts.push((parts.length ? " · " : "") + meta.join(" · "));
    return parts;
  }
  function paintView() {
    const v = SET.get().view;
    document.documentElement.dataset.cat = v.cat;
    document.documentElement.dataset.imp = v.imp;
    document.documentElement.dataset.labels = v.labels;
    document.documentElement.dataset.ratings = v.ratings;
  }
  // Gold stars, filled up to n of 5.
  // A card's rating: a star and the number, at the end of its name.
  const ratingBadge = (p) => (p.rating ? el("span.rating", { title: starsLabel(p.rating), "aria-label": starsLabel(p.rating) }, el("span.star", { text: "★", "aria-hidden": "true" }), String(p.rating)) : null);
  // A journey: its mode's icon, from → to, when it leaves and arrives, its
  // number. An overnight one lands on its arrival day as a row of its own,
  // and a change to the next leg shows how long it is.
  const MODE_ICON = { flight: "plane", train: "train", bus: "bus", ferry: "ship", other: "route" };
  // Names kept apart from the words around them (Unicode isolates), so in
  // Hebrew an English name doesn't take the arrow or a number into its run.
  const iso = (s) => "\u2068" + s + "\u2069";
  // It starts with the language's own direction mark: both names are
  // isolated, so the card's plaintext title would otherwise read as
  // left-to-right and turn Hebrew's arrow round.
  const fromTo = (p) => (i18n.dir === "rtl" ? "\u200f" : "\u200e") + i18n.t("{from} → {to}", { from: iso(p.name), to: iso(p.toName || "?") });
  const durLabel = (min) => (min < 60 ? i18n.t("{n} min", { n: min }) : i18n.t("{h} h {m} min", { h: Math.floor(min / 60), m: min % 60 }));
  function journeyParts(p) {
    const plus = p.arriveDay ? M.daySpan({ day: p.day, endDay: p.arriveDay }) : 0;
    const when = p.time || p.arriveTime ? el("span.jline", { "aria-label": i18n.t("Leaves {dep}, arrives {arr}", { dep: p.time ? hm(p.time) : "?", arr: p.arriveTime ? hm(p.arriveTime) : "?" }) },
      el("span", { text: p.time ? hm(p.time) : "" }), el("span.rail"),
      el("span", {}, p.arriveTime ? hm(p.arriveTime) : "", plus ? el("sup", { text: "+" + plus }) : null)) : null;
    return [el("span.card-name", {}, icon(MODE_ICON[p.mode] || "route", "cat"), el("span.card-title", { text: fromTo(p) })), when,
      el("span.card-meta", { text: [catWords() && M.MODE.get(p.mode), p.number && iso(p.number)].filter(Boolean).join(" · ") || null })];
  }
  function landRow(j, trip) {
    return el("li.jland", {}, el("button", { type: "button", onclick: (e) => V.openPlace(j, trip, null, e.currentTarget) },
      icon(j.mode === "flight" ? "planeLand" : MODE_ICON[j.mode] || "route"),
      el("span", {}, j.arriveTime ? el("b", { text: hm(j.arriveTime) }) : null, j.arriveTime ? " " : "",
        i18n.t("Arrive at {place}", { place: iso(j.toName || "?") }) + (j.number ? " · " + iso(j.number) : ""))));
  }
  function changeRow(j, trip) {
    const n = M.nextLeg(placesOf(trip.id), j);
    const c = n && M.connection(j, n);
    return c ? el("li.jchange", {}, icon("clock"), i18n.t("Change at {place} · {time}", { place: iso(c.at), time: durLabel(c.min) })) : null;
  }
  function cards(trip, list, g, lands) {
    // Arrivals go in among the places by time.
    const items = [];
    const left = (lands || []).slice();
    for (const p of list) {
      while (left.length && (left[0].arriveTime || "99") <= (M.timeOn(p, g.day) || "99")) items.push({ land: left.shift() });
      items.push(p);
    }
    items.push(...left.map((j) => ({ land: j })));
    return el("ul.cards", {}, items.flatMap((p) => {
      if (p.land) return [landRow(p.land, trip), changeRow(p.land, trip)].filter(Boolean);
      const journey = M.isJourney(p);
      const meta = catWords() ? [M.catName(cats(), trip, p.category)] : [];
      if (g.sameDates) { if (timeLabel(p)) meta.push(timeLabel(p)); }
      else if (view.sort !== "time" && p.day && (!g.area || p.endDay)) meta.push(daysLabel(p));
      else if (p.endDay && g.day && !["in", "out"].includes(M.stayPart(p, g.day))) meta.push(i18n.t("{n} of {total} days", { n: M.daySpan({ day: p.day, endDay: g.day }) + 1, total: M.daySpan(p) + 1 }));
      const nFiles = sees(trip, "files") ? V.filesOn(p.id).length : 0;
      const on = !!(picked && picked.has(p.id));
      const card = el("li.card" + (journey ? ".journey" : ".imp-" + p.importance) + (p.visited ? ".visited" : "") + (on ? ".picked" : ""), { "data-id": p.id, draggable: canDrag() ? "true" : null,
        onmouseenter: () => { if (sideMap()) TM.hover(p.id, true); }, onmouseleave: () => TM.hover(p.id, false) },
        picked ? el("button.tick.pick", { type: "button", "aria-pressed": String(on), "aria-label": i18n.t("Select {name}", { name: p.name }), onclick: () => pick(p.id) }, icon("check"))
          : el("button.tick", { type: "button", disabled: !mayEdit(trip), "aria-pressed": String(!!p.visited), "aria-label": p.visited ? i18n.t("Been to {name}", { name: p.name }) : i18n.t("Mark as been to {name}", { name: p.name }),
            onclick: () => { p.visited = !p.visited; p.updatedAt = new Date().toISOString(); save(); } }, icon("check")),
        el("button.card-body", { type: "button", onclick: (e) => (picked ? pick(p.id) : V.openPlace(p, trip, null, e.currentTarget)) },
          ...(journey ? journeyParts(p) : [
            el("span.card-name", {}, catMark(p.category, p.trip, "cat"), el("span.card-title", { text: p.name }), ratingBadge(p)),
            el("span.card-meta", {}, ...metaParts(p, meta),
              nFiles ? el("span.clip", { title: i18n.tn(nFiles, "1 attachment", "{n} attachments"), "aria-label": i18n.tn(nFiles, "1 attachment", "{n} attachments") }, icon("paperclip"), String(nFiles)) : null)]),
          p.note ? el("span.card-note", { text: p.note }) : null,
          !g.sameDates && (journey ? p.time : timeLabel(p, g.day)) ? el("span.card-time", { text: journey ? [p.time, p.arriveTime].filter(Boolean).map(hm).join("–") : timeLabel(p, g.day) }) : null));
      // A change to the next leg, when this one lands the same day.
      return journey && !p.arriveDay && view.sort === "time" ? [card, changeRow(p, trip)].filter(Boolean) : [card];
    }));
  }
  function goUp(parent) {
    const trail = (history.state && history.state.trail) || [], d = depthOf(parent);
    for (let k = trail.length - 1; k >= 0; k--) {
      if (trail[k] === parent) { history.go(k - trail.length); return; }
      if (depthOf(trail[k]) <= d) break;
    }
    go(parent);
  }

  // ---------- Routing ----------
  function render() {
    stamp();
    const before = tabBefore();
    paint();
    paintPicking();
    tabAfter(before);
  }
  function paint() {
    const sm = /^#\/settings(?:\/(.+))?$/.exec(location.hash);
    const settings = !!sm;
    const jm = /^#\/join\/([\w-]+)\/([\w-]+)(?:\/([\w.:-]+))?/.exec(location.hash);
    const pm = /^#\/p\/([\w-]+)(?:\/([\w.:-]+))?/.exec(location.hash);
    const m = /^#\/trip\/([\w-]+)(?:\/(map|expenses|files|share|today)(?:\/(\d{4}-\d\d-\d\d))?)?/.exec(location.hash);
    const trip = m ? findTrip(m[1]) : null;
    $("settingsBtn").hidden = settings || !!m || /^#\/p\//.test(location.hash);
    if (m && !trip) { go("#/", true); return; }
    if (trip && (m[2] === "expenses" || m[2] === "files") && !sees(trip, m[2])) { go("#/trip/" + trip.id, true); return; }
    if (trip && m[2] === "today" && !(m[3] && M.isDay(m[3])) && !underWay(trip)) { go("#/trip/" + trip.id, true); return; }
    if (trip && m[2] === "today") view.day = m[3] && M.isDay(m[3]) ? m[3] : today();
    if ((trip && trip.id) !== view.trip) { picked = null; view.pick = null; view.sel = null; view.mapDay = null; view.trip = trip ? trip.id : null; }
    view.mode = trip && m[2] ? m[2] : "board";
    const onMap = view.mode === "map";
    $("mapView").hidden = !mapOn();
    document.body.classList.toggle("desk", deskTrip());
    document.body.classList.toggle("land", !!trip && land() && view.mode !== "share");
    document.querySelectorAll(".bar > .controls").forEach((c) => c.remove());
    document.body.classList.toggle("side-map", sideMap());
    document.documentElement.dataset.look = "list";
    document.documentElement.dataset.rows = "expanded";
    paintSide(deskTrip() ? trip : null);
    paintTripBar(view.mode === "share" ? null : trip);
    V.paintOfflineBadge();
    V.paintSyncBadge();
    $("shareTrip").hidden = !trip || view.mode === "share";
    $("viewTrip").hidden = !trip || ["share", "expenses", "files"].includes(view.mode);
    paintView();
    $("app").hidden = onMap;
    document.body.classList.toggle("on-map", onMap);
    if (onMap) {
      document.body.classList.add("on-board"); document.body.classList.remove("on-home");
      $("title").textContent = trip.name;
      $("back").hidden = false;
      $("newTrip").hidden = true;
      $("editTrip").hidden = !mayEdit(trip);
      $("fab").hidden = !!view.pick || !mayEdit(trip);
      V.showMap(trip);
      return;
    }
    const main = $("app");
    const y = main.dataset.trip === view.trip + view.mode ? scrollTop() : 0;
    main.dataset.trip = view.trip + view.mode;
    main.replaceChildren();
    document.body.classList.toggle("on-board", !!trip);
    document.body.classList.toggle("on-home", !trip && !settings && !jm && !pm);
    document.body.classList.toggle("on-settings", settings);
    $("newTrip").hidden = !!(trip || settings || jm || pm);
    $("back").hidden = !trip;
    $("editTrip").hidden = !trip || !mayEdit(trip) || view.mode === "share";
    $("fab").hidden = !trip || !mayEdit(trip) || view.mode === "share";
    if (jm) { $("back").hidden = false; V.renderJoin(main, jm[1], jm[2], jm[3]); }
    else if (pm) { $("back").hidden = false; V.renderPublished(main, pm[1], pm[2]); }
    else if (settings) { $("back").hidden = false; V.renderSettings(main, sm[1] || ""); }
    else if (trip && view.mode === "expenses") V.renderExpenses(main, trip);
    else if (trip && view.mode === "files") V.renderFiles(main, trip);
    else if (trip && view.mode === "share") V.renderShare(main, trip);
    else if (trip && view.mode === "today") renderToday(main, trip);
    else if (trip) renderBoard(main, trip); else renderHome(main);
    $("fab").setAttribute("aria-label", view.mode === "expenses" ? i18n.t("Add an expense") : view.mode === "files" ? i18n.t("Add an attachment") : i18n.t("Add a place"));
    if (view.mode !== "share") main.classList.remove("share-page");
    main.classList.toggle("today-page", !!trip && view.mode === "today");
    if (view.mode !== "files") { main.ondragover = main.ondragleave = main.ondrop = null; main.classList.remove("file-over"); }
    if (deskTrip()) main.scrollTop = y; else window.scrollTo(0, y);
    if (trip && sideMap()) V.showMap(trip);
  }

  // Swiping sideways on the bottom bar moves between a trip's tabs; on the
  // Plan's page it moves between its views (Time, Destination, ...), in
  // the order the switch shows them. Nowhere else, so the page never
  // changes tab under a finger. Not from a screen edge (the system's
  // back), over a dialog, a field, the map, a row that scrolls sideways,
  // or while text is selected.
  function wireSwipe() {
    let s = null;
    const sideways = (n) => {
      for (; n && n !== document.body; n = n.parentElement) {
        if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
      }
      return false;
    };
    document.addEventListener("touchstart", (e) => {
      s = null;
      const t = e.touches[0], at = e.target;
      if (e.touches.length > 1 || !view.trip || view.mode === "share" || document.querySelector("dialog[open]")) return;
      if (t.clientX < 24 || t.clientX > window.innerWidth - 24) return;
      const bar = !!at.closest("#bottomBar");
      if (bar && document.body.classList.contains("land")) return;
      if (!bar && (!["board", "today"].includes(view.mode) || view.pick || at.closest("#mapView") || at.closest("input, textarea, select, [contenteditable]") || sideways(at))) return;
      s = { x: t.clientX, y: t.clientY, at: e.timeStamp, bar };
    }, { passive: true });
    document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) s = null; }, { passive: true });
    document.addEventListener("touchcancel", () => { s = null; }, { passive: true });
    document.addEventListener("touchend", (e) => {
      if (!s) return;
      const t = e.changedTouches[0], bar = s.bar;
      const step = M.swipeStep(t.clientX - s.x, t.clientY - s.y, e.timeStamp - s.at, i18n.dir === "rtl");
      s = null;
      const sel = window.getSelection();
      if (!step || (sel && !sel.isCollapsed)) return;
      const trip = findTrip(view.trip);
      if (!trip) return;
      if (!bar) {
        if (view.mode === "today") {
          const to = document.querySelectorAll(".day-steps .day-step")[step > 0 ? 1 : 0];
          if (to && to.href) go(to.getAttribute("href"));
          return;
        }
        if (view.mode !== "board") return;
        const sorts = sortsOf(trip), i = sorts.findIndex(([id]) => id === view.sort);
        const next = i < 0 ? null : sorts[i + step];
        if (next) pickSort(next[0], document.querySelector(".seg.sorts"));
        return;
      }
      const tabs = tripTabs(trip);
      const i = tabs.findIndex(([mode]) => mode === view.mode);
      const next = i < 0 ? null : tabs[i + step];
      if (!next) return;
      view.pick = null;
      go("#/trip/" + trip.id + next[3]);
    }, { passive: true });
  }
  // The long press and right-click menus: a trip's on Home, a destination's
  // on the Plan. Delete asks first (confirmDelete), then the toast offers Undo.
  function holdMenus() {
    // Plan › Destination: a destination's name gets Set the day for all,
    // Take out (when it's inside another) and Add a place.
    qHeld.push(onHold(".area-head[data-dest], .area-col-head[data-dest]", (head, x, y, keyboard) => {
      const trip = findTrip(view.trip), name = head.dataset.dest;
      if (!trip || !mayEdit(trip) || !trip.destinations.includes(name)) return false;
      const out = head.closest(".trip-out"), parent = out && out.parentElement.closest("[data-into]");
      const inside = !!(parent && parent.dataset.into);
      return openQuick(head, name, [
        ["calendar", i18n.t("Set the days for all"), () => openDestDay(head, trip, name)],
        inside ? ["arrowUp", i18n.t("Remove from {name}", { name: inside && parent.dataset.into }), () => setDestIn(trip, name, "")] : null,
        ["plus", i18n.t("Add a place"), () => V.openPlace(null, trip, { dest: name }, head)],
      ].filter(Boolean), x, y, keyboard);
    }));
    qHeld.push(onHold(".area[data-area=nodest] > .area-head", (head, x, y, keyboard) => {
      const trip = findTrip(view.trip);
      if (!trip || !mayEdit(trip)) return false;
      return openQuick(head, i18n.t("No destination"), [
        ["calendar", i18n.t("Set the days for all"), () => openDestDay(head, trip, null)],
        ["pin", i18n.t("Set the destination for all"), () => openSetDest(head, trip)],
      ], x, y, keyboard);
    }));
    qHeld.push(onHold(".trip-card[data-trip]", (card, x, y, keyboard) => {
      const trip = findTrip(card.dataset.trip);
      if (!trip) return false;
      const edit = mayEdit(trip);
      return openQuick(card, trip.name, [
        edit ? ["pencil", i18n.t("Edit"), () => V.openTrip(trip, card)] : null,
        ["copy", i18n.t("Duplicate"), () => V.openDup(trip, card)],
        edit ? ["trash", i18n.t("Delete"), async () => { if (await confirmDelete(i18n.t("Delete {name}?", { name: trip.name }), card)) V.deleteTrip(trip); }, true] : null,
      ].filter(Boolean), x, y, keyboard);
    }));
  }

  // Picking places on the Plan: a long press or right-click on a place
  // starts it; then a tap adds or drops a place, and the bar at the bottom
  // moves them all (to a day and time, a category or an importance, by
  // what the Plan is sorted by) or deletes them.
  let picked = null;
  function paintPicking() {
    if (picked && (view.mode !== "board" || !findTrip(view.trip))) picked = null;
    if (picked) for (const id of [...picked]) if (!V.doc.places.some((p) => p.id === id)) picked.delete(id);
    if (picked && !picked.size) picked = null;
    document.body.classList.toggle("picking", !!picked);
    $("selectBar").hidden = !picked;
    if (picked) $("selectCount").textContent = i18n.tn(picked.size, "1 selected", "{n} selected");
  }
  function pick(id) {
    if (!picked) picked = new Set();
    if (picked.has(id)) picked.delete(id); else picked.add(id);
    // Dropping the last one ends picking before the cards are drawn, so their ticks are for "been" again.
    if (!picked.size) picked = null;
    render();
  }
  const stopPicking = () => { picked = null; render(); };
  const pickedPlaces = () => V.doc.places.filter((p) => picked && picked.has(p.id));
  function placePicking() {
    // A long press (touch) picks the place at once; a right-click or the
    // menu key opens Select, Edit and Delete. While picking, either adds or
    // drops it.
    qHeld.push(onHold(".groups .card[data-id]", (card, x, y, keyboard, touch) => {
      const trip = findTrip(view.trip), p = V.doc.places.find((q) => q.id === card.dataset.id);
      if (!trip || !p) return false;
      const edit = mayEdit(trip);
      if (edit && (touch || picked)) { pick(p.id); return true; }
      const onMap = p.lat != null ? [["pin", i18n.t("Show on map"), () => showOnMap(trip, p)]] : [];
      if (!edit) return onMap.length ? openQuick(card, p.name, onMap, x, y, keyboard) : false;
      return openQuick(card, p.name, [
        ["check", i18n.t("Select"), () => pick(p.id)],
        ...onMap,
        ["pencil", i18n.t("Edit"), () => V.openPlace(p, trip, null, card.querySelector(".card-body"))],
        ["trash", i18n.t("Delete"), async () => {
          if (await confirmDelete(i18n.t("Delete {name}?", { name: p.name }), card))
            undoable(i18n.t("Deleted {name}.", { name: p.name }), () => { V.doc.places = V.doc.places.filter((x) => x !== p); });
        }, true],
      ], x, y, keyboard);
    }));
    $("selectDone").addEventListener("click", stopPicking);
    $("selectMove").addEventListener("click", (e) => openMove(e.currentTarget));
    $("selectDelete").addEventListener("click", async (e) => {
      const list = pickedPlaces();
      if (!list.length || !await confirmDelete(i18n.tn(list.length, "Delete 1 place?", "Delete {n} places?"), e.currentTarget)) return;
      const ids = new Set(list.map((p) => p.id));
      picked = null;
      undoable(i18n.tn(list.length, "Deleted 1 place.", "Deleted {n} places."), () => { V.doc.places = V.doc.places.filter((x) => !ids.has(x.id)); });
    });
    document.addEventListener("keydown", (e) => { if (picked && e.key === "Escape" && !document.querySelector("dialog[open]")) stopPicking(); });
  }
  // On a computer with the map beside the Plan it's shown there; otherwise
  // the Map tab opens on it.
  function showOnMap(trip, p) {
    view.flyTo = p.id;
    view.sel = p.id;
    if (view.mapDay && !M.onDay(p, view.mapDay)) view.mapDay = null;
    if (sideMap()) render();
    else go("#/trip/" + trip.id + "/map");
  }
  function moveMany(groupId, slot) {
    const list = pickedPlaces();
    closeSheet($("moveSheet"));
    picked = null;
    if (!list.length) return render();
    undoable(i18n.tn(list.length, "Moved 1 place.", "Moved {n} places."), () => list.forEach((p) => shift(p, groupId, slot)));
  }
  // Every place in a destination (Plan › Destination's grouping, its
  // stays and journeys left as they are) onto one day, or off any day. A
  // destination with no dates of its own gets that day, so it shows as a
  // day trip on it.
  function destPlaces(trip, name) {
    // No name: the No destination block.
    const find = (list) => { for (const g of list) { if (name ? g.dest === name : g.id === "nodest") return g; const s = find(g.side || []); if (s) return s; } return null; };
    const g = find(M.board(trip, placesOf(trip.id), "area"));
    return g ? g.places.filter((p) => !M.isJourney(p) && !M.isStay(p)) : [];
  }
  // Set the days for everything in a destination: one day moves it all to
  // that day; a range makes those the destination's dates and leaves what's
  // already on one of them there, the rest on its first day.
  function openDestDay(from, trip, name) {
    const list = destPlaces(trip, name);
    $("moveTitle").textContent = i18n.t("Set the days for {name}", { name: name || i18n.t("No destination") });
    const box = $("moveList");
    box.replaceChildren();
    document.querySelectorAll(".move-hint").forEach((n) => n.remove());
    if (!list.length) { box.append(el("p.dim", { text: i18n.t("Nothing here yet.") })); openSheet($("moveSheet"), from); return; }
    const hint = el("p.dim.move-hint", { text: i18n.t("Tap a day, then the last day for more than one. Tap it again for just that day.") });
    let first = null;
    const go = (a, b) => {
      closeSheet($("moveSheet"));
      if (a !== "nodate" && b < a) [a, b] = [b, a];
      const one = a === "nodate" || a === b;
      const moving = one ? list : list.filter((p) => !(M.isDay(p.day) && p.day >= a && p.day <= b));
      if (!name && !moving.length) return;
      undoable(moving.length ? i18n.tn(moving.length, "Moved 1 place.", "Moved {n} places.") : i18n.t("{name} has new dates.", { name }), () => {
        moving.forEach((p) => shift(p, a, ""));
        if (a === "nodate" || !name) return;
        const t = findTrip(trip.id), info = (t.destInfo || {})[name] || {};
        t.destInfo = { ...(t.destInfo || {}), [name]: { ...info, start: a, end: b } };
        t.updatedAt = new Date().toISOString();
      });
    };
    const pick = (day, row) => {
      if (!first) {
        first = day;
        row.classList.add("on");
        row.setAttribute("aria-pressed", "true");
        hint.textContent = i18n.t("Now the last day, or the same day again for just that one.");
        return;
      }
      go(first, day);
    };
    box.before(hint);
    for (const day of M.tripDays(trip, placesOf(trip.id))) {
      const row = el("button.move-to", { type: "button", "aria-pressed": "false" },
        el("span", { text: trip.start ? i18n.t("Day {n} · {date}", { n: M.dayIndex(trip, day), date: dayLabel(day) }) : dayLabel(day) }));
      row.addEventListener("click", () => pick(day, row));
      box.append(row);
    }
    box.append(el("button.move-to", { type: "button", onclick: () => go("nodate", "nodate") }, el("span", { text: i18n.t("No date") })));
    openSheet($("moveSheet"), from);
  }
  // Everything in No destination into one destination. Its dates grow to
  // take in their days, or they'd only fall back out by their dates.
  function openSetDest(from, trip) {
    const g = M.board(trip, placesOf(trip.id), "area").find((x) => x.id === "nodest");
    const list = g ? g.places.concat(g.stays || []).filter((p) => !M.isJourney(p)) : [];
    $("moveTitle").textContent = i18n.t("Set the destination for all");
    const box = $("moveList");
    box.replaceChildren();
    document.querySelectorAll(".move-hint").forEach((n) => n.remove());
    if (!list.length) box.append(el("p.dim", { text: i18n.t("Nothing here yet.") }));
    else for (const name of trip.destinations) box.append(el("button.move-to", { type: "button", onclick: () => {
      closeSheet($("moveSheet"));
      undoable(i18n.tn(list.length, "Moved 1 place to {to}.", "Moved {n} places to {to}.", { to: name }), () => {
        const t = findTrip(trip.id), stamp = new Date().toISOString();
        for (const p of list) { p.dest = name; p.updatedAt = stamp; }
        const days = list.flatMap((p) => [p.day, p.endDay]).filter(M.isDay).sort();
        const info = (t.destInfo || {})[name] || {};
        if (days.length && info.start) {
          const start = days[0] < info.start ? days[0] : info.start, end = days[days.length - 1] > info.end ? days[days.length - 1] : info.end;
          if (start !== info.start || end !== info.end) { t.destInfo = { ...t.destInfo, [name]: { ...info, start, end } }; t.updatedAt = stamp; }
        }
      });
    } }, icon("pin", "cat"), el("span", { text: name })));
    openSheet($("moveSheet"), from);
  }
  function setDestIn(trip, name, to) {
    undoable(to ? i18n.t("{name} is inside {to} now.", { name, to }) : i18n.t("{name} has a block of its own now.", { name }), () => {
      const t = findTrip(trip.id);
      t.destInfo = { ...(t.destInfo || {}), [name]: { ...((t.destInfo || {})[name] || {}), in: to } };
      t.updatedAt = new Date().toISOString();
    });
  }
  // Where the picked places can go: the trip's days (with a time of day).
  function openMove(from) {
    const trip = findTrip(view.trip), n = picked ? picked.size : 0;
    if (!trip || !n) return;
    $("moveTitle").textContent = i18n.tn(n, "Move 1 place", "Move {n} places");
    document.querySelectorAll(".move-hint").forEach((n) => n.remove());
    const row = (label, ico, go) => el("button.move-to", { type: "button", onclick: go }, ico ? icon(ico, "cat") : null, el("span", { text: label }));
    const box = $("moveList");
    box.replaceChildren();
    let slot = "";
    const slots = [["", i18n.t("Keep the time")]].concat(M.SLOTS.map(([id, t]) => [id, t]), [["any", i18n.t("Any time")]]);
    const seg = el("div.seg.move-slots", { role: "radiogroup", "aria-label": i18n.t("Time of day") }, slots.map(([id, t]) =>
      el("button", { type: "button", role: "radio", "aria-checked": String(id === slot), text: t, onclick: (e) => {
        slot = id;
        seg.querySelectorAll("[role=radio]").forEach((b) => { b.setAttribute("aria-checked", String(b === e.currentTarget)); b.tabIndex = b === e.currentTarget ? 0 : -1; });
      } })));
    box.append(seg);
    for (const day of M.tripDays(trip, placesOf(trip.id))) {
      box.append(row(trip.start ? i18n.t("Day {n} · {date}", { n: M.dayIndex(trip, day), date: dayLabel(day) }) : dayLabel(day), null, () => moveMany(day, slot)));
    }
    box.append(row(i18n.t("No date"), null, () => moveMany("nodate", "")));
    openSheet($("moveSheet"), from);
  }

  // What the + (or the side bar's Add) adds on the tab you're on.
  function addHere(from) {
    const trip = findTrip(view.trip), mode = view.mode;
    if (mode === "files") { $("addKindSheet").again = () => (view.mode === "files" ? addHere() : false); openSheet($("addKindSheet"), from); }
    else if (mode === "expenses") V.openExpense(null, trip, from);
    else V.openPlace(null, trip, mode === "today" ? { day: view.day || today() } : null, from);
  }
  function start(ctx) {
    begin(ctx);
    window.Keel.place.sideRows(".seg, .filters, .map-days, .art-row");
    pressBounce();
    quickMenus();
    holdMenus();
    placePicking();
    $("selectDone").append(icon("x"));
    $("selectDelete").prepend(icon("trash"));
    $("back").append(icon("back", "icon-back"));
    for (const b of document.querySelectorAll(".page-back")) b.append(icon("back", "icon-back"), icon("x", "icon-x"));
    for (const n of document.querySelectorAll("[data-icon]")) n.prepend(icon(n.dataset.icon));
    $("editTrip").append(icon("pencil"));
    $("shareTrip").append(icon("users"));
    $("viewTrip").append(icon("sliders"));
    $("viewSheet").again = () => { if ($("viewTrip").hidden) return false; $("viewTrip").click(); };
    $("viewTrip").addEventListener("click", (e) => {
      const v = SET.get().view;
      $("viewCat").value = v.cat; $("viewImp").value = v.imp; $("viewLabels").value = v.labels; $("viewRatings").value = v.ratings;
      // The cards' part where there are cards, the map's where there's a map (both beside each other on a computer).
      $("viewCards").hidden = view.mode === "map";
      $("viewMapPart").hidden = !mapOn();
      openSheet($("viewSheet"), e.currentTarget);
    });
    $("viewCat").addEventListener("change", (e) => { SET.setView({ cat: e.target.value }); render(); });
    $("viewImp").addEventListener("change", (e) => { SET.setView({ imp: e.target.value }); render(); });
    $("viewLabels").addEventListener("change", (e) => { SET.setView({ labels: e.target.value }); paintView(); });
    $("viewRatings").addEventListener("change", (e) => { SET.setView({ ratings: e.target.value }); paintView(); });
    $("shareTrip").addEventListener("click", () => { view.sharePerson = null; go("#/trip/" + view.trip + "/share"); });
    $("fab").append(icon("plus"));
    for (const [id, name] of [["addKindFile", "file"], ["addKindLink", "link"], ["addKindNote", "note"]]) $(id).querySelector(".xrow-ic").append(icon(name));
    $("linkOpen").prepend(icon("external"));
    $("settingsBtn").append(icon("gear"));
    $("updateClose").append(icon("x"));
    V.mapButtons();
    $("offlineBadge").prepend(icon("check"));
    $("newTrip").append(icon("plus"), el("span.btn-label", { text: i18n.t("New trip") }));
    $("newTrip").addEventListener("click", (e) => V.openTrip(null, e.currentTarget));
    $("settingsBtn").addEventListener("click", () => { view.settingsQ = ""; go("#/settings"); });
    $("back").addEventListener("click", () => { const sp = /^#\/settings\/(.+)$/.exec(location.hash);
      if (view.mode === "share" && view.trip) { goUp("#/trip/" + view.trip); return; }
      // Settings' list is beside its pages on a computer, so a top page steps back to Home.
      goUp(sp && (V.settingsParent(sp[1]) || !DESK.matches) ? "#/settings" + (V.settingsParent(sp[1]) ? "/" + V.settingsParent(sp[1]) : "") : "#/"); });
    $("editTrip").addEventListener("click", (e) => V.openTrip(findTrip(view.trip), e.currentTarget));
    // The + itself stays put; its icon swells and flashes green, like a tab's.
    $("fab").addEventListener("click", (e) => {
      const fab = e.currentTarget;
      swell(fab.firstChild);
      if (!lessMotion() && fab.animate) fab.animate([{ color: getComputedStyle(fab).getPropertyValue("--tab-on") }, { color: getComputedStyle(fab).color }],
        { duration: 600, easing: "ease-in" });
    });
    // What the + opens comes up at once, with the swell under it.
    $("fab").addEventListener("click", (e) => addHere(e.currentTarget));
    $("deskFold").append(icon("chevron"));
    $("deskFold").addEventListener("click", foldMap);
    if (window.ResizeObserver) new ResizeObserver(fitFold).observe($("app"));
    $("deskSplit").setAttribute("aria-label", i18n.t("Drag to share the width between the plan and the map"));
    wireSplit();
    DESK.addEventListener("change", () => render());
    LAND.addEventListener("change", () => render());
    window.addEventListener("hashchange", () => { if (!V.takeSetupLink()) render(); });
    radioKeys();
    wireSwipe();
    if (!V.takeSetupLink()) render();
    V.takeShares();
    setTimeout(V.refreshGoogle, 2000);
    // After the sweep, which lets go of files whose trip isn't back yet.
    V.sweepFiles().then(V.startPhoneBackup).catch((e) => window.Keel.errlog.note("phone backup", String(e)));
    if (V.doc.trips.length) OFF.sweep(V.doc.trips.map((t) => t.id));
    const T = window.Tripboard;
    $("syncBadge").prepend(icon("refresh"));
    SHARE.onStatus = V.paintSyncBadge;
    if (T.sync) {
      T.sync.onStatus = () => { if (V.syncPaint) V.syncPaint(); V.paintSyncBadge(); };
      T.sync.start({ getDoc: () => V.doc, adopt, version, store: V.store, coverChanged, filesChanged: V.sweepFiles });
    }
    SHARE.onChange = () => { if (view.mode === "share") render(); };
    if (V.driveOn()) {
      // A browser that had to leave for Google's page comes back here.
      if (DRIVE.resume === "connect") setTimeout(V.connectDrive, 1500);
      else if (DRIVE.resume === "backup") setTimeout(() => V.backupToDrive(false), 3000);
      else if (DRIVE.resume === "list") { go("#/settings/drive"); setTimeout(() => V.loadDriveList(false), 1000); }
      setTimeout(V.maybeDriveBackup, 20000);
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(V.maybeDriveBackup, 5000); });
    }
    SHARE.start({ getDoc: () => V.doc, adopt, version, store: V.store, coverChanged, filesChanged: V.sweepFiles, unshared });
    updatedToast();
  }

  // The first launch of a new version says so, with the way to what changed.
  function updatedToast() {
    const v = window.Tripboard.version, KEY = "tripboard.seenVersion";
    let seen = null;
    try { seen = localStorage.getItem(KEY); localStorage.setItem(KEY, v); } catch (e) { return; }
    if (seen && seen !== v) toast(i18n.t("Updated to {version}.", { version: v }), null, { label: i18n.t("What's new"), run: () => go("#/settings/changelog") });
  }

  V.give({ start, DESK, deskTrip, mapOn, scrollTop, WX_KEY, wxOn, wxUnit, MODE_ICON, render });
})();
