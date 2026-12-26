// Backup files: saving and restoring one, the phone's Google backup, and
// Google Drive's (its page in Settings; the talking to Drive is src/drive.js).
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const SET = window.Tripboard.settings;
  const SYNC = window.Tripboard.sync;
  const DRIVE = window.Tripboard.drive;
  const { $, el, toast, armConfirm } = UI;
  const { today, fmt, covers, setDoc, undoable } = V;

  // ---------- Backup files ----------
  const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  function fromDataUrl(url) {
    const [head, b64] = String(url).split(",");
    const type = (/^data:([^;]+)/.exec(head) || [])[1] || "image/jpeg";
    const bin = atob(b64 || "");
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
  }
  const fileName = (s) => (s.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "trips");
  // A backup: the trips with their covers and files, as data addresses.
  async function backupData(tripIds, room = Infinity) {
    const data = M.backupOf(V.doc, tripIds);
    const put = (into, id, url) => { if (url.length <= room) { into[id] = url; room -= url.length; } };
    for (const t of data.trips) {
      const blob = t.cover ? await V.store.cover(t.id) : null;
      if (blob) put(data.covers, t.id, await toDataUrl(blob));
    }
    for (const f of data.files.filter(M.hasBytes)) {
      const blob = await V.store.file(f.id);
      if (blob && blob.size < room) put(data.blobs, f.id, await toDataUrl(blob.type ? blob : new Blob([blob], { type: f.type })));
    }
    return data;
  }

  // The phone's Google backup (Android, keel's phonebackup.js): Android takes
  // one file of ours, written as the app is left, and a new phone starts from
  // it. The trips as in a backup, and Settings without its keys and tokens.
  // Google keeps 25 MB per app and nothing past that, so files go in only
  // while there's room; without one, its row says it isn't on this device.
  const PHONE_ROOM = 15e6;
  let phoneSeen = "";
  async function phoneCopy() {
    // Nothing here and nothing deleted: a copy of that would replace a good one.
    if (!V.doc.trips.length && !Object.keys(V.doc.deleted || {}).length) return null;
    const settings = SET.forBackup(), seen = JSON.stringify([V.doc, settings]);
    if (seen === phoneSeen) return null;
    const { exportedAt, ...data } = await backupData(null, PHONE_ROOM);
    phoneSeen = seen;
    return { ...data, settings };
  }
  async function startPhoneBackup() {
    const G = window.Keel.phoneBackup.create({ key: "tripboard.phoneBackup", read: phoneCopy });
    if (!G.on) return;
    // With trips or sync here already, what's here is the newer.
    if (!V.doc.trips.length && !(SYNC && SYNC.connected())) {
      const got = await G.find();
      if (got) {
        SET.takeBackup(got.settings);
        if (got.trips && got.trips.length && !(await restoreData(got))) return;
      }
    }
    if (V.doc.trips.length || (SYNC && SYNC.connected())) G.done();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") G.save(); });
  }
  async function saveBackup(tripIds) {
    const data = await backupData(tripIds);
    const name = (data.trips.length === 1 ? fileName(data.trips[0].name) : "tripboard") + "-" + today() + ".json";
    await V.saveOut(name, JSON.stringify(data, null, 1), "application/json");
  }
  async function restoreBackup(file) {
    let data;
    try { data = JSON.parse(await file.text()); }
    catch (e) { toast(i18n.t("That file isn't a Tripboard backup.")); return; }
    await restoreData(data);
  }
  // Adds the backup's trips here, and replaces a trip that's already here;
  // Undo takes it back.
  async function restoreData(data) {
    let r;
    try { r = M.mergeBackup(V.doc, data); }
    catch (e) { toast(e.message); return false; }
    for (const id of r.ids) {
      const url = data.covers && data.covers[id];
      if (url) { await V.store.setCover(id, fromDataUrl(url)); if (covers.get(id)) URL.revokeObjectURL(covers.get(id)); covers.delete(id); }
      const t = r.doc.trips.find((x) => x.id === id);
      if (t && t.cover) t.coverAt = new Date().toISOString();
    }
    for (const f of r.doc.files || []) {
      const url = data.blobs && data.blobs[f.id];
      if (url && r.ids.includes(f.trip)) { await V.store.setFile(f.id, fromDataUrl(url)); V.haveFiles.add(f.id); }
    }
    const n = r.added + r.replaced;
    undoable((r.replaced ? i18n.tn(n, "Restored 1 trip ({replaced} replaced).", "Restored {n} trips ({replaced} replaced).", { replaced: r.replaced }) : i18n.tn(n, "Restored 1 trip.", "Restored {n} trips.")), () => setDoc(r.doc));
    return true;
  }

  // ---------- Google Drive backups (src/drive.js) ----------
  // Dated copies of every trip beside GitHub sync, not a second sync: a
  // backup never merges on its own. Restoring one is the same as restoring
  // a backup file, and Undo takes it back.
  const driveOn = () => !!(DRIVE && DRIVE.available);
  let driveList = null, driveBusy = false;
  const deviceName = () => { const P = window.Keel.platform || {}; return P.native ? (P.os === "ios" ? "iPhone" : "Android") : P.desktop ? (P.desktopOs === "linux" ? "Linux" : "Windows") : "Browser"; };
  const when = (at) => fmt({ day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(at));
  function driveSummary() {
    if (!DRIVE.on) return { text: i18n.t("Off. Dated copies of your trips") };
    if (driveBusy) return { text: i18n.t("Backing up…") };
    if (DRIVE.auto && DRIVE.due && !DRIVE.signedIn) return { text: i18n.t("A backup is due. Open to back up"), tone: "warn" };
    const last = DRIVE.last;
    return { text: last ? i18n.t("Last backup {when}", { when: when(last.at) }) : i18n.t("No backup yet") };
  }
  function driveError(e) {
    if (e && e.code === "cancelled") return;
    toast((e && e.message) || i18n.t("Google Drive didn't answer. Try again."));
  }
  const drivePaint = () => { if (/^#\/settings(\/drive)?$/.test(location.hash)) V.render(); };
  async function loadDriveList(ask) {
    if (!DRIVE.on || (!ask && !DRIVE.signedIn)) return;
    try {
      if (ask) await DRIVE.getToken(true, "list");
      driveList = await DRIVE.list();
    } catch (e) { if (ask) driveError(e); }
    drivePaint();
  }
  async function connectDrive() {
    try {
      const email = await DRIVE.connect();
      toast(email ? i18n.t("Google Drive connected as {email}.", { email }) : i18n.t("Google Drive connected."));
      await loadDriveList(false);
    } catch (e) { driveError(e); }
    drivePaint();
  }
  // `quiet`: the automatic one, which speaks only when it fails.
  async function backupToDrive(quiet) {
    if (!DRIVE.on || driveBusy) return;
    if (quiet && !V.doc.trips.length) return;
    driveBusy = true;
    drivePaint();
    try {
      if (!quiet) await DRIVE.getToken(true, "backup");
      const data = await backupData();
      await DRIVE.upload(JSON.stringify(data), deviceName());
      driveList = await DRIVE.list().catch(() => driveList);
      if (!quiet) toast(i18n.t("Backed up to Google Drive."));
    } catch (e) {
      if (!quiet || e.code !== "signin") driveError(e);
    } finally {
      driveBusy = false;
      drivePaint();
    }
  }
  // A backup that's due goes up when a token is at hand without asking.
  // A browser's lasts an hour from signing in, so there it often waits for
  // a tap (the Settings row says so).
  function maybeDriveBackup() {
    if (!driveOn() || !DRIVE.on || !DRIVE.auto || !DRIVE.due || !DRIVE.signedIn || document.visibilityState !== "visible") return;
    backupToDrive(true);
  }
  async function restoreDrive(f) {
    try {
      toast(i18n.t("Restoring…"));
      const data = await DRIVE.download(f.id);
      await restoreData(data);
    } catch (e) { driveError(e); }
  }
  function renderDrive(main) {
    $("title").textContent = i18n.t("Google Drive");
    if (!driveOn()) {
      main.append(el("p.dim.hint.page-hint", { text: i18n.t("Google Drive backups aren't set up in this copy of Tripboard yet.") }));
      return;
    }
    if (!DRIVE.on) {
      main.append(el("p.dim.hint.page-hint", { text: i18n.t("Puts a dated copy of all your trips, with their photos and files, in a Tripboard folder in your Google Drive. The newest three are kept.") }),
        el("section.panel", {}, el("div.loc-actions", {}, el("button.btn", { type: "button", text: i18n.t("Connect Google Drive"), onclick: connectDrive }))),
        el("p.dim.hint", { text: i18n.t("Tripboard can see only the files it puts there, nothing else in your Drive. Backups go from this device straight to Google.") }));
      return;
    }
    const last = DRIVE.last;
    const line = driveBusy ? i18n.t("Backing up…") : last ? i18n.t("Last backup {when}.", { when: when(last.at) }) : i18n.t("No backup yet.");
    const often = (d) => (d === 1 ? i18n.t("Every day") : d === 7 ? i18n.t("Every week") : d === 30 ? i18n.t("Every month") : i18n.tn(d, "Every day", "Every {n} days"));
    const auto = el("select", { onchange: (e) => { const d = Number(e.target.value); DRIVE.auto = d > 0; if (d) DRIVE.every = d; V.render(); } },
      el("option", { value: "0", selected: !DRIVE.auto, text: i18n.t("Off") }),
      DRIVE.EVERY.map((d) => el("option", { value: String(d), selected: DRIVE.auto && DRIVE.every === d, text: often(d) })));
    const disconnect = el("button.btn.danger", { type: "button" });
    armConfirm(disconnect, i18n.t("Disconnect"), async () => {
      await DRIVE.disconnect();
      driveList = null;
      V.render();
      toast(i18n.t("Google Drive disconnected. The backups stay in your Drive."));
    });
    main.append(el("section.panel", {}, el("h2", { text: DRIVE.email || i18n.t("Google Drive") }),
      el("p", { text: line }),
      el("div.loc-actions", {}, el("button.btn", { type: "button", text: i18n.t("Back up now"), disabled: driveBusy || !V.doc.trips.length, onclick: () => backupToDrive(false) }), disconnect)),
    el("section.panel", {},
      el("label.field", {}, i18n.t("Back up by itself"), auto),
      el("p.hint.dim", { text: window.Keel.platform && window.Keel.platform.bundled ? i18n.t("When one is due, it goes up the next time Tripboard opens.")
        : i18n.t("When one is due, it goes up the next time Tripboard opens. In a browser Google's sign-in lasts an hour, so it may ask you to tap Back up now.") })),
    driveBackupsPanel());
    if (!driveList) loadDriveList(false);
  }
  function driveBackupsPanel() {
    const box = el("section.panel", {}, el("h2", { text: i18n.t("Backups") }));
    if (!driveList) {
      box.append(el("p.hint.dim", { text: DRIVE.signedIn ? i18n.t("Loading…") : i18n.t("Google asks again before showing them.") }),
        DRIVE.signedIn ? null : el("div.loc-actions", {}, el("button.btn.quiet", { type: "button", text: i18n.t("Show backups"), onclick: () => loadDriveList(true) })));
      return box;
    }
    if (!driveList.length) { box.append(el("p.hint.dim", { text: i18n.t("None yet.") })); return box; }
    box.append(el("ul.drive-list", {}, driveList.map((f) => {
      const del = el("button.btn.quiet", { type: "button" });
      armConfirm(del, i18n.t("Delete"), async () => {
        try { await DRIVE.remove(f.id); driveList = driveList.filter((x) => x.id !== f.id); toast(i18n.t("Backup deleted.")); }
        catch (e) { driveError(e); }
        V.render();
      });
      return el("li", {},
        el("span.drive-text", {}, el("span", { text: when(f.at) }), el("span.dim", { text: [V.mb(f.size), f.from ? i18n.t("from {device}", { device: f.from }) : ""].filter(Boolean).join(" · ") })),
        el("span.drive-btns", {}, el("button.btn.quiet", { type: "button", text: i18n.t("Restore"), onclick: () => restoreDrive(f) }), del));
    })), el("p.hint.dim", { text: i18n.t("Restoring adds the backup's trips here, and replaces a trip that's already here. Undo takes it back.") }));
    return box;
  }

  V.give({
    startPhoneBackup, saveBackup, restoreBackup, restoreData, driveOn, driveSummary, loadDriveList, connectDrive,
    backupToDrive, maybeDriveBackup, renderDrive,
  });
})();
