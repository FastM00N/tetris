export const config = { path: "/api/bot" };

const send = (chat_id, text, extra = {}) =>
  fetch(`https://api.telegram.org/bot${process.env.BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id, text, ...extra }),
  });

// Постоянные кнопки под полем ввода
const menu = {
  keyboard: [[{ text: "🏆 Топ" }, { text: "❓ Как играть" }]],
  resize_keyboard: true,
  is_persistent: true,
};

export default async (req) => {
  if (req.method !== "POST") return new Response("ok");
  if (req.headers.get("x-telegram-bot-api-secret-token") !== process.env.WEBHOOK_SECRET) {
    return new Response("forbidden", { status: 403 });
  }
  const update = await req.json().catch(() => null);
  const msg = update && update.message;
  if (!msg || !msg.text) return new Response("ok");

  const chat = msg.chat.id;
  const text = msg.text.trim();
  let cmd = text.split(/[\s@]/)[0].toLowerCase();
  if (text.includes("Топ")) cmd = "/top";
  else if (text.includes("Как играть")) cmd = "/help";

  const play = {
    reply_markup: { inline_keyboard: [[{ text: "🎮 Играть", web_app: { url: process.env.URL } }]] },
  };

  if (cmd === "/start") {
    const name = (msg.from && msg.from.first_name) || "игрок";
    await send(chat, `Привет, ${name}! 👋\nЭто классический тетрис прямо в Telegram. Нажмите «Играть», собирайте линии и попадайте в таблицу рекордов.`, play);
    await send(chat, "Кнопки меню — внизу экрана 👇", { reply_markup: menu });
  } else if (cmd === "/play") {
    await send(chat, "Нажмите кнопку, чтобы сыграть 👇", play);
  } else if (cmd === "/top") {
    const get = (m) => fetch(process.env.URL + "/api/top?mode=" + m).then((r) => r.json()).catch(() => []);
    const fmt = (b) => (b.length ? b.slice(0, 5).map((p, i) => `${i + 1}. ${p.name} — ${p.score}`).join("\n") : "пока пусто");
    const [c, t] = await Promise.all([get("classic"), get("timed")]);
    await send(chat, "🏆 Классика:\n" + fmt(c) + "\n\n⏱ На время:\n" + fmt(t), play);
  } else if (cmd === "/help") {
    await send(chat, "Команды:\n/play — открыть игру\n/top — таблица рекордов\n/help — помощь\n\nУправление: свайпы или кнопки, тап по полю — поворот, резкий свайп вниз — сброс.", play);
  } else {
    await send(chat, "Нажмите кнопку, чтобы сыграть 👇", play);
  }
  return new Response("ok");
};
