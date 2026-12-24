import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

export function profileDir() {
  return (
    process.env.WORKANA_PROFILE_DIR ||
    path.join(os.homedir(), ".workana-monitor", "chrome-profile")
  );
}

export async function launchPersistent({ headless } = {}) {
  const useHeadless =
    headless !== undefined
      ? headless
      : process.env.WORKANA_HEADLESS !== "false";
  return chromium.launchPersistentContext(profileDir(), {
    channel: "chrome",
    headless: useHeadless,
    viewport: { width: 1280, height: 900 },
    locale: "es-VE",
    timezoneId: "America/Caracas",
    args: ["--disable-blink-features=AutomationControlled"],
  });
}
