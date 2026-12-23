/* ==========================================================
   Mein Tag – gemeinsame Server-Hilfen
   PIN-Prüfung, JSON-Antworten, Speicher (Netlify Blobs)
   ========================================================== */

import { getStore } from "@netlify/blobs";
import { createHash, timingSafeEqual, randomBytes, scryptSync } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";

/* PIN über Umgebungsvariable LIFE_PIN änderbar. */
const DEFAULT_PIN = "2109";

export const DATA_STORE = "mein-tag-data";
export const SYSTEM_STORE = "mein-tag-system";
export const PHOTO_STORE = "mein-tag-photos";

/** Erlaubte Sammlungen (jede liegt als eigenes Dokument im Speicher). */
export const COLLECTIONS = [
  "entries",    // DailyEntry (id = Datum)
  "sleep",      // SleepEntry (id = Datum)
  "runs",       // Run
  "runPlan",    // Laufplan (geplante Läufe)
  "plans",      // WorkoutPlan
  "sessions",   // WorkoutSession
  "events",     // Kalender: Termine, Arbeitszeiten, Training
  "todos",      // Todo
  "tags",       // Tag
  "goals",      // Goal
  "projects",   // Project
  "ideas",      // Brainstorm: Textideen
  "sketches",   // Brainstorm: Zeichnungen
  "feedback",   // Wochenfeedback (id = Wochenstart)
  "settings",   // Profil, z. B. Körpergewicht für das Rangsystem (id = "profile")
  "bodyweight", // Körpergewicht (id = Datum)
  "photos"      // Fortschrittsfotos – nur Metadaten, Bilder liegen einzeln im Speicher
];

export const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });

const sha = (v) => createHash("sha256").update(String(v)).digest();

export function pinIsValid(provided) {
  const expected = process.env.LIFE_PIN || DEFAULT_PIN;
  return Boolean(provided) && timingSafeEqual(sha(provided), sha(expected));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* =========================================================
   Mehrere Benutzer
   - Besitzer (LIFE_OWNER, Standard „niklas“): PIN = LIFE_PIN, Daten wie bisher
   - weitere Benutzer: eigener PIN, eigene Daten unter „u:<name>:…“
   Der aktuelle Benutzer gilt für die ganze Anfrage (AsyncLocalStorage).
   ========================================================= */

export const OWNER = String(process.env.LIFE_OWNER || "niklas").toLowerCase();
const userContext = new AsyncLocalStorage();
export const currentUser = () => userContext.getStore() || OWNER;
export const isOwner = () => currentUser() === OWNER;
/** Code für einen bestimmten Benutzer ausführen (z. B. in Zeitplänen). */
export const runAs = (user, fn) => userContext.run(user || OWNER, fn);
/** Speicher-Schlüssel des aktuellen Benutzers. */
export const scopedKey = (key) => (isOwner() ? key : `u:${currentUser()}:${key}`);

export const normalizeUser = (v) => String(v || "").trim().toLowerCase();
export const validUserName = (v) => /^[a-z0-9][a-z0-9._-]{1,23}$/.test(v);

const USERS_KEY = "users";
const hashPin = (pin, salt) => scryptSync(String(pin), salt, 32).toString("hex");

export async function listUsers() {
  const data = await getStore({ name: SYSTEM_STORE, consistency: "strong" }).get(USERS_KEY, { type: "json" });
  return data && typeof data === "object" ? data : {};
}

async function mutateUsers(fn) {
  const s = getStore({ name: SYSTEM_STORE, consistency: "strong" });
  for (let i = 0; i < 10; i++) {
    const entry = await s.getWithMetadata(USERS_KEY, { type: "json" });
    const next = fn({ ...((entry && entry.data) || {}) });
    const write = await s.setJSON(USERS_KEY, next, entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true });
    if (write.modified !== false) return next;
    await sleep(30 + Math.random() * 100);
  }
  throw new Error("busy");
}

export async function addUser(name, pin) {
  const salt = randomBytes(16).toString("hex");
  await mutateUsers((all) => {
    all[name] = { salt, hash: hashPin(pin, salt), createdAt: (all[name] && all[name].createdAt) || new Date().toISOString() };
    return all;
  });
}

export async function removeUser(name) {
  await mutateUsers((all) => { delete all[name]; return all; });
}

/** Alle Benutzer (Besitzer zuerst) – für Erinnerungen und Wochenfeedback. */
export async function allUsers() {
  return [OWNER, ...Object.keys(await listUsers()).filter((u) => u !== OWNER)];
}

async function userPinValid(name, pin) {
  if (!name || name === OWNER) return pinIsValid(pin);
  const entry = (await listUsers())[name];
  if (!entry || !pin) return false;
  return timingSafeEqual(Buffer.from(hashPin(pin, entry.salt), "hex"), Buffer.from(entry.hash, "hex"));
}

/**
 * Prüft Benutzer + PIN (Header „x-user“, „x-pin“). Ohne „x-user“ = Besitzer,
 * damit bestehende Geräte weiter funktionieren. Gibt bei Fehler eine Antwort
 * zurück, sonst null; ab dann gilt der Benutzer für die restliche Anfrage.
 */
export async function requirePin(req) {
  const name = normalizeUser(req.headers.get("x-user")) || OWNER;
  // vor dem ersten await setzen, damit der Aufrufer im richtigen Kontext weiterläuft
  userContext.enterWith(validUserName(name) ? name : "__invalid__");
  if (validUserName(name) && await userPinValid(name, req.headers.get("x-pin"))) return null;
  await sleep(600);
  return json(401, { error: "unauthorized" });
}

export async function readBody(req) {
  try { return await req.json(); } catch { return null; }
}

/** Speicher, dessen Schlüssel automatisch zum aktuellen Benutzer gehören. */
function scoped(store) {
  return {
    get: (k, o) => store.get(scopedKey(k), o),
    getWithMetadata: (k, o) => store.getWithMetadata(scopedKey(k), o),
    set: (k, v, o) => store.set(scopedKey(k), v, o),
    setJSON: (k, v, o) => store.setJSON(scopedKey(k), v, o),
    delete: (k) => store.delete(scopedKey(k))
  };
}

export function dataStore() {
  return scoped(getStore({ name: DATA_STORE, consistency: "strong" }));
}

export function photoStore() {
  return scoped(getStore({ name: PHOTO_STORE, consistency: "strong" }));
}

export function systemStore() {
  return scoped(getStore({ name: SYSTEM_STORE, consistency: "strong" }));
}

const colKey = (name) => `col:${name}`;

/** Sammlung lesen: { version, items: { id: item } } */
export async function readCollection(name) {
  const entry = await dataStore().getWithMetadata(colKey(name), { type: "json" });
  if (!entry || !entry.data) return { doc: { version: 0, items: {} }, etag: null };
  return { doc: entry.data, etag: entry.etag };
}

/** Alle Sammlungen als { name: { version, items: [] } } */
export async function readAll(names = COLLECTIONS) {
  const out = {};
  await Promise.all(names.map(async (name) => {
    const { doc } = await readCollection(name);
    out[name] = { version: doc.version || 0, items: Object.values(doc.items || {}) };
  }));
  return out;
}

/** Atomare Änderung einer Sammlung (ETag-bedingt, mit Wiederholung). */
export async function mutateCollection(name, fn) {
  const s = dataStore();
  for (let i = 0; i < 10; i++) {
    const { doc, etag } = await readCollection(name);
    const items = { ...(doc.items || {}) };
    const result = fn(items);
    const next = { version: (doc.version || 0) + 1, updatedAt: new Date().toISOString(), items };
    const write = await s.setJSON(colKey(name), next, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (write.modified !== false) return { version: next.version, result };
    await sleep(30 + Math.random() * 120);
  }
  throw new Error("busy");
}
