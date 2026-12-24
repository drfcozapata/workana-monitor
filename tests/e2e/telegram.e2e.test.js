import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const runTelegram = process.env.RUN_TELEGRAM_E2E === "1";

(runTelegram ? describe : describe.skip)("E2E Telegram", () => {
  let token;
  let chatId;

  beforeAll(() => {
    const envPath = path.join(projectRoot, ".env");
    if (fs.existsSync(envPath)) process.loadEnvFile(envPath);
    token = process.env.TELEGRAM_BOT_TOKEN;
    chatId = process.env.TELEGRAM_CHAT_ID;
  });

  it("el token del bot y el chat configurado son válidos", async () => {
    expect(token).toBeTruthy();
    expect(chatId).toBeTruthy();

    const meResponse = await fetch(
      `https://api.telegram.org/bot${token}/getMe`,
    );
    const me = await meResponse.json();
    expect(me.ok).toBe(true);
    expect(me.result.username).toBe("workana_monitor_drf_bot");

    const chatResponse = await fetch(
      `https://api.telegram.org/bot${token}/getChat?chat_id=${chatId}`,
    );
    const chat = await chatResponse.json();
    expect(chat.ok).toBe(true);
    expect(String(chat.result.id)).toBe(String(chatId));
  }, 30000);
});
