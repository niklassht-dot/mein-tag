/* ==========================================================
   Sportjahr: ein Kästchen pro Tag (Teil von „Training“)
   Kraft    = eingetragenes Training oder abgehakter Gym-Termin
   Ausdauer = eingetragener Lauf oder Radfahrt
   Handy: zwei Halbjahre untereinander, ab 700px das ganze Jahr in einer Reihe.
   ========================================================== */

(function () {
  "use strict";
  const { esc, store, today, fmtLong, MONTHS, $, $$ } = App;
  const M = window.LifeModel;
  let year = 0;     // 0 = laufendes Jahr
  let picked = "";  // angetippter Tag

  /** { datum: { strength: [Text], cardio: [Text] } } */
  function sportDays() {
    const map = {};
    const at = (d) => (map[d] = map[d] || { strength: [], cardio: [] });
    store.all("sessions").filter((s) => !s.active && s.date).forEach((s) => at(s.date).strength.push(s.name || "Training"));
    store.all("events").filter((e) => e.type === "training").forEach((e) => {
      const days = new Set(e.doneDates || []);
      if (e.done && (!e.repeat || e.repeat === "none")) days.add(e.date);
      days.forEach((d) => { if (!at(d).strength.length) map[d].strength.push(e.title || "Training"); });
    });
    store.all("runs").filter((r) => r.date).forEach((r) => { const i = App.cardioItem(r); at(r.date).cardio.push(i.sub ? `${i.title} (${i.sub})` : i.title); });
    return map;
  }

  const kindOf = (d) => (!d ? "" : d.strength.length && d.cardio.length ? "both" : d.strength.length ? "strength" : d.cardio.length ? "cardio" : "");

  function gridHTML(y, from, to, days, cls) {
    const first = M.weekStart(from);
    const weeks = Math.floor(M.daysBetween(first, M.weekStart(to)) / 7) + 1;
    const months = [];
    for (let m = Number(from.slice(5, 7)); m <= Number(to.slice(5, 7)); m++) {
      const col = Math.floor(M.daysBetween(first, `${y}-${M.pad(m)}-01`) / 7) + 1;
      months.push(`<span style="grid-column:${col} / span 4">${MONTHS[m - 1].slice(0, 3)}</span>`);
    }
    let cells = "";
    for (let i = 0; i < weeks * 7; i++) {
      const d = M.addDays(first, i);
      if (d < from || d > to) { cells += "<i></i>"; continue; }
      const k = kindOf(days[d]);
      cells += `<i data-d="${d}" class="${k ? `is-${k}` : d > today() ? "is-future" : "is-empty"}${d === today() ? " is-today" : ""}${d === picked ? " is-picked" : ""}"></i>`;
    }
    return `<div class="yr ${cls}" style="--w:${cls === "yr--half" ? Math.max(27, weeks) : weeks}"><div class="yr-months">${months.join("")}</div><div class="yr-cells">${cells}</div></div>`;
  }

  function infoHTML(days) {
    if (!picked) return "Tippe auf ein Kästchen, um den Tag zu sehen";
    const d = days[picked];
    const list = d ? [...d.strength, ...d.cardio] : [];
    return `<b>${esc(fmtLong(picked))}</b> ${list.length ? esc(list.join(", ")) : picked > today() ? "liegt noch vor dir" : "kein Sport eingetragen"}`;
  }

  App.sportYearHTML = function () {
    const days = sportDays();
    const now = Number(today().slice(0, 4));
    const dates = Object.keys(days).filter((d) => d <= today() && kindOf(days[d]));
    const firstYear = Math.min(now, ...dates.map((d) => Number(d.slice(0, 4))));
    const y = year && year >= firstYear && year <= now ? year : now;
    if (picked && picked.slice(0, 4) !== String(y)) picked = "";
    const mine = dates.filter((d) => d.startsWith(String(y))).map((d) => kindOf(days[d]));
    const n = (k) => mine.filter((x) => x === k).length;
    const total = mine.length;
    const key = (cls, label, count) => `<span><i class="yr-key is-${cls}"></i>${label} ${count}</span>`;
    return `
      <section class="card sport-year" aria-label="Sportjahr ${y}">
        <div class="card-head">
          <div><div class="card-kicker">Sport ${y}</div><div class="big-number">${total}<small>${total === 1 ? "Tag" : "Tage"}</small></div></div>
          ${firstYear < now ? `<div class="chip-row">${Array.from({ length: Math.min(3, now - firstYear + 1) }, (_, i) => now - i).reverse().map((v) => `<button type="button" class="chip ${v === y ? "is-active" : ""}" data-year="${v}">${v}</button>`).join("")}</div>` : ""}
        </div>
        <div role="img" aria-label="${total} Sporttage in ${y}: ${n("strength")} mal nur Kraft, ${n("cardio")} mal nur Ausdauer, ${n("both")} mal beides">
          ${gridHTML(y, `${y}-01-01`, `${y}-06-30`, days, "yr--half")}
          ${gridHTML(y, `${y}-07-01`, `${y}-12-31`, days, "yr--half")}
          ${gridHTML(y, `${y}-01-01`, `${y}-12-31`, days, "yr--full")}
        </div>
        <div class="yr-legend">${key("strength", "Kraft", n("strength"))}${key("cardio", "Ausdauer", n("cardio"))}${key("both", "Beides", n("both"))}</div>
        <p class="yr-info" data-yr-info aria-live="polite">${infoHTML(days)}</p>
      </section>`;
  };

  App.bindSportYear = function (root) {
    $$("[data-year]", root).forEach((b) => b.onclick = () => { year = Number(b.dataset.year); picked = ""; App.render(true); });
    const box = $(".sport-year", root);
    if (!box) return;
    box.addEventListener("click", (e) => {
      const c = e.target.closest("i[data-d]");
      if (!c) return;
      picked = picked === c.dataset.d ? "" : c.dataset.d;
      $$("i[data-d]", box).forEach((x) => x.classList.toggle("is-picked", x.dataset.d === picked));
      $("[data-yr-info]", box).innerHTML = infoHTML(sportDays());
    });
  };
})();
