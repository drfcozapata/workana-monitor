import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { launchPersistent } from "../../scripts/lib/browser.js";
import { scrapeAll } from "../../scripts/lib/scrape.js";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

function card({ slug, title, date, bids, budget, client, country }) {
  return `
  <div class="project-item js-project">
    <div class="project-header">
      <h2 class="h3 project-title"><span><a href="/job/${slug}"><span title="${title}">${title}</span></a></span></h2>
    </div>
    <div class="project-body">
      <div class="project-main-details hidden-xs small">
        <span class="date">${date}</span>
        <span class="bids">${bids}</span>
      </div>
      <div class="html-desc project-details"><p>Descripción de ${title}</p></div>
    </div>
    <div class="project-author">
      <span class="author-info user-name">${client}</span>
      <span class="country"><span class="country-name">${country}</span></span>
      <span>Envía una propuesta</span>
      <span>${budget}</span>
    </div>
  </div>`;
}

const FIXTURES = {
  "it-programming": [
    card({
      slug: "proyecto-alfa",
      title: "Proyecto Alfa",
      date: "Publicado: Hace 10 minutos",
      bids: "Propuestas: 4",
      budget: "USD 250 - 500",
      client: "Ana Pérez",
      country: "Costa Rica",
    }),
    card({
      slug: "proyecto-beta",
      title: "Proyecto Beta",
      date: "Publicado: Hace 20 minutos",
      bids: "Sin propuestas",
      budget: "USD 50 - 100",
      client: "Luis Gómez",
      country: "México",
    }),
    card({
      slug: "proyecto-viejo",
      title: "Proyecto Viejo",
      date: "Publicado: Hace 2 semanas",
      bids: "Propuestas: 10",
      budget: "USD 300 - 500",
      client: "Pedro Antiguo",
      country: "Perú",
    }),
  ],
  "design-multimedia": [
    card({
      slug: "proyecto-gamma",
      title: "Proyecto Gamma",
      date: "Publicado: Hace 5 minutos",
      bids: "Propuestas: 7",
      budget: "USD 500 - 1.000",
      client: "María Sol",
      country: "Argentina",
    }),
  ],
  "writing-translation": [
    card({
      slug: "proyecto-delta",
      title: "Proyecto Delta",
      date: "Publicado: Hace 30 minutos",
      bids: "Propuestas: 1",
      budget: "USD 100 - 250",
      client: "Carlos Ruiz",
      country: "España",
    }),
  ],
};

let server;
let baseUrl;
let dataDir;
let profileDir;
let previousEnv;
let failFirstItPage = false;
let delayFirstItPage = false;
let challengeMode = false;

function startServer() {
  return new Promise((resolve) => {
    server = http.createServer((req, res) => {
      const url = new URL(req.url, "http://127.0.0.1");
      if (url.pathname !== "/jobs") {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      if (challengeMode) {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>www.workana.com</title></head>
          <body><h1>www.workana.com</h1>
          <p>Verificación de seguridad en curso</p>
          <p>Este sitio web utiliza un servicio de seguridad para protegerse contra bots maliciosos.</p>
          <p>Ray ID: fixture123</p></body></html>`);
        return;
      }
      const category = url.searchParams.get("category");
      const page = Number(url.searchParams.get("page") || "1");
      if (failFirstItPage && category === "it-programming" && page === 1) {
        failFirstItPage = false;
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(
          '<!doctype html><html><body><div class="no-results">Sin proyectos</div></body></html>',
        );
        return;
      }
      const cards = page === 1 ? FIXTURES[category] || [] : [];
      if (delayFirstItPage && category === "it-programming" && page === 1) {
        const delayedCards = JSON.stringify(FIXTURES["it-programming"].join("\n"));
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        res.end(
          `<!doctype html><html><body><div id="root"></div><script>setTimeout(() => { document.getElementById("root").innerHTML = ${delayedCards}; }, 2500);</script></body></html>`,
        );
        return;
      }
      const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Workana Fixture</title></head>
        <body>
          <section class="search">${cards.join("\n") || '<div class="no-results">Sin proyectos</div>'}</section>
        </body></html>`;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      baseUrl = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
}

beforeAll(async () => {
  await startServer();
  previousEnv = {
    WORKANA_BASE_URL: process.env.WORKANA_BASE_URL,
    WORKANA_PROFILE_DIR: process.env.WORKANA_PROFILE_DIR,
    WORKANA_HEADLESS: process.env.WORKANA_HEADLESS,
    WORKANA_DATA_DIR: process.env.WORKANA_DATA_DIR,
    WORKANA_MAX_PAGES: process.env.WORKANA_MAX_PAGES,
    WORKANA_SKIP_ENV_FILE: process.env.WORKANA_SKIP_ENV_FILE,
  };
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  for (const [key, value] of Object.entries(previousEnv || {})) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

beforeEach(() => {
  failFirstItPage = false;
  delayFirstItPage = false;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "workana-it-data-"));
  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "workana-it-profile-"));
  challengeMode = false;
  process.env.WORKANA_BASE_URL = baseUrl;
  process.env.WORKANA_PROFILE_DIR = profileDir;
  process.env.WORKANA_HEADLESS = "true";
  process.env.WORKANA_DATA_DIR = dataDir;
  process.env.WORKANA_MAX_PAGES = "2";
  process.env.WORKANA_SKIP_ENV_FILE = "1";
});

afterEach(() => {
  challengeMode = false;
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(profileDir, { recursive: true, force: true });
});

const execFileAsync = promisify(execFile);

async function runCli(script, args = []) {
  const { stdout } = await execFileAsync(
    process.execPath,
    [script, ...args],
    {
      cwd: projectRoot,
      env: {
        ...process.env,
        WORKANA_BASE_URL: baseUrl,
        WORKANA_PROFILE_DIR: profileDir,
        WORKANA_HEADLESS: "true",
        WORKANA_DATA_DIR: dataDir,
        WORKANA_MAX_PAGES: "2",
        WORKANA_SKIP_ENV_FILE: "1",
      },
      encoding: "utf8",
      timeout: 60000,
    },
  );
  return JSON.parse(stdout);
}

describe("integración Playwright + fixture local", () => {
  it(
    "scrapea las 3 categorías con los campos requeridos",
    async () => {
      const context = await launchPersistent({ headless: true });
      try {
        const page = context.pages()[0] || (await context.newPage());
        const projects = await scrapeAll({
          page,
          now: new Date(),
          isKnown: () => false,
        });
        expect(projects).toHaveLength(4);
        const bySlug = Object.fromEntries(projects.map((p) => [p.slug, p]));
        expect(bySlug["proyecto-alfa"]).toMatchObject({
          title: "Proyecto Alfa",
          area: "Programación y Tecnología",
          budget: "USD 250 - 500",
          proposals: 4,
          client: "Ana Pérez",
          country: "Costa Rica",
        });
        expect(bySlug["proyecto-beta"]).toMatchObject({
          proposals: 0,
          budget: "USD 50 - 100",
          client: "Luis Gómez",
        });
        expect(bySlug["proyecto-gamma"]).toMatchObject({
          area: "Diseño y Multimedia",
          budget: "USD 500 - 1.000",
          proposals: 7,
          client: "María Sol",
        });
        expect(bySlug["proyecto-delta"]).toMatchObject({
          area: "Redacción y Traducción",
          budget: "USD 100 - 250",
          proposals: 1,
          client: "Carlos Ruiz",
        });
      } finally {
        await context.close();
      }
    },
    45000,
  );

  it(
    "reintenta la carga de una categoría que llega vacía antes de fallar",
    async () => {
      failFirstItPage = true;
      const context = await launchPersistent({ headless: true });
      try {
        const page = context.pages()[0] || (await context.newPage());
        const projects = await scrapeAll({
          page,
          now: new Date(),
          isKnown: () => false,
        });
        expect(projects).toHaveLength(4);
        expect(projects.some((p) => p.slug === "proyecto-alfa")).toBe(true);
      } finally {
        await context.close();
      }
    },
    45000,
  );

  it(
    "espera a que las tarjetas se rendericen de forma asíncrona",
    async () => {
      delayFirstItPage = true;
      const context = await launchPersistent({ headless: true });
      try {
        const page = context.pages()[0] || (await context.newPage());
        const projects = await scrapeAll({
          page,
          now: new Date(),
          isKnown: () => false,
        });
        expect(projects).toHaveLength(4);
        expect(projects.some((p) => p.slug === "proyecto-alfa")).toBe(true);
      } finally {
        await context.close();
      }
    },
    45000,
  );

  it(
    "flujo CLI: escanea, genera mensajes, confirma envío y no duplica en la segunda hora",
    async () => {
      const first = await runCli("scripts/scan-workana.js", ["--window=hour"]);
      expect(first.count).toBe(4);
      expect(first.projects).toHaveLength(4);
      expect(first.messages.join("\n")).toContain("Proyecto Alfa");
      expect(first.messages.join("\n")).toContain("USD 250 - 500");
      expect(first.messages.join("\n")).toContain("Ana Pérez");
      expect(first.messages.join("\n")).toContain("Proyecto Gamma");
      expect(first.messages.join("\n")).toContain("Redacción y Traducción");

      const pendingPath = path.join(dataDir, "pending.json");
      expect(fs.existsSync(pendingPath)).toBe(true);
      const pending = JSON.parse(fs.readFileSync(pendingPath, "utf8"));
      expect(pending.slugs.sort()).toEqual([
        "proyecto-alfa",
        "proyecto-beta",
        "proyecto-delta",
        "proyecto-gamma",
      ]);

      const stateAfterScan = JSON.parse(
        fs.readFileSync(path.join(dataDir, "state.json"), "utf8"),
      );
      expect(
        Object.values(stateAfterScan.projects).every(
          (p) => p.status === "pending",
        ),
      ).toBe(true);

      const commit = await runCli("scripts/commit-run.js");
      expect(commit).toMatchObject({ ok: true, marked: 4 });
      expect(fs.existsSync(pendingPath)).toBe(false);

      const stateAfterCommit = JSON.parse(
        fs.readFileSync(path.join(dataDir, "state.json"), "utf8"),
      );
      expect(
        Object.values(stateAfterCommit.projects).every(
          (p) => p.status === "sent",
        ),
      ).toBe(true);

      const second = await runCli("scripts/scan-workana.js", ["--window=hour"]);
      expect(second.count).toBe(0);
      expect(second.messages).toEqual([]);
    },
    90000,
  );

  it(
    "flujo init siembra sin enviar y la hora siguiente no envía nada",
    async () => {
      const init = await runCli("scripts/scan-workana.js", ["--window=init"]);
      expect(init).toMatchObject({ initialized: true, scraped: 4, count: 0 });
      expect(fs.existsSync(path.join(dataDir, "pending.json"))).toBe(false);
      const hour = await runCli("scripts/scan-workana.js", ["--window=hour"]);
      expect(hour.count).toBe(0);
      expect(hour.messages).toEqual([]);
    },
    90000,
  );

  it(
    "detecta el desafío de Cloudflare con un error claro",
    async () => {
      challengeMode = true;
      const context = await launchPersistent({ headless: true });
      try {
        const page = context.pages()[0] || (await context.newPage());
        await expect(
          scrapeAll({ page, now: new Date(), isKnown: () => false }),
        ).rejects.toThrow(/Cloudflare/);
      } finally {
        challengeMode = false;
        await context.close();
      }
    },
    45000,
  );

  it(
    "flujo CLI custom incluye proyectos publicados desde --since",
    async () => {
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const custom = await runCli("scripts/scan-workana.js", [
        "--window=custom",
        `--since=${since}`,
      ]);
      expect(custom.window).toBe("custom");
      expect(custom.count).toBe(4);
      expect(custom.messages.join("\n")).toContain("desde el");
    },
    90000,
  );
});
