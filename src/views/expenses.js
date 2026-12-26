// A trip's Expenses tab, and the expense sheet.
(function () {
  const UI = window.Tripboard.ui;
  const V = window.Tripboard.views;
  const M = window.Tripboard.model;
  const SET = window.Tripboard.settings;
  const { $, el, openSheet, closeSheet, armDelete } = UI;
  const { dayLabel, placesOf, mayEdit, lockForm, save, undoable, againOn } = V;

  // ---------- Expenses ----------
  const expensesOf = (id) => (V.doc.expenses || []).filter((x) => x.trip === id);
  function money(amount, currency) {
    try { return new Intl.NumberFormat(i18n.lang, { style: "currency", currency }).format(amount); }
    catch (e) { return amount + " " + currency; }
  }
  const moneyList = (totals) => totals.map((t) => money(t.total, t.currency)).join(" + ");

  function renderExpenses(main, trip) {
    $("title").textContent = trip.name;
    const list = expensesOf(trip.id);
    if (!list.length) {
      main.append(el("div.empty", {}, el("p", { text: i18n.t("No expenses yet.") }), el("p.dim", { text: i18n.t("Add what the trip costs with +.") })));
      return;
    }
    const totals = M.expenseTotals(list);
    main.append(el("section.panel.spend", {},
      el("h2", { text: i18n.t("Total") }),
      el("p.spend-total", {}, totals.map((t) => el("span", { text: money(t.total, t.currency) }))),
      totals.length > 1 ? el("p.hint.dim", { text: i18n.t("Each currency adds up on its own, without exchange rates.") }) : null,
      el("ul.spend-cats", {}, M.expensesByCategory(list).map((g) => el("li", {}, el("span", { text: g.title }), el("span.amount", { text: moneyList(g.totals) }))))));
    const wrap = el("div.groups");
    for (const g of M.expenseDays(list)) {
      const title = g.day ? (trip.start ? i18n.t("Day {n} · {date}", { n: M.dayIndex(trip, g.day), date: dayLabel(g.day) }) : dayLabel(g.day)) : i18n.t("No date");
      wrap.append(el("section.group", {},
        el("div.group-head", {}, el("h2", { text: title }), el("span.count", { text: moneyList(M.expenseTotals(g.items)) })),
        el("div.xrows", {}, g.items.map((x) => {
          const place = x.place && V.doc.places.find((p) => p.id === x.place);
          return el("button.xrow", { type: "button", onclick: (e) => openExpense(x, trip, e.currentTarget) },
            el("span.xrow-text", {}, el("span.xrow-title", { text: x.title }),
              el("span.xrow-meta", { text: M.EXPENSE_CATEGORY.get(x.category) + (place ? " · " + place.name : "") + (x.note ? " · " + x.note : "") })),
            el("span.amount", { text: money(x.amount, x.currency) }));
        }))));
    }
    main.append(wrap);
  }

  let editingExpense = null, expenseTrip = null;
  const lastCurrency = () => { try { return localStorage.getItem("tripboard.currency") || ""; } catch (e) { return ""; } };
  function openExpense(x, trip, from) {
    againOn($("expenseSheet"), "expenses", x, trip, openExpense);
    editingExpense = x;
    expenseTrip = trip;
    const f = $("expenseForm");
    f.reset();
    f.amount.removeAttribute("aria-invalid");
    const mine = expensesOf(trip.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const cur = x ? x.currency : (mine[0] && mine[0].currency) || lastCurrency() || "USD";
    const codes = [...new Set([cur, ...mine.map((e) => e.currency), ...M.CURRENCIES])];
    $("expenseCurrency").replaceChildren(...codes.map((c) => el("option", { value: c, text: c })));
    $("expenseCurrency").value = cur;
    $("expenseCategory").replaceChildren(...M.EXPENSE_CATEGORIES.map(([id, label]) => el("option", { value: id, text: label })));
    $("expenseCategory").value = x ? x.category : "food";
    const dated = !!trip.start;
    $("expenseDay").hidden = !dated;
    $("expenseDayInput").hidden = dated;
    $("expenseDay").replaceChildren(el("option", { value: "", text: i18n.t("No date") }),
      ...M.tripDays(trip, placesOf(trip.id)).map((d) => el("option", { value: d, text: trip.start ? i18n.t("Day {n} · {date}", { n: M.dayIndex(trip, d), date: dayLabel(d) }) : dayLabel(d) })));
    const today = new Date().toISOString().slice(0, 10);
    const day = x ? x.day || "" : M.tripDays(trip, []).includes(today) ? today : "";
    $("expenseDay").value = day;
    $("expenseDayInput").value = day;
    $("expensePlace").replaceChildren(el("option", { value: "", text: i18n.t("None") }),
      ...placesOf(trip.id).slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => el("option", { value: p.id, text: p.name })));
    $("expensePlace").value = (x && x.place && placesOf(trip.id).some((p) => p.id === x.place)) ? x.place : "";
    // Who paid, once the trip has more than one person on it.
    const people = trip.members || [];
    $("expensePaidRow").hidden = people.length < 2;
    $("expensePaidBy").replaceChildren(el("option", { value: "", text: i18n.t("Not set") }),
      ...people.map((m) => el("option", { value: m.id, text: m.id === SET.get().me.id ? i18n.t("You") : m.name || i18n.t("Someone") })));
    $("expensePaidBy").value = x ? x.paidBy || "" : people.length > 1 ? SET.get().me.id : "";
    f.amount.value = x ? String(x.amount) : "";
    f.title.value = x ? x.title : "";
    f.note.value = x ? x.note || "" : "";
    $("expenseSheetTitle").textContent = x ? i18n.t("Edit expense") : i18n.t("Add an expense");
    $("expenseSave").textContent = x ? i18n.t("Save") : i18n.t("Add expense");
    $("expenseDelete").hidden = !x;
    if (x) armDelete($("expenseDelete"), i18n.t("Delete"), () => {
      closeSheet($("expenseSheet"));
      undoable(i18n.t("Deleted {title}.", { title: x.title }), () => { V.doc.expenses = V.doc.expenses.filter((e) => e !== x); });
    });
    lockForm(f, !mayEdit(trip));
    openSheet($("expenseSheet"), from);
  }
  // "12,50" and "1 200.5" are amounts too.
  function parseAmount(v) {
    let t = String(v).replace(/[\s\u00a0']/g, "");
    if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(",", ".");
    t = t.replace(/,/g, "");
    return /^\d+(\.\d+)?$/.test(t) ? +t : null;
  }
  $("expenseForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const amount = parseAmount(f.amount.value);
    if (amount == null) { f.amount.setAttribute("aria-invalid", "true"); f.amount.focus(); return; }
    const stamp = new Date().toISOString();
    const x = editingExpense || { id: M.newId(), trip: expenseTrip.id, createdAt: stamp };
    Object.assign(x, { amount, currency: f.currency.value, title: f.title.value, category: f.category.value,
      day: expenseTrip.start ? $("expenseDay").value : $("expenseDayInput").value, place: f.place.value, note: f.note.value, updatedAt: stamp });
    if (!$("expensePaidRow").hidden) x.paidBy = $("expensePaidBy").value;
    try { localStorage.setItem("tripboard.currency", x.currency); } catch (err) { /* private window */ }
    if (!editingExpense) { V.doc.expenses = V.doc.expenses || []; V.doc.expenses.push(x); }
    const closing = closeSheet($("expenseSheet"));
    save();
    await closing;
  });

  V.give({ renderExpenses, openExpense });
})();
