/* ==========================================================
   To-dos mit selbst erstellten Tags (Name + Farbe)
   Todo { id, title, date, completed, tagId, remind: 'digest'|'time'|'off', remindTime,
          repeat: 'none'|'daily'|'weekly'|'monthly', weekdays, action: ''|'weight' }
   Tag  { id, name, color }
   ========================================================== */

(function () {
  "use strict";
  const { esc, store, sheet, route, actions, today, relDay } = App;
  const M = window.LifeModel;

  /* ---------- Erinnerungs-Einstellungen ---------- */
  const profile = () => store.get("settings", "profile") || {};
  const digestTime = () => profile().todoDigestTime || "08:00";
  const digestOn = () => profile().todoDigestOn !== false;
  App.todoDigestTime = digestTime;

  /** Kurzbeschreibung, wann für dieses To-do eine Push-Nachricht kommt. */
  function remindText(mode, time, date, repeats) {
    if (repeats && mode !== "off") {
      if (mode === "time") return time ? `Eigene Push-Nachricht um ${time} Uhr an jedem Tag, an dem es fällig ist.` : "Bitte eine Uhrzeit wählen.";
      if (digestOn()) return `In der Sammel-Erinnerung um ${digestTime()} Uhr an jedem Tag, an dem es fällig ist.`;
    }
    if (mode === "off") return "Keine Push-Benachrichtigung für dieses To-do.";
    if (mode === "time") {
      if (!time) return "Bitte eine Uhrzeit wählen.";
      return date ? `Eigene Push-Nachricht am ${relDay(date)} um ${time} Uhr.` : `Eigene Push-Nachricht jeden Tag um ${time} Uhr, bis es erledigt ist.`;
    }
    if (!digestOn()) return "Sammel-Erinnerung ist ausgeschaltet (unter To-dos → Erinnerungen).";
    return date ? `In der Sammel-Erinnerung am ${relDay(date)} um ${digestTime()} Uhr.` : `Jeden Morgen um ${digestTime()} Uhr in der Sammel-Erinnerung, bis es erledigt ist.`;
  }

  App.openTodoReminderSettings = function () {
    const p = profile();
    sheet({
      title: "To-do-Erinnerungen",
      body: `
        <p class="muted small" style="margin:0">Die Sammel-Erinnerung schickt einmal am Tag alle offenen To-dos für heute und alle ohne Datum. Für einzelne To-dos kannst du im To-do eine eigene Uhrzeit wählen oder die Push-Nachricht ausschalten.</p>
        <label class="check"><input type="checkbox" name="on" ${digestOn() ? "checked" : ""}> Sammel-Erinnerung</label>
        <label class="field"><span>Uhrzeit</span><input class="input" type="time" name="time" step="300" value="${esc(digestTime())}"></label>
        <label class="check"><input type="checkbox" name="weekend" ${p.todoDigestWeekend === false ? "" : "checked"}> Auch am Wochenende</label>`,
      async onSubmit(d) {
        await store.upsert("settings", { ...profile(), id: "profile", todoDigestOn: Boolean(d.on), todoDigestTime: d.time || "08:00", todoDigestWeekend: Boolean(d.weekend) });
        App.toast(d.on ? `Sammel-Erinnerung um ${d.time || "08:00"} Uhr` : "Sammel-Erinnerung aus");
      }
    });
  };

  /* ---------- To-do anlegen / bearbeiten ---------- */

  App.openTodoSheet = function (todo = {}) {
    const isNew = !todo.id;
    const tags = store.all("tags");
    sheet({
      title: isNew ? "Neues To-do" : "To-do bearbeiten",
      body: `
        <label class="field"><span>Aufgabe</span><input class="input" name="title" value="${esc(todo.title || "")}" autofocus required></label>
        <div class="field-row">
          <label class="field"><span>Datum <em class="muted small">(optional)</em></span><input class="input" type="date" name="date" value="${esc(todo.date ?? "")}"></label>
          <label class="field"><span>Tag</span>
            <select class="select" name="tagId">
              <option value="">Ohne Tag</option>
              ${tags.map((t) => `<option value="${t.id}" ${t.id === todo.tagId ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="chip-row" style="margin-top:-4px">
          <button type="button" class="chip" data-quick-date="${today()}">Heute</button>
          <button type="button" class="chip" data-quick-date="${LifeModel.addDays(today(), 1)}">Morgen</button>
          <button type="button" class="chip" data-quick-date="">Ohne Datum</button>
        </div>
        <label class="field"><span>Wiederholen</span>
          <select class="select" name="repeat">${[["none", "Nie"], ["daily", "Täglich"], ["weekly", "Wöchentlich"], ["monthly", "Monatlich"]].map(([v, l]) => `<option value="${v}" ${v === (todo.repeat || "none") ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <div class="chip-row" data-weekdays style="margin-top:-4px">
          ${M.WEEKDAY_SHORT.map((d, i) => { const on = (todo.weekdays || []).map(Number).includes(i + 1); return `<label class="chip ${on ? "is-active" : ""}"><input type="checkbox" hidden name="wd${i + 1}" ${on ? "checked" : ""}>${d}</label>`; }).join("")}
        </div>
        <label class="check" data-action-wrap><input type="checkbox" name="weigh" ${todo.action === "weight" ? "checked" : ""}> Beim Abhaken Gewicht eintragen</label>
        <div class="field-row" style="grid-template-columns:minmax(0,1fr) 120px;align-items:end">
          <label class="field"><span>Push-Erinnerung</span>
            <select class="select" name="remind">
              <option value="digest" ${!todo.remind || todo.remind === "digest" ? "selected" : ""}>Sammel-Erinnerung</option>
              <option value="time" ${todo.remind === "time" ? "selected" : ""}>Eigene Uhrzeit</option>
              <option value="off" ${todo.remind === "off" ? "selected" : ""}>Keine</option>
            </select>
          </label>
          <label class="field" data-remind-time-wrap><span>Uhrzeit</span><input class="input" type="time" name="remindTime" step="300" value="${esc(todo.remindTime || "")}"></label>
        </div>
        <p class="muted small" data-date-hint style="margin:-2px 0 0"></p>
        <button type="button" class="btn btn--ghost btn--sm" data-manage-tags style="align-self:flex-start">Tags verwalten</button>
        ${isNew ? "" : `<label class="check"><input type="checkbox" name="completed" ${todo.completed ? "checked" : ""}> Erledigt</label>`}`,
      onMount(el, close) {
        el.querySelector("[data-manage-tags]").addEventListener("click", () => { close(); App.openTagManager(() => App.openTodoSheet(todo)); });
        const dateInput = el.querySelector('[name="date"]');
        const hint = el.querySelector("[data-date-hint]");
        const remindSel = el.querySelector('[name="remind"]');
        const timeInput = el.querySelector('[name="remindTime"]');
        const timeWrap = el.querySelector("[data-remind-time-wrap]");
        const repeatSel = el.querySelector('[name="repeat"]');
        repeatSel.addEventListener("change", () => {
          // Wöchentlich: Wochentag des Datums vorauswählen
          const boxes = [...el.querySelectorAll("[data-weekdays] input")];
          if (repeatSel.value === "weekly" && !boxes.some((b) => b.checked)) boxes[M.isoWeekday(dateInput.value || today()) - 1].checked = true;
          sync();
        });
        el.querySelectorAll("[data-weekdays] input").forEach((c) => c.addEventListener("change", () => sync()));
        el.querySelector('[name="title"]').addEventListener("input", () => sync());
        const sync = () => {
          timeWrap.style.visibility = remindSel.value === "time" ? "visible" : "hidden";
          if (remindSel.value === "time" && !timeInput.value) timeInput.value = "09:00";
          hint.textContent = remindText(remindSel.value, timeInput.value, dateInput.value, repeatSel.value !== "none");
          const wd = el.querySelector("[data-weekdays]");
          wd.hidden = repeatSel.value !== "weekly";
          wd.style.display = wd.hidden ? "none" : "";
          el.querySelectorAll("[data-weekdays] input").forEach((c) => c.parentNode.classList.toggle("is-active", c.checked));
          const titleInput = el.querySelector('[name="title"]');
          el.querySelector("[data-action-wrap]").style.display = todo.action === "weight" || /wieg|gewicht/i.test(titleInput.value) ? "" : "none";
          el.querySelectorAll("[data-quick-date]").forEach((c) => c.classList.toggle("is-active", c.dataset.quickDate === dateInput.value));
        };
        el.querySelectorAll("[data-quick-date]").forEach((c) => c.addEventListener("click", () => { dateInput.value = c.dataset.quickDate; sync(); }));
        dateInput.addEventListener("input", sync);
        remindSel.addEventListener("change", sync);
        timeInput.addEventListener("input", sync);
        dateInput.addEventListener("change", sync);
        sync();
      },
      async onSubmit(data) {
        if (!data.title) { App.toast("Bitte eine Aufgabe eingeben.", true); return false; }
        if (data.remind === "time" && !data.remindTime) { App.toast("Bitte eine Uhrzeit für die Erinnerung wählen.", true); return false; }
        const rep = { repeat: data.repeat || "none", weekdays: [], monthDay: 0 };
        let date = data.date || "";
        if (rep.repeat !== "none") {
          if (rep.repeat === "weekly") {
            rep.weekdays = [1, 2, 3, 4, 5, 6, 7].filter((n) => data[`wd${n}`]);
            if (!rep.weekdays.length) { App.toast("Bitte mindestens einen Wochentag wählen.", true); return false; }
          }
          date = date || today();
          if (rep.repeat === "monthly") rep.monthDay = todo.repeat === "monthly" && todo.date === date && todo.monthDay ? todo.monthDay : Number(date.slice(8));
          date = M.firstTodoDate(rep, date);
          if (!isNew && data.completed) { // „Erledigt“ im Formular = diese Fälligkeit abhaken
            const { completed, ...rest } = todo;
            await store.upsert("todos", M.completeRepeating({ ...rest, ...rep, title: data.title, date, tagId: data.tagId, remind: data.remind || "digest", remindTime: data.remind === "time" ? data.remindTime : "", action: data.weigh ? "weight" : "" }, today()));
            return;
          }
        }
        await store.upsert("todos", { ...todo, ...rep, action: data.weigh ? "weight" : "", title: data.title, date, tagId: data.tagId, remind: data.remind || "digest", remindTime: data.remind === "time" ? data.remindTime : "", completed: isNew ? false : data.completed });
      },
      onDelete: isNew ? null : () => store.remove("todos", todo.id)
    });
  };

  /** To-do erledigen (wiederkehrend: weiter zur nächsten Fälligkeit). */
  async function completeTodo(todo, quiet) {
    if (!M.isRepeating(todo)) return store.upsert("todos", { ...todo, completed: true, completedOn: today() });
    const next = M.completeRepeating(todo, today());
    if (!quiet) App.toast(`Erledigt, wieder am ${relDay(next.date)}`);
    return store.upsert("todos", next);
  }

  /** occ = Fälligkeit, um die es geht (bei wiederkehrenden To-dos im Kalender). */
  App.toggleTodo = async (todo, occ) => {
    if (todo.completed) return store.upsert("todos", { ...todo, completed: false, completedOn: "" });
    if (M.isRepeating(todo) && occ) {
      if ((todo.doneDates || []).includes(occ)) return store.upsert("todos", M.undoRepeating(todo, occ));
      if (todo.date && occ > todo.date) return App.toast(`Zuerst ist ${relDay(todo.date)} dran.`, true);
    }
    if (todo.action === "weight") {
      const e = store.get("bodyweight", today());
      if (!e) return App.openWeightSheet({}, todo.id);
    }
    return completeTodo(todo);
  };

  /** Gewicht eingetragen → fällige Wiege-To-dos sind damit erledigt. */
  App.weightLogged = async (date, todoId) => {
    const due = store.all("todos").filter((t) => t.action === "weight" && !t.completed && (t.id === todoId || (t.date ? t.date <= date : date === today())));
    for (const t of due) await completeTodo(t, true);
  };

  actions.todo = () => App.openTodoSheet();

  /* ---------- Tags verwalten (keine Vorgaben) ---------- */

  App.openTagManager = function (after) {
    const tags = store.all("tags");
    sheet({
      title: "Tags",
      body: `
        <p class="hint">Eigene Tags mit Farbe anlegen, z. B. „Sport“ in Rot oder „Gesundheit“ in Weiß.</p>
        <ul class="list">${tags.map((t) => `
          <li class="row">
            <input type="color" value="${esc(t.color || "#999999")}" data-tag-color="${t.id}" aria-label="Farbe ${esc(t.name)}" style="width:38px;height:38px;border:0;background:none;padding:0">
            <input class="input" value="${esc(t.name)}" data-tag-name="${t.id}" aria-label="Name">
            <button type="button" class="icon-btn" data-tag-del="${t.id}" aria-label="Tag löschen">×</button>
          </li>`).join("") || `<li class="empty">Noch keine Tags.</li>`}
        </ul>
        <div class="field"><span class="label">Neuer Tag</span>
          <div class="color-swatches">
            <input type="color" name="color" value="#8e8e93" aria-label="Farbe">
            <input class="input" name="name" placeholder="Name" style="flex:1;min-width:140px">
          </div>
        </div>`,
      submitLabel: "Fertig",
      onMount(el) {
        el.querySelectorAll("[data-tag-del]").forEach((b) => b.addEventListener("click", async () => {
          const ok = await App.confirm("Tag löschen? To-dos behalten ihre Einträge ohne Tag.");
          if (ok) { await store.remove("tags", b.dataset.tagDel); b.closest(".row").remove(); }
        }));
      },
      async onSubmit(data, form) {
        const updates = [];
        form.querySelectorAll("[data-tag-name]").forEach((input) => {
          const tag = store.get("tags", input.dataset.tagName);
          const color = form.querySelector(`[data-tag-color="${tag.id}"]`).value;
          if (tag && (tag.name !== input.value.trim() || tag.color !== color) && input.value.trim()) {
            updates.push(store.upsert("tags", { ...tag, name: input.value.trim(), color }));
          }
        });
        if (data.name) updates.push(store.upsert("tags", { name: data.name, color: data.color }));
        await Promise.all(updates);
        if (after) setTimeout(after, 460);
      }
    });
  };

  /* ---------- Liste ---------- */

  /** Heute bzw. an einem Tag erledigte Fälligkeit eines wiederkehrenden To-dos. */
  App.todoDoneRowHTML = (t, occ) => App.todoRowHTML({ ...t, completed: true, date: occ }, occ);

  App.todoRowHTML = function (t, occ) {
    const occAttr = typeof occ === "string" ? ` data-occ="${occ}"` : "";
    const rep = M.isRepeating(t) ? M.repeatLabel({ ...t, date: t.date || today() }) : "";
    const tag = t.tagId ? store.get("tags", t.tagId) : null;
    const overdue = !t.completed && t.date && t.date < today();
    return `<li class="row ${t.completed ? "is-done" : ""}" data-todo="${t.id}">
      <button type="button" class="tick" role="checkbox" aria-checked="${Boolean(t.completed)}" data-tick="${t.id}"${occAttr} aria-label="Erledigt"></button>
      <div class="row-main row--click" data-edit-todo="${t.id}">
        <div class="row-title">${esc(t.title)}</div>
        ${tag || rep ? `<div class="row-sub">${rep ? `${App.icon("repeat", 12)} ${esc(rep)}` : ""}${tag ? `${rep ? " · " : ""}<span class="tag-dot" style="background:${esc(tag.color)};display:inline-block;vertical-align:-1px"></span> ${esc(tag.name)}` : ""}</div>` : ""}
      </div>
      ${!t.completed && t.remind === "time" && t.remindTime ? `<span class="pill" title="Eigene Push-Erinnerung">${App.icon("bell", 12)}${esc(t.remindTime)}</span>` : ""}
      ${!t.completed && t.remind === "off" ? `<span class="pill" title="Keine Push-Erinnerung">${App.icon("bellOff", 12)}</span>` : ""}
      ${t.date ? `<span class="pill ${overdue ? "pill--bad" : ""}">${esc(relDay(t.date))}</span>` : ""}
    </li>`;
  };

  App.bindTodoRows = function (root) {
    root.querySelectorAll("[data-tick]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      const t = store.get("todos", b.dataset.tick);
      if (t) App.toggleTodo(t, b.dataset.occ);
    }));
    root.querySelectorAll("[data-edit-todo]").forEach((r) => r.addEventListener("click", () => {
      const t = store.get("todos", r.dataset.editTodo);
      if (t) App.openTodoSheet(t);
    }));
  };

  const ui = { filter: "open", sort: "date", tag: "" };

  route("/todos", {
    render() {
      const tags = store.all("tags");
      let list = store.all("todos").filter((t) => ui.filter === "all" || (ui.filter === "open" ? !t.completed : t.completed));
      if (ui.tag) list = list.filter((t) => t.tagId === ui.tag);
      const byDate = (a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.title.localeCompare(b.title, "de");

      let body;
      if (ui.sort === "tag") {
        const groups = [...tags.map((t) => ({ tag: t, items: list.filter((x) => x.tagId === t.id) })),
          { tag: null, items: list.filter((x) => !x.tagId || !store.get("tags", x.tagId)) }].filter((g) => g.items.length);
        body = groups.map((g) => `
          <section class="card" style="margin-bottom:14px">
            <div class="card-head"><div class="card-title" style="display:flex;align-items:center;gap:8px">
              ${g.tag ? `<span class="tag-dot" style="background:${esc(g.tag.color)}"></span>${esc(g.tag.name)}` : "Ohne Tag"}</div>
              <span class="muted small">${g.items.length}</span></div>
            <ul class="list">${g.items.sort(byDate).map((t) => App.todoRowHTML(t)).join("")}</ul>
          </section>`).join("") || `<div class="card"><p class="empty">Keine To-dos.</p></div>`;
      } else {
        const dated = list.filter((t) => t.date).sort(byDate);
        const undated = list.filter((t) => !t.date).sort(byDate);
        const block = (title, items, hint) => items.length ? `
          <section class="card" style="margin-bottom:14px">
            <div class="card-head"><div class="card-title">${title}</div><span class="muted small">${items.length}</span></div>
            ${hint ? `<p class="muted small" style="margin:-4px 0 8px">${hint}</p>` : ""}
            <ul class="list">${items.map((t) => App.todoRowHTML(t)).join("")}</ul>
          </section>` : "";
        body = (block("Mit Datum", dated) + block("Ohne Datum", undated, ui.filter !== "done" && digestOn() ? `Kommt jeden Tag um ${digestTime()} Uhr in der Sammel-Erinnerung, bis es erledigt ist.` : ""))
          || `<div class="card"><p class="empty">Keine To-dos.</p></div>`;
      }

      return `
        <header class="page-head">
          <div><p class="eyebrow">To-dos</p><h1 class="page-title">Aufgaben</h1></div>
          <div class="chip-row">
            <button class="btn btn--soft btn--sm" data-reminders aria-label="Erinnerungen einstellen">${App.icon("bell", 16)}</button>
            <button class="btn btn--soft btn--sm" data-tags>Tags</button>
            <button class="btn btn--primary btn--sm" data-add>+ To-do</button>
          </div>
        </header>
        <div class="chip-row" style="margin-bottom:10px">
          ${[["open", "Offen"], ["done", "Erledigt"], ["all", "Alle"]].map(([k, l]) => `<button class="chip ${ui.filter === k ? "is-active" : ""}" data-filter="${k}">${l}</button>`).join("")}
          <span style="width:12px"></span>
          ${[["date", "Nach Datum"], ["tag", "Nach Tag"]].map(([k, l]) => `<button class="chip ${ui.sort === k ? "is-active" : ""}" data-sort="${k}">${l}</button>`).join("")}
        </div>
        ${tags.length ? `<div class="chip-row" style="margin-bottom:18px">
          <button class="chip ${!ui.tag ? "is-active" : ""}" data-tag="">Alle Tags</button>
          ${tags.map((t) => `<button class="chip ${ui.tag === t.id ? "is-active" : ""}" data-tag="${t.id}"><span class="tag-dot" style="background:${esc(t.color)}"></span>${esc(t.name)}</button>`).join("")}
        </div>` : `<p class="hint" style="margin-bottom:18px">Tipp: Unter „Tags“ eigene Kategorien mit Farben anlegen.</p>`}
        ${body}`;
    },
    mount(root) {
      root.querySelector("[data-add]").onclick = () => App.openTodoSheet();
      root.querySelector("[data-tags]").onclick = () => App.openTagManager();
      root.querySelector("[data-reminders]").onclick = () => App.openTodoReminderSettings();
      root.querySelectorAll("[data-filter]").forEach((b) => b.onclick = () => { ui.filter = b.dataset.filter; App.render(); });
      root.querySelectorAll("[data-sort]").forEach((b) => b.onclick = () => { ui.sort = b.dataset.sort; App.render(); });
      root.querySelectorAll("[data-tag]").forEach((b) => b.onclick = () => { ui.tag = b.dataset.tag; App.render(); });
      App.bindTodoRows(root);
    }
  });
})();
