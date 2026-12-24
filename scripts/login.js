import readline from "node:readline/promises";
import process from "node:process";
import { launchPersistent, profileDir } from "./lib/browser.js";

const context = await launchPersistent({ headless: false });
const page = context.pages()[0] || (await context.newPage());
await page.goto("https://www.workana.com/jobs?category=it-programming", {
  waitUntil: "domcontentloaded",
  timeout: 60000,
});

console.log(`Perfil de Chrome: ${profileDir()}`);
console.log("Inicia sesión en Workana en la ventana de Chrome que se abrió.");
console.log(
  "Cuando veas la lista de proyectos, vuelve aquí y pulsa Enter para guardar la sesión.",
);

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});
await rl.question("Pulsa Enter cuando hayas iniciado sesión...");
rl.close();
await context.close();
console.log("Sesión guardada en el perfil. Ya puedes cerrar esta ventana.");
