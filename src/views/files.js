// A trip's Attachments tab (files, links and notes), their sheets, and the
// attachments a place shows. Files' bytes are in the store (src/store.js).
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const icon = window.Tripboard.icon;
  const { $, el, toast, openSheet, closeSheet, armDelete } = UI;
  const { view, findTrip, placesOf, mayEdit, sees, lockForm, save, undoable, againOn } = V;

  // ---------- Files ----------
  const filesOf = (id) => (V.doc.files || []).filter((x) => x.trip === id);
  const sizeLabel = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB");
  const kindOf = (f) => {
    const ext = (/\.(\w{1,5})$/.exec(f.name) || [])[1];
    return f.type === "application/pdf" ? "PDF" : f.type.startsWith("image/") ? i18n.t("Image") : ext ? ext.toUpperCase() : i18n.t("File");
  };
  let haveFiles = new Set();
  // New files ask once whether they sync or stay on this device.
  let pendingFiles = null, attachTo = "";
  function askFiles(list, trip, place) {
    if (!mayEdit(trip)) return;
    const ok = list.filter((f) => f.size <= M.MAX_FILE_MB * 1e6);
    const big = list.filter((f) => f.size > M.MAX_FILE_MB * 1e6).map((f) => f.name);
    if (big.length) toast(i18n.tn(big.length, "{join} is over {MAX_FILE_MB} MB, too big to keep here.", "{join} are over {MAX_FILE_MB} MB, too big to keep here.", { join: i18n.join(big), MAX_FILE_MB: M.MAX_FILE_MB }));
    if (!ok.length) return;
    pendingFiles = { list: ok, trip, place: place || "" };
    $("addFilesTitle").textContent = i18n.tn(ok.length, "Add 1 file", "Add {n} files");
    $("addFilesNames").textContent = i18n.join(ok.map((f) => f.name));
    openSheet($("addFilesSheet"));
  }
  for (const [id, local] of [["addFilesSync", false], ["addFilesLocal", true]]) {
    $(id).addEventListener("click", async () => {
      const p = pendingFiles;
      pendingFiles = null;
      await closeSheet($("addFilesSheet"));
      if (p) await addFiles(p.list, p.trip, { local, place: p.place });
    });
  }
  async function addFiles(list, trip, { local = false, place = "" } = {}) {
    const big = [], added = [];
    for (const file of list) {
      if (file.size > M.MAX_FILE_MB * 1e6) { big.push(file.name); continue; }
      const stamp = new Date().toISOString();
      const f = M.sanitizeFile({ id: M.newId(), trip: trip.id, name: file.name, type: file.type, size: file.size, local, place, createdAt: stamp, updatedAt: stamp });
      await V.store.setFile(f.id, file);
      haveFiles.add(f.id);
      added.push(f);
    }
    if (added.length) { V.doc.files = (V.doc.files || []).concat(added); save(); }
    if (big.length) toast(i18n.tn(big.length, "{join} is over {MAX_FILE_MB} MB, too big to keep here.", "{join} are over {MAX_FILE_MB} MB, too big to keep here.", { join: i18n.join(big), MAX_FILE_MB: M.MAX_FILE_MB }));
    else if (added.length) toast(i18n.tn(added.length, "Added 1 file.", "Added {n} files."));
    if ($("placeSheet").open) paintPlaceFiles();
  }
  $("fileAdd").addEventListener("change", (e) => {
    const trip = findTrip(view.trip);
    if (trip && e.target.files.length) askFiles([...e.target.files], trip, attachTo);
    attachTo = "";
    e.target.value = "";
  });

  function renderFiles(main, trip) {
    $("title").textContent = trip.name;
    const list = filesOf(trip.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    // A file dropped anywhere on the page joins the trip (with a mouse).
    main.ondragover = (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); main.classList.add("file-over"); } };
    main.ondragleave = (e) => { if (e.target === main) main.classList.remove("file-over"); };
    main.ondrop = (e) => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); main.classList.remove("file-over"); askFiles([...e.dataTransfer.files], trip); };
    if (!list.length) {
      main.append(el("div.empty", {}, el("p", { text: i18n.t("Nothing here yet.") }),
        el("p.dim", { text: window.matchMedia("(pointer: fine)").matches ? i18n.t("Keep tickets, bookings, links and notes with the trip, to open without a connection. Add one with +, or drop a file here.") : i18n.t("Keep tickets, bookings, links and notes with the trip, to open without a connection. Add one with +.") })));
      return;
    }
    const placeName = (f) => { const p = f.place && V.doc.places.find((x) => x.id === f.place); return p ? p.name : ""; };
    const local = (f) => (f.local ? el("span.attached-local", { title: i18n.t("Only this device"), "aria-label": i18n.t("Only this device") }, icon("phone")) : null);
    const row = (f) => {
      const meta = f.kind === "link" ? [M.linkHost(f.url), placeName(f)]
        : f.kind === "note" ? [firstLine(f.text), placeName(f)]
        : [kindOf(f), sizeLabel(f.size), placeName(f), haveFiles.has(f.id) ? "" : i18n.t("not on this device yet")];
      return el("button.xrow", { type: "button", onclick: (e) => openEntry(f, trip, e.currentTarget) },
        el("span.xrow-ic", {}, icon(entryIcon(f))),
        el("span.xrow-text", {}, el("span.xrow-title", { text: f.name }), el("span.xrow-meta", { text: meta.filter(Boolean).join(" · ") })), local(f));
    };
    const byAdded = (a, b) => String(a.createdAt).localeCompare(String(b.createdAt));
    const wrap = el("div.groups.files-groups");
    for (const [kind, title, items] of [["note", i18n.t("Notes"), list.filter((f) => f.kind === "note").sort(byAdded)],
      ["link", i18n.t("Links"), list.filter((f) => f.kind === "link").sort(byAdded)], ["file", i18n.t("Files"), list.filter(M.hasBytes)]]) {
      if (items.length) wrap.append(el("section.group.files-" + kind, {}, el("div.group-head", {}, el("h2", { text: title }), el("span.count", { text: String(items.length) })),
        el("div.xrows", {}, items.map(row))));
    }
    main.append(wrap);
    if (window.matchMedia("(pointer: fine)").matches) main.append(el("p.dim.hint.page-hint", { text: i18n.t("Drop files here to add them.") }));
  }
  const entryIcon = (f) => (f.kind === "link" ? "link" : f.kind === "note" ? "note" : f.type.startsWith("image/") ? "image" : "file");
  const firstLine = (t) => { const l = String(t || "").split("\n").find((x) => x.trim()) || ""; return l.length > 80 ? l.slice(0, 80) + "…" : l; };
  function openEntry(f, trip, from) {
    if (f.kind === "link") openLink(f, trip, from);
    else if (f.kind === "note") openNote(f, trip, from);
    else openFile(f, trip, from);
  }

  // The + on Attachments, and Attach in Edit place: a file, a link or a note.
  const kindTrip = () => (sheetPlace() ? V.placeTrip : findTrip(view.trip));
  $("addKindFile").addEventListener("click", async () => { await closeSheet($("addKindSheet")); attachTo = sheetPlace(); $("fileAdd").click(); });
  $("addKindLink").addEventListener("click", async () => { await closeSheet($("addKindSheet")); const t = kindTrip(); if (t) openLink(null, t); });
  $("addKindNote").addEventListener("click", async () => { await closeSheet($("addKindSheet")); const t = kindTrip(); if (t) openNote(null, t); });

  // A link's or note's sheet: Kept, and the place it belongs to.
  function keptSeg(prefix, get, set) {
    const paint = () => {
      $(prefix + "KeptSeg").replaceChildren(...[[false, i18n.t("Synced")], [true, i18n.t("Only this device")]].map(([local, label]) =>
        el("button", { type: "button", role: "radio", "aria-checked": String(get() === local), text: label, onclick: () => { set(local); paint(); } })));
      $(prefix + "KeptHint").textContent = get() ? i18n.t("Stays here. Other devices and other people don't see it.") : i18n.t("On all your devices, and with everyone the trip is shared with.");
    };
    paint();
  }
  function placeOptions(select, trip, value) {
    select.replaceChildren(el("option", { value: "", text: i18n.t("None") }),
      ...placesOf(trip.id).slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => el("option", { value: p.id, text: p.name })));
    select.value = value && placesOf(trip.id).some((p) => p.id === value) ? value : "";
  }
  const sheetPlace = () => ($("placeSheet").open && V.editingPlace ? V.editingPlace.id : "");
  // Adds a new link or note, or changes the one being edited.
  function keepEntry(editing, trip, fields, local) {
    if (editing) {
      const f = (V.doc.files || []).find((x) => x.id === editing.id);
      if (f) { Object.assign(f, fields); if (local) f.local = true; else delete f.local; }
    } else {
      const stamp = new Date().toISOString();
      V.doc.files = (V.doc.files || []).concat(M.sanitizeFile({ id: M.newId(), trip: trip.id, ...fields, local, createdAt: stamp, updatedAt: stamp }));
    }
    save();
    if ($("placeSheet").open) paintPlaceFiles();
  }
  function deleteEntry(btn, sheet, f) {
    btn.hidden = !f;
    if (!f) return;
    armDelete(btn, i18n.t("Delete"), () => {
      closeSheet(sheet);
      undoable(i18n.t("Deleted {name}.", { name: f.name }), () => { V.doc.files = V.doc.files.filter((x) => x.id !== f.id); });
      if ($("placeSheet").open) paintPlaceFiles();
    });
  }

  let editingLink = null, linkTrip = null, linkLocal = false;
  function openLink(f, trip, from) {
    againOn($("linkSheet"), "files", f, trip, openLink);
    editingLink = f; linkTrip = trip;
    const form = $("linkForm");
    form.reset();
    form.url.removeAttribute("aria-invalid");
    $("linkSheetTitle").textContent = f ? i18n.t("Link") : i18n.t("Add a link");
    form.url.value = f ? f.url : "";
    form.name.value = f ? f.name : "";
    form.note.value = (f && f.note) || "";
    $("linkOpenRow").hidden = !f || !f.url;
    if (f && f.url) $("linkOpen").href = f.url;
    placeOptions($("linkPlace"), trip, f ? f.place : sheetPlace());
    linkLocal = !!(f && f.local);
    keptSeg("link", () => linkLocal, (v) => { linkLocal = v; });
    deleteEntry($("linkDelete"), $("linkSheet"), f);
    lockForm(form, !mayEdit(trip));
    openSheet($("linkSheet"), from);
    if (!f) form.url.focus();
  }
  $("linkForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    const url = M.linkUrl(form.url.value);
    if (!url) { form.url.setAttribute("aria-invalid", "true"); form.url.focus(); toast(i18n.t("That isn't a web address. Links start with http:// or https://.")); return; }
    form.url.removeAttribute("aria-invalid");
    const closing = closeSheet($("linkSheet"));
    keepEntry(editingLink, linkTrip, { kind: "link", url, name: form.name.value.trim() || M.linkHost(url), place: form.place.value, note: form.note.value }, linkLocal);
    await closing;
  });

  let editingNote = null, noteTrip = null, noteLocal = false;
  function openNote(f, trip, from) {
    againOn($("noteSheet"), "files", f, trip, openNote);
    editingNote = f; noteTrip = trip;
    const form = $("noteForm");
    form.reset();
    form.text.removeAttribute("aria-invalid");
    $("noteSheetTitle").textContent = f ? f.name : i18n.t("Add a note");
    form.name.value = f ? f.name : "";
    form.text.value = f ? f.text || "" : "";
    placeOptions($("notePlace"), trip, f ? f.place : sheetPlace());
    noteLocal = !!(f && f.local);
    keptSeg("note", () => noteLocal, (v) => { noteLocal = v; });
    deleteEntry($("noteDelete"), $("noteSheet"), f);
    lockForm(form, !mayEdit(trip));
    openSheet($("noteSheet"), from);
    if (!f) form.name.focus();
  }
  $("noteForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    if (!form.text.value.trim()) { form.text.setAttribute("aria-invalid", "true"); form.text.focus(); return; }
    form.text.removeAttribute("aria-invalid");
    const closing = closeSheet($("noteSheet"));
    keepEntry(editingNote, noteTrip, { kind: "note", text: form.text.value, name: form.name.value.trim() || firstLine(form.text.value).slice(0, 60) || i18n.t("Note"), place: form.place.value }, noteLocal);
    await closing;
  });

  let editingFile = null, fileLocal = false;
  function paintKept() {
    $("fileKeptSeg").replaceChildren(...[[false, i18n.t("Synced")], [true, i18n.t("Only this device")]].map(([local, label]) =>
      el("button", { type: "button", role: "radio", "aria-checked": String(fileLocal === local), text: label, onclick: () => { fileLocal = local; paintKept(); } })));
    $("fileKeptHint").textContent = fileLocal ? i18n.t("Stays here. Other devices and other people don't see it.") : i18n.t("On all your devices, and with everyone the trip is shared with.");
  }
  async function openFile(f, trip, from) {
    againOn($("fileSheet"), "files", f, trip, openFile);
    editingFile = f;
    const form = $("fileForm");
    form.reset();
    form.name.value = f.name;
    form.note.value = f.note || "";
    $("filePlace").replaceChildren(el("option", { value: "", text: i18n.t("None") }),
      ...placesOf(trip.id).slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => el("option", { value: p.id, text: p.name })));
    $("filePlace").value = f.place && placesOf(trip.id).some((p) => p.id === f.place) ? f.place : "";
    fileLocal = !!f.local;
    paintKept();
    const blob = await V.store.file(f.id);
    $("fileInfo").textContent = i18n.t(blob ? "{kind} · {size} · added {date}" : "{kind} · {size} · added {date}. It isn't on this device yet; it comes with the next sync.", { kind: kindOf(f), size: sizeLabel(f.size), date: i18n.date(new Date(f.createdAt)) });
    $("fileOpen").disabled = $("fileSaveCopy").disabled = !blob;
    const url = () => URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: f.type }));
    $("fileOpen").onclick = () => { const u = url(); window.open(u, "_blank", "noopener"); setTimeout(() => URL.revokeObjectURL(u), 60000); };
    $("fileSaveCopy").onclick = () => saveOut(f.name, blob, f.type);
    armDelete($("fileDelete"), i18n.t("Delete"), () => {
      closeSheet($("fileSheet"));
      undoable(i18n.t("Deleted {name}.", { name: f.name }), () => { V.doc.files = V.doc.files.filter((x) => x !== f); });
    });
    lockForm(form, !mayEdit(trip));
    openSheet($("fileSheet"), from);
  }
  $("fileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    if (!form.name.value.trim()) { form.name.setAttribute("aria-invalid", "true"); form.name.focus(); return; }
    form.name.removeAttribute("aria-invalid");
    Object.assign(editingFile, { name: form.name.value, place: form.place.value, note: form.note.value });
    if (fileLocal) editingFile.local = true; else delete editingFile.local;
    const closing = closeSheet($("fileSheet"));
    save();
    await closing;
  });
  // A file out of the app: a browser's download, or the phone's share sheet,
  // which says itself where it went.
  async function saveOut(name, data, type) {
    try {
      const how = await window.Keel.share.save(name, data, { type });
      if (how === "saved" || how === "downloaded") toast(i18n.t("Saved {name}.", { name }));
    } catch (e) { console.error(e); toast(i18n.t("Couldn't save {name}.", { name })); }
  }
  // Opens a file's bytes in a new tab, or says why it can't.
  async function viewFile(f) {
    const blob = await V.store.file(f.id);
    if (!blob) { toast(i18n.t("{name} isn't on this device yet; it comes with the next sync.", { name: f.name })); return; }
    const u = URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: f.type }));
    window.open(u, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  const filesOn = (placeId) => (V.doc.files || []).filter((f) => f.place === placeId);
  function fileButtons(list) {
    return list.map((f) => {
      // A link shows where it goes, in grey after its name, as far as there's room.
      const where = f.kind === "link" && f.url ? f.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : "";
      const kids = [icon(entryIcon(f)), el("span", { text: f.name }), where ? el("span.attached-url", { text: where, dir: "ltr" }) : null,
        f.local ? el("span.attached-local", { title: i18n.t("Only this device"), "aria-label": i18n.t("Only this device") }, icon("phone")) : null];
      return el("li", {}, f.kind === "link" ? el("a.attached-file", { href: f.url, target: "_blank", rel: "noopener noreferrer" }, ...kids)
        : el("button.attached-file", { type: "button", onclick: (e) => (f.kind === "note" ? openNote(f, findTrip(f.trip), e.currentTarget) : viewFile(f)) }, ...kids));
    });
  }
  function paintPlaceFiles() {
    const on = !!V.editingPlace && sees(V.placeTrip, "files");
    $("placeFilesRow").hidden = !on;
    if (on) $("placeFiles").replaceChildren(...fileButtons(filesOn(V.editingPlace.id)));
    $("placeAttach").hidden = !mayEdit(V.placeTrip);
  }
  $("placeAttach").addEventListener("click", (e) => {
    if (V.editingPlace) openSheet($("addKindSheet"), e.currentTarget);
  });

  // Bytes whose record is gone (deleted, past its Undo) are let go at start.
  async function sweepFiles() {
    const ids = await V.store.fileIds().catch(() => []);
    const live = new Set((V.doc.files || []).map((f) => f.id));
    for (const id of ids) if (!live.has(id)) await V.store.dropFile(id);
    haveFiles = new Set(ids.filter((id) => live.has(id)));
    if (view.mode === "files") V.render();
  }

  V.give({
    sizeLabel, get haveFiles() { return haveFiles; }, renderFiles, saveOut, filesOn, fileButtons,
    paintPlaceFiles, sweepFiles,
  });
})();
