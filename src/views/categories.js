// Settings › Categories, and picking a category's icon.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const catIcon = window.Tripboard.catIcon;
  const SET = window.Tripboard.settings;
  const { $, el, toast, armConfirm } = UI;
  const { catMark, findTrip, mayEdit, cats, save, undoable } = V;

  // ---------- Categories ----------
  // One list for all your trips, synced (categories.json). Removing one
  // moves its places in your trips to Other; Undo brings both back.
  // Settings › Categories: a category's icon, one of M.CAT_ICONS or an image
  // you upload, made 64 px square so it stays a few KB in sync and sharing.
  let iconBox = null;
  function closeIconPick(refocus) {
    if (!iconBox) return;
    const from = iconBox.from;
    iconBox.remove();
    iconBox = null;
    if (refocus && from) from.focus();
  }
  document.addEventListener("pointerdown", (e) => { if (iconBox && !iconBox.contains(e.target) && !iconBox.from.contains(e.target)) closeIconPick(); }, true);
  document.addEventListener("keydown", (e) => { if (iconBox && e.key === "Escape") { e.preventDefault(); closeIconPick(true); } });
  window.addEventListener("hashchange", () => closeIconPick());
  window.addEventListener("resize", () => closeIconPick());
  function shrinkImage(file) {
    return new Promise((ok, fail) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        const S = 64, c = document.createElement("canvas");
        c.width = c.height = S;
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        c.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, S, S);
        const tries = [c.toDataURL("image/png"), c.toDataURL("image/webp", 0.85), c.toDataURL("image/jpeg", 0.8)];
        const fit = tries.find((d) => M.isCatImage(d));
        if (fit) ok(fit); else fail(new Error("too big"));
      };
      img.onerror = () => { URL.revokeObjectURL(url); fail(new Error("not an image")); };
      img.src = url;
    });
  }
  function openIconPick(id, from, setIcon) {
    const was = iconBox && iconBox.from === from;
    closeIconPick();
    if (was) return;
    const cur = (cats().find(([x]) => x === id) || [])[2] || null;
    const shown = cur || catIcon(id);
    const pick = (v) => { closeIconPick(); setIcon(v); from.focus(); };
    const file = el("input", { type: "file", accept: "image/png,image/jpeg,image/webp,image/gif", hidden: true });
    file.addEventListener("change", async () => {
      const f = file.files[0];
      if (!f) return;
      try { pick(await shrinkImage(f)); } catch (e) { closeIconPick(); toast(i18n.t("That image couldn't be used. Try a PNG or JPEG.")); }
    });
    iconBox = el("div.quick-menu.icon-pick", { role: "dialog", "aria-label": i18n.t("Pick an icon") },
      el("div.icon-grid", { role: "radiogroup", "aria-label": i18n.t("Icons") }, M.CAT_ICONS.map((n) => el("button" + (n === shown ? ".on" : ""), { type: "button", role: "radio", "aria-checked": String(n === shown), "aria-label": n, onclick: () => pick(n) }, icon(n)))),
      el("hr"),
      el("button", { type: "button", onclick: () => file.click() }, icon("upload"), el("span", { text: i18n.t("Upload an image") })),
      cur ? el("button", { type: "button", onclick: () => pick(null) }, icon(catIcon(id)), el("span", { text: i18n.t("Back to its own icon") })) : null,
      file);
    iconBox.from = from;
    document.body.append(iconBox);
    const c = from.getBoundingClientRect();
    window.Keel.place.menu(iconBox, c);
    window.Tripboard.motion.dropIn(iconBox, c);
    (iconBox.querySelector(".icon-grid .on") || iconBox.querySelector("button")).focus({ preventScroll: true });
  }
  function renderCategories(main) {
    $("title").textContent = i18n.t("Categories");
    const list = cats();
    const asSaved = M.catsSaved;
    const setList = (l) => { SET.setCategories(asSaved(l)); save(); };
    const count = (id) => V.doc.places.filter((p) => p.category === id).length;
    const rows = list.map(([id, name], i) => {
      const input = el("input", { value: name, maxlength: "40", "aria-label": i18n.t("Name of {name}", { name }), autocomplete: "off",
        onchange: (e) => { const v = e.target.value.trim(); if (!v) { e.target.value = name; return; } const l = cats(); l[i] = [id, v, ...l[i].slice(2)]; setList(l); } });
      const move = (d) => { const l = cats(); [l[i], l[i + d]] = [l[i + d], l[i]]; setList(l); };
      const remove = el("button.btn.quiet", { type: "button" });
      armConfirm(remove, i18n.t("Remove"), () => {
        const before = cats();
        undoable(i18n.t("Removed {name}. Its places are in Other now.", { name }), () => {
          for (const p of V.doc.places) if (p.category === id && mayEdit(findTrip(p.trip) || {})) p.category = "other";
          SET.setCategories(asSaved(before.filter(([x]) => x !== id)));
        }, () => SET.setCategories(asSaved(before)));
      });
      const ib = el("button.cat-icon", { type: "button", "aria-label": i18n.t("Icon for {name}", { name }), "aria-haspopup": "dialog",
        onclick: (e) => openIconPick(id, e.currentTarget, (v) => { const l = cats(), at = l.findIndex(([x]) => x === id); if (at < 0) return; l[at] = v ? [id, l[at][1], v] : [id, l[at][1]]; setList(l); }) }, catMark(id));
      return el("li", {},
        el("span.cat-name", {}, el("span.cat-row", {}, ib, input), el("span.dim", { text: i18n.tn(count(id), "1 place", "{n} places") })),
        el("span.cat-btns", {},
          el("button.icon-btn.small", { type: "button", "aria-label": i18n.t("Move {name} up", { name }), disabled: i === 0, onclick: () => move(-1) }, icon("arrowUp")),
          el("button.icon-btn.small", { type: "button", "aria-label": i18n.t("Move {name} down", { name }), disabled: i === list.length - 1, onclick: () => move(1) }, icon("arrowDown")),
          id === "other" ? el("span.cat-keep", { text: "" }) : remove));
    });
    const add = el("input", { maxlength: "40", placeholder: i18n.t("Markets"), "aria-label": i18n.t("New category"), autocomplete: "off" });
    const addIt = () => {
      const v = add.value.trim();
      if (!v) return;
      if (cats().some(([, n]) => n.toLowerCase() === v.toLowerCase())) { toast(i18n.t("There's already a category called {name}.", { name: v })); return; }
      const l = cats();
      const at = l.findIndex(([x]) => x === "other");
      l.splice(at < 0 ? l.length : at, 0, ["c" + M.newId(), v]);
      setList(l);
      toast(i18n.t("Added {name}.", { name: v }));
    };
    add.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); addIt(); } });
    const reset = el("button.btn.quiet", { type: "button" });
    armConfirm(reset, i18n.t("Back to the defaults"), () => {
      const before = cats();
      const keep = new Set(M.CATEGORIES.map(([id]) => id));
      undoable(i18n.t("Categories are back to the defaults."), () => {
        for (const p of V.doc.places) if (!keep.has(p.category) && mayEdit(findTrip(p.trip) || {})) p.category = "other";
        SET.setCategories(M.CATEGORIES.map(([id]) => ({ id })));
      }, () => SET.setCategories(asSaved(before)));
    });
    main.append(el("p.dim.hint.page-hint", { text: i18n.t("One list for all your trips. It syncs to your devices, and a trip you share or publish shows your categories' names and icons to the others.") }),
      el("section.panel", {}, el("ul.cat-list", {}, rows)),
      el("section.panel", {}, el("label.field", {}, i18n.t("New category"), add), el("div.loc-actions", {}, el("button.btn", { type: "button", text: i18n.t("Add"), onclick: addIt }))),
      el("div.loc-actions", {}, reset));
  }

  V.give({ renderCategories });
})();
