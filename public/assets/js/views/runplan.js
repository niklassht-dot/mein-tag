/* ==========================================================
   Laufplan: erstellen, ansehen, abhaken (Teil von „Training“)
   Gespeichert als ein Dokument in "runPlan": { id, kind: "plan", …RunPlan.build() }
   Erledigt ist eine Einheit, sobald ein Lauf dazu eingetragen ist
   (runs.planSession = Einheit, oder Lauf am selben Tag).
   ========================================================== */

(function () {
  "use strict";
  const { esc, store, sheet, route, today, relDay, fmtDate, fmtShort, $, $$, icon } = App;
  const M = window.LifeModel;
  const R = window.RunPlan;
  const WD = M.WEEKDAY_SHORT;
  const num = (n) => (Math.round(Number(n) * 10) / 10).toLocaleString("de-DE");

  const activePlan = () => store.all("runPlan").filter((p) => p.kind === "plan" && (p.sessions || []).length).sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))[0] || null;

  /** { sessionId: Lauf } – ausdrücklich zugeordnet, sonst Lauf am selben Tag */
  function doneMap(plan) {
    const runs = store.all("runs").filter((r) => r.sport !== "bike");
    const ids = new Set(plan.sessions.map((s) => s.id));
    const map = {};
    runs.forEach((r) => { if (r.planSession && ids.has(r.planSession)) map[r.planSession] = r; });
    const free = runs.filter((r) => !(r.planSession && ids.has(r.planSession)));
    plan.sessions.forEach((s) => { if (!map[s.id]) { const r = free.find((x) => x.date === s.date); if (r) map[s.id] = r; } });
    return map;
  }

  const line = (s) => `${num(s.km)} km · etwa ${s.min} min${s.zone ? ` · Zone ${s.zone}` : ""}`;

  /* ---------- Einheiten im Kalender und auf der Startseite ---------- */

  App.runPlanItems = function (date) {
    const plan = activePlan();
    if (!plan) return [];
    const here = plan.sessions.filter((s) => s.date === date);
    if (!here.length) return [];
    const done = doneMap(plan);
    return here.filter((s) => !done[s.id]).map((s) => ({ kind: "cardioplan", time: "", title: s.title, sub: line(s), ref: s, date, done: false }));
  };

  function logSession(s) {
    App.openCardioSheet({ sport: "run", date: s.date <= today() ? s.date : today(), distance: s.km, zone: s.zone || "", planSession: s.id, note: s.title });
  }
  App.logPlanSession = logSession;

  App.openPlanSession = function (s) {
    const plan = activePlan();
    const run = plan && doneMap(plan)[s.id];
    sheet({
      title: s.title,
      body: `
        <p class="muted" style="margin:0">${esc(relDay(s.date))} · ${esc(line(s))}</p>
        <ol class="run-steps">${s.steps.map(([a, b]) => `<li><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join("")}</ol>
        ${run ? `<p class="hint">Erledigt mit deinem Lauf vom ${esc(fmtShort(run.date))}: ${esc(App.cardioItem(run).sub)}</p>` : `
        <label class="field"><span>Auf einen anderen Tag verschieben</span><input class="input" type="date" name="date" value="${esc(s.date)}" max="${esc(plan ? plan.raceDate : "")}"></label>
        <button type="button" class="btn btn--primary btn--block" data-log>Lauf eintragen</button>`}`,
      submitLabel: "Tag ändern",
      onMount(el, close) {
        const log = $("[data-log]", el);
        if (log) log.onclick = () => { close(); logSession(s); };
        const btn = $('button[type="submit"]', el), date = $('[name="date"]', el);
        if (btn && date) { const sync = () => { btn.closest(".sheet-foot").hidden = date.value === s.date || !date.value; }; date.addEventListener("input", sync); date.addEventListener("change", sync); sync(); }
      },
      onSubmit: run ? null : async (d) => {
        if (!d.date || d.date === s.date) return;
        const p = activePlan();
        await store.upsert("runPlan", { ...p, sessions: p.sessions.map((x) => (x.id === s.id ? { ...x, date: d.date } : x)).sort((a, b) => a.date.localeCompare(b.date)) });
        App.toast(`Verschoben auf ${relDay(d.date)}`);
        App.render(true);
      }
    });
  };

  /* ---------- Plan erstellen ---------- */

  /** Wochentage, an denen schon wiederkehrend Krafttraining steht */
  function gymDays() {
    const out = new Set();
    store.all("events").filter((e) => e.type === "training" && e.repeat === "weekly" && !(e.until && e.until < today()))
      .forEach((e) => (e.weekdays && e.weekdays.length ? e.weekdays : [M.isoWeekday(e.date)]).forEach((d) => out.add(Number(d))));
    return [...out];
  }

  App.openRunPlanSheet = function () {
    const old = activePlan();
    const log = R.fromLog(store.all("runs"), today());
    // lockere Läufe unterschätzen den Stand: die bessere der beiden Angaben zählt
    if (old && old.currentSec && (!log.best || R.vdot(old.currentKm, old.currentSec) >= log.best.v)) log.best = null;
    const busy = gymDays();
    const nextMonday = M.isoWeekday(today()) === 1 ? today() : M.addDays(M.weekStart(today()), 7);
    const init = {
      goal: old ? old.goal : 10, days: old ? old.days : R.suggestDays(3, busy), longDay: old ? old.longDay : 0,
      target: old ? old.targetSec : 0, start: old ? today() : nextMonday,
      curKm: log.best ? log.best.km : old && old.currentKm ? old.currentKm : 5, curSec: log.best ? log.best.sec : old ? old.currentSec : 0,
      // in den ersten 4 Wochen ist der Schnitt aus dem Verlauf noch zu niedrig
      weekKm: old && today() < M.addDays(old.startDate, 28) ? Math.max(log.weekKm, old.weekKm) : log.weekKm || (old ? old.weekKm : 0)
    };
    const raceFor = (goal, start) => M.addDays(M.weekStart(start), R.GOALS[goal].weeks * 7 - 1);
    const t = (sec) => ({ h: Math.floor(sec / 3600) || "", m: sec ? Math.round((sec % 3600) / 60) : "" });
    const tt = t(init.target);
    sheet({
      title: old ? "Laufplan neu berechnen" : "Laufplan erstellen",
      body: `
        <div class="field"><span>Dein Ziel</span><div class="chip-row" role="radiogroup" aria-label="Ziel">${Object.entries(R.GOALS).map(([k, g]) => `<label class="chip"><input type="radio" hidden name="goal" value="${k}" ${Number(k) === init.goal ? "checked" : ""}>${g.label}</label>`).join("")}</div></div>
        <div class="field"><span>In welcher Zeit? (leer = einfach schaffen)</span>
          <div class="field-row"><input class="input" name="th" inputmode="numeric" value="${tt.h}" placeholder="Stunden" aria-label="Zielzeit Stunden"><input class="input" name="tm" inputmode="numeric" value="${tt.m}" placeholder="Minuten" aria-label="Zielzeit Minuten"></div></div>
        <div class="field-row">
          <label class="field"><span>Start</span><input class="input" type="date" name="start" value="${init.start}" min="${today()}"></label>
          <label class="field"><span>Zieltag</span><input class="input" type="date" name="race" value="${old && old.raceDate > today() ? old.raceDate : raceFor(init.goal, init.start)}"></label>
        </div>
        <div class="field"><span>Läufe pro Woche</span><div class="chip-row" role="radiogroup" aria-label="Läufe pro Woche">${[2, 3, 4, 5, 6].map((n) => `<label class="chip"><input type="radio" hidden name="count" value="${n}" ${n === init.days.length ? "checked" : ""}>${n}</label>`).join("")}</div></div>
        <div class="field"><span>An diesen Tagen</span><div class="chip-row">${WD.map((d, i) => `<label class="chip"><input type="checkbox" hidden data-day="${i + 1}" ${init.days.includes(i + 1) ? "checked" : ""}>${d}</label>`).join("")}</div>
          ${busy.length ? `<p class="hint" style="margin-top:6px">Krafttraining steht an: ${busy.sort().map((d) => WD[d - 1]).join(", ")}. Vorgeschlagen sind möglichst die anderen Tage.</p>` : ""}</div>
        <label class="field"><span>Langer Lauf am</span><select class="select" name="long"></select></label>
        <div class="field"><span>Was läufst du aktuell?</span>
          <div class="field-row field-row--3">
            <label class="field"><span>Strecke (km)</span><input class="input" name="ck" inputmode="decimal" value="${String(Math.round(init.curKm * 100) / 100).replace(".", ",")}"></label>
            <label class="field"><span>Minuten</span><input class="input" name="cm" inputmode="numeric" value="${init.curSec ? Math.floor(init.curSec / 60) : ""}" placeholder="27"></label>
            <label class="field"><span>Sekunden</span><input class="input" name="cs" inputmode="numeric" value="${init.curSec ? Math.round(init.curSec % 60) : ""}" placeholder="30"></label>
          </div>
          <p class="hint" style="margin-top:6px">${log.best ? `Übernommen aus deinem Lauf vom ${esc(fmtShort(log.best.date))}. Kannst du schneller? Dann trag die bessere Zeit ein.` : "Am besten eine zügige Zeit aus den letzten Wochen. Weißt du es nicht, lass die Zeit leer."}</p></div>
        <label class="field"><span>Kilometer pro Woche zurzeit</span><input class="input" name="wk" inputmode="decimal" value="${String(init.weekKm).replace(".", ",")}"></label>
        <div class="plan-preview" data-preview aria-live="polite"></div>`,
      submitLabel: old ? "Neu berechnen" : "Plan erstellen",
      onMount(el) {
        const f = (n) => $(`[name="${n}"]`, el);
        let raceTouched = Boolean(old), longWish = init.longDay;
        const dayBoxes = $$("[data-day]", el);
        const read = () => readForm(el);
        const sync = () => {
          const days = dayBoxes.filter((b) => b.checked).map((b) => Number(b.dataset.day));
          $$('[name="count"]', el).forEach((c) => { c.checked = Number(c.value) === days.length; });
          const long = f("long");
          const pick = days.includes(longWish) ? longWish : days.includes(7) ? 7 : days.includes(6) ? 6 : days[days.length - 1];
          long.innerHTML = days.map((d) => `<option value="${d}" ${d === pick ? "selected" : ""}>${["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"][d - 1]}</option>`).join("");
          $$(".chip input", el).forEach((c) => c.parentElement.classList.toggle("is-active", c.checked));
          const o = read(), box = $("[data-preview]", el);
          if (!o.startDate || !o.raceDate || o.raceDate <= o.startDate) { box.innerHTML = `<p>Der Zieltag muss nach dem Start liegen.</p>`; return; }
          const plan = R.build(o);
          if (plan.error) { box.innerHTML = `<p>${esc(plan.error)}</p>`; return; }
          const kms = plan.weeks.filter((w) => w.phase !== "Zielwoche").map((w) => w.km);
          box.innerHTML = `<b>${plan.weeks.length} Wochen, ${plan.days.length} Läufe pro Woche</b>
            <p>Von ${num(kms[0])} auf bis zu ${num(Math.max(...kms))} km pro Woche. ${plan.targetSec ? `Deine Zielzeit ist <b>${esc(plan.level)}</b>.` : `Erwartete Zeit: etwa ${R.fmtTime(plan.expectedSec)}.`}</p>
            ${plan.notes.map((n) => `<p>${esc(n)}</p>`).join("")}`;
        };
        $$('[name="goal"]', el).forEach((g) => g.addEventListener("change", () => { if (!raceTouched) f("race").value = raceFor(Number(g.value), f("start").value || today()); sync(); }));
        f("start").addEventListener("change", () => { if (!raceTouched) f("race").value = raceFor(read().goal, f("start").value || today()); sync(); });
        f("race").addEventListener("change", () => { raceTouched = true; sync(); });
        $$('[name="count"]', el).forEach((c) => c.addEventListener("change", () => { const s = R.suggestDays(Number(c.value), busy); dayBoxes.forEach((b) => { b.checked = s.includes(Number(b.dataset.day)); }); sync(); }));
        dayBoxes.forEach((b) => b.addEventListener("change", sync));
        f("long").addEventListener("change", () => { longWish = Number(f("long").value); sync(); });
        ["th", "tm", "ck", "cm", "cs", "wk"].forEach((n) => f(n).addEventListener("input", sync));
        sync();
      },
      async onSubmit(d, form) {
        const o = readForm(form);
        if (!o.startDate || !o.raceDate || o.raceDate <= o.startDate) { App.toast("Der Zieltag muss nach dem Start liegen.", true); return false; }
        const plan = R.build(o);
        if (plan.error) { App.toast(plan.error, true); return false; }
        const prev = activePlan();
        // beim Neuberechnen bereits gelaufene Einheiten behalten
        const kept = prev ? prev.sessions.filter((s) => s.date < o.startDate && doneMap(prev)[s.id]) : [];
        await store.upsert("runPlan", { id: prev ? prev.id : undefined, createdAt: prev ? prev.createdAt : undefined, kind: "plan", ...plan, past: [...((prev && prev.past) || []), ...kept].slice(-200) });
        App.toast("Laufplan ist fertig");
        if (location.hash === "#/training/laufplan") App.render(true); else App.go("#/training/laufplan");
      }
    });
  };

  function readForm(el) {
    const v = (n) => App.parseDE($(`[name="${n}"]`, el).value) || 0;
    const goal = Number($('[name="goal"]:checked', el).value);
    let h = v("th"), m = v("tm");
    return {
      goal, targetSec: Math.round((h * 60 + m) * 60), startDate: $('[name="start"]', el).value, raceDate: $('[name="race"]', el).value,
      days: $$("[data-day]", el).filter((b) => b.checked).map((b) => Number(b.dataset.day)), longDay: Number($('[name="long"]', el).value) || 0,
      currentKm: v("ck"), currentSec: Math.round(v("cm") * 60 + v("cs")), weekKm: v("wk")
    };
  }

  /* ---------- Karte auf der Trainingsseite ---------- */

  function sessionRow(s, done) {
    const missed = !done && s.date < today();
    return `<li class="row row--click ${done ? "is-done" : ""}" data-plan-session="${esc(s.id)}">
      <button type="button" class="tick" role="checkbox" aria-checked="${Boolean(done)}" data-plan-tick="${esc(s.id)}" aria-label="${esc(s.title)} erledigt"></button>
      <div class="row-main"><div class="row-title">${esc(s.title)}</div><div class="row-sub">${esc(line(s))}</div></div>
      <span class="pill ${missed ? "pill--bad" : ""}">${esc(relDay(s.date))}</span></li>`;
  }

  App.runPlanCardHTML = function () {
    const plan = activePlan();
    if (!plan) return `
      <button type="button" class="card card--link plan-cta" data-new-runplan>
        <span class="cardio-ico">${icon("target", 18)}</span>
        <span class="row-main"><span class="row-title">Laufplan erstellen</span><span class="row-sub">Ziel, Wunschzeit und Lauftage wählen, die App plant jede Woche</span></span>${icon("chevronRight", 18)}
      </button>`;
    const done = doneMap(plan);
    const next = plan.sessions.find((s) => !done[s.id] && s.date >= today());
    const week = plan.weeks.find((w) => today() >= w.monday && today() <= M.addDays(w.monday, 6));
    const count = plan.sessions.filter((s) => done[s.id]).length;
    return `
      <div class="card" style="margin-bottom:12px">
        <div class="card-head"><div><div class="card-title">Laufplan ${esc(plan.label)}${plan.targetSec ? ` in ${R.fmtTime(plan.targetSec)}` : ""}</div>
          <div class="muted small">${week ? `Woche ${week.n} von ${plan.weeks.length} · ${esc(week.phase)}` : plan.startDate > today() ? `Startet ${esc(relDay(plan.startDate))}` : "Zeitraum beendet"} · ${count} von ${plan.sessions.length} Läufen</div></div>
          <a class="btn btn--ghost btn--sm" href="#/training/laufplan">Ansehen</a></div>
        <div class="progress"><span style="width:${Math.round((count / plan.sessions.length) * 100)}%"></span></div>
        ${next ? `<p class="list-label">Nächster Lauf</p><ul class="list">${sessionRow(next, null)}</ul>` : ""}
      </div>`;
  };

  App.bindRunPlan = function (root) {
    const find = (id) => { const p = activePlan(); return p && p.sessions.find((s) => s.id === id); };
    $$("[data-new-runplan]", root).forEach((b) => b.onclick = () => App.openRunPlanSheet());
    $$("[data-plan-session]", root).forEach((r) => r.onclick = (e) => { if (!e.target.closest("[data-plan-tick]")) App.openPlanSession(find(r.dataset.planSession)); });
    $$("[data-plan-tick]", root).forEach((b) => b.onclick = () => {
      const s = find(b.dataset.planTick), run = doneMap(activePlan())[s.id];
      if (run) App.openCardioSheet(run); else logSession(s);
    });
  };

  /* ---------- Planseite ---------- */

  route("/training/laufplan", {
    render() {
      const plan = activePlan();
      const back = `<a class="back-link" href="#/training">‹ Training</a>`;
      if (!plan) return `${back}<header class="page-head"><div><p class="eyebrow">Ausdauer</p><h1 class="page-title">Laufplan</h1></div></header>${App.runPlanCardHTML()}`;
      const done = doneMap(plan);
      const p = plan.paces;
      const pace = (label, text) => `<div><span>${label}</span><b>${text}</b></div>`;
      const cur = plan.weeks.find((w) => today() <= M.addDays(w.monday, 6)) || plan.weeks[plan.weeks.length - 1];
      return `${back}
        <header class="page-head">
          <div><p class="eyebrow">Laufplan bis ${esc(fmtDate(plan.raceDate))}</p><h1 class="page-title">${esc(plan.label)}${plan.targetSec ? ` in ${R.fmtTime(plan.targetSec)}` : ""}</h1></div>
          <button class="btn btn--soft btn--sm" data-new-runplan>Neu berechnen</button>
        </header>
        <section class="card">
          <div class="card-title" style="margin-bottom:8px">Deine Tempi zum Start</div>
          <div class="pace-grid">
            ${pace("Locker (Zone 2)", `${R.fmtPace(p.easyFast)}–${R.fmtPace(p.easySlow)}`)}${pace("Tempolauf", R.fmtPace(p.tempo))}${pace("Intervalle", R.fmtPace(p.interval))}${pace("Zieltempo", R.fmtPace(plan.racePace))}
          </div>
          <p class="hint" style="margin-top:10px">Alles in min/km. Die Tempi werden alle 4 Wochen etwas schneller. ${plan.notes.map(esc).join(" ")}</p>
        </section>
        ${plan.weeks.map((w) => {
          const list = plan.sessions.filter((s) => s.week === w.n);
          if (!list.length) return "";
          const ok = list.filter((s) => done[s.id]).length;
          return `<details class="card run-week" ${w.n === cur.n ? "open" : ""}><summary><span><b>Woche ${w.n}</b><span class="muted small">${esc(fmtShort(w.monday))} · ${esc(w.phase)}</span></span><span class="muted small">${num(w.km)} km${ok ? ` · ${ok}/${list.length}` : ""}</span></summary>
            <ul class="list">${list.map((s) => sessionRow(s, done[s.id])).join("")}</ul></details>`;
        }).join("")}
        <p class="hint" style="margin:16px 0">Der Plan ist ein Richtwert. Bei Schmerzen oder wenn du krank bist, pausiere und berechne ihn danach neu.</p>
        <button class="btn btn--danger btn--sm" data-delete-runplan>Laufplan löschen</button>`;
    },
    mount(root) {
      App.bindRunPlan(root);
      const del = $("[data-delete-runplan]", root);
      if (del) del.onclick = async () => {
        if (!await App.confirm("Laufplan löschen? Deine eingetragenen Läufe bleiben erhalten.")) return;
        await store.remove("runPlan", activePlan().id);
        App.go("#/training");
      };
    }
  });
})();
