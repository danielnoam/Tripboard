// The start, the routing (which screen a #/… address shows) and Home. Every
// other screen is in src/views/, loaded before this. app.js calls start()
// with the loaded data.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const OFF = window.Tripboard.offline;
  const SHARE = window.Tripboard.share;
  const SET = window.Tripboard.settings;
  const DRIVE = window.Tripboard.drive;
  const { $, el, radioKeys, toast, lessMotion, swell, go, stamp, openSheet, confirmDelete, pressBounce, onHold,
    qHeld, openQuick, quickMenus } = UI;
  const { today, rangeLabel, whenLabel, view, findTrip, placesOf, mayEdit, sees, version, begin, coverBox, adopt,
    unshared, coverChanged, underWay } = V;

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
  function paintView() {
    const v = SET.get().view;
    document.documentElement.dataset.cat = v.cat;
    document.documentElement.dataset.imp = v.imp;
    document.documentElement.dataset.labels = v.labels;
    document.documentElement.dataset.ratings = v.ratings;
  }

  // ---------- Routing ----------
  function render() {
    stamp();
    const before = V.tabBefore();
    paint();
    V.paintPicking();
    V.tabAfter(before);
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
    if ((trip && trip.id) !== view.trip) { V.dropPicked(); view.pick = null; view.sel = null; view.mapDay = null; view.trip = trip ? trip.id : null; }
    view.mode = trip && m[2] ? m[2] : "board";
    const onMap = view.mode === "map";
    $("mapView").hidden = !V.mapOn();
    document.body.classList.toggle("desk", V.deskTrip());
    document.body.classList.toggle("land", !!trip && V.land() && view.mode !== "share");
    document.querySelectorAll(".bar > .controls").forEach((c) => c.remove());
    document.body.classList.toggle("side-map", V.sideMap());
    document.documentElement.dataset.look = "list";
    document.documentElement.dataset.rows = "expanded";
    V.paintSide(V.deskTrip() ? trip : null);
    V.paintTripBar(view.mode === "share" ? null : trip);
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
    const y = main.dataset.trip === view.trip + view.mode ? V.scrollTop() : 0;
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
    else if (trip && view.mode === "today") V.renderToday(main, trip);
    else if (trip) V.renderBoard(main, trip); else renderHome(main);
    $("fab").setAttribute("aria-label", view.mode === "expenses" ? i18n.t("Add an expense") : view.mode === "files" ? i18n.t("Add an attachment") : i18n.t("Add a place"));
    if (view.mode !== "share") main.classList.remove("share-page");
    main.classList.toggle("today-page", !!trip && view.mode === "today");
    if (view.mode !== "files") { main.ondragover = main.ondragleave = main.ondrop = null; main.classList.remove("file-over"); }
    if (V.deskTrip()) main.scrollTop = y; else window.scrollTo(0, y);
    if (trip && V.sideMap()) V.showMap(trip);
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
        ["calendar", i18n.t("Set the days for all"), () => V.openDestDay(head, trip, name)],
        inside ? ["arrowUp", i18n.t("Remove from {name}", { name: inside && parent.dataset.into }), () => V.setDestIn(trip, name, "")] : null,
        ["plus", i18n.t("Add a place"), () => V.openPlace(null, trip, { dest: name }, head)],
      ].filter(Boolean), x, y, keyboard);
    }));
    qHeld.push(onHold(".area[data-area=nodest] > .area-head", (head, x, y, keyboard) => {
      const trip = findTrip(view.trip);
      if (!trip || !mayEdit(trip)) return false;
      return openQuick(head, i18n.t("No destination"), [
        ["calendar", i18n.t("Set the days for all"), () => V.openDestDay(head, trip, null)],
        ["pin", i18n.t("Set the destination for all"), () => V.openSetDest(head, trip)],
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
    V.placePicking();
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
      $("viewMapPart").hidden = !V.mapOn();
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
      if (view.mode === "share" && view.trip) { V.goUp("#/trip/" + view.trip); return; }
      // Settings' list is beside its pages on a computer, so a top page steps back to Home.
      V.goUp(sp && (V.settingsParent(sp[1]) || !V.DESK.matches) ? "#/settings" + (V.settingsParent(sp[1]) ? "/" + V.settingsParent(sp[1]) : "") : "#/"); });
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
    $("deskFold").addEventListener("click", V.foldMap);
    if (window.ResizeObserver) new ResizeObserver(V.fitFold).observe($("app"));
    $("deskSplit").setAttribute("aria-label", i18n.t("Drag to share the width between the plan and the map"));
    V.wireSplit();
    V.DESK.addEventListener("change", () => render());
    V.LAND.addEventListener("change", () => render());
    window.addEventListener("hashchange", () => { if (!V.takeSetupLink()) render(); });
    radioKeys();
    V.wireSwipe();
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

  V.give({ start, render, addHere });
})();
