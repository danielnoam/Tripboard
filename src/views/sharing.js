// A trip's Sharing page, publishing it, a published trip opened from its
// link, and joining a shared one. The talking to the server is src/share.js.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const SHARE = window.Tripboard.share;
  const SET = window.Tripboard.settings;
  const { $, el, toast, armConfirm } = UI;
  const { catMark, dayLabel, rangeLabel, view, findTrip, meId, save, coverBox } = V;

  // ---------- Sharing ----------
  // A trip's share settings: what everyone gets, and anyone set apart.
  const SECTION_LABEL = () => [["expenses", i18n.t("Expenses")], ["files", i18n.t("Attachments")]];
  function personName(trip, m) {
    if (m.id === meId()) return i18n.t("You");
    return m.name || i18n.t("Someone");
  }
  function accessLabel(a) {
    const parts = [a.role === "owner" ? i18n.t("Owner") : a.role === "viewer" ? i18n.t("Can view") : i18n.t("Can edit")];
    const hidden = SECTION_LABEL().filter(([k]) => a.hide.includes(k)).map(([, l]) => l);
    if (hidden.length) parts.push(i18n.t("doesn't see {what}", { what: i18n.join(hidden) }));
    return parts.join(" · ");
  }
  function changeShare(trip, fn) {
    M.ownTrip(trip, SET.get().me);
    fn(trip);
    trip.updatedAt = new Date().toISOString();
    save();
  }
  function roleSeg(cur, options, onpick, locked) {
    return el("div.seg", { role: "radiogroup" }, options.map(([id, label]) => el("button", { type: "button", role: "radio", disabled: locked,
      "aria-checked": String(cur === id), text: label, onclick: () => onpick(id) })));
  }
  function sectionChips(hide, ontoggle, locked) {
    return el("div.chips-row", {}, SECTION_LABEL().map(([k, label]) => el("button.chip", { type: "button", disabled: locked,
      "aria-pressed": String(!hide.includes(k)), onclick: () => ontoggle(k) }, icon(hide.includes(k) ? "eyeOff" : "eye"), label)));
  }
  function renderShare(main, trip) {
    $("title").textContent = i18n.t("Sharing");
    main.classList.add("share-page");
    const manage = M.can(trip, meId(), "manage");
    const d = trip.share || { role: "editor", hide: [] };
    const toggle = (list, k) => (list.includes(k) ? list.filter((x) => x !== k) : list.concat(k));
    main.append(el("section.panel", {},
      el("h2", { text: i18n.t("Everyone") }),
      el("p.hint.dim", { text: i18n.t("What people on this trip get, unless you set something else for them below.") }),
      el("fieldset.field", {}, el("legend", { text: i18n.t("Can") }),
        roleSeg(d.role, [["editor", i18n.t("Edit")], ["viewer", i18n.t("Only view")]], (role) => changeShare(trip, (t) => { t.share = { ...d, role }; }), !manage)),
      el("fieldset.field", {}, el("legend", { text: i18n.t("Sees") }),
        el("p.hint.dim", { text: i18n.t("The plan and the map are always shown.") }),
        sectionChips(d.hide, (k) => changeShare(trip, (t) => { t.share = { ...d, hide: toggle(d.hide, k) }; }), !manage))));

    const people = (trip.members && trip.members.length ? trip.members : [{ id: meId(), name: SET.get().me.name, role: "owner" }])
      .slice().sort((a, b) => (b.role === "owner") - (a.role === "owner"));
    const rows = people.map((m) => {
      const a = M.access(trip.members ? trip : { ...trip, members: [] }, m.id);
      const head = [el("span.avatar", { "aria-hidden": "true", text: (personName(trip, m)[0] || "?").toUpperCase() }),
        el("span.srow-text", {}, el("span.srow-title", { text: personName(trip, m) + (m.id === meId() && m.name ? " (" + m.name + ")" : "") }),
          el("span.srow-status", { text: accessLabel(a) + (a.role !== "owner" && !a.own.role && !a.own.hide ? " · " + i18n.t("as everyone") : "") }))];
      if (a.role === "owner" || !manage) return el("li.person", {}, el("div.person-head", {}, head));
      const set = (fn) => { view.sharePerson = m.id; changeShare(trip, (t) => fn(t.members.find((x) => x.id === m.id))); };
      return el("li.person", {}, el("details", { open: view.sharePerson === m.id, ontoggle: (e) => { if (e.target.open) view.sharePerson = m.id; } },
        el("summary.person-head", {}, head, el("span.srow-chev", { "aria-hidden": "true", text: "›" })),
        el("div.person-body", {},
          el("fieldset.field", {}, el("legend", { text: i18n.t("Can") }),
            roleSeg(m.role || "", [["", i18n.t("As everyone")], ["editor", i18n.t("Edit")], ["viewer", i18n.t("Only view")]], (role) => set((x) => { if (role) x.role = role; else delete x.role; }))),
          el("fieldset.field", {}, el("legend", { text: i18n.t("Sees") }),
            sectionChips(a.hide, (k) => set((x) => { x.hide = toggle(a.hide, k); })),
            a.own.hide ? el("div", {}, el("button.btn.quiet", { type: "button", text: i18n.t("Same as everyone"), onclick: () => set((x) => { delete x.hide; }) })) : null),
          el("div", {}, removeButton(trip, m)))));
    });
    main.append(el("section.panel", {},
      el("div.group-head", {}, el("h2", { text: i18n.t("People") }), el("span.count", { text: String(people.length) })),
      el("ul.people", {}, rows),
      people.length < 2 ? el("p.hint.dim", { text: i18n.t("No one else is on this trip yet. Invite people with a link.") }) : null,
      !manage ? el("p.hint.dim", { text: i18n.t("Only the trip's owner can change these.") }) : null));

    if (SHARE.enabled() && manage) main.append(publishPanel(trip));
    const shared = SHARE.shared(trip.id);
    if (!SHARE.enabled()) {
      main.prepend(el("section.panel.share-note", {}, el("p", { text: i18n.t("Inviting people needs the sharing server, which isn't set up yet. You can choose the settings now; they apply once it is.") })));
    } else if (manage) {
      main.prepend(invitePanel(trip, shared));
    }
    if (shared) {
      const own = shared.role === "owner";
      const btn = el("button.btn.danger", { type: "button" });
      armConfirm(btn, own ? i18n.t("Stop sharing") : i18n.t("Leave this trip"), async () => {
        try { if (own) await SHARE.stop(trip.id); else await SHARE.leave(trip.id); }
        catch (e) { toast(e.message); return; }
        toast(own ? i18n.t("{name} isn't shared any more. Your copy stays.", { name: trip.name }) : i18n.t("You left {name}. Your copy stays here.", { name: trip.name }));
        V.render();
      });
      main.append(el("section.panel", {}, el("div", {}, btn),
        el("p.hint.dim", { text: own ? i18n.t("It stops syncing with everyone. Each person keeps their copy as their own.") : i18n.t("You keep your copy as your own trip. It stops getting their changes.") })));
    }
    main.append(el("section.panel.share-note", {},
      el("h2", { text: i18n.t("Who can see what") }),
      shared ? el("p", { text: i18n.t("The sharing server checks these for everyone else: someone who can only view can't change the trip, and a section someone doesn't see never reaches their device.") }) : null,
      el("p", { text: i18n.t("Your own sync repo keeps the whole trip, and each person's devices keep what they see.") })));
  }

  // Removing someone: they leave the trip's people, and the server ends
  // their key at the next sync.
  function removeButton(trip, m) {
    if (!SHARE.shared(trip.id)) return null;
    const btn = el("button.btn.quiet.danger-text", { type: "button" });
    armConfirm(btn, i18n.t("Remove from trip"), () => {
      view.sharePerson = null;
      changeShare(trip, (t) => { t.members = t.members.filter((x) => x.id !== m.id); });
      toast(i18n.t("Removed {name}.", { name: m.name || i18n.t("Someone") }));
    });
    return btn;
  }

  const invites = {};
  function invitePanel(trip, shared) {
    const box = el("section.panel");
    const inv = invites[trip.id];
    const make = async (btn) => {
      btn.disabled = true;
      try { invites[trip.id] = await SHARE.invite(trip); }
      catch (e) { toast(e.message); }
      V.render();
    };
    box.append(el("h2", { text: i18n.t("Invite people") }));
    if (!inv) {
      box.append(el("p.hint.dim", { text: shared ? i18n.t("Make a link to add more people. A new link stops the old one.") : i18n.t("Make a link and send it to the people you travel with. The trip goes to the sharing server, and they join as Everyone below.") }),
        el("div", {}, el("button.btn.primary", { type: "button", text: shared ? i18n.t("New invite link") : i18n.t("Make an invite link"), onclick: (e) => make(e.currentTarget) })));
      return box;
    }
    const field = el("input.link-field", { readOnly: true, value: inv.link, "aria-label": i18n.t("Invite link"), onfocus: (e) => e.target.select() });
    const copy = async () => {
      try { await navigator.clipboard.writeText(inv.link); toast(i18n.t("Link copied.")); } catch (e) { field.select(); }
    };
    box.append(field,
      el("div.loc-actions", {},
        window.Keel.share.can ? el("button.btn.primary", { type: "button", text: i18n.t("Send…"), onclick: () => window.Keel.share.send({ title: trip.name, url: inv.link }).catch(() => {}) }) : null,
        el("button.btn", { type: "button", text: i18n.t("Copy link"), onclick: copy }),
        el("button.btn.quiet", { type: "button", text: i18n.t("Stop this link"), onclick: async () => {
          try { await SHARE.stopLink(trip.id); delete invites[trip.id]; toast(i18n.t("The link doesn't work any more.")); V.render(); } catch (e) { toast(e.message); } } })),
      el("p.hint.dim", { text: i18n.t("Anyone with the link can join until {date}. Send it only to people you want on the trip.", { date: i18n.date(new Date(inv.expires)) }) }));
    return box;
  }

  // ---------- Publishing ----------
  // A read-only copy of the plan that anyone with its link can open and
  // copy (src/share.js, server/published.js). The checks are kept for the
  // next Publish again.
  const pubOpts = {};
  function publishPanel(trip) {
    const st = SHARE.published(trip.id);
    const o = pubOpts[trip.id] || (pubOpts[trip.id] = { dates: st ? st.dates !== false : true, notes: st ? st.notes !== false : true });
    const box = el("section.panel.publish");
    const check = (k, title, hint) => el("label.check.dup-check", {},
      el("input", { type: "checkbox", checked: o[k], onchange: (e) => { o[k] = e.target.checked; } }),
      el("span", {}, el("strong", { text: title }), el("span.hint.dim", { text: hint })));
    const go = async (btn) => {
      btn.disabled = true;
      try { await SHARE.publish(trip, o); toast(st ? i18n.t("Published again.") : i18n.t("Published. Copy the link and send it.")); }
      catch (e) { toast(e.message); }
      V.render();
    };
    const name = SET.get().me.name;
    box.append(el("h2", { text: i18n.t("Publish") }),
      el("p.hint.dim", { text: i18n.t("A read-only copy of the plan that anyone with its link can open and copy into their own trips. It doesn't follow your changes: publish again to update it.") }));
    if (st) {
      const link = SHARE.publishedLink(st);
      const field = el("input.link-field", { readOnly: true, value: link, "aria-label": i18n.t("Published link"), onfocus: (e) => e.target.select() });
      const copy = async () => {
        try { await navigator.clipboard.writeText(link); toast(i18n.t("Link copied.")); } catch (e) { field.select(); }
      };
      const when = el("p.hint.dim", { text: i18n.t("Published {date}.", { date: i18n.date(new Date(st.at)) }) });
      SHARE.openPublished(st.id, st.server ? SHARE.host(st.server) : "").then((got) => {
        when.textContent = i18n.t("Published {date}.", { date: i18n.date(new Date(got.at)) }) + " " + (got.copies ? i18n.tn(got.copies, "Copied once.", "Copied {n} times.") : i18n.t("Not copied yet."));
      }).catch((e) => { if (e.status === 404) when.textContent = i18n.t("The server doesn't have it any more. Publish again to make a new link."); });
      box.append(field,
        el("div.loc-actions", {},
          window.Keel.share.can ? el("button.btn.primary", { type: "button", text: i18n.t("Send…"), onclick: () => window.Keel.share.send({ title: trip.name, url: link }).catch(() => {}) }) : null,
          el("button.btn", { type: "button", text: i18n.t("Copy link"), onclick: copy })),
        when);
    }
    const stop = el("button.btn.quiet.danger-text", { type: "button" });
    if (st) armConfirm(stop, i18n.t("Stop publishing"), async () => {
      try { await SHARE.unpublish(trip.id); toast(i18n.t("The published link doesn't work any more.")); }
      catch (e) { toast(e.message); }
      V.render();
    });
    box.append(el("fieldset.field.dup-what", {},
        check("dates", i18n.t("Dates"), i18n.t("Off: Day 1, Day 2 and so on, without your dates.")),
        check("notes", i18n.t("Descriptions, links and notes"), i18n.t("Each place's description, and the trip's links and notes. Never its files."))),
      el("p.hint.dim", { text: i18n.t("Never published: expenses, files, ratings, been there, a cover photo and who is on the trip.") + " " +
        (name ? i18n.t("It says it's by {name}.", { name }) : i18n.t("It shows no name; set yours in Settings › Sharing.")) }),
      el("div.loc-actions", {},
        el("button.btn" + (st ? "" : ".primary"), { type: "button", text: st ? i18n.t("Publish again") : i18n.t("Publish"), onclick: (e) => go(e.currentTarget) }),
        st ? stop : null));
    return box;
  }

  // A published trip, opened from its link: the plan, read only, and Copy
  // to my trips. Fetched once a visit; host is the server the link names.
  const pubCache = {};
  function renderPublished(main, id, host) {
    const key = id + "/" + (host || "");
    const got = pubCache[key];
    $("title").textContent = got && got.doc ? got.doc.trips[0].name : i18n.t("A published trip");
    if (!got) {
      pubCache[key] = { loading: true };
      SHARE.openPublished(id, host).then((r) => { pubCache[key] = { ...r, doc: M.publishedDoc(r.bundle) }; })
        .catch((e) => { pubCache[key] = { error: e.status === 404 ? i18n.t("This trip isn't published any more.") : e.message }; })
        .then(() => { if (location.hash.startsWith("#/p/" + id)) V.render(); });
    }
    if (!got || got.loading) { main.append(el("div.empty", {}, el("p.dim", { text: i18n.t("Opening…") }))); return; }
    if (got.error) { main.append(el("div.empty", {}, el("p", { text: got.error }))); return; }
    const pdoc = got.doc, trip = pdoc.trips[0], places = pdoc.places;
    const days = trip.start ? M.tripDays(trip, places).length : 0;
    const hero = coverBox(trip, "hero");
    hero.append(el("div.hero-text", {},
      el("span", { text: got.dates ? rangeLabel(trip) : days ? i18n.tn(days, "1 day", "{n} days") : "" }),
      trip.destinations.length ? el("ul.chips", {}, trip.destinations.map((d) => el("li", { text: d }))) : null));
    main.append(hero);
    const copyBtn = el("button.btn.primary", { type: "button", onclick: (e) => V.openDup(trip, e.currentTarget, { doc: pdoc, id, host, dates: got.dates }) }, icon("copy"), el("span", { text: i18n.t("Copy to my trips") }));
    main.append(el("section.panel.published-by", {},
      el("h2", {}, icon("globe"), el("span", { text: got.by ? i18n.t("Published by {name}", { name: got.by }) : i18n.t("A published trip") })),
      el("p.hint.dim", { text: [i18n.tn(places.length, "1 place", "{n} places"), i18n.t("Updated {date}", { date: i18n.date(new Date(got.at)) }), got.copies ? i18n.tn(got.copies, "Copied once", "Copied {n} times") : ""].filter(Boolean).join(" · ") }),
      el("p.hint.dim", { text: i18n.t("Read only. Copy it to make it yours: change anything, and it stays yours alone.") }),
      el("div", {}, copyBtn)));
    const label = (day) => (got.dates ? dayLabel(day) : i18n.t("Day {dayIndex}", { dayIndex: M.dayIndex(trip, day) }));
    const row = (p) => {
      const links = (pdoc.files || []).filter((f) => f.place === p.id && f.kind === "link");
      return el("li.pub-place", {}, el("details", {},
        el("summary", {}, M.isJourney(p) ? icon("route") : catMark(p.category, p.trip), el("span.grow", { text: M.isJourney(p) ? p.name + " → " + (p.toName || "") : p.name }), p.time ? el("span.dim", { text: p.time }) : null),
        p.note ? el("p.pub-note", { text: p.note }) : null,
        links.length ? el("p", {}, links.map((f, i) => [i ? " · " : null, el("a", { href: f.url, target: "_blank", rel: "noopener noreferrer nofollow", text: f.name })])) : null,
        p.lat != null ? V.openIn(p) : null));
    };
    const wrap = el("div.groups.pub-plan");
    for (const g of M.board(trip, places, "time")) {
      if (!g.places || !g.places.length) continue;
      const title = g.day ? label(g.day) : g.title;
      wrap.append(el("section.group", {}, el("div.group-head", {}, el("h2", { text: title }), el("span.count", { text: String(g.places.length) })),
        el("ul.pub-places", {}, g.places.map(row))));
    }
    main.append(wrap);
    const loose = (pdoc.files || []).filter((f) => !f.place);
    if (loose.length) {
      main.append(el("section.panel", {}, el("h2", { text: i18n.t("Links and notes") }),
        el("ul.pub-places", {}, loose.map((f) => el("li.pub-place", {}, f.kind === "link"
          ? el("a", { href: f.url, target: "_blank", rel: "noopener noreferrer nofollow", text: f.name })
          : el("details", {}, el("summary", { text: f.name }), el("p.pub-note", { text: f.text })))))));
    }
  }

  // ---------- Joining from a link ----------
  // host: the server the link names, when it isn't Tripboard's.
  function renderJoin(main, tripId, code, host) {
    $("title").textContent = i18n.t("Join a trip");
    if (findTrip(tripId) && SHARE.shared(tripId)) { go("#/trip/" + tripId, true); return; }
    if (!SHARE.enabled()) { main.append(el("div.empty", {}, el("p", { text: i18n.t("Sharing isn't set up in this copy of the app.") }))); return; }
    const other = host ? SHARE.origin(host) : null;
    if (host && !other) { main.append(el("div.empty", {}, el("p", { text: i18n.t("This invite link is broken.") }))); return; }
    if (other && other !== SHARE.DEFAULT && !SHARE.allowed(other)) {
      main.append(el("section.panel", {}, el("h2", { text: i18n.t("This trip is on another server") }),
        el("p", { text: i18n.t("The invite link you opened is for a trip on a server someone runs themselves:") }),
        el("p", {}, el("strong", { text: SHARE.host(other) })),
        el("p.hint.dim", { text: i18n.t("Joining lets Tripboard talk to that server for this trip. Whoever runs it can read the trip. Tripboard opens again once to allow it.") }),
        el("button.btn.primary", { type: "button", text: i18n.t("Join through it"), onclick: async () => {
          if (!SHARE.canUseOwn()) { toast(i18n.t("Trips on other servers work in the web app for now.")); return; }
          await SHARE.allowJoin(other);
          location.reload();
        } }), " ",
        el("button.btn.quiet", { type: "button", text: i18n.t("Cancel"), onclick: async () => { await SHARE.allowJoin(null); go("#/", true); } })));
      return;
    }
    const me = SET.get().me;
    const name = el("input", { value: me.name, autocomplete: "name", maxlength: "60", placeholder: i18n.t("Your name") });
    const go = el("button.btn.primary", { type: "button", text: i18n.t("Join"), onclick: async () => {
      go.disabled = true;
      if (name.value.trim() !== me.name) SET.setMe({ name: name.value });
      try { await SHARE.join(tripId, code, host); go("#/trip/" + tripId, true); }
      catch (e) { go.disabled = false; toast(e.message); }
    } });
    main.append(el("section.panel", {},
      el("p", { text: i18n.t("Someone invited you to a trip. Joining brings it to this device, and the people on it see your name and what you add.") }),
      other && other !== SHARE.DEFAULT ? el("p.hint.dim", { text: i18n.t("The trip is on {host}, a server someone runs themselves. Whoever runs it can read the trip.", { host: SHARE.host(other) }) }) : null,
      el("label.field", {}, i18n.t("Your name"), name),
      el("div", {}, go)));
  }

  V.give({ renderShare, renderPublished, renderJoin });
})();
