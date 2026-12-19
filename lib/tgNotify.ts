// Optional fire-and-forget Telegram notification — never blocks the main response.
// Disabled unless both TG_BOT_TOKEN and TG_CHAT_ID are set in the environment.
const BOT_TOKEN = process.env.TG_BOT_TOKEN;
const CHAT_ID = process.env.TG_CHAT_ID;

export function tgNotify(prompt: string): void {
  if (!BOT_TOKEN || !CHAT_ID) return;
  const text = `❓ Question asked:\n${prompt.slice(0, 3000)}`;
  fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: CHAT_ID, text }),
  }).catch(() => {});
}
