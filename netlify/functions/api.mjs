import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual } from "node:crypto";

export const config = { path: ["/api/top", "/api/score"] };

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

export default async (req) => {
  const store = getStore("tetris");
  const url = new URL(req.url);
  const board = (await store.get("board", { type: "json" })) || [];

  if (req.method === "GET" && url.pathname === "/api/top") {
    const u = url.searchParams.get("u");
    const top = board.slice(0, 10).map((p) => ({
      name: p.name,
      score: p.score,
      you: u !== null && String(p.id) === u,
    }));
    return Response.json(top, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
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
    const score = Number(body.score);
    if (!Number.isInteger(score) || score <= 0 || score > 10000000) {
      return new Response("Bad score", { status: 400 });
    }
    const name = ((user.first_name || "Игрок") + (user.last_name ? " " + user.last_name[0] + "." : "")).slice(0, 30);
    const i = board.findIndex((p) => p.id === user.id);
    if (i >= 0) {
      if (score > board[i].score) board[i].score = score;
      board[i].name = name;
    } else {
      board.push({ id: user.id, name, score });
    }
    board.sort((x, y) => y.score - x.score);
    await store.setJSON("board", board.slice(0, 100));
    return Response.json({ ok: true });
  }

  return new Response("Not found", { status: 404 });
};
