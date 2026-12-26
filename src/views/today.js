// A trip's Today (or one day of it), and the weather it and the Plan show.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const W = window.Tripboard.weather;
  const SET = window.Tripboard.settings;
  const { $, el, toast, go } = UI;
  const { catMark, today, asDate, fmt, timeLabel, view, remember, findTrip, placesOf, mayEdit, cats, save, underWay } = V;

  // One day's page, from a day's heading on the Plan.
  const dayHref = (trip, day) => "#/trip/" + trip.id + "/today" + (day === today() && underWay(trip) ? "" : "/" + day);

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
          if (view.trip === trip.id && (view.mode === "today" || (view.mode === "board" && view.sort === "time"))) V.render();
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
          el("button.btn.primary", { type: "button", text: i18n.t("Show the weather"), onclick: () => { SET.setWeather({ on: true }); V.render(); } }),
          el("button.btn.quiet", { type: "button", text: i18n.t("Not now"), onclick: () => { SET.setWeather({ on: false }); toast(i18n.t("You can turn the weather on in Settings.")); V.render(); } }))));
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
            c ? i18n.t("Change at {place} · {time}", { place: V.iso(c.at), time: V.durLabel(c.min) }) : l ? legLabel(l) : ""));
        }
        if (p.land) { list.append(V.landRow(p.land, trip)); return; }
        const isNext = p === next;
        const journey = M.isJourney(p);
        const meta = V.catWords() ? [M.catName(cats(), trip, p.category)] : [];
        if (p.endDay && !["in", "out"].includes(M.stayPart(p, day))) meta.push(i18n.t("{n} of {total} days", { n: M.daySpan({ day: p.day, endDay: day }) + 1, total: M.daySpan(p) + 1 }));
        if (timeLabel(p, day)) meta.push(timeLabel(p, day));
        const toHere = isNext && prev && !journey ? M.leg(prev, p) : null;
        const until = journey && isNext && p.day === day && p.time ? +p.time.slice(0, 2) * 60 + +p.time.slice(3) - nowMin : null;
        list.append(el("li.card" + (journey ? ".journey" : ".imp-" + p.importance) + (p.visited ? ".visited" : "") + (isNext ? ".next" : ""), { "data-id": p.id },
          el("div.card-row", {},
            el("button.tick", { type: "button", disabled: !mayEdit(trip), "aria-pressed": String(!!p.visited), "aria-label": p.visited ? i18n.t("Been to {name}", { name: p.name }) : i18n.t("Mark as been to {name}", { name: p.name }),
              onclick: () => { p.visited = !p.visited; p.updatedAt = new Date().toISOString(); save(); } }, icon("check")),
            el("button.card-body", { type: "button", onclick: (e) => V.openPlace(p, trip, null, e.currentTarget) },
              ...(journey ? V.journeyParts(p) : [
                el("span.card-name", {}, catMark(p.category, p.trip, "cat"), p.name, V.ratingBadge(p)),
                el("span.card-meta", {}, ...V.metaParts(p, meta))]),
              p.note ? el("span.card-note", { text: p.note }) : null)),
          isNext ? el("div.next-row", {},
            el("span.next-label", { text: i18n.t("Next") }),
            until != null && until > 0 && until < 24 * 60 ? el("span.jsoon", { text: i18n.t("Leaves in {time}", { time: V.durLabel(until) }) }) : null,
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
        V.cards(trip, open.slice(0, 3), {}),
        open.length > 3 ? el("button.btn.quiet", { type: "button", text: i18n.t("Show all {n}", { n: open.length }), onclick: () => {
          const k = V.destKey(trip, here);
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

  V.give({ dayHref, WX_KEY, wxOn, wxUnit, wxDays, wxChip, wxAsk, renderToday });
})();
