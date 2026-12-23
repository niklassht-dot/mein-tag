/* ==========================================================
   Erinnerungen (Netlify Scheduled Function, alle 5 Minuten)
     21:15 Uhr  Tagesabschluss – nur, wenn er noch nicht ausgefüllt ist
     30 Min.    vor Terminen und geplanten Trainings mit Uhrzeit
     8:00 Uhr   heutige offene To-dos (eine Sammel-Nachricht)
   Gesendete Erinnerungen werden protokolliert (nichts doppelt).
   ========================================================== */

import "../../public/assets/js/model.js";
import { readCollection, allUsers, runAs, scopedKey } from "../shared/core.mjs";
import { pushStore, sendToSubscriptions, listSubscriptions } from "../shared/push-core.mjs";

const Model = globalThis.LifeModel;
const LOG_KEY = "reminder-log";
const CLOSING_TIME = 21 * 60 + 15;
const EVENT_LEAD_MIN = 30;
const TODO_TIME = 8 * 60;

const minutesOf = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  return m ? +m[1] * 60 + +m[2] : null;
};

export function dueReminders({ entries, events, todos, settings }, now) {
  const today = now.date;
  const minute = now.hour * 60 + now.minute;
  const out = [];
  // Krank oder Push-Pause → heute keine Erinnerungen
  if (Model.pushMuted(events, settings, today)) return out;

  // Tagesabschluss
  const entry = (entries || []).find((e) => e.id === today || e.date === today);
  if (minute >= CLOSING_TIME && !Model.closingDone(entry)) {
    out.push({
      key: `closing:${today}`,
      title: "Zeit für deinen Tagesabschluss",
      body: "Dankbarkeit, was lief gut und schlecht – plus deine fünf Bewertungen.",
      url: `/#/tagebuch/${today}`,
      tag: "closing"
    });
  }

  // Termine & geplante Trainings
  Model.planEventsOn(events, today).forEach((ev) => {
    if (ev.remind === false || ev.done) return;
    if (!["appointment", "training", "run"].includes(ev.type)) return;
    const start = minutesOf(ev.start);
    if (start === null) return;
    if (minute >= start - EVENT_LEAD_MIN && minute < start) {
      const where = ev.location ? ` · ${ev.location}` : "";
      out.push({
        key: `event:${ev.id}:${today}:${ev.start}`,
        title: `${{ training: "Training", run: "Lauf" }[ev.type] || "Termin"} um ${ev.start}: ${ev.title || ""}`.trim(),
        body: `In ${start - minute} Minuten${where}`,
        url: `/#/tag/${today}`,
        tag: `event-${ev.id}`
      });
    }
  });

  // To-dos – einstellbar:
  //  • Sammel-Erinnerung (Standard 08:00, im To-do-Bereich änderbar): heutige + alle ohne Datum
  //  • To-dos mit eigener Uhrzeit: einzeln (mit Datum an dem Tag, ohne Datum täglich)
  //  • To-dos mit „Keine“: nie
  const profile = (settings || []).find((s) => s.id === "profile") || {};
  const digestAt = minutesOf(profile.todoDigestTime) ?? TODO_TIME;
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const digestToday = profile.todoDigestOn !== false && (profile.todoDigestWeekend !== false || (weekday !== 0 && weekday !== 6));
  const pending = (todos || []).filter((t) => !t.completed && (t.date === today || !t.date));

  const inDigest = pending.filter((t) => !t.remind || t.remind === "digest");
  const openToday = inDigest.filter((t) => t.date === today);
  const undated = inDigest.filter((t) => !t.date);
  if (digestToday && minute >= digestAt && inDigest.length) {
    const parts = [];
    if (openToday.length) parts.push(openToday.length === 1 ? "1 heute" : `${openToday.length} heute`);
    if (undated.length) parts.push(`${undated.length} ohne Datum`);
    const lines = [...openToday, ...undated].map((t) => `• ${t.title}`);
    out.push({
      key: `todos:${today}`,
      title: `To-dos: ${parts.join(" · ")}`,
      body: lines.slice(0, 8).join("\n") + (lines.length > 8 ? `\n… und ${lines.length - 8} weitere` : ""),
      url: undated.length && !openToday.length ? "/#/todos" : `/#/tag/${today}`,
      tag: "todos"
    });
  }

  pending.filter((t) => t.remind === "time").forEach((t) => {
    const at = minutesOf(t.remindTime);
    if (at === null || minute < at) return;
    out.push({
      key: `todo:${t.id}:${today}:${t.remindTime}`,
      title: `To-do: ${t.title}`,
      body: t.date ? "Heute fällig. Antippen zum Abhaken." : "Noch offen. Antippen zum Abhaken.",
      url: "/#/todos",
      tag: `todo-${t.id}`
    });
  });
  return out;
}

export async function runReminders(date = new Date()) {
  const subs = await listSubscriptions();
  if (!Object.keys(subs).length) return { skipped: "no_devices" };
  const now = Model.nowInGermany(date);
  const [entries, events, todos, settings] = await Promise.all(["entries", "events", "todos", "settings"].map(async (n) => Object.values((await readCollection(n)).doc.items || {})));
  const reminders = dueReminders({ entries, events, todos, settings }, now);

  const store = pushStore();
  const log = (await store.get(scopedKey(LOG_KEY), { type: "json" })) || {};
  const sent = new Set(log.date === now.date ? log.sent || [] : []);
  let delivered = 0;
  for (const r of reminders) {
    if (sent.has(r.key)) continue;
    const res = await sendToSubscriptions({ title: r.title, body: r.body, url: r.url, tag: r.tag });
    if (res.sent) delivered++;
    sent.add(r.key);
  }
  await store.setJSON(scopedKey(LOG_KEY), { date: now.date, sent: [...sent] });
  return { due: reminders.length, delivered };
}

export default async () => {
  // für jeden Benutzer getrennt (eigene Daten, eigene Geräte)
  for (const user of await allUsers()) {
    try { console.log("[reminders]", user, JSON.stringify(await runAs(user, () => runReminders()))); }
    catch (err) { console.error("[reminders]", user, err); }
  }
};

export const config = { schedule: "*/5 * * * *" };
