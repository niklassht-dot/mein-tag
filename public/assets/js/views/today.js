/* ==========================================================
   Heute – Startseite
   Drei Dinge im Vordergrund: Training, Termine (Tagesplan), To-dos.
   ========================================================== */

(function () {
  "use strict";
  const { esc, store, route, today, fmtLong, relDay, fmtShort, $, $$, dayItems, icon } = App;
  const M = window.LifeModel;
  const S = window.AufwindSchedule;

  const TYPE_COLOR = { appointment: "var(--c-appointment)", work: "var(--c-work)", training: "var(--c-training)", session: "var(--c-training)", cardio: "var(--c-training)", cardioplan: "var(--c-training)" };
  const fmtKg = (n) => String(Math.round(Number(n) * 10) / 10).replace(".", ",");
  const fmtSet = (s) => (s && (s.weight || s.reps) ? `${s.weight ? fmtKg(s.weight) : "0"} × ${s.reps || "–"}` : "");

  /* ---------- Training ---------- */

  function trainingState(date) {
    const isToday = date === today();
    const sessions = store.all("sessions");
    const active = isToday ? sessions.find((s) => s.active) : null;
    const doneToday = sessions.filter((s) => s.date === date && !s.active);
    const planned = M.planEventsOn(store.all("events"), date).filter((e) => e.type === "training");
    // nächstes geplantes Training in den kommenden 7 Tagen
    let next = null;
    for (let i = 1; i <= 7 && !next; i++) {
      const d = M.addDays(date, i);
      const ev = M.planEventsOn(store.all("events"), d).find((e) => e.type === "training");
      if (ev) next = { ev, date: d };
    }
    return { isToday, active, doneToday, planned: planned[0] || null, next };
  }

  function weekStrip(date) {
    const ws = M.weekStart(date);
    const sessions = store.all("sessions").filter((s) => !s.active);
    const events = store.all("events");
    let trained = 0, planned = 0;
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = M.addDays(ws, i);
      const did = sessions.some((s) => s.date === d);
      const plan = M.planEventsOn(events, d).some((e) => e.type === "training");
      if (did) trained++;
      if (plan || did) planned++;
      const state = did ? "is-done" : plan ? (d < today() ? "is-missed" : "is-planned") : "";
      return `<li class="wk-day ${state} ${d === today() ? "is-today" : ""}" title="${esc(fmtLong(d))}">
        <span class="wk-label">${M.WEEKDAY_SHORT[i]}</span><span class="wk-mark"></span></li>`;
    }).join("");
    return { html: `<ol class="wk-strip" aria-label="Trainingswoche">${days}</ol>`, trained, planned };
  }

  function exerciseLines(exercises, fromSession) {
    const rows = (exercises || []).slice(0, 4).map((ex) => {
      const sets = fromSession ? (ex.sets || []).filter((s) => s.reps) : ((App.lastSetsFor && App.lastSetsFor(ex.name)) || {}).sets || [];
      const best = sets.reduce((b, s) => (!b || M.setPerformance(s) > M.setPerformance(b) ? s : b), null);
      return `<li><span>${esc(ex.name)}</span><span class="fig">${best ? fmtSet(best) : fromSession ? "–" : "neu"}</span></li>`;
    }).join("");
    const more = (exercises || []).length > 4 ? `<li class="more">+ ${(exercises || []).length - 4} weitere</li>` : "";
    return rows ? `<ul class="ex-lines">${rows}${more}</ul>` : "";
  }

  function trainingCard(date) {
    const t = trainingState(date);
    const wk = weekStrip(date);
    const plans = store.all("plans");
    let kicker, title, meta, body = "", action = "";

    if (t.active) {
      const min = Math.max(0, Math.round((Date.now() - new Date(t.active.startedAt || Date.now())) / 60000));
      kicker = `<span class="live-dot"></span>Läuft seit ${min} min`;
      title = esc(t.active.name || "Training");
      meta = `${(t.active.exercises || []).length} Übungen`;
      body = exerciseLines(t.active.exercises, true);
      action = `<a class="btn btn--primary" href="#/training/session/${esc(t.active.id)}">${icon("play", 16)}Fortsetzen</a>`;
    } else if (t.doneToday.length) {
      const s = t.doneToday[t.doneToday.length - 1];
      const sets = (s.exercises || []).reduce((a, ex) => a + (ex.sets || []).filter((x) => x.reps).length, 0);
      kicker = t.isToday ? "Heute erledigt" : "Erledigt";
      title = esc(s.name || "Training");
      meta = `${(s.exercises || []).length} Übungen · ${sets} Sätze`;
      body = exerciseLines(s.exercises, true);
      action = `<a class="btn btn--soft" href="#/training/session/${esc(s.id)}">Logbuch öffnen</a>`;
    } else if (t.planned) {
      const plan = plans.find((p) => p.id === t.planned.planId);
      kicker = t.isToday ? "Heute geplant" : relDay(date);
      title = esc(plan ? plan.name : t.planned.title || "Training");
      meta = [t.planned.start ? `${t.planned.start}${t.planned.end ? `–${t.planned.end}` : ""}` : "", plan ? `${(plan.exercises || []).length} Übungen` : ""].filter(Boolean).join(" · ");
      body = plan ? exerciseLines(plan.exercises, false) : "";
      action = t.isToday ? `<button class="btn btn--primary" type="button" data-train="${esc(t.planned.planId || "")}">${icon("play", 16)}Training starten</button>` : "";
    } else {
      kicker = t.isToday ? "Heute kein Training geplant" : "Kein Training geplant";
      if (t.next) {
        const plan = plans.find((p) => p.id === t.next.ev.planId);
        title = `Nächstes: ${esc(plan ? plan.name : t.next.ev.title || "Training")}`;
        meta = `${esc(relDay(t.next.date))}${t.next.ev.start ? ` · ${esc(t.next.ev.start)}` : ""}`;
      } else {
        title = "Ruhetag";
        meta = plans.length ? `${plans.length} Trainingspläne bereit` : "Noch kein Trainingsplan";
      }
      action = t.isToday ? `<button class="btn btn--soft" type="button" data-train-pick>${icon("play", 16)}Trotzdem trainieren</button>` : "";
    }

    return `
      <section class="card train-card" aria-label="Training">
        <div class="train-top">
          <div class="train-head">
            <p class="kicker">${kicker}</p>
            <h2 class="train-title">${title}</h2>
            ${meta ? `<p class="train-meta">${meta}</p>` : ""}
          </div>
          <a class="icon-btn" href="#/training" aria-label="Zum Training">${icon("chevronRight", 18)}</a>
        </div>
        ${body}
        <div class="train-foot">
          <div class="train-week">
            ${wk.html}
            <p class="train-count"><span class="fig">${wk.trained}</span> von <span class="fig">${Math.max(wk.planned, wk.trained)}</span> Einheiten diese Woche</p>
          </div>
          ${action}
        </div>
      </section>`;
  }

  /* ---------- Tagesplan (Termine) ---------- */

  function planItems(date) {
    const items = dayItems(date).filter((it) => !["followup", "absence", "todo"].includes(it.kind));
    const hasTrainingEvent = items.some((it) => it.kind === "training");
    const list = items.filter((it) => !(it.kind === "session" && hasTrainingEvent));
    list.forEach((it) => { if (it.kind === "session") it.done = true; });
    return list;
  }

  function boxHTML(it, i) {
    const checkable = ["appointment", "work", "training", "cardioplan"].includes(it.kind);
    const sub = [it.time ? `${it.time}${it.end ? `–${it.end}` : ""}` : "", it.sub].filter(Boolean).join(" · ");
    return `
      <div class="plan-box ${it.done ? "is-done" : ""}" data-item="${i}" style="--c:${TYPE_COLOR[it.kind] || "var(--subtle)"}">
        ${checkable ? `<button type="button" class="tick" role="checkbox" aria-checked="${Boolean(it.done)}" data-check="${i}" aria-label="${esc(it.title)} erledigt"></button>` : `<span class="tick" aria-checked="${Boolean(it.done)}"></span>`}
        <div class="plan-main">
          <div class="plan-title">${esc(it.title || App.TYPE_LABEL[it.kind])}</div>
          ${sub ? `<div class="plan-sub">${esc(sub)}</div>` : ""}
        </div>
      </div>`;
  }

  function planCard(date) {
    const isToday = date === today();
    const items = planItems(date);
    const absences = dayItems(date).filter((it) => it.kind === "absence");
    const min = App.nowMinutes();
    const indexed = items.map((it, i) => ({ it, i }));
    const timed = indexed.filter((x) => x.it.time);
    const untimed = indexed.filter((x) => !x.it.time);

    // Jetzt-Linie: vor dem nächsten Termin oder anteilig im laufenden
    const nowLabel = `${M.pad(Math.floor(min / 60))}:${M.pad(min % 60)}`;
    const line = (style = "") => `<div class="now-line${style ? " now-line--inside" : ""}"${style ? ` style="${style}"` : ""}><span>${nowLabel}</span></div>`;
    let placed = !isToday;
    const rows = timed.map(({ it, i }) => {
      const start = App.minutesOf(it.time);
      const endRaw = App.minutesOf(it.end);
      const end = endRaw !== null && endRaw > start ? endRaw : null;
      let before = "", inside = "";
      if (!placed && min < start) { before = line(); placed = true; }
      else if (!placed && end !== null && min < end) {
        inside = line(`top:${Math.max(4, Math.min(96, ((min - start) / (end - start)) * 100)).toFixed(1)}%`);
        placed = true;
      }
      return `${before}<div class="plan-row${inside ? " plan-row--now" : ""}"><div class="plan-time">${esc(it.time)}</div>${boxHTML(it, i)}${inside}</div>`;
    }).join("") + (!placed && timed.length ? line() : "");

    return `
      <section class="card plan" aria-label="Termine">
        <div class="card-head">
          <h2 class="card-title">Termine</h2>
          <div class="head-actions">
            <button class="btn btn--ghost btn--sm" type="button" data-act="routine">Wiederkehrend</button>
            <button class="btn btn--soft btn--sm" type="button" data-act="event">${icon("plus", 16)}Termin</button>
          </div>
        </div>
        ${absences.map((a) => `<button type="button" class="absence-banner" data-absence-id="${esc(a.ref.id)}" style="--c:${a.color}"><b>${esc(a.title)}</b><span>${esc(a.sub || "")}${a.ref.absence === "sick" ? " · Arbeit und Training entfallen" : " · Arbeit entfällt"}</span></button>`).join("")}
        ${untimed.length ? `<div class="plan-untimed">${untimed.map(({ it, i }) => boxHTML(it, i)).join("")}</div>` : ""}
        ${timed.length ? `<div class="plan-timeline">${rows}</div>` : ""}
        ${!items.length ? `<p class="empty">${absences.length ? "Heute steht nichts an" : "Keine Termine"}</p>` : ""}
      </section>`;
  }

  /* ---------- To-dos ---------- */

  function todoCard(date) {
    const isToday = date === today();
    const all = store.all("todos").filter((t) => !t.completed);
    const dated = all.filter((t) => t.date === date || (isToday && t.date && t.date < date))
      .sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const doneHere = store.all("todos").filter((t) => t.completed && t.date === date);
    const doneRepeat = store.all("todos").filter((t) => M.isRepeating(t) && !t.completed).map((t) => ({ t, occ: (t.doneDates || []).includes(date) ? date : isToday && t.lastDoneOn === date ? t.lastDoneFor : "" })).filter((x) => x.occ);
    const undated = all.filter((t) => !t.date);
    const later = all.filter((t) => t.date && t.date > date).length;
    return `
      <section class="card todos-card" aria-label="To-dos">
        <div class="card-head">
          <h2 class="card-title">To-dos <span class="count">${dated.length + undated.length}</span></h2>
          <a class="btn btn--ghost btn--sm" href="#/todos">Alle</a>
        </div>
        <form class="quick-add" data-quick-todo>
          <input class="input" name="title" placeholder="Neues To-do" aria-label="Neues To-do" autocomplete="off">
          <button class="btn btn--soft btn--sm" type="submit" aria-label="Hinzufügen">${icon("plus", 16)}</button>
        </form>
        ${dated.length || doneHere.length || doneRepeat.length ? `<ul class="list">${dated.map((t) => App.todoRowHTML(t)).join("")}${doneHere.map((t) => App.todoRowHTML(t)).join("")}${doneRepeat.map((x) => App.todoDoneRowHTML(x.t, x.occ)).join("")}</ul>` : ""}
        ${undated.length ? `<p class="list-label">Ohne Datum</p><ul class="list">${undated.slice(0, 5).map((t) => App.todoRowHTML(t)).join("")}</ul>${undated.length > 5 ? `<a class="more-link" href="#/todos">+ ${undated.length - 5} weitere</a>` : ""}` : ""}
        ${!dated.length && !undated.length && !doneHere.length && !doneRepeat.length ? `<p class="empty">Nichts offen${later ? ` · ${later} später` : ""}</p>` : ""}
      </section>`;
  }

  /* ---------- Seite ---------- */

  function render(date) {
    const isToday = date === today();
    const holiday = S.holidayName(date);
    const followups = store.followups().filter((f) => f.date === date || (isToday && f.date < date));
    return `
      <header class="page-head">
        <div>
          <p class="eyebrow">${esc(relDay(date))}${holiday ? ` · ${esc(holiday)}` : ""}</p>
          <h1 class="page-title">${esc(fmtLong(date))}</h1>
        </div>
        <div class="day-nav">
          <a class="icon-btn" href="#/tag/${M.addDays(date, -1)}" aria-label="Vortag">${icon("chevronLeft", 18)}</a>
          ${isToday ? "" : `<a class="btn btn--soft btn--sm" href="#/">Heute</a>`}
          <a class="icon-btn" href="#/tag/${M.addDays(date, 1)}" aria-label="Folgetag">${icon("chevronRight", 18)}</a>
        </div>
      </header>

      ${isToday && App.isIOS() && !App.isStandalone() ? `
        <div class="banner"><div><b>Als App installieren</b>In Safari auf Teilen → Zum Home-Bildschirm tippen, danach Push aktivieren und erlauben</div></div>` : ""}

      <div class="home-grid">
        <div class="home-train">${trainingCard(date)}</div>
        <div class="home-plan">${planCard(date)}</div>
        <div class="home-todos">${todoCard(date)}</div>
      </div>

      ${followups.length ? `
      <details class="followups" ${fuOpen ? "open" : ""}>
        <summary>Lead-Follow-ups <span class="count">${followups.length}</span></summary>
        <ul class="list">${followups.map((f) => `
          <li class="row row--click" data-fu="${esc(f.url)}">
            <div class="row-main"><div class="row-title">${f.kind === "call" ? "Anrufen" : "Follow-up"}: ${esc(f.company)}</div>
            <div class="row-sub">${esc(f.phone || "")}${f.state === "overdue" ? ` · seit ${fmtShort(f.date)}` : ""}</div></div>
            ${f.phone ? `<a class="btn btn--soft btn--sm" href="tel:${esc(f.phone.replace(/[^\d+]/g, "").replace(/^0/, "+49"))}" onclick="event.stopPropagation()">Anrufen</a>` : ""}
          </li>`).join("")}</ul>
      </details>` : ""}`;
  }

  let fuOpen = false;

  function mount(root, date) {
    const det = root.querySelector("details.followups");
    if (det) det.addEventListener("toggle", () => { fuOpen = det.open; });
    const items = planItems(date);
    $$(".plan-box[data-item]", root).forEach((box) => box.addEventListener("click", (e) => {
      if (e.target.closest("button, a")) return;
      const it = items[Number(box.dataset.item)];
      if (it) App.openDayItem(it);
    }));
    App.bindDayChecks(root, items);
    App.bindTodoRows(root);
    $$("[data-absence-id]", root).forEach((b) => b.onclick = () => App.openEventSheet(store.get("events", b.dataset.absenceId), date));
    $$("[data-train]", root).forEach((b) => b.onclick = () => App.startTraining(b.dataset.train));
    $$("[data-train-pick]", root).forEach((b) => b.onclick = () => App.actions.session());
    $$("[data-fu]", root).forEach((r) => r.onclick = () => window.open(r.dataset.fu, "_blank", "noopener"));
    $$("[data-act]", root).forEach((b) => b.onclick = () => {
      if (b.dataset.act === "routine") return App.openEventSheet({ type: "training", date, repeat: "weekly" });
      if (b.dataset.act === "event") return App.openEventSheet({ type: "appointment", date });
    });
    const form = $("[data-quick-todo]", root);
    if (form) form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = form.title.value.trim();
      if (!title) return;
      form.title.value = "";
      await store.upsert("todos", { title, date, completed: false, remind: "digest", tagId: "" });
      App.render(true);
      const again = $("[data-quick-todo] input");
      if (again) again.focus();
    });
  }

  route("/", { render: () => render(today()), mount: (root) => mount(root, today()) });
  route("/tag/:date", {
    render: (p) => render(M.parseISO(p.date) ? p.date : today()),
    mount: (root, p) => mount(root, M.parseISO(p.date) ? p.date : today())
  });
})();
