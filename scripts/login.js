import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { launchPersistent, profileDir } from "./lib/browser.js";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

if (process.env.WORKANA_SKIP_ENV_FILE !== "1") {
  const envPath = path.join(projectRoot, ".env");
  if (fs.existsSync(envPath)) {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // .env es opcional para login
    }
  }
}

const LOGIN_TIMEOUT_MS = Number(
  process.env.WORKANA_LOGIN_TIMEOUT_MS || 10 * 60 * 1000,
);

const context = await launchPersistent({ headless: false });
const page = context.pages()[0] || (await context.newPage());
await page.goto("https://www.workana.com/jobs?category=it-programming", {
  waitUntil: "domcontentloaded",
  timeout: 60000,
});

console.log(`Perfil de Chrome: ${profileDir()}`);
console.log(
  "Inicia sesión en Workana en la ventana de Chrome. El script detectará automáticamente cuando la sesión esté lista y cerrará la ventana.",
);

const startedAt = Date.now();
let loggedIn = false;
while (Date.now() - startedAt < LOGIN_TIMEOUT_MS) {
  try {
    const bodyText = await page.locator("body").innerText({ timeout: 5000 });
    if (/Mis proyectos/i.test(bodyText) && /Mis finanzas/i.test(bodyText)) {
      loggedIn = true;
      break;
    }
  } catch {
    // La página puede estar navegando o en desafío de Cloudflare; reintentar.
  }
  await page.waitForTimeout(2000);
}

await context.close();
if (!loggedIn) {
  console.error(
    "No se detectó la sesión de Workana dentro del tiempo límite. Ejecuta `npm run login` de nuevo e inicia sesión.",
  );
  process.exit(1);
}
console.log("Sesión de Workana detectada y guardada en el perfil.");
