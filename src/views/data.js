// What every screen works on: the trips (V.doc), what's showing (view), and
// save(), which every change goes through, so the store, the screen and sync
// keep in step. Then the words and dates the screens share. It makes V,
// window.Tripboard.views: each screen's file gives V what the others use, and
// calls the others' through it, so their order in index.html doesn't matter.
(function () {
  const UI = window.Tripboard.ui;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const SET = window.Tripboard.settings;
  const { el, toast, go } = UI;
  // give() adds getters as they are, so V.doc is always the doc of now.
  const V = window.Tripboard.views = {
    give(parts) { Object.defineProperties(V, Object.getOwnPropertyDescriptors(parts)); },
  };

  // A category's mark, with the icon you picked: in your list, else the one its trip carries.
  const catMark = (id, tripId, cls) => window.Tripboard.catMark(id, tripId, cls);

  const today = () => {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  };
  const asDate = (day) => new Date(day + "T12:00:00");
  // Dates and times, in Settings › Display's clock and (in English) date order.
  const dateLang = () => { const d = SET.get().display.dates; return i18n.lang === "en" && d ? (d === "dm" ? "en-GB" : "en-US") : i18n.lang; };
  const fmt = (opts) => { const c = SET.get().display.clock; return new Intl.DateTimeFormat(dateLang(), opts.hour && c ? { ...opts, hour12: c === "12" } : opts); };
  const dayLabel = (day) => fmt({ weekday: "short", day: "numeric", month: "short" }).format(asDate(day));
  function rangeLabel(t) {
    if (!t.start) return i18n.t("No dates yet");
    const e = t.end || t.start;
    const f = fmt({ day: "numeric", month: "short", year: "numeric" });
    return f.formatRange ? f.formatRange(asDate(t.start), asDate(e)) : f.format(asDate(t.start)) + " – " + f.format(asDate(e));
  }
  function whenLabel(t) {
    const s = M.tripStatus(t, today());
    if (s === "now") return i18n.t("Under way");
    if (s === "past") return i18n.t("Been");
    if (s === "upcoming") { const n = M.daysUntil(t.start, today()); return n === 1 ? i18n.t("Tomorrow") : i18n.t("In {n} days", { n }); }
    return "";
  }
  const underWay = (trip) => M.tripStatus(trip, today()) === "now";
  const daysLabel = (p) => (p.endDay ? dayLabel(p.day) + " – " + dayLabel(p.endDay) : dayLabel(p.day));
  const hm = (t) => (SET.get().display.clock === "12" ? fmt({ hour: "numeric", minute: "2-digit" }).format(new Date("2000-01-01T" + t + ":00")) : t);
  // On a day: a stay's check-in or check-out, when it's that day. Without
  // one (sorts other than time, the map): both.
  function timeLabel(p, day) {
    if (M.isStay(p)) {
      const part = day ? M.stayPart(p, day) : null;
      const cin = p.time && part !== "out" && part !== "night" ? i18n.t("Check-in {time}", { time: hm(p.time) }) : "";
      const cout = p.endTime && part !== "in" && part !== "night" ? i18n.t("Check-out {time}", { time: hm(p.endTime) }) : "";
      // A non-breaking hyphen, so "Check-in" doesn't break over two lines.
      return [cin, cout].filter(Boolean).join(" · ").replace(/-/g, "\u2011");
    }
    return p.time ? hm(p.time) + (p.endTime ? "–" + hm(p.endTime) : "") : "";
  }
  // A destination's dates, "Feb 6 – 13", or "No dates".
  function destRange(d) {
    if (!d.start) return i18n.t("No dates");
    const f = fmt({ day: "numeric", month: "short" });
    return d.end === d.start ? f.format(asDate(d.start)) : f.formatRange ? f.formatRange(asDate(d.start), asDate(d.end)) : f.format(asDate(d.start)) + " – " + f.format(asDate(d.end));
  }

  let doc, store, saveDoc;
  const covers = new Map();
  const view = { trip: null, sort: "time", only: [], mapCats: [], stars: "", check: false, unplacedOpen: false, destShut: [], from: null, mode: "board", pick: null, sel: null, deskMap: true, split: 0 };
  try { Object.assign(view, JSON.parse(localStorage.getItem("tripboard.view") || "{}"), { trip: null }); } catch (e) { /* first visit */ }
  // The Plan goes by time or destination; category, importance, rating and
  // distance were views of their own up to 0.7, and are filters (or gone) now.
  if (view.sort !== "area") view.sort = "time";
  if (!M.STAR_FILTERS.includes(view.stars)) view.stars = "";
  view.check = view.check === true;
  const remember = () => { try { localStorage.setItem("tripboard.view", JSON.stringify({ sort: view.sort, only: view.only, mapCats: view.mapCats, stars: view.stars, check: view.check, unplacedOpen: view.unplacedOpen, destShut: view.destShut, deskMap: view.deskMap, split: view.split })); } catch (e) { /* private window */ } };

  // Another doc in this one's place (a backup restored); save() follows, as after any change.
  const setDoc = (next) => { doc = next; };
  const findTrip = (id) => doc.trips.find((t) => t.id === id);
  const placesOf = (id) => doc.places.filter((p) => p.trip === id);
  // What you may do on a trip, by its share settings (M.access).
  const meId = () => window.Tripboard.settings.get().me.id;
  const mayEdit = (trip) => !trip || M.can(trip, meId(), "edit");
  const sees = (trip, section) => !trip || M.can(trip, meId(), section);
  // A sheet for someone who can only view: its fields read-only, and its
  // Save and Delete gone. Open, Save a copy and Cancel stay.
  function lockForm(form, locked) {
    for (const n of form.querySelectorAll("input, select, textarea, button")) {
      if (n.matches("[data-close], .attached-file, #fileOpen, #fileSaveCopy")) continue;
      if (n.type === "submit" || n.classList.contains("danger")) {
        if (locked && !n.hidden) { n.hidden = true; n.dataset.lockHidden = ""; }
        else if (!locked && "lockHidden" in n.dataset) { n.hidden = false; delete n.dataset.lockHidden; }
      } else n.disabled = locked;
    }
  }
  // Every change goes through here: cleaned, stamped against the last save
  // (updatedAt, and what was deleted), kept, drawn, and sent to sync.
  let lastSaved = "{}", changes = 0;
  const version = () => changes;
  // Your place categories (Settings → Categories).
  const cats = () => M.catList((SET.get().categories || {}).list);
  window.Tripboard.catLook = (id, tripId) => M.catIconOf(cats(), tripId ? findTrip(tripId) : null, id);
  function begin(ctx) {
    ({ store, save: saveDoc } = ctx);
    doc = M.sanitizeDoc(ctx.doc);
    lastSaved = JSON.stringify(doc);
  }
  function save() {
    changes++;
    doc = M.stamp(JSON.parse(lastSaved), M.carryCats(M.sanitizeDoc(doc), cats()), undefined, SET.get().me.id);
    lastSaved = JSON.stringify(doc);
    saveDoc(doc);
    V.render();
    if (window.Tripboard.sync) window.Tripboard.sync.soon();
    if (window.Tripboard.share) window.Tripboard.share.soon();
  }
  // What a sync brought from your other devices, the AI connector or a
  // shared trip's people, as one note. It waits for an Undo note to go, so
  // a sync never takes your Undo away.
  let arrivalTimer = null;
  function tellArrivals(came) {
    const { added, updated, removed } = came;
    if (!added.length && !updated.length && !removed.length) return;
    const parts = [];
    if (added.length === 1) parts.push(i18n.t("New trip: {name}.", { name: added[0].name }));
    else if (added.length && added.length <= 3) parts.push(i18n.t("New trips: {join}.", { join: i18n.join(added.map((t) => t.name)) }));
    else if (added.length) parts.push(i18n.tn(added.length, "1 new trip.", "{n} new trips."));
    if (updated.length === 1) parts.push(i18n.t("{name} was updated.", { name: updated[0].name }));
    else if (updated.length && updated.length <= 3) parts.push(i18n.t("Updated: {join}.", { join: i18n.join(updated.map((t) => t.name)) }));
    else if (updated.length) parts.push(i18n.tn(updated.length, "1 trip was updated.", "{n} trips were updated."));
    if (removed.length === 1) parts.push(i18n.t("{name} was deleted on another device.", { name: removed[0].name }));
    else if (removed.length) parts.push(i18n.tn(removed.length, "1 trip was deleted on another device.", "{n} trips were deleted on another device."));
    const one = added.length === 1 && !updated.length && !removed.length && view.trip !== added[0].id ? added[0] : null;
    const show = () => {
      if (Date.now() < UI.undoUntil) { clearTimeout(arrivalTimer); arrivalTimer = setTimeout(show, UI.undoUntil - Date.now() + 200); return; }
      toast(parts.join(" "), null, one ? { label: i18n.t("Open"), run: () => { go("#/trip/" + one.id); } } : null);
    };
    show();
  }
  // Makes a change that Undo can take back: the whole doc as it was before.
  function undoable(text, change, after) {
    const before = JSON.stringify(doc);
    change();
    save();
    toast(text, async () => {
      doc = JSON.parse(before);
      if (after) await after();
      save();
      toast(i18n.t("Undone."));
    });
  }

  // Forward onto a sheet opens it on the same thing, if it's still there
  // (list names the doc's records; x null is a new one).
  function againOn(d, list, x, trip, open) {
    d.again = () => {
      const t = findTrip(trip.id), y = x && (doc[list] || []).find((z) => z.id === x.id);
      if (!t || (x && !y)) return false;
      open(y || null, t);
    };
  }

  const artUrl = (name) => (M.COVER_ART.includes(name) ? "assets/covers/" + name + ".svg" : null);
  async function coverUrl(trip) {
    if (!trip.cover) return null;
    if (covers.has(trip.id)) return covers.get(trip.id);
    const blob = await store.cover(trip.id);
    const url = blob ? URL.createObjectURL(blob) : null;
    covers.set(trip.id, url);
    return url;
  }
  // A cover with no photo gets one of a few tints, the same each time.
  const tint = (id) => "tint-" + ([...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 5);
  function coverBox(trip, cls) {
    const box = el("div." + cls + "." + tint(trip.id));
    coverUrl(trip).then((url) => { const src = url || artUrl(trip.art); if (src) box.append(el("img", { src, alt: "" })); });
    return box;
  }

  // Importance as a flag in its colour.
  const impFlag = (id) => icon("flag", "imp-flag imp-" + id);
  const starsLabel = (n) => i18n.tn(n, "1 star", "{n} stars");

  // Sync's side: a doc it merged comes in as it is (already stamped by
  // whichever device made each change), and a cover it fetched is redrawn.
  function adopt(next) {
    next = M.sanitizeDoc(next);
    if (JSON.stringify(next) === JSON.stringify(doc)) return;
    const came = window.Tripboard.merge.arrivals(doc, next);
    doc = next;
    lastSaved = JSON.stringify(doc);
    saveDoc(doc);
    V.render();
    tellArrivals(came);
  }
  // A shared trip that stopped being shared with you stays here, as your
  // own: you own this copy, and nobody else is on it.
  function unshared(id, why) {
    const t = findTrip(id);
    if (!t) return;
    const me = SET.get().me;
    if (t.owner !== me.id) {
      t.owner = me.id;
      t.members = [{ id: me.id, name: me.name, role: "owner" }];
      delete t.share;
    } else t.members = (t.members || []).filter((m) => m.id === me.id);
    t.updatedAt = new Date().toISOString();
    save();
    if (why === "removed" || why === "ended") toast(i18n.t("{name} isn't shared with you any more. Your copy stays here.", { name: t.name }));
  }
  function coverChanged(id) {
    if (covers.get(id)) URL.revokeObjectURL(covers.get(id));
    covers.delete(id);
    V.render();
  }

  V.give({
    catMark, today, asDate, fmt, dayLabel, rangeLabel, whenLabel, daysLabel, hm, timeLabel, destRange,
    get doc() { return doc; }, get store() { return store; }, covers, view, remember, setDoc, findTrip, placesOf,
    meId, mayEdit, sees, lockForm, version, cats, begin, save, undoable, againOn, underWay, impFlag, starsLabel,
    artUrl, coverUrl, coverBox, adopt, unshared, coverChanged,
  });
})();
