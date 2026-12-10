import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual } from "node:crypto";

export const config = { path: ["/api/top", "/api/score"] };

// Режимы игры: у каждого свой рейтинг
const MODES = {
  classic: { prefix: "user-", cap: 10000000 },
  timed: { prefix: "timed-", cap: 100000 },
};

// Проверяем, что данные действительно пришли из Telegram (подпись initData)
function verify(initData) {
  const token = process.env.BOT_TOKEN;
  if (!token || !initData) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get("hash");
  if (!hash) return null;
  p.delete("hash");
  const check = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const calc = createHmac("sha256", secret).update(check).digest("hex");
  const a = Buffer.from(calc);
  const b = Buffer.from(hash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Date.now() / 1000 - Number(p.get("auth_date")) > 86400) return null;
  try {
    return JSON.parse(p.get("user"));
  } catch {
    return null;
  }
}

// Каждый игрок хранится в своей записи, поэтому результаты разных игроков не затирают друг друга
async function loadAll(store, mode) {
  const map = new Map();
  if (mode === "classic") {
    const old = (await store.get("board", { type: "json" })) || []; // старый общий список
    for (const p of old) map.set(String(p.id), p);
  }
  const { blobs } = await store.list({ prefix: MODES[mode].prefix });
  const items = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
  for (const p of items) {
    if (!p) continue;
    const prev = map.get(String(p.id));
    if (!prev || p.score >= prev.score) map.set(String(p.id), p);
  }
  return [...map.values()].sort((x, y) => y.score - x.score);
}

export default async (req) => {
  const store = getStore({ name: "tetris", consistency: "strong" });
  const url = new URL(req.url);

  if (req.method === "GET" && url.pathname === "/api/top") {
    const mode = url.searchParams.get("mode") === "timed" ? "timed" : "classic";
    const u = url.searchParams.get("u");
    const all = await loadAll(store, mode);
    const top = all.slice(0, 10).map((p) => ({
      name: p.name,
      score: p.score,
      you: u !== null && String(p.id) === u,
    }));
    return Response.json(top, {
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  if (req.method === "POST" && url.pathname === "/api/score") {
    let body;
    try {
      body = await req.json();
    } catch {
      return new Response("Bad request", { status: 400 });
    }
    const user = verify(body.initData);
    if (!user || !user.id) return new Response("Unauthorized", { status: 401 });
    const mode = body.mode === "timed" ? "timed" : "classic";
    const score = Number(body.score);
    if (!Number.isInteger(score) || score <= 0 || score > MODES[mode].cap) {
      return new Response("Bad score", { status: 400 });
    }
    const name = ((user.first_name || "Игрок") + (user.last_name ? " " + user.last_name[0] + "." : "")).slice(0, 30);
    const key = `${MODES[mode].prefix}${user.id}`;
    const cur = await store.get(key, { type: "json" });
    if (!cur || score > cur.score || cur.name !== name) {
      await store.setJSON(key, { id: user.id, name, score: Math.max(score, cur ? cur.score : 0) });
    }
    return Response.json({ ok: true });
  }

  return new Response("Not found", { status: 404 });
};
