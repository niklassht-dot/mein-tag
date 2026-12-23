/* ==========================================================
   Benutzer (Header "x-user" + "x-pin")
     GET  /api/me                       → { user, owner }
     GET  /api/users                    → { users: [{ name, createdAt }] }   (nur Besitzer)
     POST /api/users { op: "add", name, pin }  |  { op: "remove", name }   (nur Besitzer)
   Jeder weitere Benutzer hat eigene, getrennte Daten.
   ========================================================== */

import {
  json, requirePin, readBody, currentUser, isOwner, OWNER,
  listUsers, addUser, removeUser, normalizeUser, validUserName
} from "../shared/core.mjs";

export default async (req) => {
  const denied = await requirePin(req);
  if (denied) return denied;
  const path = new URL(req.url).pathname.replace(/\/+$/, "");

  try {
    if (path.endsWith("/me")) return json(200, { user: currentUser(), owner: isOwner() });

    if (!isOwner()) return json(403, { error: "forbidden" });

    if (req.method === "GET") {
      const users = Object.entries(await listUsers()).map(([name, u]) => ({ name, createdAt: u.createdAt }));
      return json(200, { owner: OWNER, users });
    }

    if (req.method === "POST") {
      const body = (await readBody(req)) || {};
      const name = normalizeUser(body.name);
      if (!validUserName(name) || name === OWNER) {
        return json(400, { error: "invalid_name", message: "Benutzername: 2–24 Zeichen, nur a–z, 0–9, Punkt, Minus, Unterstrich." });
      }
      if (body.op === "add") {
        if (!/^\d{4,8}$/.test(String(body.pin || ""))) return json(400, { error: "invalid_pin", message: "PIN: 4–8 Ziffern." });
        await addUser(name, String(body.pin));
        return json(200, { ok: true, name });
      }
      if (body.op === "remove") {
        await removeUser(name);
        return json(200, { ok: true });
      }
      return json(400, { error: "unknown_op" });
    }
    return json(405, { error: "method_not_allowed" });
  } catch (err) {
    console.error("[users]", err);
    return json(500, { error: "server_error" });
  }
};

export const config = { path: ["/api/me", "/api/users"] };
