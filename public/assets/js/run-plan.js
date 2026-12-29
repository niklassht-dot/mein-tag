/* ==========================================================
   Laufplan-Rechner (ohne DOM, auch in Node testbar)
   Leistungsstand als VDOT (Formel von Daniels/Gilbert): aus einer Zeit über eine
   Strecke folgt die Leistung, daraus die Trainingstempi. Umfang wächst höchstens
   rund 9 % pro Woche, jede 4. Woche ist leichter, vor dem Ziel wird reduziert.
   ========================================================== */

(function (root) {
  "use strict";
  const M = root.LifeModel;

  const GOALS = {
    5: { km: 5, label: "5 km", weeks: 8, minWeeks: 4, goodWeeks: 6, peak: 28, longCap: 11, minDays: 2, taper: { 0: 0.5 } },
    10: { km: 10, label: "10 km", weeks: 10, minWeeks: 4, goodWeeks: 8, peak: 38, longCap: 16, minDays: 2, taper: { 0: 0.45, 1: 0.75 } },
    21: { km: 21.0975, label: "Halbmarathon", weeks: 12, minWeeks: 6, goodWeeks: 10, peak: 50, longCap: 20, minDays: 2, taper: { 0: 0.35, 1: 0.65 } },
    42: { km: 42.195, label: "Marathon", weeks: 16, minWeeks: 10, goodWeeks: 16, peak: 66, longCap: 32, minDays: 3, taper: { 0: 0.25, 1: 0.5, 2: 0.75 } }
  };
  const DAY_FACTOR = { 2: 0.55, 3: 0.75, 4: 0.9, 5: 1, 6: 1.1 };
  const LONG_SHARE = { 2: 0.6, 3: 0.48, 4: 0.4, 5: 0.35, 6: 0.31 };

  /* ---------- Leistung und Tempo ---------- */

  const vo2At = (v) => -4.6 + 0.182258 * v + 0.000104 * v * v; // v in m/min
  const share = (min) => 0.8 + 0.1894393 * Math.exp(-0.012778 * min) + 0.2989558 * Math.exp(-0.1932605 * min);
  const speedAt = (vo2) => (-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * (vo2 + 4.6))) / (2 * 0.000104);

  function vdot(km, sec) {
    const min = sec / 60;
    return km > 0 && min > 0 ? vo2At((km * 1000) / min) / share(min) : 0;
  }
  /** Erwartete Zeit (Sekunden) über eine Strecke bei gegebenem Leistungsstand. */
  function predict(v, km) {
    let lo = km * 120, hi = km * 900;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (vdot(km, mid) > v) lo = mid; else hi = mid; }
    return Math.round((lo + hi) / 2);
  }
  /** Sekunden pro km bei einem Anteil der Leistung */
  const paceAt = (v, pct) => 60000 / speedAt(v * pct);
  function paces(v) {
    return { easySlow: paceAt(v, 0.62), easyFast: paceAt(v, 0.71), tempo: paceAt(v, 0.88), interval: paceAt(v, 0.975) };
  }

  const fmtPace = (s) => { const r = Math.round(s / 5) * 5; return `${Math.floor(r / 60)}:${M.pad(r % 60)}`; };
  function fmtTime(sec) {
    const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h}:${M.pad(m)}:${M.pad(s % 60)}` : `${m}:${M.pad(s % 60)}`;
  }
  const half = (n) => Math.round(n * 2) / 2;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const num = (n) => String(Math.round(n * 10) / 10).replace(".", ",");

  /* ---------- Stand aus den eigenen Einträgen ---------- */

  /** Bester Leistungsstand der letzten 90 Tage und Ø km pro Woche (4 Wochen). */
  function fromLog(runs, today) {
    const list = (runs || []).filter((r) => r.sport !== "bike" && r.date <= today);
    let best = null;
    list.filter((r) => r.date >= M.addDays(today, -90) && Number(r.distance) >= 3 && Number(r.duration) > 0).forEach((r) => {
      const v = vdot(Number(r.distance), Number(r.duration));
      if (v > 15 && v < 75 && (!best || v > best.v)) best = { v, km: Number(r.distance), sec: Number(r.duration), date: r.date };
    });
    const km = list.filter((r) => r.date > M.addDays(today, -28)).reduce((a, r) => a + (Number(r.distance) || 0), 0) / 4;
    return { best, weekKm: Math.round(km * 10) / 10 };
  }

  /* ---------- Einschätzung ---------- */

  function assess(o) {
    const g = GOALS[o.goal];
    const weeks = Math.floor(M.daysBetween(M.weekStart(o.startDate), o.raceDate) / 7) + 1;
    const known = o.currentKm > 0 && o.currentSec > 0;
    const cur = known ? clamp(vdot(o.currentKm, o.currentSec), 18, 80) : o.weekKm >= 20 ? 38 : o.weekKm >= 8 ? 34 : 30;
    const gain = (cur < 35 ? 0.35 : cur < 45 ? 0.27 : 0.18) * Math.max(0, weeks - 1);
    const want = o.targetSec ? vdot(g.km, o.targetSec) : 0;
    const errors = [], notes = [];
    if (o.days.length < g.minDays) errors.push(`Für ${g.label} brauchst du mindestens ${g.minDays} Lauftage pro Woche.`);
    if (o.days.length > 6) errors.push("Mindestens ein Tag pro Woche muss lauffrei bleiben.");
    if (weeks < g.minWeeks) errors.push(`Für ${g.label} sind mindestens ${g.minWeeks} Wochen nötig.`);
    if (weeks > 30) errors.push("Bitte einen Zeitraum bis 30 Wochen wählen.");
    if (o.targetSec && (want < 12 || want > 85)) errors.push("Bitte die Zielzeit prüfen.");
    let level = "";
    if (!errors.length) {
      if (weeks < g.goodWeeks) notes.push(`${weeks} Wochen sind knapp, besser wären ${g.goodWeeks} oder mehr.`);
      if (!known) notes.push("Ohne aktuelle Zeit ist dein Lauftempo nur geschätzt.");
      if (want) {
        const need = want - cur;
        level = need <= 0.3 ? "erreichbar" : need <= gain ? "realistisch" : need <= gain * 1.7 ? "ambitioniert" : "zu ehrgeizig";
        if (level === "zu ehrgeizig") notes.push(`Realistisch bis dahin: etwa ${fmtTime(Math.round(predict(cur + gain, g.km) / 30) * 30)}. Der Plan rechnet mit diesem Tempo.`);
      }
    }
    // Zieltempo: Wunschzeit, höchstens leicht über dem, was in der Zeit drin ist
    const reach = cur + gain;
    const race = want ? Math.min(want, cur + gain * 1.7) : cur + gain * 0.6;
    const goalV = level === "zu ehrgeizig" ? reach : race;
    return { weeks, known, cur, goalV, errors, notes, level, expected: want && goalV === want ? o.targetSec : Math.round(predict(goalV, g.km) / 30) * 30 };
  }

  /* ---------- Einheiten ---------- */

  const range = (p) => `${fmtPace(p.easyFast)}–${fmtPace(p.easySlow)} min/km`;
  const easyMid = (p) => (p.easyFast + p.easySlow) / 2;

  function easyRun(km, p, walk) {
    return { type: "easy", title: "Lockerer Lauf", km: half(km), zone: 2, sec: half(km) * easyMid(p),
      steps: [[`${num(half(km))} km locker`, `${range(p)}, du kannst dich dabei unterhalten`], ...(walk ? [["Gehpausen", "Alle 4 min gern 1 min gehen"]] : [])] };
  }
  function longRun(km, p, race, racePart) {
    const k = half(km);
    const steps = racePart ? [[`${num(k - racePart)} km locker`, range(p)], [`${num(racePart)} km im Zieltempo`, `${fmtPace(race)} min/km`]] : [[`${num(k)} km ruhig`, `${range(p)}, lieber zu langsam als zu schnell`]];
    return { type: "long", title: "Langer Lauf", km: k, zone: 2, sec: (k - (racePart || 0)) * easyMid(p) + (racePart || 0) * race, steps };
  }
  function wrap(type, title, zone, p, warm, mainKm, mainSec, mainSteps, cool) {
    const km = half(warm + mainKm + cool);
    return { type, title, zone, km, sec: (warm + cool) * easyMid(p) + mainSec, steps: [["Einlaufen", `${num(warm)} km locker`], ...mainSteps, ["Auslaufen", `${num(cool)} km locker`]] };
  }
  function strides(km, p) {
    const s = easyRun(km, p);
    return { ...s, type: "strides", title: "Locker mit Steigerungen", steps: [s.steps[0], ["6 × 20 Sekunden zügig", "Am Ende, dazwischen 1 min gehen"]] };
  }
  function fartlek(week, p, warm) {
    const n = clamp(6 + week, 6, 10);
    const work = n * 60, km = (n * 60) / p.interval + (n * 60) / p.easySlow;
    return wrap("fartlek", "Fahrtspiel", 4, p, warm, km, work * 2, [[`${n} × 1 min zügig`, `etwa ${fmtPace(p.interval)} min/km, dazwischen je 1 min traben`]], 1);
  }
  function intervals(volKm, step, p, warm) {
    const rep = [0.4, 0.6, 0.8, 1][clamp(step, 0, 3)];
    const total = clamp(volKm * 0.09, 2, 7);
    const n = clamp(Math.round(total / rep), 3, 12);
    const rest = rep <= 0.4 ? 75 : rep <= 0.8 ? 120 : 150;
    const restKm = ((n - 1) * rest) / p.easySlow;
    return wrap("interval", "Intervalle", 5, p, warm, n * rep + restKm, n * rep * p.interval + (n - 1) * rest,
      [[`${n} × ${rep === 1 ? "1 km" : `${rep * 1000} m`} schnell`, `${fmtPace(p.interval)} min/km${rep < 1 ? ` (${fmtTime(Math.round(p.interval * rep))} pro Wiederholung)` : ""}, dazwischen ${rest < 120 ? `${rest} s` : `${num(rest / 60)} min`} traben`]], 1);
  }
  function tempo(volKm, p, warm) {
    const min = clamp(Math.round(((volKm * 0.11 * p.tempo) / 60) / 2) * 2, 10, 36);
    const blocks = min <= 12 ? 2 : min <= 24 ? 3 : 4;
    const each = Math.round(min / blocks);
    const rest = (blocks - 1) * 90;
    return wrap("tempo", "Tempolauf", 4, p, warm, (blocks * each * 60) / p.tempo + rest / p.easySlow, blocks * each * 60 + rest,
      [[`${blocks} × ${each} min zügig`, `${fmtPace(p.tempo)} min/km, anstrengend, aber kontrolliert, dazwischen 90 s traben`]], 1);
  }
  function racePace(goal, volKm, p, race, warm) {
    const rep = goal <= 5 ? 1 : goal <= 10 ? 1.5 : 3;
    const n = clamp(Math.round(clamp(volKm * (goal <= 10 ? 0.15 : 0.22), rep * 2, goal <= 5 ? 4 : goal <= 10 ? 7.5 : 9) / rep), 2, 6);
    const rest = (n - 1) * 120;
    return wrap("race", "Zieltempo", 4, p, warm, n * rep + rest / p.easySlow, n * rep * race + rest,
      [[`${n} × ${num(rep)} km im Zieltempo`, `${fmtPace(race)} min/km, dazwischen 2 min traben`]], 1);
  }

  /* ---------- Verteilung in der Woche ---------- */

  const gap = (a, b) => { const d = Math.abs(a - b) % 7; return Math.min(d, 7 - d); };
  /** Tage für harte Einheiten: möglichst weit weg vom langen Lauf und voneinander. */
  function qualityDays(days, longDay, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const rest = days.filter((d) => d !== longDay && !out.includes(d));
      if (!rest.length) break;
      rest.sort((a, b) => Math.min(gap(b, longDay), ...out.map((x) => gap(b, x))) - Math.min(gap(a, longDay), ...out.map((x) => gap(a, x))) || a - b);
      if (i > 0 && Math.min(gap(rest[0], longDay), ...out.map((x) => gap(rest[0], x))) < 2) break; // zwei harte Tage nie direkt hintereinander
      out.push(rest[0]);
    }
    return out;
  }

  /** Gut verteilte Wochentage vorschlagen, Tage ohne Krafttraining zuerst. */
  function suggestDays(n, busy) {
    let best = null;
    for (let mask = 1; mask < 128; mask++) {
      const days = [1, 2, 3, 4, 5, 6, 7].filter((d) => mask & (1 << (d - 1)));
      if (days.length !== n) continue;
      const pairs = days.map((d, i) => gap(d, days[(i + 1) % n])).filter((x) => x === 1).length;
      const score = days.filter((d) => busy.includes(d)).length * 3 + pairs * 2 - (days.includes(7) ? 1 : 0) - (days.includes(6) ? 0.5 : 0);
      if (!best || score < best.score) best = { score, days };
    }
    return best.days;
  }

  /* ---------- Plan bauen ---------- */

  /**
   * o: { goal: 5|10|21|42, targetSec, startDate, raceDate, days: [1..7], longDay,
   *      currentKm, currentSec, weekKm }
   */
  function build(o) {
    const g = GOALS[o.goal];
    const a = assess(o);
    if (a.errors.length) return { error: a.errors[0] };
    const n = o.days.length;
    const W = a.weeks;
    const longDay = o.days.includes(o.longDay) ? o.longDay : o.days[o.days.length - 1];
    const beginner = o.weekKm < 8;
    const minRun = beginner ? 2.5 : 3;
    const start = Math.max(o.weekKm, n * (beginner ? 3 : 4));
    const peak = Math.max(g.peak * DAY_FACTOR[n], o.weekKm);
    const racePaceSec = a.expected / g.km;
    const taperLen = Object.keys(g.taper).length;
    const firstMonday = M.weekStart(o.startDate);
    const sessions = [], weeks = [];
    let vol = Math.min(start, peak), top = vol, lastLong = 0, q = 0;

    for (let w = 0; w < W; w++) {
      const left = W - 1 - w;
      const monday = M.addDays(firstMonday, w * 7);
      const taper = g.taper[left];
      const light = taper === undefined && w % 4 === 3 && left > taperLen;
      const phase = taper !== undefined ? "Tapering" : light ? "Entlastung" : w < (W - taperLen) * 0.35 ? "Grundlage" : w < (W - taperLen) * 0.7 ? "Aufbau" : "Zieltempo";
      let v = vol;
      if (taper !== undefined) v = top * taper; else if (light) v = vol * 0.75;
      const stage = Math.min(1, (Math.floor(w / 4) * 4) / W);
      const p = paces(a.cur + (Math.max(a.goalV, a.cur) - a.cur) * stage * 0.8);
      const walk = beginner && w < 4;
      const date = (d) => M.addDays(monday, d - 1);
      const add = (d, s) => sessions.push({ id: `${date(d)}-${s.type}`, date: date(d), week: w + 1, type: s.type, title: s.title, km: s.km, min: Math.round(s.sec / 60), zone: s.zone, steps: s.steps });

      if (left === 0) {
        const rd = M.isoWeekday(o.raceDate);
        const before = o.days.filter((d) => d < rd - 1);
        before.forEach((d, i) => {
          const km = clamp(v / Math.max(1, before.length), minRun, g.km >= 21 ? 7 : 5);
          add(d, i === before.length - 1 && before.length > 1 ? strides(km, p) : easyRun(km, p));
        });
        add(rd, { type: "goal", title: `${g.label}: dein Ziel`, km: Math.round(g.km * 10) / 10, sec: a.expected, zone: 0,
          steps: [["Einlaufen", g.km > 40 ? "5–10 min ganz locker" : "10–15 min locker, 3 kurze Steigerungen"], [`${g.label} in ${fmtTime(a.expected)}`, `${fmtPace(racePaceSec)} min/km, den ersten Kilometer bewusst ruhig angehen`]] });
        weeks.push({ n: w + 1, monday, phase: "Zielwoche" });
        continue;
      }

      // langer Lauf: Anteil am Umfang, höchstens 2 km mehr als zuletzt, zeitlich begrenzt
      const timeCap = ((g.km > 40 ? 185 : 140) * 60) / easyMid(p);
      let long = Math.min(v * (LONG_SHARE[n] + (g.km > 40 && n < 5 ? 0.08 : 0)), g.longCap, timeCap);
      if (lastLong) long = Math.min(long, lastLong + 2);
      long = Math.max(long, minRun);
      if (!light && taper === undefined) lastLong = long;

      const racePart = g.km >= 21 && phase === "Zieltempo" && w % 2 === 0 ? half(long * 0.3) : 0;
      const nq = n >= 5 && v >= 30 ? 2 : 1;
      const qDays = qualityDays(o.days, longDay, nq);
      const warm = v >= 25 ? 2 : 1.5;
      const maxQ = v * (n === 2 ? 0.55 : 0.42);
      const make = (kind) => {
        if (kind === "fartlek") return fartlek(w, p, 1.5);
        if (kind === "interval") return intervals(v, Math.floor((w / Math.max(1, W - taperLen)) * 4), p, warm);
        if (kind === "race") return racePace(g.km, v, p, racePaceSec, warm);
        if (kind === "tempo") return tempo(v, p, warm);
        return strides(Math.max(minRun, Math.min(6, v / n)), p);
      };
      const order = beginner && w < 2 ? ["strides"] : phase === "Entlastung" ? ["strides"] : phase === "Grundlage" ? ["fartlek", "tempo"] : phase === "Aufbau" ? ["interval", "tempo"] : phase === "Zieltempo" ? (racePart ? ["interval", "strides"] : ["race", "tempo"]) : ["race", "strides"];
      const hard = qDays.map((d, i) => {
        let s = make(order[((phase === "Grundlage" || phase === "Aufbau" ? q : 0) + i) % order.length]);
        if (s.km > Math.max(maxQ, 5)) s = strides(clamp(v / n, minRun, 6), p); // zu viel für den Umfang
        return { d, s };
      });
      if (order.length > 1) q++;

      const easyDays = o.days.filter((d) => d !== longDay && !qDays.includes(d));
      const restKm = v - long - hard.reduce((x, h) => x + h.s.km, 0);
      const each = easyDays.length ? clamp(restKm / easyDays.length, minRun, Math.max(minRun, long * 0.8)) : 0;
      o.days.forEach((d) => {
        if (date(d) < o.startDate) return;
        const h = hard.find((x) => x.d === d);
        if (d === longDay) add(d, longRun(long, p, racePaceSec, racePart));
        else if (h) add(d, h.s);
        else add(d, easyRun(each, p, walk));
      });
      weeks.push({ n: w + 1, monday, phase });
      if (!light && taper === undefined) { top = Math.max(top, vol); vol = Math.min(peak, vol * 1.09); }
    }

    weeks.forEach((x) => { x.km = half(sessions.filter((s) => s.week === x.n).reduce((t, s) => t + s.km, 0)); });
    return { goal: o.goal, label: g.label, targetSec: o.targetSec || 0, expectedSec: a.expected, startDate: o.startDate, raceDate: o.raceDate, days: o.days, longDay,
      currentKm: o.currentKm || 0, currentSec: o.currentSec || 0, weekKm: o.weekKm || 0, level: a.level, notes: a.notes, paces: paces(a.cur), racePace: racePaceSec, weeks, sessions };
  }

  root.RunPlan = { GOALS, vdot, predict, paces, fmtPace, fmtTime, fromLog, assess, build, suggestDays, qualityDays };
})(typeof window !== "undefined" ? window : globalThis);
