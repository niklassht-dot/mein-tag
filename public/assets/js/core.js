/* ==========================================================
   Mein Tag – App-Kern
   - Store: zentraler Zustand aller Sammlungen, optimistische
     Änderungen, Synchronisation mit dem Server
   - Router: Hash-Routen (#/tagebuch, #/training, …)
   - Komponenten: Sheet, Bestätigung, Toast, Formular-Helfer
   - Dynamic Island: Kontext + Navigation
   - PIN-Sperre & Push
   ========================================================== */

(function () {
  "use strict";

  const M = window.LifeModel;
  const S = window.AufwindSchedule;

  /* =========================================================
     Hilfen
     ========================================================= */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (v) => String(v ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  /* Linien-Icons (lucide, ISC-Lizenz) – eine Größe, ein Strich */
  const ICONS = {
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    todo: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/>',
    dumbbell: '<path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z"/><path d="m21.5 21.5-1.4-1.4"/><path d="M3.9 3.9 2.5 2.5"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z"/>',
    book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    body: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    idea: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
    bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    bellOff: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742"/><path d="m2 2 20 20"/><path d="M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
    sliders: '<path d="M21 4h-7"/><path d="M10 4H3"/><path d="M21 12h-9"/><path d="M8 12H3"/><path d="M21 20h-5"/><path d="M12 20H3"/><path d="M14 2v4"/><path d="M8 10v4"/><path d="M16 18v4"/>',
    repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    bike: '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>',
    footprints: '<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/><path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/><path d="M16 17h4"/><path d="M4 13h4"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronLeft: '<path d="m15 18-6-6 6-6"/>',
    chevronRight: '<path d="m9 18 6-6-6-6"/>',
    play: '<path d="M6 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L7.5 3.64A1 1 0 0 0 6 4.5z"/>',
    grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    cap: '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
    thermo: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'
  };
  const icon = (name, size = 18) => `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  const WD_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

  const today = () => M.nowInGermany().date;
  const nowMinutes = () => { const n = M.nowInGermany(); return n.hour * 60 + n.minute; };

  function fmtLong(iso) {
    const d = M.parseISO(iso);
    if (!d) return "";
    return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()}. ${MONTHS[d.getUTCMonth()]}`;
  }
  function fmtShort(iso) {
    const d = M.parseISO(iso);
    return d ? `${M.pad(d.getUTCDate())}.${M.pad(d.getUTCMonth() + 1)}.` : "";
  }
  function fmtDate(iso) {
    const d = M.parseISO(iso);
    return d ? `${M.pad(d.getUTCDate())}.${M.pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}` : "";
  }
  function relDay(iso) {
    const diff = Math.round((M.parseISO(iso) - M.parseISO(today())) / 86400000);
    if (diff === 0) return "Heute";
    if (diff === 1) return "Morgen";
    if (diff === -1) return "Gestern";
    return `${WD_SHORT[M.parseISO(iso).getUTCDay()]}, ${fmtShort(iso)}`;
  }
  const minutesOf = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
    return m ? +m[1] * 60 + +m[2] : null;
  };
  const fmtMinutes = (min) => {
    const m = Math.round(Number(min) || 0);
    return `${Math.floor(m / 60)} h ${M.pad(m % 60)} min`;
  };

  /** Zahl in deutscher oder englischer Schreibweise: "12000,00", "12.000,5", "8139.53", "12.000 €" */
  function parseDE(raw) {
    let s = String(raw ?? "").replace(/[\s€%]/g, "").replace(/[^\d.,+-]/g, "");
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  /** Formular → Objekt (Zahlenfelder mit data-number). */
  function formData(form) {
    const out = {};
    $$("input, select, textarea", form).forEach((el) => {
      if (!el.name) return;
      if (el.type === "checkbox") out[el.name] = el.checked;
      else if (el.dataset.number !== undefined) out[el.name] = el.value.trim() === "" ? "" : parseDE(el.value);
      else out[el.name] = el.value.trim();
    });
    return out;
  }

  /* =========================================================
     API & PIN
     ========================================================= */

  const PIN_KEY = "meintag_pin";
  const USER_KEY = "meintag_user";

  /* Benutzer: leer = Besitzer (bestehende Geräte bleiben angemeldet) */
  function getUser() {
    try { return sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY) || ""; } catch (e) { return ""; }
  }
  function savedUser() {
    try { return localStorage.getItem(USER_KEY) || ""; } catch (e) { return ""; }
  }
  function setUser(name, remember) {
    try {
      const n = String(name || "").trim().toLowerCase();
      if (!n) { sessionStorage.removeItem(USER_KEY); if (remember === false) localStorage.removeItem(USER_KEY); return; }
      sessionStorage.setItem(USER_KEY, n);
      if (remember) localStorage.setItem(USER_KEY, n); else if (remember === false) localStorage.removeItem(USER_KEY);
    } catch (e) { /* ignorieren */ }
  }
  const authHeaders = () => ({ "x-pin": getPin(), "x-user": getUser() });

  function getPin() {
    try { return sessionStorage.getItem(PIN_KEY) || localStorage.getItem(PIN_KEY) || ""; } catch (e) { return ""; }
  }
  function setPin(pin, remember) {
    try {
      if (!pin) { sessionStorage.removeItem(PIN_KEY); localStorage.removeItem(PIN_KEY); return; }
      sessionStorage.setItem(PIN_KEY, pin);
      if (remember) localStorage.setItem(PIN_KEY, pin);
    } catch (e) { /* ignorieren */ }
  }

  class ApiError extends Error {
    constructor(status, data) { super("API " + status); this.status = status; this.data = data || {}; }
  }

  async function api(method, path, body) {
    let res;
    try {
      res = await fetch("/api" + path, {
        method,
        headers: { "content-type": "application/json", ...authHeaders() },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store"
      });
    } catch (e) {
      setSync("offline");
      throw new ApiError(0, { error: "network" });
    }
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (res.status === 401) { onUnauthorized(); throw new ApiError(401, data); }
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  }

  /* =========================================================
     Store
     ========================================================= */

  const COLLECTIONS = ["entries", "sleep", "runs", "runPlan", "plans", "sessions", "events", "todos", "tags", "goals", "projects", "ideas", "sketches", "feedback", "settings", "bodyweight", "photos"];
  const state = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));
  const versions = {};
  const listeners = new Set();
  let pending = 0;
  let loaded = false;
  let followups = [];
  let followupsError = "";

  const store = {
    get loaded() { return loaded; },
    all: (col) => state[col] || [],
    get: (col, id) => (state[col] || []).find((x) => x.id === id) || null,
    data: () => state,
    followups: () => followups,
    followupsError: () => followupsError,

    /** Element anlegen oder ändern (sofort sichtbar, dann gespeichert). */
    async upsert(col, item) {
      const saved = { ...item, id: item.id || uid() };
      const list = state[col];
      const idx = list.findIndex((x) => x.id === saved.id);
      const before = idx >= 0 ? list[idx] : null;
      if (idx >= 0) list[idx] = { ...before, ...saved }; else list.push(saved);
      emit();
      track(+1);
      try {
        const res = await api("POST", `/data/${col}`, { op: "upsert", item: idx >= 0 ? list[idx] : saved });
        const i = state[col].findIndex((x) => x.id === saved.id);
        if (i >= 0) state[col][i] = res.item;
        acceptVersion(col, res.version);
        emit();
        return res.item;
      } catch (err) {
        const i = state[col].findIndex((x) => x.id === saved.id);
        if (before) state[col][i] = before; else if (i >= 0) state[col].splice(i, 1);
        emit();
        saveError(err);
        throw err;
      } finally { track(-1); }
    },

    async remove(col, id) {
      const idx = state[col].findIndex((x) => x.id === id);
      if (idx < 0) return;
      const [removed] = state[col].splice(idx, 1);
      emit();
      track(+1);
      try {
        const res = await api("POST", `/data/${col}`, { op: "delete", id });
        acceptVersion(col, res.version);
      } catch (err) {
        state[col].splice(idx, 0, removed);
        emit();
        saveError(err);
        throw err;
      } finally { track(-1); }
    },

    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  };

  function emit() { listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } }); }

  function track(delta) {
    pending += delta;
    setSync(pending > 0 ? "saving" : "ok");
  }

  function acceptVersion(col, v) {
    if (v === (versions[col] || 0) + 1) versions[col] = v;
    else sync(); // jemand anderes (anderes Gerät) hat zwischendurch geändert
  }

  function saveError(err) {
    if (err && err.status === 401) return;
    toast(err && err.status === 0 ? "Keine Verbindung – nicht gespeichert." : "Speichern fehlgeschlagen.", true);
  }

  let syncing = null;
  function sync() {
    if (syncing) return syncing;
    syncing = (async () => {
      const res = await api("GET", "/sync?v=" + encodeURIComponent(JSON.stringify(versions)));
      if (pending > 0) return false;
      let changed = false;
      Object.entries(res.cols || {}).forEach(([col, data]) => {
        if (!state[col]) return;
        state[col] = data.items || [];
        versions[col] = data.version;
        changed = true;
      });
      loaded = true;
      setSync("ok");
      if (changed) emit();
      return changed;
    })().finally(() => { syncing = null; });
    return syncing;
  }

  async function loadFollowups() {
    try {
      const res = await api("GET", "/followups");
      followups = res.items || [];
      followupsError = res.error || "";
      emit();
    } catch (e) { /* offline */ }
  }

  function setSync(s) {
    const el = $("#syncDot");
    if (!el) return;
    el.dataset.state = s;
    el.title = { ok: "Synchronisiert", saving: "Speichert …", offline: "Offline" }[s] || "";
  }

  /* =========================================================
     Komponenten: Toast, Sheet, Bestätigung
     ========================================================= */

  let toastTimer;
  function toast(msg, isError = false) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.toggle("is-error", isError);
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-visible"), isError ? 3800 : 2200);
  }

  /**
   * Sheet (unten auf dem Handy, mittig am Rechner).
   * opts: { title, body (HTML), submitLabel, onSubmit(data, form) → false = offen lassen,
   *         onDelete, deleteLabel, onMount(el, close), wide }
   */
  function sheet(opts) {
    const scrim = document.createElement("div");
    scrim.className = "sheet-scrim";
    const el = document.createElement("div");
    el.className = "sheet";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.innerHTML = `
      <div class="sheet-grip"></div>
      <form class="sheet-form" novalidate style="display:flex;flex-direction:column;min-height:0">
        <div class="sheet-head"><h2>${esc(opts.title || "")}</h2><button type="button" class="icon-btn" data-close aria-label="Schließen">×</button></div>
        <div class="sheet-body"><div class="form">${opts.body || ""}</div></div>
        ${opts.onSubmit || opts.onDelete ? `<div class="sheet-foot">
          ${opts.onDelete ? `<button type="button" class="btn btn--danger btn--sm" data-delete>${esc(opts.deleteLabel || "Löschen")}</button>` : ""}
          <span class="spacer"></span>
          ${opts.onSubmit ? `<button type="submit" class="btn btn--primary">${esc(opts.submitLabel || "Speichern")}</button>` : ""}
        </div>` : ""}
      </form>`;
    document.body.append(scrim, el);
    document.body.classList.add("no-scroll");
    requestAnimationFrame(() => { scrim.classList.add("is-open"); el.classList.add("is-open"); });
    const form = $("form", el);

    const close = () => {
      scrim.classList.remove("is-open");
      el.classList.remove("is-open");
      document.body.classList.remove("no-scroll");
      document.removeEventListener("keydown", onKey);
      setTimeout(() => { scrim.remove(); el.remove(); }, 450);
    };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    scrim.addEventListener("click", close);
    $$("[data-close]", el).forEach((b) => b.addEventListener("click", close));

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!opts.onSubmit) return;
      const keep = await opts.onSubmit(formData(form), form, close);
      if (keep !== false) close();
    });
    const del = $("[data-delete]", el);
    if (del) del.addEventListener("click", async () => {
      const ok = await confirmDialog(opts.deleteConfirm || "Wirklich löschen?");
      if (ok) { await opts.onDelete(); close(); }
    });
    if (opts.onMount) opts.onMount(el, close);
    setTimeout(() => { const f = $("[autofocus]", el); if (f) f.focus(); }, 350);
    return { el, close };
  }

  function confirmDialog(message, { confirmLabel = "Löschen", danger = true } = {}) {
    return new Promise((resolve) => {
      let answered = false;
      const s = sheet({
        title: message,
        body: "",
        onMount(el, close) {
          $(".sheet-body", el).remove();
          const foot = document.createElement("div");
          foot.className = "sheet-foot";
          foot.innerHTML = `<span class="spacer"></span><button type="button" class="btn btn--soft" data-no>Abbrechen</button>
            <button type="button" class="btn ${danger ? "btn--primary" : "btn--accent"}" data-yes style="${danger ? "background:var(--bad);color:#fff" : ""}">${esc(confirmLabel)}</button>`;
          $("form", el).append(foot);
          $("[data-no]", el).onclick = () => { answered = true; resolve(false); close(); };
          $("[data-yes]", el).onclick = () => { answered = true; resolve(true); close(); };
          el.addEventListener("transitionend", () => { if (!el.isConnected && !answered) resolve(false); });
        }
      });
      // Schließen per Hintergrund/Escape = Nein
      const obs = new MutationObserver(() => { if (!s.el.isConnected) { obs.disconnect(); if (!answered) resolve(false); } });
      obs.observe(document.body, { childList: true });
    });
  }

  /** Slider-Füllung aktualisieren */
  function bindSliders(root) {
    $$('input[type="range"]', root).forEach((r) => {
      const update = () => {
        const pct = ((r.value - r.min) / (r.max - r.min)) * 100;
        r.style.setProperty("--fill-pct", pct + "%");
        const out = r.parentElement.querySelector("output");
        if (out) out.textContent = r.value;
      };
      r.addEventListener("input", update);
      update();
    });
  }

  /* =========================================================
     Router
     ========================================================= */

  const routes = [];
  let current = null;

  /** Route registrieren: pattern z. B. "/training/session/:id" */
  function route(pattern, view) {
    const keys = [];
    const re = new RegExp("^" + pattern.replace(/\/:(\w+)/g, (_, k) => { keys.push(k); return "/([^/]+)"; }) + "/?$");
    routes.push({ re, keys, view, pattern });
  }

  function parseHash() {
    const raw = (location.hash || "#/").slice(1) || "/";
    const [path, query] = raw.split("?");
    return { path: path || "/", query: new URLSearchParams(query || "") };
  }

  function render(force = true) {
    const { path, query } = parseHash();
    for (const r of routes) {
      const m = r.re.exec(path);
      if (!m) continue;
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const same = current && current.pattern === r.pattern && current.path === path;
      if (!force && same && r.view.autoRefresh === false) return;
      if (!force && same && document.activeElement && $("#view").contains(document.activeElement) &&
          /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; // Eingabe nicht unterbrechen
      const scroll = same ? window.scrollY : 0;
      if (current && current.cleanup) current.cleanup();
      current = { pattern: r.pattern, path, params, view: r.view };
      const view = $("#view");
      view.innerHTML = `<div class="${same ? "" : "view"}">${r.view.render(params, query)}</div>`;
      if (r.view.mount) current.cleanup = r.view.mount(view, params, query) || null;
      bindSliders(view);
      window.scrollTo(0, scroll);
      updateIsland();
      updateTabbar();
      return;
    }
    location.hash = "#/";
  }

  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

  /* =========================================================
     Dynamic Island
     ========================================================= */

  const NAV = [
    { href: "#/", ico: "home", label: "Heute" },
    { href: "#/kalender", ico: "calendar", label: "Kalender" },
    { href: "#/todos", ico: "todo", label: "To-dos" },
    { href: "#/training", ico: "dumbbell", label: "Training" },
    { href: "#/koerper", ico: "body", label: "Körper" },
    { href: "#/ziele", ico: "target", label: "Ziele" },
    { href: "#/tagebuch", ico: "book", label: "Tagebuch" },
    { href: "#/brainstorm", ico: "idea", label: "Ideen" },
  ];

  /** Aktionen – werden von den Bereichen registriert. */
  const actions = {};

  /** Wichtigster Kontext für die Island. */
  function islandState() {
    const t = today();
    const min = nowMinutes();
    const active = store.all("sessions").find((s) => s.active);
    if (active) {
      const total = clock((Date.now() - new Date(active.startedAt || Date.now())) / 1000);
      const rest = active.lastSetAt ? clock((Date.now() - new Date(active.lastSetAt)) / 1000) : "";
      return { dot: "live", text: rest ? `Pause ${rest}` : (active.name || "Training"), small: `Gesamt ${total}`, href: `#/training/session/${active.id}` };
    }
    const upcoming = M.planEventsOn(store.all("events"), t)
      .filter((e) => !e.done && e.start && minutesOf(e.start) >= min && minutesOf(e.start) - min <= 90)
      .sort((a, b) => a.start.localeCompare(b.start))[0];
    if (upcoming) {
      const inMin = minutesOf(upcoming.start) - min;
      return { dot: "warn", text: upcoming.title || "Termin", small: inMin <= 0 ? "jetzt" : `in ${inMin} min`, href: `#/tag/${t}` };
    }
    const openTodos = store.all("todos").filter((x) => x.date && x.date <= t && !x.completed).length;
    const fu = followups.filter((f) => f.date <= t).length;
    const parts = [];
    if (openTodos) parts.push(`${openTodos} To-do${openTodos > 1 ? "s" : ""}`);
    if (fu) parts.push(`${fu} Lead${fu > 1 ? "s" : ""}`);
    const d = M.parseISO(t);
    return { dot: "", text: `${WD_SHORT[d.getUTCDay()]}, ${d.getUTCDate()}. ${MONTHS[d.getUTCMonth()]}`, small: parts.join(" · "), href: "#/" };
  }

  /** Sekunden → "m:ss" bzw. "h:mm:ss" */
  function clock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? `${h}:${M.pad(m)}:${M.pad(r)}` : `${m}:${M.pad(r)}`;
  }

  function updateIslandText() {
    const s = islandState();
    $("#islandDot").className = "island__dot" + (s.dot ? ` island__dot--${s.dot}` : "");
    $("#islandText").innerHTML = `${esc(s.text)}${s.small ? `<small>${esc(s.small)}</small>` : ""}`;
    $("#island").dataset.href = s.href;
  }

  function updateIsland() {
    if (document.body.classList.contains("is-locked")) return;
    updateIslandText();
    const path = "#" + parseHash().path;
    $("#islandPanel").innerHTML = `
      <h3>Bereiche</h3>
      <div class="island-nav">${NAV.map((n) => `<a href="${n.href}" class="${(n.href === "#/" ? path === "#/" || path.startsWith("#/tag/") : path.startsWith(n.href)) ? "is-active" : ""}"><span class="ico">${icon(n.ico, 20)}</span>${n.label}</a>`).join("")}</div>
      <div class="island-sep"></div>
      <div class="island-actions">
        <button type="button" data-device="push">${icon("bell", 16)}${push.sub && window.Notification && Notification.permission === "granted" ? "Push ist an" : "Push aktivieren"}</button>
        <button type="button" data-device="pause">${icon("pause", 16)}${pauseLabel()}</button>
        ${me.owner ? `<button type="button" data-device="users">${icon("users", 16)}Zugänge</button>` : ""}
        <button type="button" data-device="lock">${icon("lock", 16)}Sperren${me.user && !me.owner ? ` (${esc(me.user)})` : ""}</button>
      </div>`;
  }

  /* ---------- Angemeldeter Benutzer & Zugänge (nur Besitzer) ---------- */
  const me = { user: "", owner: false };
  let rememberMe = false;
  async function loadMe() {
    try { Object.assign(me, await api("GET", "/me")); } catch (e) { return; }
    // Leerer Benutzername (Besitzer): Namen trotzdem merken, wenn gewünscht
    if (rememberMe && !getUser() && me.user) setUser(me.user, true);
  }

  async function openUsers() {
    let data = { users: [] };
    try { data = await api("GET", "/users"); } catch (e) { toast("Zugänge konnten nicht geladen werden.", true); return; }
    const list = (data.users || []).map((u) => `
      <li class="row" style="justify-content:space-between">
        <span><b>${esc(u.name)}</b> <span class="muted small">seit ${esc(new Date(u.createdAt).toLocaleDateString("de-DE"))}</span></span>
        <button type="button" class="btn btn--ghost btn--sm" data-remove-user="${esc(u.name)}">Entfernen</button>
      </li>`).join("");
    sheet({
      title: "Zugänge",
      body: `
        <p class="muted small" style="margin:0">Jeder Zugang hat eigene, getrennte Daten (Tagebuch, Training, To-dos …). Lead-Follow-ups sieht nur dein Zugang.</p>
        <ul class="list">${list || `<li class="empty">Noch keine weiteren Zugänge.</li>`}</ul>
        <h4 style="margin:8px 0 0">Neuer Zugang</h4>
        <label class="field"><span>Benutzername</span><input class="input" name="name" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="z. B. max" maxlength="24"></label>
        <label class="field"><span>PIN (4–8 Ziffern)</span><input class="input" name="pin" inputmode="numeric" pattern="[0-9]*" maxlength="8"></label>
        <p class="muted small" style="margin:0">Gib ihm Benutzername, PIN und den Link zur App. Den PIN kannst du später ändern, indem du denselben Namen mit neuem PIN anlegst.</p>`,
      submitLabel: "Zugang anlegen",
      onMount(el, close) {
        el.querySelectorAll("[data-remove-user]").forEach((b) => b.addEventListener("click", async () => {
          if (!confirm(`Zugang „${b.dataset.removeUser}“ entfernen? Die Daten bleiben gespeichert, ein Login ist aber nicht mehr möglich.`)) return;
          try { await api("POST", "/users", { op: "remove", name: b.dataset.removeUser }); toast("Zugang entfernt"); close(); openUsers(); }
          catch (e) { toast("Entfernen fehlgeschlagen.", true); }
        }));
      },
      async onSubmit(d) {
        try {
          const res = await api("POST", "/users", { op: "add", name: d.name, pin: d.pin });
          toast(`Zugang „${res.name}“ angelegt`);
        } catch (e) {
          toast((e.data && e.data.message) || "Anlegen fehlgeschlagen.", true, 4000);
          return false;
        }
      }
    });
  }

  /* Tab-Leiste unten: aktiven Bereich markieren, „Mehr“ öffnet alle Bereiche */
  const TABS = [
    { tab: "home", test: (h) => h === "#/" || h === "" || h.startsWith("#/tag/") },
    { tab: "kalender", test: (h) => h.startsWith("#/kalender") },
    { tab: "training", test: (h) => h.startsWith("#/training") },
    { tab: "todos", test: (h) => h.startsWith("#/todos") }
  ];
  function updateTabbar() {
    const bar = $("#tabbar");
    if (!bar) return;
    const h = location.hash || "#/";
    const idx = TABS.findIndex((t) => t.test(h));
    const active = idx === -1 ? 4 : idx; // andere Bereiche zählen zu „Mehr“
    bar.style.setProperty("--tab-index", active);
    bar.dataset.active = String(active);
    bar.querySelectorAll(".tabbar__item").forEach((el, i) => {
      el.classList.toggle("is-active", i === active);
      if (i === active) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current");
    });
  }
  function bindTabbar() {
    const bar = $("#tabbar");
    if (!bar) return;
    bar.querySelector('[data-tab="more"]').addEventListener("click", () => toggleIsland());
    bar.querySelectorAll("a.tabbar__item").forEach((a) => a.addEventListener("click", () => toggleIsland(false)));
    updateTabbar();
  }

  function toggleIsland(open) {
    const panel = $("#islandPanel");
    const isOpen = open ?? !panel.classList.contains("is-open");
    panel.classList.toggle("is-open", isOpen);
    $("#islandScrim").classList.toggle("is-open", isOpen);
    $("#island").setAttribute("aria-expanded", String(isOpen));
    // „Mehr“ in der Tab-Leiste markieren, solange alle Bereiche offen sind
    const bar = $("#tabbar");
    if (bar) {
      if (isOpen) {
        bar.style.setProperty("--tab-index", 4);
        bar.querySelectorAll(".tabbar__item").forEach((el, i) => el.classList.toggle("is-active", i === 4));
      } else updateTabbar();
    }
  }

  function bindIsland() {
    const island = $("#island");
    island.addEventListener("click", (e) => {
      // Tipp auf den Text springt zum Kontext, Tipp auf den Pfeil öffnet das Menü
      if (e.target.closest(".island__btn") || $("#islandPanel").classList.contains("is-open")) { toggleIsland(); return; }
      const href = island.dataset.href;
      if (href && href !== location.hash && !(href === "#/" && (location.hash === "" || location.hash === "#/"))) go(href);
      else toggleIsland();
    });
    island.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleIsland(); } });
    $("#islandScrim").addEventListener("click", () => toggleIsland(false));
    $("#islandPanel").addEventListener("click", (e) => {
      if (e.target.closest("a")) { toggleIsland(false); return; }
      const dev = e.target.closest("[data-device]");
      if (dev) {
        toggleIsland(false);
        if (dev.dataset.device === "lock") { setPin(""); lock(); }
        else if (dev.dataset.device === "pause") openPushPause();
        else if (dev.dataset.device === "users") openUsers();
        else $("#pushBtn").click();
      }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggleIsland(false); });
    setInterval(updateIsland, 30000);
    // Tagesplan jede Minute neu zeichnen, damit die rote Jetzt-Linie mitwandert
    let lastMinute = new Date().getMinutes();
    setInterval(() => {
      const m = new Date().getMinutes();
      if (m === lastMinute) return;
      lastMinute = m;
      const onPlan = /^#?\/?$|^#\/tag\//.test(location.hash || "");
      const busy = document.querySelector(".sheet-form") || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "");
      if (onPlan && !busy && !document.body.classList.contains("is-locked") && !document.hidden) render(false);
    }, 15000);
    // Während eines Trainings läuft die Island sekundengenau mit (Gesamtzeit + Pause)
    setInterval(() => {
      if (!document.body.classList.contains("is-locked") && store.all("sessions").some((s) => s.active)) updateIslandText();
    }, 1000);
  }

  /* =========================================================
     Push
     ========================================================= */

  const push = { reg: null, sub: null };
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const b64ToBytes = (b64) => {
    const pad = "=".repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  };

  function iosHint() {
    sheet({
      title: "App auf dem iPhone installieren",
      body: `<div class="banner"><div><b>1. Zum Home-Bildschirm</b>Öffne die Seite in Safari und tippe auf <b style="display:inline">Teilen → Zum Home-Bildschirm</b>.</div></div>
        <div class="banner"><div><b>2. Push einschalten</b>Öffne „Mein Tag“ vom Home-Bildschirm, tippe auf <b style="display:inline">Push aktivieren</b> und dann auf <b style="display:inline">Erlauben</b>.</div></div>
        <p class="hint">Apple erlaubt Benachrichtigungen nur für Web-Apps, die auf dem Home-Bildschirm liegen (ab iOS 16.4).</p>`
    });
  }

  function updatePushBtn() {
    const btn = $("#pushBtn");
    const on = push.sub && Notification.permission === "granted";
    btn.hidden = false;
    btn.innerHTML = icon(on ? "bell" : "bellOff", 16) + `<span>${on ? "Push an" : "Push aktivieren"}</span>`;
    btn.dataset.on = on ? "1" : "";
  }

  async function initPush() {
    const btn = $("#pushBtn");
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if ("serviceWorker" in navigator) {
      try { push.reg = await navigator.serviceWorker.register("/service-worker.js"); } catch (e) { /* ignorieren */ }
    }
    if (!supported) {
      btn.onclick = isIOS() && !isStandalone() ? iosHint : () => toast("Dieser Browser unterstützt keine Push-Benachrichtigungen.", true);
      if (isIOS() && !isStandalone()) btn.hidden = false;
      return;
    }
    try { push.sub = push.reg ? await push.reg.pushManager.getSubscription() : null; } catch (e) { push.sub = null; }
    if (push.sub) api("POST", "/push/subscribe", { subscription: push.sub.toJSON(), device: navigator.platform }).catch(() => {});
    updatePushBtn();
    btn.onclick = async () => {
      if (btn.dataset.on) {
        const test = await confirmDialog("Benachrichtigungen sind aktiv. Test senden?", { confirmLabel: "Test senden", danger: false });
        if (test) testPush();
        return;
      }
      await enablePush();
    };
  }

  async function enablePush() {
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") { toast("Benachrichtigungen nicht erlaubt – in den Einstellungen änderbar.", true); return; }
      const { publicKey } = await api("GET", "/push/key");
      push.sub = await push.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
      await api("POST", "/push/subscribe", { subscription: push.sub.toJSON(), device: navigator.platform });
      updatePushBtn();
      testPush();
    } catch (e) {
      if (!(e && e.status === 401)) toast("Push konnte nicht aktiviert werden.", true);
    }
  }

  async function testPush() {
    try {
      const r = await api("POST", "/push/test", { endpoint: push.sub && push.sub.endpoint });
      toast(r.sent ? "Test-Benachrichtigung gesendet" : "Test nicht zugestellt", !r.sent);
    } catch (e) { /* Hinweis kommt über api() */ }
  }

  /* =========================================================
     Sperre & Start
     ========================================================= */

  let started = false;
  let pollTimer = null;

  function onUnauthorized() {
    if (document.body.classList.contains("is-locked")) return;
    setPin("");
    lock("Bitte PIN erneut eingeben.");
  }

  function lock(message = "") {
    clearInterval(pollTimer);
    COLLECTIONS.forEach((c) => { state[c] = []; delete versions[c]; });
    loaded = false;
    $("#view").innerHTML = "";
    document.body.classList.add("is-locked");
    $("#pinError").textContent = message;
    $("#pinInput").value = "";
    showLockUser();
    ($("#lockUserField").hidden ? $("#pinInput") : $("#userInput")).focus();
  }

  /** Gemerkter Benutzer: nur „Angemeldet als …“ zeigen, sonst Eingabefeld. */
  function showLockUser() {
    const name = savedUser();
    $("#lockUserSaved").hidden = !name;
    $("#lockUserField").hidden = Boolean(name);
    $("#lockUserName").textContent = name;
    $("#lockSub").textContent = name ? "PIN eingeben" : "Benutzername und PIN eingeben";
  }

  async function unlock(pin, remember, user) {
    if (user !== undefined) setUser(user.name, user.remember);
    rememberMe = Boolean(user && user.remember);
    setPin(pin, remember);
    const btn = $("#pinSubmit");
    btn.disabled = true;
    btn.textContent = "Prüfe …";
    try {
      await sync();
    } catch (err) {
      setPin("");
      const card = $("#lockForm");
      $("#pinError").textContent = err.status === 401 ? (getUser() ? "Benutzername oder PIN falsch" : "Falscher PIN") : "Server nicht erreichbar";
      $("#pinInput").value = "";
      card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
      return;
    } finally {
      btn.disabled = false;
      btn.textContent = "Entsperren";
    }
    document.body.classList.remove("is-locked");
    loadMe();
    if (!started) {
      started = true;
      store.subscribe(() => { render(false); updateIsland(); });
      window.addEventListener("hashchange", () => render(true));
      bindTabbar();
      bindIsland();
      initPush();
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { sync().catch(() => {}); loadFollowups(); } });
      window.addEventListener("online", () => sync().catch(() => {}));
    }
    render(true);
    loadFollowups();
    clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") sync().catch(() => {});
    }, 20000);
    setInterval(loadFollowups, 5 * 60000);
  }

  function start() {
    $("#lockForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const pin = $("#pinInput").value.trim();
      if (!pin) return;
      const user = $("#lockUserField").hidden
        ? { name: savedUser(), remember: true }
        : { name: $("#userInput").value, remember: $("#rememberUser").checked };
      unlock(pin, $("#rememberPin").checked, user);
    });
    $("#lockUserSwitch").addEventListener("click", () => {
      setUser("", false);
      showLockUser();
      $("#userInput").value = "";
      $("#userInput").focus();
    });
    $("#userInput").addEventListener("input", () => { $("#pinError").textContent = ""; });
    $("#pinInput").addEventListener("input", (e) => {
      e.target.value = e.target.value.replace(/\D/g, "");
      $("#pinError").textContent = "";
    });
    $("#lockBtn").addEventListener("click", () => { setPin(""); lock(); });
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", (e) => {
        if (e.data && e.data.type === "open-url") {
          const u = new URL(e.data.url, location.origin);
          if (u.hash) go(u.hash);
        }
      });
    }
    showLockUser();
    const saved = getPin();
    if (saved) unlock(saved, false); else ($("#lockUserField").hidden ? $("#pinInput") : $("#userInput")).focus();
  }

  /* =========================================================
     Gemeinsame Bausteine für die Bereiche
     ========================================================= */

  /** Kalender-Elemente eines Tages aus allen Bereichen (für Tagesansicht & Kalender). */
  function dayItems(date) {
    const items = [];
    const sessionsDone = store.all("sessions").some((s) => s.date === date && !s.active);
    M.planEventsOn(store.all("events"), date).forEach((e) => {
      if (e.type === "run") return; // Laufen ist kein Bereich mehr
      if (e.type === "absence") {
        const k = M.absenceKind(e.absence);
        items.push({ kind: "absence", time: "", end: "", title: e.title || k.name, sub: e.spanDays ? `Tag ${e.spanDay} von ${e.spanDays}` : "", ref: e, date, color: k.color });
        return;
      }
      // Training/Lauf gilt automatisch als erledigt, wenn an dem Tag eins eingetragen wurde
      const autoDone = e.type === "training" && sessionsDone;
      const span = e.spanDays ? `Tag ${e.spanDay}/${e.spanDays}` : "";
      items.push({ kind: e.type, time: e.spanDays && e.spanDay > 1 ? "" : e.start || "", end: e.spanDays && e.spanDay < e.spanDays ? "" : e.end || "", title: e.title, sub: [span, e.location, e.department, M.repeatLabel(e)].filter(Boolean).join(" · "), ref: e, date, done: e.done || autoDone, autoDone: autoDone && !e.done });
    });
    store.all("sessions").filter((s) => s.date === date && !s.active).forEach((s) => items.push({ kind: "session", time: "", title: s.name || "Training", sub: `${(s.exercises || []).length} Übungen`, ref: s }));
    store.all("runs").filter((r) => r.date === date).forEach((r) => items.push({ kind: "cardio", time: "", ...App.cardioItem(r), ref: r, done: true }));
    items.push(...App.runPlanItems(date));
    store.all("todos").filter((t) => M.todoOn(t, date)).forEach((t) => {
      const rep = M.isRepeating(t);
      items.push({ kind: "todo", time: "", title: t.title, sub: rep ? M.repeatLabel(t) : "", ref: t, date, done: rep ? (t.doneDates || []).includes(date) : t.completed });
    });
    followups.filter((f) => f.date === date).forEach((f) => items.push({ kind: "followup", time: "", title: `${f.kind === "call" ? "Anrufen" : "Follow-up"}: ${f.company}`, sub: f.phone, ref: f }));
    return items.sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
  }

  const TYPE_LABEL = { absence: "Abwesenheit", appointment: "Termin", work: "Arbeit", training: "Gym / Training", session: "Training eingetragen", cardio: "Ausdauer", cardioplan: "Laufplan", run: "Lauf", runlog: "Lauf eingetragen", runplan: "Laufplan", todo: "To-do", followup: "Lead-Follow-up" };

  /** Ereignis an einem bestimmten Tag abhaken / wieder öffnen. */
  async function toggleEventDone(ev, date) {
    const base = store.get("events", ev.id);
    if (!base) return;
    const set = new Set(base.doneDates || []);
    if (set.has(date)) set.delete(date); else set.add(date);
    await store.upsert("events", { ...base, doneDates: [...set] });
  }

  function tagById(id) { return store.get("tags", id); }

  /* Push pausieren bis zu einem Datum (nur manuell) */
  function pauseLabel() {
    const p = store.get("settings", "profile") || {};
    return p.pushPausedUntil && p.pushPausedUntil > today() ? `Push pausiert bis ${fmtShort(p.pushPausedUntil)}` : "Push pausieren";
  }
  function openPushPause() {
    const p = store.get("settings", "profile") || {};
    const nextMonday = M.addDays(M.weekStart(today()), 7);
    sheet({
      title: "Push-Erinnerungen pausieren",
      body: `<label class="field"><span>Erinnerungen wieder ab</span><input class="input" type="date" name="until" value="${esc(p.pushPausedUntil && p.pushPausedUntil > today() ? p.pushPausedUntil : nextMonday)}" min="${today()}"></label>
        <div class="chip-row"><button type="button" class="chip" data-until="${M.addDays(today(), 1)}">Morgen</button><button type="button" class="chip" data-until="${nextMonday}">Nächsten Montag</button></div>
        <p class="hint">Bis dahin kommen keine Erinnerungen (Termine, Trainings, To-dos).</p>`,
      submitLabel: "Pausieren",
      onMount(el) { $$("[data-until]", el).forEach((b) => b.onclick = () => { $('[name="until"]', el).value = b.dataset.until; }); },
      onDelete: p.pushPausedUntil ? async () => { await store.upsert("settings", { ...p, id: "profile", pushPausedUntil: "" }); toast("Push wieder aktiv"); } : null,
      deleteLabel: "Pause beenden",
      deleteConfirm: "Push-Erinnerungen ab sofort wieder senden?",
      async onSubmit(d) {
        if (!d.until) return false;
        await store.upsert("settings", { ...p, id: "profile", pushPausedUntil: d.until });
        toast(`Push pausiert – wieder ab ${fmtShort(d.until)}`);
      }
    });
  }

  /* Fortschrittsfotos: Bilder einzeln laden (mit PIN) und im Speicher halten */
  const photoCache = new Map();
  async function photoUrl(id) {
    if (photoCache.has(id)) return photoCache.get(id);
    const p = fetch(`/api/photo/${encodeURIComponent(id)}`, { headers: authHeaders() })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then((b) => URL.createObjectURL(b))
      .catch((e) => { photoCache.delete(id); throw e; });
    photoCache.set(id, p);
    return p;
  }
  /** Alle <img data-photo="id"> in root nachladen */
  function hydratePhotos(root) {
    $$("img[data-photo]", root).forEach((img) => {
      photoUrl(img.dataset.photo).then((u) => { img.src = u; img.classList.add("is-loaded"); }).catch(() => { img.alt = "Foto nicht verfügbar"; });
    });
  }

  window.App = {
    $, $$, esc, uid, today, nowMinutes, fmtLong, fmtShort, fmtDate, relDay, minutesOf, fmtMinutes, formData,
    WEEKDAYS, WD_SHORT, MONTHS, TYPE_LABEL,
    api, store, sync, toast, sheet, confirm: confirmDialog, bindSliders,
    route, go, render, actions, dayItems, toggleEventDone, tagById, iosHint, isIOS, isStandalone, clock, photoUrl, hydratePhotos,
    parseDE, icon, followupsEnabled: () => me.owner, start
  };
})();
