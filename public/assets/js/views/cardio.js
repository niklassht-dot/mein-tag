/* ==========================================================
   Ausdauer: Joggen und Fahrrad (Teil von „Training“)
   Sammlung "runs" (ältere Läufe ohne sport zählen als Joggen):
   Cardio { id, sport: 'run'|'bike', date, duration (Sekunden), distance (km),
            avgHeartrate, zone (1–5 oder ""), note }
   Maximalpuls steht im Profil (settings/profile.maxHeartrate).
   ========================================================== */

(function () {
  "use strict";
  const { esc, store, sheet, today, relDay, $, $$ } = App;
  const M = window.LifeModel;

  const SPORTS = { run: { label: "Joggen", icon: "footprints" }, bike: { label: "Fahrrad", icon: "bike" } };
  const sportOf = (r) => (r.sport === "bike" ? "bike" : "run");
  const num = (n, d = 1) => (Math.round(Number(n) * 10 ** d) / 10 ** d).toLocaleString("de-DE");
  const profile = () => store.get("settings", "profile") || {};
  const all = () => store.all("runs").sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

  function fmtDur(sec) {
    const min = Math.round((Number(sec) || 0) / 60);
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h} Std${m ? ` ${m} min` : ""}` : `${m} min`;
  }
  /** Joggen: min/km, Fahrrad: km/h */
  function speedText(r) {
    const km = Number(r.distance) || 0, sec = Number(r.duration) || 0;
    if (!km || !sec) return "";
    return sportOf(r) === "bike" ? `Ø ${num(km / (sec / 3600))} km/h` : `${M.pace(km, sec)} min/km`;
  }
  const cardioLine = (r) => [r.duration ? fmtDur(r.duration) : "", Number(r.distance) ? `${num(r.distance, 2)} km` : "", speedText(r)].filter(Boolean).join(" · ");
  App.cardioItem = (r) => ({ title: SPORTS[sportOf(r)].label, sub: [cardioLine(r), r.zone ? `Zone ${r.zone}` : ""].filter(Boolean).join(" · ") });

  /* ---------- Eintragen ---------- */

  App.openCardioSheet = function (r = {}) {
    const isNew = !r.id;
    const last = all()[0];
    const sport = r.id ? sportOf(r) : r.sport || (last ? sportOf(last) : "run");
    const totalMin = Math.round((Number(r.duration) || 0) / 60);
    const h0 = Math.floor(totalMin / 60), m0 = totalMin % 60;
    const val = (v) => esc(String(v || "").replace(".", ","));
    sheet({
      title: isNew ? "Ausdauer eintragen" : "Ausdauer bearbeiten",
      body: `
        <div class="chip-row" role="radiogroup" aria-label="Sportart">${Object.entries(SPORTS).map(([k, s]) => `<label class="chip"><input type="radio" hidden name="sport" value="${k}" ${k === sport ? "checked" : ""}>${App.icon(s.icon, 16)}${s.label}</label>`).join("")}</div>
        <div class="field-row">
          <label class="field"><span>Datum</span><input class="input" type="date" name="date" value="${esc(r.date || today())}"></label>
          <label class="field"><span>Strecke (km)</span><input class="input" name="distance" inputmode="decimal" value="${val(r.distance)}" placeholder="z. B. 8,5"></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Stunden</span><input class="input" name="h" inputmode="numeric" value="${h0 || ""}" placeholder="0"></label>
          <label class="field"><span>Minuten</span><input class="input" name="m" inputmode="numeric" value="${totalMin ? m0 : ""}" placeholder="45"></label>
        </div>
        <p class="hint" data-speed hidden></p>
        <div class="field-row">
          <label class="field"><span>Ø Puls (optional)</span><input class="input" name="avg" inputmode="numeric" value="${esc(r.avgHeartrate || "")}" placeholder="z. B. 135"></label>
          <label class="field"><span>Dein Maximalpuls</span><input class="input" name="max" inputmode="numeric" value="${esc(profile().maxHeartrate || "")}" placeholder="z. B. 195"></label>
        </div>
        <div class="field"><span>Herzfrequenz-Zone</span>
          <div class="chip-row" role="radiogroup" aria-label="Zone">${M.HR_ZONES.map((z) => `<label class="chip"><input type="checkbox" hidden data-zone="${z.id}" ${Number(r.zone) === z.id ? "checked" : ""}>Zone ${z.id}</label>`).join("")}</div>
          <p class="hint" data-zone-hint style="margin-top:6px"></p></div>
        <label class="field"><span>Notiz (optional)</span><input class="input" name="note" value="${esc(r.note || r.name || "")}"></label>`,
      onMount(el) {
        const get = (n) => App.parseDE($(`[name="${n}"]`, el).value) || 0;
        const zones = $$("[data-zone]", el);
        let manual = Boolean(r.zone); // selbst gewählte Zone nicht überschreiben
        const sync = () => {
          const s = $('input[name="sport"]:checked', el).value;
          const speed = speedText({ sport: s, distance: get("distance"), duration: (get("h") * 60 + get("m")) * 60 });
          const out = $("[data-speed]", el);
          out.hidden = !speed;
          out.textContent = speed ? `Das sind ${speed}` : "";
          const max = get("max"), avg = get("avg");
          const auto = M.zoneFromHeartrate(avg, max);
          if (!manual) zones.forEach((z) => { z.checked = Number(z.dataset.zone) === auto; });
          const active = zones.find((z) => z.checked);
          const z = active && M.HR_ZONES[Number(active.dataset.zone) - 1];
          $("[data-zone-hint]", el).textContent = z
            ? `Zone ${z.id}: ${z.name}, ${max ? `bei dir etwa ${Math.round(max * z.from)}–${Math.round(max * z.to)} Schläge pro Minute` : `${z.from * 100}–${z.to * 100} % vom Maximalpuls`}`
            : "Antippen, oder Ø Puls und Maximalpuls eintragen, dann wählt die App die Zone. Maximalpuls grob: 220 minus Alter.";
          $$(".chip input", el).forEach((c) => c.parentElement.classList.toggle("is-active", c.checked));
        };
        zones.forEach((z) => z.addEventListener("change", () => {
          manual = z.checked;
          zones.forEach((o) => { if (o !== z) o.checked = false; });
          sync();
        }));
        el.addEventListener("input", (e) => { if (e.target.dataset.zone === undefined) sync(); });
        sync();
      },
      async onSubmit(d, form) {
        const n = (k) => App.parseDE(d[k]) || 0;
        const min = n("h") * 60 + n("m");
        const distance = Math.round(n("distance") * 100) / 100;
        if (!d.date) { App.toast("Bitte ein Datum wählen.", true); return false; }
        if (min <= 0 && distance <= 0) { App.toast("Bitte Dauer oder Kilometer eintragen.", true); return false; }
        const avg = Math.round(n("avg")), max = Math.round(n("max"));
        if (avg && (avg < 40 || avg > 230)) { App.toast("Bitte den Puls prüfen.", true); return false; }
        if (max && (max < 100 || max > 230)) { App.toast("Bitte den Maximalpuls prüfen.", true); return false; }
        const zone = form.querySelector("[data-zone]:checked");
        // Sekunden älterer Einträge behalten, wenn die Minuten gleich geblieben sind
        const duration = min === totalMin && r.duration ? r.duration : Math.round(min * 60);
        if (max && max !== Number(profile().maxHeartrate)) await store.upsert("settings", { ...profile(), id: "profile", maxHeartrate: max });
        await store.upsert("runs", {
          ...r, sport: form.querySelector('input[name="sport"]:checked').value, date: d.date, distance, duration,
          pace: M.pace(distance, duration), avgHeartrate: avg || "", zone: zone ? Number(zone.dataset.zone) : "", note: d.note, source: r.source || "manuell"
        });
        App.toast("Ausdauer gespeichert");
        App.render(true);
      },
      onDelete: isNew ? null : async () => { await store.remove("runs", r.id); App.render(true); }
    });
  };

  /* ---------- Abschnitt auf der Trainingsseite ---------- */

  let showAll = false;

  App.cardioSectionHTML = function () {
    const list = all();
    const ws = M.weekStart(today());
    const week = list.filter((r) => M.inRange(r.date, ws, M.addDays(ws, 6)));
    const sum = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const z2 = sum(week.filter((r) => Number(r.zone) === 2), "duration");
    const stat = (label, value) => `<div><b>${value}</b><span>${label}</span></div>`;
    return `
      <section class="section" aria-label="Ausdauer">
        <div class="section-head"><h2 class="section-title">Ausdauer</h2><button type="button" class="btn btn--soft btn--sm" data-add-cardio>+ Eintragen</button></div>
        ${App.runPlanCardHTML()}
        <div class="card">
          <div class="cardio-week">
            ${stat("diese Woche", week.length ? fmtDur(sum(week, "duration")) : "0 min")}
            ${stat("Kilometer", num(sum(week, "distance")))}
            ${stat("in Zone 2", z2 ? fmtDur(z2) : "0 min")}
          </div>
          ${list.length ? `<ul class="list">${list.slice(0, showAll ? 200 : 4).map((r) => `
            <li class="row row--click" data-cardio="${esc(r.id)}">
              <span class="cardio-ico">${App.icon(SPORTS[sportOf(r)].icon, 18)}</span>
              <div class="row-main"><div class="row-title">${SPORTS[sportOf(r)].label} <span class="muted small" style="font-weight:400">· ${esc(relDay(r.date))}</span></div>
                <div class="row-sub">${esc(cardioLine(r))}${r.avgHeartrate ? ` · Puls ${esc(Math.round(r.avgHeartrate))}` : ""}</div></div>
              ${r.zone ? `<span class="pill">Zone ${esc(r.zone)}</span>` : ""}
            </li>`).join("")}</ul>${list.length > 4 ? `<button type="button" class="more-link" data-cardio-all>${showAll ? "Weniger anzeigen" : `Alle ${list.length} anzeigen`}</button>` : ""}`
          : `<p class="empty">Noch nichts eingetragen. Joggen oder Fahrrad mit Dauer, Kilometern und Zone.</p>`}
        </div>
      </section>`;
  };

  App.bindCardio = function (root) {
    App.bindRunPlan(root);
    $$("[data-add-cardio]", root).forEach((b) => b.onclick = () => App.openCardioSheet());
    $$("[data-cardio]", root).forEach((b) => b.onclick = () => App.openCardioSheet(store.get("runs", b.dataset.cardio)));
    $$("[data-cardio-all]", root).forEach((b) => b.onclick = () => { showAll = !showAll; App.render(true); });
  };
})();
