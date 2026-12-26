// A trip's Plan: its places by time or by destination, their cards, dragging
// them, and picking several to move or delete.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const TM = window.Tripboard.map;
  const SET = window.Tripboard.settings;
  const { $, el, segBubble, go, openSheet, closeSheet, confirmDelete, onHold, qHeld, openQuick } = UI;
  const { catMark, dayLabel, rangeLabel, whenLabel, daysLabel, hm, timeLabel, destRange, view, remember, findTrip,
    placesOf, mayEdit, sees, cats, save, undoable, coverBox, starsLabel } = V;

  // ---------- A trip's board ----------
  const SORTS = [["time", i18n.t("Time"), "calendar"], ["area", i18n.t("Destination"), "pin"]];
  const sortsOf = (trip) => SORTS.filter(([id]) => id !== "area" || trip.destinations.length);
  function pickSort(id, seg) {
    V.keepSeg(seg);
    view.sort = id;
    remember();
    V.render();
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
    V.slideSeg(controls.firstChild);
    const ask = V.wxAsk(trip);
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
    const wx = V.wxDays(trip);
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

  // ---------- By destination ----------
  // A destination's block, as in a sheet with a block for each city: its
  // stays, its days, then what has no day yet; trips out of it (a day in
  // Hiroshima from Osaka) sit beside it on a wide screen, under it on a phone.
  function area(trip, g, lone) {
    const k = destKey(trip, "area:" + (g.dest || g.id));
    // A computer has the room to show every block, so they don't fold there,
    // and a block alone on the board has nothing to fold away for.
    const folds = !V.desk() && !V.land() && !lone;
    const open = !folds || !view.destShut.includes(k);
    const flip = () => {
      view.destShut = open ? view.destShut.concat(k).slice(-50) : view.destShut.filter((x) => x !== k);
      remember();
      V.render();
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
    for (const [day, list] of byDay) col.append(el("h4.slot", {}, el("a.day-open", { href: V.dayHref(trip, day), title: i18n.t("Open this day") }, el("span", { text: dayLabel(day) }), icon("next", "day-open-ic"))), cards(trip, list, { area: true, day }));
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
      V.render();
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
      isDay ? el("h2", {}, el("a.day-open", { href: V.dayHref(trip, g.day), title: i18n.t("Open this day") }, el("span", { text: title }), icon("next", "day-open-ic"))) : el("h2", {}, title),
      isDay && wx && wx[g.day] ? V.wxChip(wx[g.day]) : null,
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
        onmouseenter: () => { if (V.sideMap()) TM.hover(p.id, true); }, onmouseleave: () => TM.hover(p.id, false) },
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
    V.render();
  }
  const dropPicked = () => { picked = null; };
  const stopPicking = () => { picked = null; V.render(); };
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
    if (V.sideMap()) V.render();
    else go("#/trip/" + trip.id + "/map");
  }
  function moveMany(groupId, slot) {
    const list = pickedPlaces();
    closeSheet($("moveSheet"));
    picked = null;
    if (!list.length) return V.render();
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

  V.give({
    sortsOf, pickSort, renderBoard, destKey, catWords, metaParts, ratingBadge, MODE_ICON, iso, durLabel,
    journeyParts, landRow, cards, paintPicking, dropPicked, placePicking, openDestDay, openSetDest, setDestIn,
  });
})();
