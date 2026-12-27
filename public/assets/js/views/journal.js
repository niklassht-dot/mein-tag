/* ==========================================================
   Tagebuch
   DailyEntry { date, journal }
   Ältere Einträge können noch Antworten aus dem früheren Tagesabschluss
   enthalten – sie bleiben beim Speichern erhalten.
   Speichert automatisch während des Schreibens.
   ========================================================== */

(function () {
  "use strict";
  const { esc, store, route, today, fmtLong, relDay, $ } = App;
  const M = window.LifeModel;

  const view = {
    autoRefresh: false,
    render(params) {
      const date = params.date && M.parseISO(params.date) ? params.date : today();
      const e = store.get("entries", date) || {};
      const history = store.all("entries").filter((x) => x.date !== date && String(x.journal || "").trim()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14);
      const prev = M.addDays(date, -1);
      const next = M.addDays(date, 1);
      return `
        <header class="page-head">
          <div>
            <p class="eyebrow">Tagebuch · ${esc(relDay(date))}</p>
            <h1 class="page-title">${esc(fmtLong(date))}</h1>
          </div>
          <div class="day-nav">
            <a class="icon-btn" href="#/tagebuch/${prev}" aria-label="Vortag">‹</a>
            <a class="btn btn--soft btn--sm" href="#/tagebuch">Heute</a>
            <a class="icon-btn" href="#/tagebuch/${next}" aria-label="Folgetag">›</a>
          </div>
        </header>

        <form class="form" id="journalForm" data-date="${date}" autocomplete="off">
          <section class="card">
            <div class="card-head"><div class="card-title">Tagebuch</div><span class="muted small" data-save-state>${e.updatedAt ? "Gespeichert" : ""}</span></div>
            <textarea class="textarea textarea--journal" name="journal" placeholder="Was beschäftigt dich heute?">${esc(e.journal || "")}</textarea>
          </section>

        </form>

        <section class="section">
          <div class="section-head"><h2 class="section-title">Letzte Einträge</h2></div>
          <div class="card">
            <ul class="list">${history.map((h) => `
              <li class="row row--click" onclick="location.hash='#/tagebuch/${h.date}'">
                <div class="row-main">
                  <div class="row-title">${esc(fmtLong(h.date))}</div>
                  <div class="row-sub">${esc(h.journal.slice(0, 120))}</div>
                </div>
              </li>`).join("") || `<li class="empty">Noch keine weiteren Einträge.</li>`}
            </ul>
          </div>
        </section>`;
    },

    mount(root) {
      const form = $("#journalForm", root);
      const date = form.dataset.date;
      const state = $("[data-save-state]", root);
      let timer = null;

      const collect = () => ({ ...(store.get("entries", date) || {}), id: date, date, journal: form.journal.value });

      const save = async () => {
        clearTimeout(timer);
        timer = null;
        state.textContent = "Speichert …";
        try {
          await store.upsert("entries", collect());
          state.textContent = "Gespeichert";
        } catch (e) {
          state.textContent = "Nicht gespeichert";
        }
      };

      form.addEventListener("input", () => {
        state.textContent = "…";
        clearTimeout(timer);
        timer = setTimeout(save, 1200);
      });
      form.addEventListener("submit", (e) => e.preventDefault());
      return () => { if (timer) save(); };
    }
  };

  route("/tagebuch", view);
  route("/tagebuch/:date", view);
})();
