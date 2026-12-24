#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  clearPending,
  commitPending,
  loadPending,
  loadState,
  saveState,
} from "./lib/state.js";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

function arg(name, fallback = null) {
  const hit = process.argv.find(
    (item) => item === `--${name}` || item.startsWith(`--${name}=`),
  );
  if (!hit) return fallback;
  if (hit.includes("=")) return hit.slice(hit.indexOf("=") + 1);
  return true;
}

if (process.env.WORKANA_SKIP_ENV_FILE !== "1") {
  const envPath = path.join(projectRoot, ".env");
  if (fs.existsSync(envPath)) {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // entorno opcional
    }
  }
}

try {
  const dataDir =
    arg("data-dir") ||
    process.env.WORKANA_DATA_DIR ||
    path.join(projectRoot, "data");
  const pending = loadPending(dataDir);
  if (!pending) {
    console.error("[commit-run] No hay pending.json; nada que confirmar.");
    process.stdout.write(JSON.stringify({ ok: true, marked: 0 }));
    process.exit(0);
  }
  const state = loadState(dataDir);
  const marked = commitPending(state, pending, new Date());
  saveState(state, dataDir);
  clearPending(dataDir);
  console.error(
    `[commit-run] ${marked} proyecto(s) marcados como enviados (${pending.runId}).`,
  );
  process.stdout.write(
    JSON.stringify({ ok: true, runId: pending.runId, marked }),
  );
} catch (error) {
  console.error(`[commit-run] ERROR: ${error?.message || error}`);
  process.exit(1);
}
