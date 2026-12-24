#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { launchPersistent } from "./lib/browser.js";
import { formatMessages } from "./lib/format.js";
import { scrapeAll } from "./lib/scrape.js";
import {
  clearPending,
  loadState,
  markInitialized,
  pruneState,
  registerProjects,
  savePending,
  saveState,
  selectWindow,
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

function log(...args) {
  console.error("[scan-workana]", ...args);
}

function serializeProject(project) {
  return {
    slug: project.slug,
    url: project.url,
    title: project.title,
    area: project.area,
    budget: project.budget,
    proposals: project.proposals,
    client: project.client,
    country: project.country,
    publishedText: project.publishedText,
    publishedAt: project.publishedAt,
  };
}

async function main() {
  if (process.env.WORKANA_SKIP_ENV_FILE !== "1") {
    const envPath = path.join(projectRoot, ".env");
    if (fs.existsSync(envPath)) {
      try {
        process.loadEnvFile(envPath);
      } catch {
        log(".env no se pudo cargar; sigo con el entorno actual");
      }
    }
  }

  const windowName = arg("window");
  const dryRun = Boolean(arg("dry-run"));
  const dataDir =
    arg("data-dir") ||
    process.env.WORKANA_DATA_DIR ||
    path.join(projectRoot, "data");

  if (!["hour", "morning", "init", "custom"].includes(windowName)) {
    throw new Error("Usa --window=hour|morning|init|custom");
  }

  let since = null;
  if (windowName === "custom") {
    const sinceArg = arg("since");
    if (!sinceArg) {
      throw new Error("La ventana custom requiere --since=<fecha ISO>");
    }
    since = new Date(sinceArg);
    if (Number.isNaN(since.getTime())) {
      throw new Error(`--since inválido: ${sinceArg}`);
    }
    if (since.getTime() > Date.now()) {
      throw new Error("--since no puede estar en el futuro");
    }
  }

  const now = new Date();
  const state = loadState(dataDir);

  log(`escaneando (${windowName})${dryRun ? " en modo dry-run" : ""}...`);
  const context = await launchPersistent();
  let projects = [];
  try {
    const page = context.pages()[0] || (await context.newPage());
    projects = await scrapeAll({
      page,
      now,
      isKnown: (slug) => Boolean(state.projects[slug]),
    });
  } finally {
    await context.close();
  }
  log(`tarjetas únicas encontradas: ${projects.length}`);

  if (windowName === "init") {
    markInitialized(state, projects, now);
    if (!dryRun) {
      pruneState(state, now);
      saveState(state, dataDir);
      clearPending(dataDir);
    }
    const result = {
      runId: `init-${now.toISOString()}`,
      window: "init",
      generatedAt: now.toISOString(),
      scraped: projects.length,
      count: 0,
      projects: [],
      messages: [],
      initialized: true,
    };
    process.stdout.write(JSON.stringify(result));
    return;
  }

  const runStart = now;
  registerProjects(state, projects, runStart);
  const candidates = selectWindow({
    state,
    window: windowName,
    now,
    runStart,
    since,
  });
  pruneState(state, now);

  const messages = formatMessages({
    projects: candidates,
    window: windowName,
    now,
    since,
  });
  const runId = `${now.toISOString().replace(/[:.]/g, "-")}-${windowName}`;

  if (!dryRun) {
    if (candidates.length > 0) {
      savePending(
        {
          runId,
          window: windowName,
          slugs: candidates.map((p) => p.slug),
          createdAt: now.toISOString(),
        },
        dataDir,
      );
    } else {
      clearPending(dataDir);
    }
    saveState(state, dataDir);
  }

  const result = {
    runId,
    window: windowName,
    generatedAt: now.toISOString(),
    scraped: projects.length,
    count: candidates.length,
    projects: candidates.map(serializeProject),
    messages,
    dryRun,
    ...(since ? { since: since.toISOString() } : {}),
  };
  process.stdout.write(JSON.stringify(result));
}

main().catch((error) => {
  console.error(`[scan-workana] ERROR: ${error?.message || error}`);
  process.exit(1);
});
