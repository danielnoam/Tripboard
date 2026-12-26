// The generic parts every screen is built from: elements, radio groups,
// toasts with Undo, springs, Back and Forward's steps, sheets, two-tap
// buttons, long press and the small menu. Nothing here knows about trips;
// the screens take what they need from window.Tripboard.ui.
(function () {
  const icon = window.Tripboard.icon;

  const $ = (id) => document.getElementById(id);

  // el("div.card", { onclick, text, attrs }, children…)
  function el(spec, props, ...kids) {
    const [tag, ...cls] = spec.split(".");
    const n = document.createElement(tag || "div");
    if (cls.length) n.className = cls.join(" ");
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k in n && k !== "list") n[k] = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) n.append(kid);
    // A radio group is one Tab stop, on its checked option (radioKeys).
    if (props && props.role === "radio") n.tabIndex = props["aria-checked"] === "true" ? 0 : -1;
    return n;
  }

  // Radio groups (.seg): the arrow keys pick the next or previous option,
  // mirrored right to left. Picking one repaints the group, so the focus
  // goes back to the checked option of the group that's there now.
  function radioKeys() {
    const groups = () => [...document.querySelectorAll("[role=radiogroup]")];
    const refocus = (gi) => {
      const g = groups()[gi];
      const on = g && g.querySelector("[role=radio][aria-checked=true]");
      if (on && !g.contains(document.activeElement)) on.focus();
    };
    document.addEventListener("keydown", (e) => {
      const r = e.target.closest && e.target.closest("[role=radio]");
      const g = r && r.closest("[role=radiogroup]");
      if (!g || e.altKey || e.ctrlKey || e.metaKey) return;
      const back = { ArrowUp: true, ArrowDown: false, ArrowLeft: i18n.dir !== "rtl", ArrowRight: i18n.dir === "rtl" }[e.key];
      if (back === undefined) return;
      e.preventDefault();
      const all = [...g.querySelectorAll("[role=radio]:not(:disabled)")];
      const next = all[(all.indexOf(r) + (back ? -1 : 1) + all.length) % all.length];
      if (!next || next === r) return;
      const gi = groups().indexOf(g);
      next.focus();
      next.click();
      refocus(gi);
    });
    document.addEventListener("click", (e) => {
      const r = e.target.closest && e.target.closest("[role=radio]");
      const g = r && r.closest("[role=radiogroup]");
      if (g && r === document.activeElement) { const gi = groups().indexOf(g); setTimeout(() => refocus(gi)); }
    }, true);
  }

  // A short note at the bottom, with Undo when the change can be taken back.
  let toastTimer = null, undoUntil = 0;
  function toast(text, undo, act) {
    let box = $("toast");
    if (!box) { box = el("div.toast", { role: "status" }); box.id = "toast"; document.body.append(box); }
    clearTimeout(toastTimer);
    const tap = undo || (act && act.run);
    box.replaceChildren(el("span", { text }), ...(tap ? [el("button.btn.quiet", { type: "button", text: undo ? i18n.t("Undo") : act.label,
      onclick: () => { box.hidden = true; undoUntil = 0; tap(); } })] : []));
    box.hidden = false;
    const ms = undo ? 8000 : act ? 6000 : 3000;
    undoUntil = undo ? Date.now() + ms : 0;
    toastTimer = setTimeout(() => { box.hidden = true; undoUntil = 0; }, ms);
  }
  // ---------- Motion ----------
  // The app's springs, on keel's.
  const springOf = (k, zeta) => window.Keel.motion.spring(k, 2 * zeta * Math.sqrt(k));
  const TAB_PAGE = springOf(260, 0.78), TAB_BUBBLE = springOf(520, 0.68), PAGE_OUT = springOf(400, 1), PRESS = springOf(700, 0.38);
  const LINEAR = !!(window.CSS && CSS.supports && CSS.supports("transition-timing-function", "linear(0, 1)"));
  const onSpring = (s) => ({ duration: s.ms, easing: LINEAR ? s.curve : "cubic-bezier(0.2, 0.9, 0.3, 1)" });
  const lessMotion = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const segBubble = () => el("span.seg-bubble", { "aria-hidden": "true" });
  // A tab's icon, or the +'s, swells and settles when picked.
  function swell(n, delay) {
    if (!n || !n.animate || lessMotion()) return;
    n.animate([{ transform: "none" }, { transform: "scale(1.22)", offset: 0.35 }, { transform: "scale(0.96)", offset: 0.7 }, { transform: "none" }],
      { duration: 420, delay: delay || 0, easing: "ease-out" });
  }

  // ---------- Back and Forward ----------
  // Each screen is a hash (#/trip/…) and each open sheet a step of its own
  // on top of it, so Back (the browser's, a mouse's side button, a phone's)
  // closes the sheet, then leaves the screen, and Forward opens them again.
  // A sheet closed in the app takes its step back off; until the browser has
  // done that, the next move waits, or it would land on the wrong step.
  const steps = [];
  const waiting = [];
  let owed = 0, flying = false, flyTimer = null, reviving = null;
  function settle(fn) { if (flying || owed) waiting.push(fn); else fn(); }
  function fly() {
    if (flying) return;
    if (owed) {
      const n = owed;
      owed = 0;
      flying = true;
      flyTimer = setTimeout(landed, 800);
      history.go(-n);
      return;
    }
    while (waiting.length && !flying && !owed) waiting.shift()();
  }
  function landed() { flying = false; clearTimeout(flyTimer); fly(); }
  function go(hash, replace) {
    settle(() => {
      if (!replace) { location.hash = hash; return; }
      // A screen put in another's place keeps that one's trail.
      const s = history.state || {};
      location.replace(hash);
      if (Array.isArray(s.trail)) history.replaceState({ at: hash, trail: s.trail }, "");
    });
  }
  function stepIn(d) {
    if (steps.includes(d)) return;
    steps.push(d);
    if (reviving === d.id) { reviving = null; d.stepped = true; return; }
    d.stepped = false;
    const ids = steps.map((x) => x.id);
    d.stepPush = () => { d.stepped = true; history.pushState({ ...history.state, sheets: ids }, ""); };
    settle(d.stepPush);
  }
  function stepOut(d) {
    const i = steps.indexOf(d);
    if (i < 0) return;
    for (const x of steps.splice(i)) {
      if (x.stepped) owed++;
      else if (waiting.includes(x.stepPush)) waiting.splice(waiting.indexOf(x.stepPush), 1);
    }
    fly();
  }
  window.addEventListener("popstate", () => {
    if (flying) { landed(); return; }
    const want = (history.state && history.state.sheets) || [];
    let n = 0;
    while (n < steps.length && n < want.length && steps[n].id === want[n]) n++;
    for (const d of steps.splice(n).reverse()) leaveSheet(d);
    // Forward onto a sheet: it opens again where it can (again() says how);
    // where it can't, the step is skipped back over.
    for (const id of want.slice(n)) {
      const d = $(id);
      reviving = id;
      if (!d || d.open || !d.again || d.again() === false) { reviving = null; owed++; fly(); return; }
    }
  });
  // Each history step knows the screens before it (trail), so the app's own
  // back arrow can go back to where you came from instead of adding a step:
  // Back after it then goes further back, not into the screen you left.
  let here = null;
  function stamp() {
    const h = location.hash || "#/", s = history.state || {};
    if (s.at === h && Array.isArray(s.trail)) { here = s; return; }
    here = { ...s, at: h, trail: here && here.at !== h ? here.trail.concat(here.at).slice(-40) : (here ? here.trail : []) };
    history.replaceState(here, "");
  }

  // ---------- Sheets ----------
  const narrow = () => !window.matchMedia("(min-width: 720px)").matches;
  // A sheet opens with the sheet itself in focus, never a field, so a
  // phone doesn't throw up its keyboard before you tap where to type.
  function openSheet(d, from) {
    d.classList.remove("leaving");
    d.showModal();
    stepIn(d);
    d.tabIndex = -1;
    d.focus();
    if (narrow() && d.classList.contains("page")) slideSheet(d, true);
    else (narrow() ? window.Tripboard.motion.rise(d) : window.Tripboard.motion.dialogIn(d, from && from.getBoundingClientRect()));
  }
  // The dimming behind fades out with the sheet (styles.css, .leaving),
  // and the sheet lets go of the page the moment it's out of sight.
  async function closeSheet(d) {
    if (!d.open || d.classList.contains("leaving")) return;
    d.classList.add("leaving");
    stepOut(d);
    await (narrow() && d.classList.contains("page") ? slideSheet(d, false)
      : narrow() ? sinkSheet(d) : fadeSheet(d));
    // A tap beside the sheet while it was leaving reaches the page once it's
    // closed (after its close event has taken its history step off).
    const at = d.passOn;
    d.passOn = null;
    if (at) d.addEventListener("close", () => {
      const n = document.elementFromPoint(at.x, at.y);
      if (n && !n.closest("dialog")) n.click();
    }, { once: true });
    d.close();
    d.classList.remove("leaving");
  }
  // Down and out on a plain ease-in: keel's sink rides the spring's settling
  // tail long after the sheet has left the screen, holding the page.
  function sinkSheet(d) {
    if (!d.animate || lessMotion()) return window.Tripboard.motion.sink(d);
    const a = d.animate([{ transform: "none" }, { transform: "translateY(100%)" }], { duration: 220, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" });
    return a.finished.then(() => a.cancel(), () => {});
  }
  // On a wide screen a sheet fades out as its dimming does and closes then:
  // keel's dialogOut is see-through by 70% of its spring and then held the
  // page, invisible, for its settling tail.
  function fadeSheet(d) {
    if (!d.animate || lessMotion()) return window.Tripboard.motion.dialogOut(d);
    const a = d.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.98)" }], { duration: 200, easing: "ease-out", fill: "forwards" });
    return a.finished.then(() => a.cancel(), () => {});
  }
  // A full-screen editor on a phone is a screen like the others: in from
  // the end edge with the small bounce, out the same way without it.
  function slideSheet(d, open) {
    if (!d.animate) return Promise.resolve();
    const off = "translateX(" + (i18n.dir === "rtl" ? -100 : 100) + "%)";
    const a = lessMotion() ? d.animate([{ opacity: open ? 0 : 1 }, { opacity: open ? 1 : 0 }], { duration: 120, fill: "forwards" })
      : open ? d.animate([{ transform: off }, { transform: "none" }], onSpring(TAB_PAGE))
      : d.animate([{ transform: "none" }, { transform: off }], { ...onSpring(PAGE_OUT), fill: "forwards" });
    return a.finished.then(() => a.cancel(), () => {});
  }
  // Leaving a sheet (Back, Escape, its back arrow, a tap outside) goes
  // through its onLeave when it has one: the place sheet saves on the way out.
  const leaveSheet = (d) => (d.classList.contains("leaving") ? null : d.onLeave ? d.onLeave() : closeSheet(d));
  for (const d of document.querySelectorAll("dialog.sheet")) {
    // A sheet on its way out still holds the page, so a second tap on its
    // Save or Done would save twice and a tap beside it would be lost: a tap
    // in it is dropped, and one beside it is passed on once it's gone.
    d.addEventListener("click", (e) => {
      if (!d.classList.contains("leaving")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.target === d && e.isTrusted) d.passOn = { x: e.clientX, y: e.clientY };
    }, true);
    d.addEventListener("submit", (e) => { if (d.classList.contains("leaving")) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    d.addEventListener("cancel", (e) => { e.preventDefault(); leaveSheet(d); });
    d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-close]")) leaveSheet(d); });
    d.addEventListener("close", () => stepOut(d));
  }
  // The phone's Back button is the browser's Back (a sheet first, then the
  // screen), and from the first screen puts the app away.
  const appPlugin = window.Keel.platform && window.Keel.platform.plugin("App");
  if (appPlugin) appPlugin.addListener("backButton", ({ canGoBack }) => {
    const d = [...document.querySelectorAll("dialog[open]")].pop();
    if (d && !steps.includes(d)) { if (d.dispatchEvent(new Event("cancel", { cancelable: true }))) d.close(); return; }
    if (canGoBack || steps.length) history.back();
    else if (appPlugin.minimizeApp) appPlugin.minimizeApp();
    else appPlugin.exitApp();
  });
  // A delete button asks once more by changing its words, rather than a
  // browser confirm() box.
  function armDelete(btn, label, act) {
    btn.textContent = label;
    btn.onclick = () => {
      if (btn.dataset.armed) { act(); return; }
      btn.dataset.armed = "1";
      btn.textContent = i18n.t("Tap again to delete");
      setTimeout(() => { delete btn.dataset.armed; btn.textContent = label; }, 3000);
    };
  }
  // A step that can't be taken back asks for a second tap.
  function armConfirm(btn, label, act) {
    btn.textContent = label;
    btn.onclick = () => {
      if (btn.dataset.armed) { delete btn.dataset.armed; act(); return; }
      btn.dataset.armed = "1";
      btn.textContent = i18n.t("Tap again to confirm");
      setTimeout(() => { delete btn.dataset.armed; btn.textContent = label; }, 3000);
    };
  }

  // "Delete …?" with Cancel and Delete; resolves true on Delete.
  function confirmDelete(title, from) {
    const d = $("confirmSheet");
    $("confirmTitle").textContent = title;
    $("confirmText").textContent = i18n.t("You can undo it right after.");
    return new Promise((done) => {
      let yes = false;
      $("confirmGo").onclick = () => { yes = true; closeSheet(d); };
      d.addEventListener("close", () => done(yes), { once: true });
      openSheet(d, from);
    });
  }
  // The buttons at the top and the trips on Home sink under a finger or
  // the mouse and spring back past their size when let go (hover, in
  // styles.css, grows them a little). The bounce never holds anything up:
  // a trip opens on the tap, and the card bounces as it slides away.
  function pressBounce() {
    const DEPTH = [[".bar .icon-btn", 0.84], [".trip-card", 0.96]];
    let held = null;
    const sink = (n) => DEPTH.find(([sel]) => n.matches(sel))[1];
    document.addEventListener("pointerdown", (e) => {
      const n = e.target.closest && e.target.closest(DEPTH.map(([sel]) => sel).join(", "));
      if (!n || e.button > 0 || lessMotion() || !n.animate) return;
      held = n;
      n.getAnimations().filter((a) => a.id === "press").forEach((a) => a.cancel());
      const a = n.animate([{ transform: "none" }, { transform: "scale(" + sink(n) + ")" }], { duration: 90, easing: "ease-out", fill: "forwards" });
      a.id = "press";
    });
    const up = () => {
      if (!held) return;
      const n = held, from = new DOMMatrix(getComputedStyle(n).transform).a || sink(n);
      held = null;
      n.getAnimations().filter((a) => a.id === "press").forEach((a) => a.cancel());
      const a = n.animate([{ transform: "scale(" + from + ")" }, { transform: "none" }], onSpring(PRESS));
      a.id = "press";
    };
    for (const t of ["pointerup", "pointercancel", "dragstart"]) document.addEventListener(t, up);
  }

  // A long press (touch) or a right-click (mouse, or the keyboard's menu
  // key) on what matches sel calls hold(node, x, y, keyboard, touch); it answers
  // true when it did something. A tap still goes through at once; only a
  // press held LONG_PRESS ms without moving counts, and the click that may
  // follow it is swallowed.
  const LONG_PRESS = 450;
  function onHold(sel, hold) {
    let timer = 0, swallow = false;
    const at = (n) => n && n.closest && n.closest(sel);
    const cancel = () => { clearTimeout(timer); timer = 0; };
    document.addEventListener("pointerdown", (e) => {
      // A long press that Android ended with its own menu has no click to
      // swallow, so the swallow ends with it, not on the next tap.
      if (swallow === "hold") swallow = false;
      const node = at(e.target);
      if (!node || e.pointerType === "mouse") return;
      cancel();
      const x0 = e.clientX, y0 = e.clientY;
      timer = setTimeout(() => {
        timer = 0;
        if (hold(node, x0, y0, false, true)) { swallow = "hold"; if (navigator.vibrate) navigator.vibrate(10); }
      }, LONG_PRESS);
      const move = (m) => { if (Math.hypot(m.clientX - x0, m.clientY - y0) > 10) cancel(); };
      node.addEventListener("pointermove", move);
      const done = () => { cancel(); node.removeEventListener("pointermove", move); };
      node.addEventListener("pointerup", done, { once: true });
      node.addEventListener("pointercancel", done, { once: true });
    }, true);
    document.addEventListener("contextmenu", (e) => {
      const node = at(e.target);
      if (!node) return;
      if (swallow) { e.preventDefault(); return; }
      if (hold(node, e.clientX, e.clientY, !e.clientX && !e.clientY)) { e.preventDefault(); cancel(); }
    });
    document.addEventListener("click", (e) => {
      if (!swallow) return;
      swallow = false;
      if (at(e.target)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    return { swallow: () => { swallow = true; } };
  }

  // A small menu at the pointer (or under the item, from the keyboard).
  // qHeld holds each onHold that opens one, so a tap beside it does nothing else.
  let qBox = null, qFrom = null;
  const qHeld = [];
  function closeQuick(refocus) {
    if (!qBox) return;
    qBox.remove();
    qBox = null;
    if (refocus && qFrom) qFrom.focus();
  }
  // items: [icon, label, go, danger]
  function openQuick(from, label, items, x, y, keyboard) {
    closeQuick();
    qFrom = from;
    qBox = el("div.quick-menu", { role: "menu", "aria-label": label }, items.map(([ico, text, go, danger]) =>
      el("button" + (danger ? ".danger" : ""), { type: "button", role: "menuitem", onclick: () => { closeQuick(); go(); } }, typeof ico === "string" ? icon(ico) : ico, el("span", { text }))));
    // Inside an open dialog, so it sits above it (a modal is on the top layer).
    (from.closest("dialog[open]") || document.body).append(qBox);
    window.Keel.place.menu(qBox, keyboard ? from.getBoundingClientRect() : { x, y });
    window.Tripboard.motion.dropIn(qBox, keyboard ? from.getBoundingClientRect() : { left: x, right: x, top: y, bottom: y });
    if (keyboard) qBox.querySelector("button").focus();
    return true;
  }
  // What closes the menu, and the arrow keys in it.
  function quickMenus() {
    // A tap beside the open menu only closes it. A right-click beside it
    // opens the next one at once (a right-click has no click to swallow, so
    // swallowing it would eat the next right-click instead).
    document.addEventListener("pointerdown", (e) => {
      if (!qBox || qBox.contains(e.target)) return;
      closeQuick();
      if (e.button === 0) qHeld.forEach((h) => h.swallow());
    }, true);
    document.addEventListener("keydown", (e) => {
      if (!qBox) return;
      if (e.key === "Escape") { e.preventDefault(); closeQuick(true); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const items = [...qBox.querySelectorAll("button")];
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    });
    for (const t of ["hashchange", "resize", "blur"]) window.addEventListener(t, () => closeQuick());
    document.addEventListener("scroll", () => closeQuick(), true);
  }

  window.Tripboard.ui = {
    $, el, radioKeys, get undoUntil() { return undoUntil; }, toast, TAB_PAGE, TAB_BUBBLE, PAGE_OUT, onSpring,
    lessMotion, segBubble, swell, go, stamp, openSheet, closeSheet, appPlugin, armDelete, confirmDelete,
    armConfirm, pressBounce, onHold, get qBox() { return qBox; }, qHeld, openQuick, quickMenus,
  };
})();
