// GitHub sync on the screen: its part of Settings › Data, setup links, and
// the top bar's badge. The sync itself is src/sync.js.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const icon = window.Tripboard.icon;
  const SHARE = window.Tripboard.share;
  const SET = window.Tripboard.settings;
  const SYNC = window.Tripboard.sync;
  const { $, el, toast } = UI;
  const { fmt, version, adopt, coverChanged } = V;

  // ---------- GitHub sync ----------
  let syncPaint = null;
  function ago(iso) {
    const s = Math.round((Date.now() - new Date(iso)) / 1000);
    if (s < 60) return i18n.t("just now");
    if (s < 3600) return i18n.tn(Math.round(s / 60), "1 min ago", "{n} min ago");
    if (s < 86400) return i18n.tn(Math.round(s / 3600), "1 h ago", "{n} h ago");
    return fmt({ day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
  }
  function syncSummary() {
    if (!SYNC || !SYNC.connected()) return { text: i18n.t("Off. Keep your trips on every device") };
    const st = SYNC.status, c = SET.get().sync;
    if (st.state === "error") return { text: i18n.t("Didn't finish. Open for why"), tone: "warn" };
    if (st.state === "syncing") return { text: i18n.t("Syncing…") };
    return { text: st.at ? i18n.t("{repo}, synced {ago}", { repo: c.owner + "/" + c.repo, ago: ago(st.at) }) : c.owner + "/" + c.repo };
  }
  const SYNC_STEPS = [
    [i18n.t("On GitHub, make a private repo for your trips (tripboard-data is a good name). Tick Add a README, so it isn't empty."), "https://github.com/new?name=tripboard-data&visibility=private"],
    [i18n.t("Make a fine-grained token. Under Repository access pick Only select repositories and choose that repo. Under Permissions give Contents Read and write. Nothing else."), "https://github.com/settings/personal-access-tokens/new"],
    [i18n.t("Copy the token and paste it below, with your GitHub user name and the repo's name."), null],
  ];
  // Another device in two taps: a setup link (or its QR code) carries the
  // repo and token in the address's #, which never leaves the browser.
  // Opening it asks first: any link someone got you to open could otherwise
  // point this device at their repo and send your trips there.
  // The web copy: index.html's keel-site.
  const WEB = window.Keel.releases.metaSite();
  const setupBase = () => (/^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname) ? location.origin + location.pathname : WEB);
  function setupLink() {
    const c = SET.get().sync;
    return window.Keel.setupLink.make(setupBase(), { token: c.token, owner: c.owner, repo: c.repo });
  }
  // What a link says, if it's one of Tripboard's: they name the owner and repo.
  function setupOf(conn) {
    const { token, owner, repo } = conn || {};
    return token && /^[\w.-]+$/.test(owner) && /^[\w.-]+$/.test(repo) ? { token, owner, repo } : null;
  }
  let pendingSetup = null;
  async function connectSync(v, status, btn) {
    if (btn) btn.disabled = true;
    status.textContent = i18n.t("Checking with GitHub…");
    try {
      const info = await SYNC.check(v);
      if (!info.private) { status.textContent = i18n.t("That repo is public, so anyone could read your trips. Make it private on GitHub (Settings, Danger zone), then connect."); return false; }
      if (SYNC.connected()) { SET.setSync({ token: "" }); await SYNC.forget(); }
      SET.setSync({ ...v, branch: info.branch });
      SYNC.start({ getDoc: () => V.doc, adopt, version, store: V.store, coverChanged, filesChanged: V.sweepFiles });
      SYNC.now();
      return true;
    } catch (e) { status.textContent = SYNC.explain(e); return false; }
    finally { if (btn) btn.disabled = false; }
  }
  function setupPanel() {
    const v = pendingSetup, c = SET.get().sync;
    const status = el("p.hint", { role: "status" });
    const go = el("button.btn.primary", { type: "button", text: i18n.t("Connect") });
    go.onclick = async () => { if (await connectSync(v, status, go)) { pendingSetup = null; V.render(); toast(i18n.t("Connected. Your trips are on their way.")); } };
    return el("section.panel.setup-ask", {},
      el("h2", { text: i18n.t("Connect this device?") }),
      el("p", { text: SYNC.connected() && (c.owner + "/" + c.repo) !== (v.owner + "/" + v.repo)
        ? i18n.t("This link connects Tripboard here to the GitHub repo {repo}, in place of {now}.", { repo: v.owner + "/" + v.repo, now: c.owner + "/" + c.repo })
        : i18n.t("This link connects Tripboard here to the GitHub repo {repo}.", { repo: v.owner + "/" + v.repo }) }),
      el("p.hint.warn", { text: i18n.t("Only continue if you made this link yourself, on another device of yours.") }),
      el("div.loc-actions", {}, go, el("button.btn.quiet", { type: "button", text: i18n.t("Don't connect"), onclick: () => { pendingSetup = null; V.render(); } })),
      status);
  }
  function addDevicePanel() {
    const link = setupLink();
    const Q = window.Keel && window.Keel.qr;
    const box = el("div.sync-qr", { role: "img", "aria-label": i18n.t("Setup code") });
    const svg = Q && Q.fits(link) ? Q.svg(link, { size: 200 }) : null;
    if (svg) box.innerHTML = svg;
    box.hidden = true;
    const show = el("button.btn", { type: "button", text: i18n.t("Show setup code"), hidden: !svg, onclick: () => { box.hidden = !box.hidden; show.textContent = box.hidden ? i18n.t("Show setup code") : i18n.t("Hide setup code"); } });
    const copy = async () => {
      try { await navigator.clipboard.writeText(link); toast(i18n.t("Setup link copied. Only send it to yourself.")); }
      catch (e) { toast(i18n.t("Couldn't copy the link.")); }
    };
    return el("section.panel", {},
      el("h2", { text: i18n.t("Add another device") }),
      el("p.hint.dim", { text: i18n.t("Point the other device's camera at this code, or send yourself the link and open it there. Tripboard asks before it connects.") }),
      svg ? box : null,
      el("div.loc-actions", {}, show, el("button.btn", { type: "button", text: i18n.t("Copy setup link"), onclick: copy })),
      el("p.hint.warn", { text: i18n.t("The code and the link hold your token. Only use them on your own devices.") }));
  }
  function pastePanel() {
    const input = el("input", { type: "url", autocomplete: "off", spellcheck: false, autocapitalize: "off", placeholder: WEB + "#t=…" });
    const status = el("p.hint", { role: "status" });
    const go = el("button.btn", { type: "button", text: i18n.t("Use link"), onclick: () => {
      const v = setupOf(window.Keel.setupLink.read(input.value));
      if (!v) { status.textContent = i18n.t("That isn't a Tripboard setup link."); return; }
      pendingSetup = v; V.render();
    } });
    return el("section.panel", {}, el("h2", { text: i18n.t("Have a setup link?") }),
      el("p.hint.dim", { text: i18n.t("From Settings › Data on a device that's already connected.") }),
      el("div.link-row", {}, input, go), status);
  }

  // GitHub sync, on the Data page: the setup form, or the repo and its status.
  function syncParts() {
    const c = SET.get().sync;
    const status = el("p.hint", { role: "status" });
    const out = pendingSetup ? [setupPanel()] : [];
    if (!SYNC.connected()) {
      if (pendingSetup) return out;
      const owner = el("input", { value: c.owner, autocomplete: "off", spellcheck: false, autocapitalize: "off", placeholder: "your-user-name" });
      const repo = el("input", { value: c.repo, autocomplete: "off", spellcheck: false, autocapitalize: "off" });
      const token = el("input", { type: "password", autocomplete: "off", spellcheck: false, placeholder: "github_pat_…" });
      const go = el("button.btn", { type: "button", text: i18n.t("Connect") });
      go.onclick = async () => {
        const v = { owner: owner.value.trim(), repo: repo.value.trim(), token: token.value.trim() };
        if (!v.owner || !v.repo || !v.token) { status.textContent = i18n.t("All three are needed."); return; }
        if (await connectSync(v, status, go)) V.render();
      };
      out.push(el("section.panel", {},
        el("p", { text: i18n.t("Sync keeps your trips in a private GitHub repo of yours, so your phone and computer see the same trips. Tripboard has no server: your trips go only to GitHub.") }),
        el("details.sync-steps", {}, el("summary", { text: i18n.t("How to make the repo and token") }),
          el("ol.steps", {}, SYNC_STEPS.map(([t, href]) => el("li", {}, t, href ? [" ", el("a", { href, target: "_blank", rel: "noopener noreferrer", text: i18n.t("Open") })] : null)))),
        el("label.field", {}, i18n.t("GitHub user name"), owner),
        el("label.field", {}, i18n.t("Repo"), repo),
        el("label.field", {}, i18n.t("Token"), token),
        el("div.loc-actions", {}, go), status,
        el("p.hint.dim", { text: i18n.t("The token is kept in this browser and sent only to GitHub. Anyone who can open this browser's Tripboard can use it, so give it only that one repo.") })),
      pastePanel());
      return out;
    }
    const line = el("p");
    const now = el("button.btn", { type: "button", text: i18n.t("Sync now"), onclick: () => SYNC.now() });
    syncPaint = () => {
      if (!line.isConnected) { syncPaint = null; return; }
      const st = SYNC.status;
      now.disabled = st.state === "syncing";
      line.textContent = st.state === "syncing" ? i18n.t("Syncing…") : st.state === "error" ? SYNC.explain(st.error) : st.at ? i18n.t("Synced {ago}.", { ago: ago(st.at) }) : i18n.t("Not synced yet on this device.");
      line.dataset.tone = st.state === "error" ? "warn" : "";
    };
    const repoUrl = "https://github.com/" + encodeURIComponent(c.owner) + "/" + encodeURIComponent(c.repo);
    out.push(el("section.panel", {}, el("h2", {}, el("a", { href: repoUrl, target: "_blank", rel: "noopener noreferrer", text: c.owner + "/" + c.repo })),
      line, el("p.hint.dim", { text: i18n.t("It syncs a few seconds after each change, when Tripboard opens, and every few minutes while it's open.") }),
      el("div.loc-actions", {}, now,
        el("button.btn.danger", { type: "button", text: i18n.t("Disconnect"), onclick: async () => {
          SET.setSync({ token: "" });
          await SYNC.forget();
          V.render();
          toast(i18n.t("Disconnected. Your trips stay on this device and in the repo."));
        } })),
      el("p.hint.dim", { text: i18n.t("Each trip is a file in the repo (trips/), with its cover photo (covers/). Changes made on two devices at once are merged; when both changed the same thing, the later change wins.") })),
    addDevicePanel());
    return out;
  }

  // The token leaves the address bar before anything else happens.
  function takeSetupLink() {
    const conn = window.Keel.setupLink.take("#/settings/data");
    if (conn === undefined) return false;
    const v = setupOf(conn);
    if (v) pendingSetup = v; else toast(i18n.t("That setup link is incomplete. Make a new one on the other device."));
    V.render();
    return true;
  }

  // The bar's sync badge. Turning arrows show only for a sync that takes a
  // moment, and stay long enough to be seen, so a quick one doesn't flash.
  let badgeShow = null, badgeHide = null, badgeSince = 0;
  function paintSyncBadge() {
    const b = $("syncBadge"), st = SYNC && SYNC.connected() ? SYNC.status : { state: "off" };
    const busy = st.state === "syncing" || !!SHARE.busy;
    const set = (state, ico, text) => {
      b.dataset.state = state;
      b.firstChild.replaceWith(icon(ico));
      $("syncBadgeText").textContent = text;
      b.title = text;
      b.hidden = false;
    };
    if (busy) {
      clearTimeout(badgeHide); badgeHide = null;
      if (!b.hidden && b.dataset.state === "syncing") return;
      if (!badgeShow) badgeShow = setTimeout(() => { badgeShow = null; badgeSince = Date.now(); set("syncing", "refresh", i18n.t("Syncing…")); }, 300);
      return;
    }
    clearTimeout(badgeShow); badgeShow = null;
    if (st.state === "error") { const off = st.error && st.error.kind === "offline"; set(off ? "offline" : "error", "cloudOff", off ? i18n.t("Offline") : i18n.t("Not synced")); return; }
    // On a computer the side bar has the room to say it's synced all the
    // time; a phone's bar shows only syncing and trouble.
    if (V.deskTrip() && st.state !== "off") {
      if (badgeHide) return;
      const synced = () => set("synced", "cloudCheck", i18n.t("Synced"));
      if (!b.hidden && b.dataset.state === "syncing") badgeHide = setTimeout(() => { badgeHide = null; synced(); }, Math.max(0, 900 - (Date.now() - badgeSince)));
      else synced();
      return;
    }
    if (b.hidden || badgeHide) return;
    badgeHide = setTimeout(() => { badgeHide = null; b.hidden = true; }, Math.max(0, 900 - (Date.now() - badgeSince)));
  }

  V.give({ get syncPaint() { return syncPaint; }, syncSummary, syncParts, takeSetupLink, paintSyncBadge });
})();
