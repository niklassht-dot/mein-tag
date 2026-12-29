/* ==========================================================
   Mein Tag – Datenmodell & Berechnungen
   Wird im Browser (window.LifeModel) UND auf dem Server
   (globalThis.LifeModel) verwendet: Trainingsfortschritt,
   Level, Zielfortschritt, Wochenkontext für das Feedback.
   ========================================================== */

(function (root) {
  "use strict";

  /* ---------------- Datum ---------------- */

  const pad = (n) => String(n).padStart(2, "0");

  function parseISO(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  }
  const toISO = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const addDays = (iso, n) => { const d = parseISO(iso); d.setUTCDate(d.getUTCDate() + n); return toISO(d); };

  /** Heutiges Datum + Uhrzeit in Deutschland. */
  function nowInGermany(now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false
    }).formatToParts(now);
    const get = (t) => parts.find((p) => p.type === t).value;
    return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: +get("hour") % 24, minute: +get("minute") };
  }

  /** Montag der Woche (Woche = Mo–So). */
  function weekStart(iso) {
    const d = parseISO(iso);
    const wd = (d.getUTCDay() + 6) % 7;
    return addDays(iso, -wd);
  }

  const inRange = (iso, from, to) => Boolean(iso) && iso >= from && iso <= to;

  /** ISO-Wochentag: 1 = Montag … 7 = Sonntag */
  const isoWeekday = (iso) => ((parseISO(iso).getUTCDay() + 6) % 7) + 1;

  /* ---------------- Wiederkehrende Ereignisse ---------------- */

  /**
   * Findet ein Ereignis an einem Tag statt?
   *   repeat: "none" (Standard) | "weekly" (weekdays: [1..7]) | "daily"
   *   until:  letztes Datum (optional), skipDates: ausgelassene Tage
   */
  function occursOn(ev, date) {
    if (!ev || !ev.date || !parseISO(date)) return false;
    const repeat = ev.repeat || "none";
    // einmalig – optional über mehrere Tage (endDate)
    if (repeat === "none") return ev.endDate && ev.endDate > ev.date ? date >= ev.date && date <= ev.endDate : ev.date === date;
    if (date < ev.date) return false;
    if (ev.until && date > ev.until) return false;
    if ((ev.skipDates || []).includes(date)) return false;
    if (repeat === "daily") return true;
    if (repeat === "weekly") {
      const days = (ev.weekdays && ev.weekdays.length) ? ev.weekdays.map(Number) : [isoWeekday(ev.date)];
      return days.includes(isoWeekday(date));
    }
    if (repeat === "monthly") {
      // am gleichen Tag jeden Monat; in kürzeren Monaten am letzten Tag
      const want = Number(ev.monthDay) || Number(ev.date.slice(8));
      const last = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();
      return Number(date.slice(8)) === Math.min(want, last);
    }
    return false;
  }

  /** Alle Vorkommen an einem Tag – mit Erledigt-Status für genau diesen Tag. */
  function eventsOn(events, date) {
    return (events || []).filter((ev) => occursOn(ev, date)).map((ev) => ({
      ...ev,
      occurrence: date,
      spanDay: ev.endDate && ev.endDate > ev.date && (ev.repeat || "none") === "none" ? daysBetween(ev.date, date) + 1 : 0,
      spanDays: ev.endDate && ev.endDate > ev.date && (ev.repeat || "none") === "none" ? daysBetween(ev.date, ev.endDate) + 1 : 0,
      done: (ev.doneDates || []).includes(date) || (ev.repeat === "none" || !ev.repeat ? Boolean(ev.done) : false)
    }));
  }

  function daysBetween(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }

  /* ---------------- Abwesenheiten ----------------
     Urlaub, Krank, Berufsschule ersetzen an diesen Tagen die Routine:
       Urlaub         → Arbeit entfällt, Training (Gym/Lauf) bleibt
       Berufsschule   → Arbeit entfällt, Training bleibt
       Krank          → Arbeit, Gym und Lauf entfallen
     Push-Erinnerungen laufen weiter – stumm nur über „Push pausieren“. */
  const ABSENCES = [
    { id: "vacation", name: "Urlaub", icon: "sun", hides: ["work"], color: "#8e8e93" },
    { id: "school", name: "Berufsschule", icon: "cap", hides: ["work"], color: "#8e8e93" },
    { id: "sick", name: "Krank", icon: "thermo", hides: ["work", "training", "run"], color: "#8e8e93" }
  ];
  const absenceKind = (id) => ABSENCES.find((a) => a.id === id) || ABSENCES[0];

  function absencesOn(events, date) {
    return eventsOn(events, date).filter((e) => e.type === "absence");
  }

  /**
   * Ereignisse eines Tages, so wie sie im Tagesplan erscheinen:
   * wiederkehrende Routine-Termine, die durch eine Abwesenheit entfallen, werden ausgeblendet.
   */
  function planEventsOn(events, date) {
    const all = eventsOn(events, date);
    const hidden = new Set(all.filter((e) => e.type === "absence").flatMap((e) => absenceKind(e.absence).hides));
    return all.filter((e) => !(hidden.has(e.type) && e.repeat && e.repeat !== "none"));
  }

  /** Push an diesem Tag stumm? Nur bei manueller Push-Pause bis zu einem Datum. */
  function pushMuted(settings, date) {
    const profile = (settings || []).find((s) => s.id === "profile") || {};
    return Boolean(profile.pushPausedUntil && date < profile.pushPausedUntil);
  }

  function eventsBetween(events, from, to) {
    const out = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push(...eventsOn(events, d));
    return out;
  }

  const WEEKDAY_SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

  /** "jeden Mo, Di, Do, Fr" */
  function repeatLabel(ev) {
    if (!ev || !ev.repeat || ev.repeat === "none") return "";
    const until = ev.until ? ` bis ${ev.until.slice(8)}.${ev.until.slice(5, 7)}.` : "";
    if (ev.repeat === "daily") return `täglich${until}`;
    if (ev.repeat === "monthly") return `jeden Monat${until}`;
    const days = (ev.weekdays && ev.weekdays.length ? ev.weekdays : [isoWeekday(ev.date)]).map(Number).sort();
    if (days.join() === "1,2,3,4,5") return `Mo–Fr${until}`;
    return `jeden ${days.map((d) => WEEKDAY_SHORT[d - 1]).join(", ")}${until}`;
  }

  /* ---------------- Wiederkehrende To-dos ----------------
     Todo { date = nächste Fälligkeit, repeat, weekdays, monthDay,
            doneDates (erledigte Fälligkeiten), lastDoneOn, lastDoneFor }
     Abhaken schiebt das Datum auf die nächste Fälligkeit. */

  const isRepeating = (t) => Boolean(t && t.repeat && t.repeat !== "none");

  /** Erste Fälligkeit ab (inklusive) einem Tag. */
  function firstTodoDate(t, from) {
    for (let i = 0, d = from; i < 400; i++, d = addDays(d, 1)) if (occursOn({ ...t, date: from }, d)) return d;
    return from;
  }

  function completeRepeating(t, today) {
    const occ = t.date || today;
    const base = { ...t, monthDay: t.monthDay || Number(occ.slice(8)) };
    return { ...t, monthDay: base.monthDay, completed: false, date: firstTodoDate(base, addDays(occ > today ? occ : today, 1)),
      doneDates: [...(t.doneDates || []).filter((d) => d !== occ), occ].slice(-120), lastDoneOn: today, lastDoneFor: occ };
  }

  function undoRepeating(t, occ) {
    return { ...t, date: !t.date || occ < t.date ? occ : t.date, doneDates: (t.doneDates || []).filter((d) => d !== occ),
      ...(t.lastDoneFor === occ ? { lastDoneOn: "", lastDoneFor: "" } : {}) };
  }

  /** Steht das To-do an diesem Tag im Kalender? (offen oder erledigt) */
  function todoOn(t, date) {
    if (!isRepeating(t)) return t.date === date;
    return t.date === date || (t.doneDates || []).includes(date) || (Boolean(t.date) && date > t.date && occursOn(t, date));
  }

  /* ---------------- Training ---------------- */

  const MUSCLES = [
    { id: "chest", name: "Brust" },
    { id: "back", name: "Rücken" },
    { id: "shoulders", name: "Schultern" },
    { id: "biceps", name: "Bizeps" },
    { id: "triceps", name: "Trizeps" },
    { id: "forearms", name: "Unterarme" },
    { id: "abs", name: "Bauch" },
    { id: "glutes", name: "Gesäß" },
    { id: "quads", name: "Beinstrecker" },
    { id: "hamstrings", name: "Beinbeuger" },
    { id: "calves", name: "Waden" }
  ];

  const normName = (s) => String(s || "").trim().toLowerCase();

  /** Leistung eines Satzes: geschätztes 1RM (Epley) bzw. Wiederholungen ohne Gewicht. */
  function setPerformance(set) {
    const w = Number(set && set.weight) || 0;
    const r = Number(set && set.reps) || 0;
    if (r <= 0) return 0;
    return w > 0 ? w * (1 + r / 30) : r;
  }

  function sessionsBetween(sessions, from, to) {
    return (sessions || []).filter((s) => inRange(s.date, from, to));
  }

  /** Beste Leistung je Übung in einem Zeitraum: { name: { perf, label } } */
  function bestByExercise(sessions, from, to) {
    const best = {};
    sessionsBetween(sessions, from, to).forEach((s) => {
      (s.exercises || []).forEach((ex) => {
        const key = normName(ex.name);
        if (!key) return;
        (ex.sets || []).forEach((set) => {
          const perf = setPerformance(set);
          if (perf > 0 && (!best[key] || perf > best[key].perf)) {
            best[key] = { perf, name: ex.name, weight: Number(set.weight) || 0, reps: Number(set.reps) || 0 };
          }
        });
      });
    });
    return best;
  }

  /**
   * Kraftfortschritt pro Woche in %:
   * weeklyStrengthProgress = ((currentPerformance - previousPerformance) / previousPerformance) * 100
   * je Übung (beste Leistung der Woche vs. Vorwoche), gemittelt über alle vergleichbaren Übungen.
   */
  function weeklyStrengthProgress(sessions, ws) {
    const we = addDays(ws, 6);
    const current = bestByExercise(sessions, ws, we);
    const previous = bestByExercise(sessions, addDays(ws, -7), addDays(ws, -1));
    const details = Object.keys(current)
      .filter((k) => previous[k])
      .map((k) => {
        const pct = ((current[k].perf - previous[k].perf) / previous[k].perf) * 100;
        return { name: current[k].name, current: current[k], previous: previous[k], percent: Math.round(pct * 10) / 10 };
      });
    const percent = details.length ? Math.round((details.reduce((a, d) => a + d.percent, 0) / details.length) * 10) / 10 : null;
    return { percent, details };
  }

  const YEAR_PROGRESS_FROM = 2027;

  /**
   * Kraftfortschritt im laufenden Jahr in % (ab 2027, beginnt jedes Jahr neu).
   * Nullpunkt je Übung: das erste Training des Jahres mit dieser Übung.
   * Aktueller Stand: beste Leistung der letzten 4 Wochen danach (länger nicht
   * trainiert: das letzte Training). Gemittelt über alle Übungen mit Nullpunkt und Folgetraining.
   * Körpergewichtsübungen rechnen das Körpergewicht mit, sonst wäre 10 → 15 kg Zusatz schon +50 %.
   * Ergebnis: null vor 2027, sonst { year, start, percent, details }
   */
  function yearStrengthProgress(sessions, date, bodyweight, map) {
    const year = Number(String(date).slice(0, 4));
    if (year < YEAR_PROGRESS_FROM) return null;
    const bw = Number(bodyweight) || 0;
    const byKey = {};
    const list = sessionsBetween(sessions, `${year}-01-01`, date).filter((s) => !s.active)
      .sort((a, b) => a.date.localeCompare(b.date) || String(a.startedAt || a.createdAt || "").localeCompare(String(b.startedAt || b.createdAt || "")));
    let start = null;
    list.forEach((s) => {
      const best = {};
      (s.exercises || []).forEach((ex) => {
        const key = normName(ex.name);
        if (!key) return;
        const std = standardFor(ex.name, map);
        const base = std && std.bodyweight ? bw : 0;
        (ex.sets || []).forEach((set) => {
          const reps = Number(set.reps) || 0;
          const load = base + (Number(set.weight) || 0);
          if (reps <= 0) return;
          // ohne jedes Gewicht zählen nur die Wiederholungen – getrennt, da nicht vergleichbar
          const perf = (load || 1) * (1 + reps / 30);
          const cur = best[key];
          if (!cur || (load > 0) > cur.loaded || ((load > 0) === cur.loaded && perf > cur.perf)) best[key] = { perf, loaded: load > 0, date: s.date, name: ex.name };
        });
      });
      Object.keys(best).forEach((key) => { (byKey[key] = byKey[key] || []).push(best[key]); if (!start) start = s.date; });
    });
    const details = Object.values(byKey).map((hist) => {
      const first = hist[0];
      const later = hist.slice(1).filter((h) => h.loaded === first.loaded);
      if (!later.length) return null;
      const from = addDays(date, -27);
      const recent = later.filter((h) => h.date >= from);
      const current = recent.length ? recent.reduce((a, h) => (h.perf > a.perf ? h : a)) : later[later.length - 1];
      return { name: current.name, percent: Math.round(((current.perf - first.perf) / first.perf) * 1000) / 10 };
    }).filter(Boolean);
    const percent = details.length ? Math.round((details.reduce((a, d) => a + d.percent, 0) / details.length) * 10) / 10 : null;
    return { year, start, percent, details };
  }

  /** Verlauf einer Übung: je Training bester Satz + Volumen. */
  function exerciseHistory(sessions, name) {
    const key = normName(name);
    return (sessions || [])
      .filter((s) => (s.exercises || []).some((e) => normName(e.name) === key))
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((s) => {
        const ex = s.exercises.find((e) => normName(e.name) === key);
        let best = null;
        let volume = 0;
        (ex.sets || []).forEach((set) => {
          volume += (Number(set.weight) || 0) * (Number(set.reps) || 0);
          if (!best || setPerformance(set) > setPerformance(best)) best = set;
        });
        return { date: s.date, sessionId: s.id, best, perf: best ? setPerformance(best) : 0, volume, sets: ex.sets || [] };
      });
  }

  /** Alle bisher trainierten Übungen (Name → Muskeln). */
  function knownExercises(sessions, plans) {
    const map = {};
    const add = (ex) => {
      const key = normName(ex.name);
      if (!key) return;
      if (!map[key]) map[key] = { name: ex.name.trim(), muscles: ex.muscles || [] };
      else if (!map[key].muscles.length && ex.muscles) map[key].muscles = ex.muscles;
    };
    (plans || []).forEach((p) => (p.exercises || []).forEach(add));
    (sessions || []).forEach((s) => (s.exercises || []).forEach(add));
    return Object.values(map).sort((a, b) => a.name.localeCompare(b.name, "de"));
  }

  /* Level wie in einem Videospiel: Schwelle für Level L = 60 · (L−1)^1.6 XP */
  const threshold = (level) => Math.round(60 * Math.pow(level - 1, 1.6));

  function levelFromXp(xp) {
    let level = 1;
    while (threshold(level + 1) <= xp) level++;
    const from = threshold(level);
    const to = threshold(level + 1);
    return { level, xp: Math.round(xp), from, to, progress: Math.min(1, (xp - from) / (to - from)) };
  }

  /**
   * Muskelgruppen-Fortschritt:
   *   10 XP pro Arbeitssatz für jede beteiligte Muskelgruppe,
   *   +25 XP für jede neue Bestleistung einer Übung.
   */
  function muscleProgress(sessions) {
    const xp = Object.fromEntries(MUSCLES.map((m) => [m.id, 0]));
    const best = {};
    [...(sessions || [])].sort((a, b) => a.date.localeCompare(b.date)).forEach((s) => {
      (s.exercises || []).forEach((ex) => {
        const muscles = (ex.muscles || []).filter((m) => m in xp);
        const key = normName(ex.name);
        let sessionBest = 0;
        (ex.sets || []).forEach((set) => {
          const perf = setPerformance(set);
          if (perf <= 0) return;
          muscles.forEach((m) => { xp[m] += 10; });
          sessionBest = Math.max(sessionBest, perf);
        });
        if (sessionBest > 0 && best[key] !== undefined && sessionBest > best[key]) muscles.forEach((m) => { xp[m] += 25; });
        if (sessionBest > 0) best[key] = Math.max(best[key] || 0, sessionBest);
      });
    });
    return MUSCLES.map((m) => ({ ...m, ...levelFromXp(xp[m.id]) }));
  }

  /** Ausdauer-Level: 10 XP pro Kilometer, +5 XP pro Lauf. */
  function enduranceProgress(runs) {
    const list = onlyRuns(runs);
    const km = list.reduce((a, r) => a + (Number(r.distance) || 0), 0);
    return { ...levelFromXp(km * 10 + list.length * 5), km: Math.round(km * 10) / 10, runs: list.length };
  }

  /* ---------------- Rangsystem (Kraft) ----------------
     Richtwerte für das geschätzte Maximum (1RM) im Verhältnis zum Körpergewicht,
     angelehnt an gängige Kraftstandards für Männer (Einsteiger → Elite).
     Gold entspricht in etwa dem Niveau von Männern, die regelmäßig
     (1–2 Jahre, mehrmals pro Woche) trainieren.
     Bei Körpergewichtsübungen (Dips, Klimmzüge) zählt Körpergewicht + Zusatzgewicht. */

  const RANKS = [
    { id: "bronze", name: "Bronze", color: "#b0793e" },
    { id: "silver", name: "Silber", color: "#9ea3a8" },
    { id: "gold", name: "Gold", color: "#d4a72c" },
    { id: "platinum", name: "Platin", color: "#4fb3b0" },
    { id: "diamond", name: "Diamant", color: "#5b8def" },
    { id: "champion", name: "Champion", color: "#b05be0" }
  ];

  /* Schwellen = Beginn von Silber, Gold, Platin, Diamant, Champion (× Körpergewicht) */
  const STRENGTH_STANDARDS = [
    { id: "bench", name: "Bankdrücken", aliases: ["bankdrücken", "bankdruecken", "bench", "bench press", "flachbankdrücken"], muscles: ["chest", "triceps", "shoulders"], t: [0.75, 1.0, 1.5, 1.9, 2.25] },
    { id: "squat", name: "Kniebeuge", aliases: ["kniebeuge", "kniebeugen", "squat", "squats", "back squat"], muscles: ["quads", "glutes"], t: [1.0, 1.5, 2.0, 2.5, 3.0] },
    { id: "deadlift", name: "Kreuzheben", aliases: ["kreuzheben", "deadlift", "deadlifts"], muscles: ["back", "hamstrings", "glutes"], t: [1.25, 1.75, 2.25, 2.75, 3.25] },
    { id: "ohp", name: "Schulterdrücken", aliases: ["schulterdrücken", "schulterdruecken", "overhead press", "military press", "ohp", "schulterpresse"], muscles: ["shoulders", "triceps"], t: [0.5, 0.7, 0.95, 1.2, 1.45] },
    { id: "row", name: "Langhantelrudern", aliases: ["langhantelrudern", "rudern", "barbell row", "vorgebeugtes rudern", "bent over row"], muscles: ["back", "biceps"], t: [0.65, 0.9, 1.2, 1.55, 1.85] },
    { id: "pullup", name: "Klimmzüge", aliases: ["klimmzüge", "klimmzug", "klimmzuege", "pull-ups", "pull ups", "pullups", "chin-ups"], muscles: ["back", "biceps"], bodyweight: true, t: [1.1, 1.3, 1.6, 1.9, 2.15] },
    { id: "dips", name: "Dips", aliases: ["dips", "barrenstütz", "barrendips"], muscles: ["triceps", "chest"], bodyweight: true, t: [1.2, 1.45, 1.8, 2.15, 2.45] },
    { id: "curl", name: "Bizepscurls", aliases: ["bizepscurls", "bizepscurl", "langhantelcurls", "curls", "barbell curl", "sz-curls"], muscles: ["biceps", "forearms"], t: [0.4, 0.55, 0.75, 0.95, 1.15] },
    { id: "legpress", name: "Beinpresse", aliases: ["beinpresse", "leg press"], muscles: ["quads", "glutes"], t: [2.0, 2.75, 3.75, 4.75, 5.5] },
    { id: "calf", name: "Wadenheben", aliases: ["wadenheben", "calf raise", "calf raises"], muscles: ["calves"], t: [1.0, 1.5, 2.0, 2.6, 3.1] },
    { id: "abwheel", name: "Beinheben", aliases: ["beinheben", "hanging leg raise", "leg raises"], muscles: ["abs"], repsOnly: true, t: [8, 12, 18, 25, 32] }
  ];

  /* Weitere Übungen (Maschine, Kabel, Kurzhantel). Grundlage: 1RM-Werte für Männer von
     strengthlevel.com in lb (Beginner … Elite) bei rund 172 lb Körpergewicht.
     Mit denselben Aufschlägen auf Silber … Champion umgerechnet, die auch die
     Grundübungen oben gegenüber diesen Tabellen haben.
     per: "Hantel" = Gewicht je Kurzhantel, machine = Geräte unterscheiden sich, nur Richtwert.
     Reihenfolge zählt: Der erste Treffer im (umlautfreien) Namen gewinnt. */
  const LB_BW = 172;
  const LIFT = [1.25, 1.15, 1.15, 1.08, 1];
  const more = (id, name, match, muscles, lb, extra = {}) => ({ id, name, aliases: [], match, muscles, t: lb.map((v, i) => Math.round((v / LB_BW) * LIFT[i] * 100) / 100), ...extra });
  const MACHINE = { machine: true };
  const DB = { per: "Hantel" };
  STRENGTH_STANDARDS.push(
    more("reversefly", "Butterfly Reverse", /reverse.?(butterfly|fly)|(butterfly|fly).*(reverse|revers)|hintere schulter|rear delt/, ["shoulders", "back"], [50, 89, 141, 205, 277], MACHINE),
    more("butterfly", "Butterfly", /butterfly|fliegende|\bfl(y|ys|yes|ies)\b|pec ?dec|cable ?cross/, ["chest"], [74, 125, 192, 274, 365], MACHINE),
    more("inclinedb", "Schrägbankdrücken Kurzhantel", /(schrag|incline)(?!.*curl).*(kurzhantel|\bkh\b|dumbbell)|(kurzhantel|\bkh\b).*(schrag|incline)/, ["chest", "shoulders", "triceps"], [41, 62, 87, 117, 149], DB),
    more("dbbench", "Bankdrücken Kurzhantel", /(bankdr|brustdr|bench).*(kurzhantel|\bkh\b)|(kurzhantel|\bkh\b|dumbbell).*(bank|brust|bench)/, ["chest", "triceps", "shoulders"], [35, 59, 90, 129, 171], DB),
    more("chestpress", "Brustpresse", /brustpresse|chest ?press|brust ?druck|brustdr/, ["chest", "triceps", "shoulders"], [71, 125, 198, 288, 389], MACHINE),
    more("incline", "Schrägbankdrücken", /(schragbank|incline)(?!.*curl)/, ["chest", "shoulders", "triceps"], [96, 138, 196, 260, 329]),
    more("dipmachine", "Dips Maschine", /dip.*(maschine|machine|gerat)|(maschine|machine).*dip/, ["triceps", "chest"], [79, 144, 232, 341, 465], MACHINE),
    more("pulloverc", "Überzüge Kabel", /uberzug|pull ?over|straight.?arm/, ["back"], [38, 75, 126, 190, 262], MACHINE),
    more("latpulldown", "Latziehen", /lat.?zie?h|lat.?zug|latzug|pull ?down|lat maschine/, ["back", "biceps"], [85, 127, 180, 243, 312], MACHINE),
    more("tbar", "T-Bar Rudern", /t.?bar/, ["back", "biceps"], [82, 130, 196, 273, 362]),
    more("dbrow", "Rudern Kurzhantel", /rud.*(kurzhantel|\bkh\b|einarmig)|(kurzhantel|\bkh\b|einarmig).*rud|dumbbell row/, ["back", "biceps"], [35, 60, 94, 136, 182], DB),
    more("cablerow", "Rudern Kabel", /rud.*(kabel|sitz|eng)|(kabel|sitz).*rud|cable row/, ["back", "biceps"], [89, 133, 189, 254, 325], MACHINE),
    more("machinerow", "Rudern Maschine", /ruder|\brow\b|rucken (breit|eng|maschine)|ruckenzug/, ["back", "biceps"], [84, 143, 222, 318, 426], MACHINE),
    more("facepull", "Face Pulls", /face ?pull/, ["shoulders", "back"], [27, 57, 101, 157, 223], MACHINE),
    more("latraisem", "Seitheben Maschine", /seith.*(maschine|machine)|(maschine|machine).*seith/, ["shoulders"], [33, 70, 126, 196, 278], MACHINE),
    more("latraise", "Seitheben", /seith|seitenheb|lateral ?raise/, ["shoulders"], [8, 18, 34, 54, 79], DB),
    more("frontraise", "Frontheben", /fronth|front ?raise/, ["shoulders"], [7, 19, 39, 66, 98], DB),
    more("dbpress", "Schulterdrücken Kurzhantel", /schulter.*(kurzhantel|\bkh\b)|(kurzhantel|\bkh\b).*schulter|arnold/, ["shoulders", "triceps"], [26, 43, 69, 103, 129], DB),
    more("machinepress", "Schulterpresse Maschine", /schulter.*(maschine|machine|presse)|(maschine|machine).*schulter/, ["shoulders", "triceps"], [54, 102, 170, 254, 350], MACHINE),
    more("shrug", "Shrugs Kurzhantel", /shrug|schulterheben|nacken/, ["back"], [32, 61, 101, 151, 209], DB),
    more("overheadtri", "Trizeps über Kopf", /(uberkopf|uber kopf|overhead).*(triz|tric|streck|exten)|(triz|tric).*(uberkopf|uber kopf|overhead)/, ["triceps"], [22, 50, 93, 148, 214], MACHINE),
    more("skull", "Stirndrücken", /stirndr|skull|french/, ["triceps"], [34, 60, 95, 138, 189]),
    more("pushdown", "Trizepsdrücken Kabel", /triz|tric|push ?down/, ["triceps"], [38, 74, 125, 189, 262], MACHINE),
    more("legcurll", "Beinbeuger liegend", /(beinbeug|beincurl|leg ?curl).*lieg|(liegend|lying).*(beinbeug|beincurl|leg ?curl)/, ["hamstrings"], [51, 88, 141, 205, 278], MACHINE),
    more("legcurl", "Beinbeuger", /beinbeug|bein ?curl|leg ?curl|hamstring/, ["hamstrings"], [64, 111, 174, 252, 338], MACHINE),
    more("hammer", "Hammercurls", /hammer/, ["biceps", "forearms"], [18, 32, 51, 75, 102], DB),
    more("preacher", "Preacher Curls", /preacher|scott|larry/, ["biceps"], [37, 65, 101, 146, 197]),
    more("cablecurl", "Bizepscurls Kabel", /(biz|curl).*(kabel|cable|maschine)|(kabel|cable|maschine).*(biz|curl)/, ["biceps"], [29, 63, 113, 178, 254], MACHINE),
    more("dbcurl", "Bizepscurls Kurzhantel", /(biz|curl).*(kurzhantel|\bkh\b|schrag|incline)|(kurzhantel|\bkh\b|schrag|incline|dumbbell).*(biz|curl)/, ["biceps", "forearms"], [14, 29, 52, 80, 113], DB),
    more("legext", "Beinstrecker", /beinstreck|leg ?ext/, ["quads"], [77, 134, 212, 306, 410], MACHINE),
    more("hack", "Hackenschmidt", /hack/, ["quads", "glutes"], [119, 215, 347, 510, 694], MACHINE),
    more("rdl", "Rumänisches Kreuzheben", /rdl|(ruman|roman|gestreckt).*(kreuz|dead)/, ["hamstrings", "glutes"], [121, 185, 265, 362, 465]),
    more("hipthrust", "Hip Thrust", /hip ?thrust|beckenheb|glute ?bridge/, ["glutes", "hamstrings"], [84, 167, 284, 432, 603]),
    more("abductor", "Abduktoren", /abdukt|abduct/, ["glutes"], [66, 131, 222, 337, 470], MACHINE),
    more("calfseat", "Wadenheben sitzend", /wad.*sitz|sitz.*wad|seated calf/, ["calves"], [49, 117, 220, 357, 518], MACHINE),
    more("crunch", "Crunch Kabel/Maschine", /crunch|bauch ?(maschine|presse|kabel)/, ["abs"], [40, 92, 169, 269, 386], MACHINE)
  );
  /* Grundübungen auch mit Zusätzen im Namen erkennen („Klimmzüge weit“, „Beinpresse 45°“) */
  const BASE_MATCH = [["legpress", /beinpress|leg ?press/], ["calf", /wade|calf/], ["pullup", /klimmz|pull.?ups?\b|chin.?ups?\b/], ["dips", /\bdips?\b|barrenst/], ["abwheel", /beinheb|leg ?raise|knieheb/],
    ["squat", /kniebeug|squat/], ["deadlift", /kreuzheb|deadlift/], ["ohp", /schulterdr|overhead ?press|military/], ["bench", /bankdr|bench/], ["curl", /curl|bizeps/]];

  const plain = (s) => normName(s).replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss").replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");

  /** Vergleichsübung zu einem Namen. map = eigene Zuordnung { name: id | "none" }. */
  function standardFor(name, map) {
    const key = normName(name);
    if (!key) return null;
    const own = map && map[key];
    if (own === "none") return null;
    if (own) { const hit = STRENGTH_STANDARDS.find((s) => s.id === own); if (hit) return hit; }
    const exact = STRENGTH_STANDARDS.find((s) => s.aliases.includes(key));
    if (exact) return exact;
    const p = plain(name);
    const hit = STRENGTH_STANDARDS.find((s) => s.match && s.match.test(p));
    if (hit) return hit;
    const base = BASE_MATCH.find(([, re]) => re.test(p));
    return base ? STRENGTH_STANDARDS.find((s) => s.id === base[0]) : null;
  }

  /** Punktzahl → Rang (0–1 Bronze, 1–2 Silber, … 5+ Champion) mit Stufe III/II/I */
  function rankFromScore(score) {
    const idx = Math.max(0, Math.min(5, Math.floor(score)));
    const frac = idx === 5 ? 1 : score - idx;
    const division = idx === 5 ? "" : frac < 1 / 3 ? "III" : frac < 2 / 3 ? "II" : "I";
    return { ...RANKS[idx], index: idx, division, label: `${RANKS[idx].name}${division ? " " + division : ""}`, progress: idx === 5 ? 1 : frac, score, next: RANKS[idx + 1] || null };
  }

  /** Verhältniswert → Punktzahl über die Schwellen (stückweise linear). */
  function scoreFromRatio(ratio, t) {
    const edges = [0, ...t];
    if (ratio >= t[4]) return 5;
    for (let i = 0; i < 5; i++) {
      if (ratio < edges[i + 1]) {
        const from = i === 0 ? t[0] * 0.5 : edges[i];
        if (ratio <= from && i === 0) return 0;
        return i + (ratio - from) / (edges[i + 1] - from);
      }
    }
    return 5;
  }

  /**
   * Rang je Übung aus den Trainings der letzten 120 Tage (sonst Allzeit-Bestwert).
   * names = Übungen aus den Trainingsplänen (ohne Angabe: alle trainierten Übungen).
   * Ergebnis: [{ name, standard, best, ratio, rank, needed }], bester Rang zuerst
   */
  function strengthRanks(sessions, bodyweight, refDate, names, map) {
    const bw = Number(bodyweight) || 0;
    if (!bw) return [];
    const from = refDate ? addDays(refDate, -120) : "0000-01-01";
    const list = names || knownExercises(sessions, []).map((e) => e.name);
    const seen = new Set();
    const out = [];
    list.forEach((name) => {
      const key = normName(name);
      const std = standardFor(name, map);
      if (!key || seen.has(key) || !std) return;
      seen.add(key);
      let best = null;
      let bestScore = -1;
      let recent = false;
      (sessions || []).forEach((s) => (s.exercises || []).forEach((ex) => {
        if (normName(ex.name) !== key) return;
        (ex.sets || []).forEach((set) => {
          const reps = Number(set.reps) || 0;
          const w = Number(set.weight) || 0;
          if (reps <= 0 || (!w && !std.bodyweight && !std.repsOnly)) return;
          const value = std.repsOnly ? reps : (std.bodyweight ? (bw + w) : w) * (1 + Math.min(reps, 15) / 30);
          const ratio = std.repsOnly ? value : value / bw;
          const isRecent = s.date >= from;
          const score = scoreFromRatio(ratio, std.t) + (isRecent ? 10 : 0) + ratio / 1000; // aktuelle Werte bevorzugen
          if (score > bestScore) { bestScore = score; best = { date: s.date, weight: w, reps, ratio, name: ex.name }; recent = isRecent; }
        });
      }));
      if (!best) return;
      const rank = rankFromScore(scoreFromRatio(best.ratio, std.t));
      let needed = null;
      if (rank.next) {
        const target = std.t[rank.index];
        needed = std.repsOnly ? { reps: Math.ceil(target) } : { e1rm: Math.round((std.bodyweight ? target * bw - bw : target * bw) * 2) / 2 };
      }
      out.push({ name: name.trim(), standard: std, best, ratio: Math.round(best.ratio * 100) / 100, rank, recent, needed });
    });
    return out.sort((a, b) => b.rank.score - a.rank.score);
  }

  /** Rang je Muskelgruppe = bester Rang der Übungen, die sie trainieren. */
  function muscleRanks(exerciseRanks) {
    return MUSCLES.map((m) => {
      const hits = exerciseRanks.filter((r) => r.standard.muscles.includes(m.id));
      if (!hits.length) return { ...m, rank: null };
      const best = hits.reduce((a, b) => (b.rank.score > a.rank.score ? b : a));
      return { ...m, rank: best.rank, from: best.name };
    });
  }

  function overallRank(exerciseRanks) {
    if (!exerciseRanks.length) return null;
    return rankFromScore(exerciseRanks.reduce((a, r) => a + r.rank.score, 0) / exerciseRanks.length);
  }

  const RANK_MIN_KM = 2;
  const runKm = (r) => Number(String((r && r.distance) ?? "").replace(",", ".")) || 0;
  const runSeconds = (r) => {
    const v = r && r.duration;
    if (typeof v === "string" && v.includes(":")) return parseDuration(v);
    return Number(v) || 0;
  };
  /** Läufe, die für den Rang lang genug sind, aber keine Zeit haben. */
  function runsMissingTime(runs) {
    return onlyRuns(runs).filter((r) => runKm(r) >= RANK_MIN_KM && !runSeconds(r));
  }

  /** Ausdauer-Rang: geschätzte 5-km-Zeit (Riegel) aus dem besten Lauf ≥ 3 km. */
  const RUN_5K_STANDARDS = [35 * 60, 29 * 60, 25 * 60, 22 * 60, 19 * 60]; // Beginn Silber … Champion
  function enduranceRank(runs) {
    let best = null;
    onlyRuns(runs).forEach((r) => {
      const d = runKm(r);
      const t = runSeconds(r);
      if (d < RANK_MIN_KM || !t) return;
      const est = t * Math.pow(5 / d, 1.06);
      if (!best || est < best.time) best = { time: est, run: r };
    });
    if (!best) return null;
    const t = best.time;
    const edges = [45 * 60, ...RUN_5K_STANDARDS];
    let score = 5;
    for (let i = 0; i < 5; i++) {
      if (t > edges[i + 1]) { score = i + Math.max(0, (edges[i] - t) / (edges[i] - edges[i + 1])); break; }
    }
    const rank = rankFromScore(score);
    return { rank, est5k: Math.round(t), run: best.run, nextTime: rank.next ? RUN_5K_STANDARDS[rank.index] : null };
  }

  /* ---------------- Laufen ---------------- */

  /** "h:mm:ss" / "mm:ss" → Sekunden */
  function parseDuration(text) {
    const parts = String(text || "").trim().split(":").map((x) => Number(x));
    if (!parts.length || parts.some((x) => Number.isNaN(x))) return 0;
    return parts.reduce((acc, v) => acc * 60 + v, 0);
  }

  function formatDuration(seconds, withHours = true) {
    const s = Math.round(Number(seconds) || 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return withHours || h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
  }

  /** Pace (min/km) als "5:12" */
  function pace(distanceKm, durationSec) {
    const d = Number(distanceKm) || 0;
    if (d <= 0 || !durationSec) return "";
    const perKm = durationSec / d;
    return `${Math.floor(perKm / 60)}:${pad(Math.round(perKm % 60) % 60)}`;
  }

  /* ---------------- Herzfrequenz-Zonen (Anteil vom Maximalpuls) ---------------- */

  const HR_ZONES = [
    { id: 1, name: "sehr locker", from: 0.5, to: 0.6 },
    { id: 2, name: "locker, Grundlagenausdauer", from: 0.6, to: 0.7 },
    { id: 3, name: "zügig", from: 0.7, to: 0.8 },
    { id: 4, name: "hart", from: 0.8, to: 0.9 },
    { id: 5, name: "maximal", from: 0.9, to: 1 }
  ];

  /** Zone aus Durchschnitts- und Maximalpuls, 0 = nicht bestimmbar. */
  function zoneFromHeartrate(avg, max) {
    const p = Number(avg) / Number(max);
    if (!Number.isFinite(p) || p < 0.4) return 0;
    const z = HR_ZONES.find((x) => p < x.to);
    return z ? z.id : 5;
  }

  /** Nur Läufe, ohne Fahrrad. */
  const onlyRuns = (runs) => (runs || []).filter((r) => r.sport !== "bike");

  /* ---------------- Ziele ---------------- */

  /**
   * Aktueller Wert eines Ziels. Ziele können mit anderen Bereichen verknüpft sein:
   *   link.type "manual"   – currentValue wird selbst gepflegt
   *   link.type "exercise" – höchstes Zusatzgewicht einer Übung bei ≥ link.reps Wiederholungen (Training)
   *   link.type "projects" – Anzahl abgeschlossener Projekte
   *   link.type "runs"     – gelaufene Kilometer seit link.since (bzw. Erstellung)
   */
  /** Übungsnamen tolerant vergleichen: „Dips“ = „dips “ = „Dip“ = „Dips (Brust)“ */
  const exKey = (s) => normName(s).replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss").replace(/\(.*?\)/g, "").replace(/[^a-zäöüß0-9]/g, "").replace(/(e?n|s|e)$/, "");
  function sameExercise(a, b) {
    const x = exKey(a), y = exKey(b);
    return Boolean(x && y) && (x === y || x.startsWith(y) || y.startsWith(x));
  }

  /** Aktuelles Körpergewicht: letzter Eintrag unter Körper, sonst Profil, sonst 75 kg. */
  function latestBodyweight(data) {
    const list = (data.bodyweight || []).filter((b) => Number(b.weight) > 0).sort((a, b) => a.date.localeCompare(b.date));
    if (list.length) return Number(list[list.length - 1].weight);
    const profile = (data.settings || []).find((x) => x.id === "profile") || {};
    return Number(profile.bodyweight) || 75;
  }

  /**
   * Übungs-Ziel. Auch Sätze mit weniger (oder mehr) Wiederholungen zählen:
   * über das geschätzte Maximum (Epley) wird umgerechnet, welches Gewicht
   * bei der Ziel-Wiederholungszahl möglich wäre. Bei Dips/Klimmzügen
   * wird das Körpergewicht mitgerechnet.
   */
  function exerciseGoalInfo(goal, data) {
    const link = goal.link || {};
    const minReps = Number(link.reps) || 1;
    const std = standardFor(link.exercise);
    const bw = std && std.bodyweight ? latestBodyweight(data) : 0;
    let current = 0, best = null, found = 0;
    (data.sessions || []).forEach((s) => (s.exercises || []).forEach((ex) => {
      if (!sameExercise(ex.name, link.exercise)) return;
      (ex.sets || []).forEach((set) => {
        const reps = Number(set.reps) || 0;
        const w = Number(String(set.weight ?? "").replace(",", ".")) || 0;
        if (!reps) return;
        found++;
        const equiv = reps === minReps ? w
          : ((bw + w) * (1 + Math.min(reps, 15) / 30)) / (1 + minReps / 30) - bw;
        const value = Math.max(0, Math.round(equiv * 10) / 10);
        if (value > current) { current = value; best = { weight: w, reps, date: s.date, equiv: value }; }
        else if (!best) best = { weight: w, reps, date: s.date, equiv: value };
      });
    }));
    return { current, best, found, minReps, bodyweight: bw };
  }

  /**
   * Gewichtsziel: aktuelles Gewicht aus dem Verlauf, Fortschritt vom Startgewicht zum Zielgewicht.
   * Zielwert unter 35 = „so viele Kilo zu- bzw. abnehmen“. Klappt in beide Richtungen.
   * link.start = festes Startgewicht, link.startFrom = der erste Gewichtseintrag ab diesem Tag ist das Startgewicht.
   * link.setAt = wann das Ziel gesetzt wurde: Danach eingetragene oder geänderte Tage (bis 60 Tage zurück) zählen mit.
   */
  function weightGoalInfo(goal, data) {
    const link = goal.link || {};
    const list = (data.bodyweight || []).filter((b) => Number(b.weight) > 0).sort((a, b) => a.date.localeCompare(b.date));
    const fixed = Number(link.start) || 0;
    const from = !fixed && link.startFrom ? list.filter((b) => b.date >= link.startFrom
      || (link.setAt && String(b.updatedAt || b.createdAt || "") >= link.setAt && b.date >= addDays(link.startFrom, -60))) : list;
    const pending = !fixed && Boolean(link.startFrom) && !from.length; // wartet auf den ersten Eintrag
    const start = pending ? 0 : fixed || (from.length ? Number(from[0].weight) : 0);
    const current = list.length ? Number(list[list.length - 1].weight) : start;
    const value = Number(goal.targetValue) || 0;
    const down = /abnehm|abspeck|verlier|runter/i.test(goal.title || "");
    const relative = value > 0 && value < 35;
    const target = relative && start ? start + (down ? -value : value) : value;
    const round = (n) => Math.round(n * 10) / 10;
    let progress = 0;
    if (start && target) progress = target === start ? (current === target ? 100 : 0) : ((current - start) / (target - start)) * 100;
    return { pending, relative, value, down, startDate: !fixed && from.length ? from[0].date : "", start: round(start), current: round(current), target: round(target), progress: Math.round(Math.max(0, Math.min(100, progress))), date: list.length ? list[list.length - 1].date : "" };
  }

  function goalCurrent(goal, data) {
    const link = goal.link || { type: "manual" };
    if (link.type === "weight") return weightGoalInfo(goal, data).current;
    if (link.type === "exercise") return exerciseGoalInfo(goal, data).current;
    if (link.type === "projects") {
      return (data.projects || []).filter((p) => p.status === "Abgeschlossen").length;
    }
    if (link.type === "runs") {
      const since = link.since || String(goal.createdAt || "").slice(0, 10) || "0000-01-01";
      return Math.round(onlyRuns(data.runs).filter((r) => r.date >= since).reduce((a, r) => a + (Number(r.distance) || 0), 0) * 10) / 10;
    }
    return Number(goal.currentValue) || 0;
  }

  /** progress = (currentValue / targetValue) * 100 */
  function goalProgress(goal, data) {
    if (goal.link && goal.link.type === "weight") {
      const w = weightGoalInfo(goal, data);
      return { current: w.current, target: w.target, progress: w.progress };
    }
    const current = goalCurrent(goal, data);
    const target = Number(goal.targetValue) || 0;
    const progress = target > 0 ? Math.max(0, Math.min(100, (current / target) * 100)) : 0;
    return { current, target, progress: Math.round(progress) };
  }

  root.LifeModel = {
    pad, parseISO, toISO, addDays, nowInGermany, weekStart, inRange, isoWeekday,
    occursOn, eventsOn, eventsBetween, repeatLabel, WEEKDAY_SHORT, daysBetween,
    ABSENCES, absenceKind, absencesOn, planEventsOn, pushMuted,
    RANKS, STRENGTH_STANDARDS, standardFor, rankFromScore, strengthRanks, muscleRanks, overallRank, enduranceRank,
    MUSCLES, setPerformance, bestByExercise, weeklyStrengthProgress, yearStrengthProgress, exerciseHistory, knownExercises,
    levelFromXp, muscleProgress, enduranceProgress,
    parseDuration, formatDuration, pace, HR_ZONES, zoneFromHeartrate,
    isRepeating, firstTodoDate, completeRepeating, undoRepeating, todoOn, weightGoalInfo,
    goalCurrent, goalProgress, exerciseGoalInfo, runsMissingTime, RANK_MIN_KM
  };
})(typeof window !== "undefined" ? window : globalThis);
