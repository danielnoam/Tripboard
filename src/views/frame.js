// What's around a screen: a trip's tabs (the bar at the bottom, a computer's
// side bar), the line between the page and the map, and the moves from one
// tab or screen to the next.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const TM = window.Tripboard.map;
  const { $, el, TAB_PAGE, TAB_BUBBLE, PAGE_OUT, onSpring, lessMotion, swell, go } = UI;
  const { rangeLabel, whenLabel, view, remember, findTrip, placesOf, mayEdit, sees, coverBox, underWay } = V;

  // A trip's tabs, in the bar's order: Today sits in the middle while the
  // trip is under way (and leads back to today), or as Day while one day
  // opened from the Plan is showing.
  const tripTabs = (trip) => {
    const now = underWay(trip);
    return [["board", "list", i18n.t("Plan"), ""], ["map", "map", i18n.t("Map"), "/map"], ["today", "sun", now ? i18n.t("Today") : i18n.t("Day"), now ? "/today" : "/today/" + view.day],
      ["expenses", "wallet", i18n.t("Expenses"), "/expenses"], ["files", "paperclip", i18n.t("Attachments"), "/files"]].filter(([mode]) => (mode === "today" ? now || view.mode === "today" : sees(trip, mode)));
  };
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
    V.render();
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
        el("button.btn.primary.side-add", { type: "button", onclick: (e) => V.addHere(e.currentTarget) }, icon("plus"), el("span")),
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
  const keepSeg = (seg) => { segWas = segSpot(seg); };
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
  function goUp(parent) {
    const trail = (history.state && history.state.trail) || [], d = depthOf(parent);
    for (let k = trail.length - 1; k >= 0; k--) {
      if (trail[k] === parent) { history.go(k - trail.length); return; }
      if (depthOf(trail[k]) <= d) break;
    }
    go(parent);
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
        const sorts = V.sortsOf(trip), i = sorts.findIndex(([id]) => id === view.sort);
        const next = i < 0 ? null : sorts[i + step];
        if (next) V.pickSort(next[0], document.querySelector(".seg.sorts"));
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

  V.give({
    DESK, desk, deskTrip, LAND, land, sideMap, mapOn, scrollTop, wireSplit, fitFold, foldMap, paintSide,
    paintTripBar, keepSeg, slideSeg, tabBefore, tabAfter, goUp, wireSwipe,
  });
})();
