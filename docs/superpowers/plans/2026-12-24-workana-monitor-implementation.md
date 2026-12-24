# Workana Monitor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enviar por Telegram, cada hora entre 8:00 y 19:00 (America/Caracas) y en un resumen a las 7:30 a.m., los proyectos nuevos de Workana en Programación y Tecnología, Diseño y Multimedia y Redacción y Traducción, con título, presupuesto, propuestas y cliente.

**Architecture:** n8n local (Node 26) programa dos flujos y un flujo de error; un script Node/Playwright con Chrome real y perfil persistente escanea las tres categorías y persiste estado/deduplicación en `data/`; n8n convierte los mensajes generados en items y los envía con el nodo Telegram; solo tras un envío exitoso se ejecuta `commit-run.js` para marcar los proyectos como notificados.

**Tech Stack:** Node.js 26 (ESM), Playwright (canal Chrome del sistema), n8n 2.50.19, Vitest, Telegram Bot API (nodo Telegram de n8n).

---

## Contexto previo ya completado

- Repo: `/Users/drfcozapata/Sites/Automations/workana-monitor` (rama `master`, commit inicial `e3a242d` con el spec).
- Bot de Telegram ya creado: `@workana_monitor_drf_bot`; `.env` local ya contiene `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID=TELEGRAM_CHAT_ID`. **Nunca commitear `.env`.**
- Timezone del sistema y de los flujos: `America/Caracas`.
- Node: `/Users/drfcozapata/Library/Application Support/Flock/bin/node` (v26.13.0). npm: misma carpeta `bin`.
- Chrome instalado en `/Applications/Google Chrome.app`.
- El archivo `.env` ya existe; no sobrescribirlo.

---

### Task 1: Scaffold del proyecto, dependencias y configuración de pruebas

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `vitest.config.js`

- [ ] **Step 1: Crear `package.json`**

```json
{
  "name": "workana-monitor",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "description": "Avisos por Telegram de proyectos nuevos en Workana usando n8n local y Playwright",
  "scripts": {
    "login": "node scripts/login.js",
    "scan:init": "node scripts/scan-workana.js --window=init",
    "scan:hour": "node scripts/scan-workana.js --window=hour",
    "scan:morning": "node scripts/scan-workana.js --window=morning",
    "scan:dry": "node scripts/scan-workana.js --window=hour --dry-run",
    "commit-run": "node scripts/commit-run.js",
    "n8n": "n8n start",
    "n8n:import": "n8n import:workflow --separate --input=workflows",
    "n8n:export": "n8n export:workflow --separate --output=workflows",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

- [ ] **Step 2: Crear `.gitignore`**

```gitignore
node_modules/
.env
.n8n/
data/
logs/
coverage/
.DS_Store
*.log
```

- [ ] **Step 3: Crear `.env.example`**

```dotenv
TELEGRAM_BOT_TOKEN=123456789:reemplazar-con-token-de-botfather
TELEGRAM_CHAT_ID=reemplazar-con-tu-chat-id
TELEGRAM_BOT_USERNAME=workana_monitor_drf_bot
TZ=America/Caracas
# Opcional: pon false si Cloudflare bloquea el modo headless
WORKANA_HEADLESS=true
# Opcional: rutas
# WORKANA_PROFILE_DIR=/Users/tu-usuario/.workana-monitor/chrome-profile
# WORKANA_DATA_DIR=/Users/tu-usuario/Sites/Automations/workana-monitor/data
```

- [ ] **Step 4: Crear `vitest.config.js`**

```js
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
    testTimeout: 10000,
  },
});
```

- [ ] **Step 5: Instalar dependencias**

Run:
```bash
cd /Users/drfcozapata/Sites/Automations/workana-monitor
npm install --save-exact n8n@2.50.19
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --save-dev playwright vitest
```
Expected: `package-lock.json` creado, `node_modules/` presente, sin errores. Verificar:
```bash
npx n8n --version
node -e "import('playwright').then(async ({chromium}) => { const b = await chromium.launch({channel:'chrome'}); console.log('chrome ok', b.version()); await b.close(); })"
```
Expected: versión `2.50.19` y `chrome ok ...`.

- [ ] **Step 6: Verificar que `.env` no está trackeado**

Run: `git status --short`
Expected: aparecen `package.json`, `package-lock.json`, `.gitignore`, `.env.example`, `vitest.config.js`; **no** aparece `.env`.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json .gitignore .env.example vitest.config.js
git commit -m "chore: scaffold del proyecto y dependencias"
```

---

### Task 2: Áreas, parser de tarjetas y sus pruebas

**Files:**
- Create: `scripts/lib/areas.js`
- Create: `scripts/lib/parser.js`
- Create: `tests/parser.test.js`

- [ ] **Step 1: Escribir `tests/parser.test.js` (primero, debe fallar)**

```js
import { describe, expect, it } from "vitest";
import { AREAS, areaUrl } from "../scripts/lib/areas.js";
import {
  buildProject,
  normalizeClient,
  parseBudget,
  parseProposals,
  parseRelativeDate,
  slugFromUrl,
} from "../scripts/lib/parser.js";

describe("areas", () => {
  it("define las tres áreas con sus slugs y etiquetas", () => {
    expect(AREAS).toEqual([
      { slug: "it-programming", label: "Programación y Tecnología" },
      { slug: "design-multimedia", label: "Diseño y Multimedia" },
      { slug: "writing-translation", label: "Redacción y Traducción" },
    ]);
  });

  it("construye URLs de búsqueda y paginación", () => {
    expect(areaUrl("it-programming")).toBe(
      "https://www.workana.com/jobs?category=it-programming",
    );
    expect(areaUrl("writing-translation", 3)).toBe(
      "https://www.workana.com/jobs?category=writing-translation&page=3",
    );
  });
});

describe("parseBudget", () => {
  it("extrae un rango fijo en dólares al final de la tarjeta", () => {
    const text =
      "Diseño de piezas Envía una propuesta USD 250 - 500";
    expect(parseBudget(text)).toBe("USD 250 - 500");
  });

  it("toma la última coincidencia cuando la descripción menciona un monto", () => {
    const text =
      "El proyecto paga alrededor de $100 por pieza. Envía una propuesta USD 500 - 1.000";
    expect(parseBudget(text)).toBe("USD 500 - 1.000");
  });

  it("reconoce presupuestos por hora", () => {
    expect(parseBudget("Envía una propuesta USD 10 - 15 / hora")).toBe(
      "USD 10 - 15 / hora",
    );
  });

  it("devuelve No especificado cuando no hay monto", () => {
    expect(parseBudget("Proyecto sin presupuesto visible")).toBe(
      "No especificado",
    );
  });
});

describe("parseProposals", () => {
  it("extrae la cantidad de propuestas", () => {
    expect(parseProposals("Publicado: Hace 16 horas Propuestas: 65")).toBe(65);
  });

  it("soporta separador de miles", () => {
    expect(parseProposals("Propuestas: 1.234")).toBe(1234);
  });

  it("devuelve 0 si no hay propuestas o no aparece el texto", () => {
    expect(parseProposals("Sin propuestas")).toBe(0);
    expect(parseProposals("Publicado: Ayer")).toBe(0);
  });
});

describe("parseRelativeDate", () => {
  const now = new Date(2026, 11, 24, 7, 30, 0);

  it("interpreta minutos", () => {
    const d = parseRelativeDate("Hace 8 minutos", now);
    expect(d.getTime()).toBe(now.getTime() - 8 * 60000);
  });

  it("interpreta casi una hora como 50 minutos", () => {
    const d = parseRelativeDate("Publicado: Hace casi una hora", now);
    expect(d.getTime()).toBe(now.getTime() - 50 * 60000);
  });

  it("interpreta horas", () => {
    const d = parseRelativeDate("Publicado: Hace 2 horas", now);
    expect(d.getTime()).toBe(now.getTime() - 2 * 3600000);
  });

  it("interpreta Ayer como las 20:00 del día anterior", () => {
    const d = parseRelativeDate("Ayer", now);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(23);
    expect(d.getHours()).toBe(20);
    expect(d.getMinutes()).toBe(0);
  });

  it("interpreta días y devuelve null si no reconoce el formato", () => {
    expect(parseRelativeDate("Hace 3 días", now).getTime()).toBe(
      now.getTime() - 3 * 86400000,
    );
    expect(parseRelativeDate("Publicado el 20 Diciembre, 2026", now)).toBeNull();
  });
});

describe("normalizeClient y slugFromUrl", () => {
  it("normaliza espacios y devuelve fallback", () => {
    expect(normalizeClient("  Dionisio   E. A. ")).toBe("Dionisio E. A.");
    expect(normalizeClient("")).toBe("Cliente no especificado");
  });

  it("extrae el slug final de la URL", () => {
    expect(
      slugFromUrl(
        "https://www.workana.com/job/diseno-de-pagina-web?ref=abc",
      ),
    ).toBe("diseno-de-pagina-web");
  });
});

describe("buildProject", () => {
  it("mapea los datos crudos de una tarjeta", () => {
    const now = new Date(2026, 11, 24, 9, 0, 0);
    const p = buildProject(
      {
        url: "https://www.workana.com/job/desarrollo-web",
        title: "  Desarrollo   web ",
        cardText:
          "Desarrollo web Publicado: Hace 8 minutos Propuestas: 65 Envía una propuesta USD 250 - 500",
        authorText: "Dionisio E. A. España Método de pago: Verificado",
        dateText: "Publicado: Hace 8 minutos",
        bidsText: "Propuestas: 65",
        budgetText: "USD 250 - 500",
        country: "España",
        featured: false,
      },
      { area: "Programación y Tecnología", now },
    );
    expect(p).toMatchObject({
      slug: "desarrollo-web",
      url: "https://www.workana.com/job/desarrollo-web",
      title: "Desarrollo web",
      area: "Programación y Tecnología",
      budget: "USD 250 - 500",
      proposals: 65,
      client: "Dionisio E. A.",
      country: "España",
      publishedText: "Hace 8 minutos",
      featured: false,
    });
    expect(new Date(p.publishedAt).getTime()).toBe(
      now.getTime() - 8 * 60000,
    );
  });
});
```

Run: `npx vitest run tests/parser.test.js`
Expected: FAIL porque `scripts/lib/areas.js` y `scripts/lib/parser.js` no existen.

- [ ] **Step 2: Crear `scripts/lib/areas.js`**

```js
export const AREAS = [
  { slug: "it-programming", label: "Programación y Tecnología" },
  { slug: "design-multimedia", label: "Diseño y Multimedia" },
  { slug: "writing-translation", label: "Redacción y Traducción" },
];

export const JOBS_BASE_URL = "https://www.workana.com/jobs";

export function areaUrl(slug, page = 1) {
  const url = new URL(JOBS_BASE_URL);
  url.searchParams.set("category", slug);
  if (page > 1) url.searchParams.set("page", String(page));
  return url.href;
}
```

- [ ] **Step 3: Crear `scripts/lib/parser.js`**

```js
const BUDGET_RE =
  /(?:(?:USD|US\$|EUR|€|£|\$)\s*\d[\d.,]*(?:\s*-\s*(?:USD|US\$|EUR|€|£|\$)?\s*\d[\d.,]*)?(?:\s*(?:\/|por)\s*hora)?)/gi;
const PROPOSALS_RE = /Propuestas?:\s*([\d.,]+)/i;

export function parseBudget(text) {
  const source = String(text || "");
  const matches = [...source.matchAll(BUDGET_RE)];
  if (!matches.length) return "No especificado";
  return matches[matches.length - 1][0].replace(/\s+/g, " ").trim();
}

function toInteger(raw) {
  return Number.parseInt(String(raw).replace(/[.,]/g, ""), 10) || 0;
}

export function parseProposals(text) {
  const source = String(text || "");
  if (/sin\s+propuestas/i.test(source)) return 0;
  const match = source.match(PROPOSALS_RE);
  return match ? toInteger(match[1]) : 0;
}

export function normalizeClient(text) {
  const source = String(text || "").replace(/\s+/g, " ").trim();
  if (!source) return "Cliente no especificado";
  const name = source
    .split(/\s+(?:Método de pago|Última respuesta|Ubicación)\b/i)[0]
    .trim();
  return name || "Cliente no especificado";
}

export function normalizeCountry(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

export function parseRelativeDate(text, now = new Date()) {
  const normalized = String(text || "")
    .toLowerCase()
    .replace(/^publicado:\s*/i, "")
    .trim();
  if (!normalized) return null;

  let match = normalized.match(/^hace\s+(\d+)\s+minutos?/);
  if (match) {
    return new Date(now.getTime() - Number(match[1]) * 60000);
  }
  if (/^hace\s+un\s+minuto/.test(normalized)) {
    return new Date(now.getTime() - 60000);
  }
  if (/^hace\s+casi\s+una\s+hora/.test(normalized)) {
    return new Date(now.getTime() - 50 * 60000);
  }
  match = normalized.match(/^hace\s+(\d+)\s+horas?/);
  if (match) {
    return new Date(now.getTime() - Number(match[1]) * 3600000);
  }
  if (/^hace\s+una\s+hora/.test(normalized)) {
    return new Date(now.getTime() - 3600000);
  }
  if (/^ayer\b/.test(normalized)) {
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1,
      20,
      0,
      0,
      0,
    );
  }
  match = normalized.match(/^hace\s+(\d+)\s+d[ií]as?/);
  if (match) {
    return new Date(now.getTime() - Number(match[1]) * 86400000);
  }
  if (/^hace\s+un\s+d[ií]a/.test(normalized)) {
    return new Date(now.getTime() - 86400000);
  }
  return null;
}

export function slugFromUrl(url) {
  try {
    const parsed = new URL(url);
    const slug = parsed.pathname.replace(/\/+$/, "").split("/").pop();
    return slug || url;
  } catch {
    return String(url || "");
  }
}

export function buildProject(raw, { area = "", now = new Date() } = {}) {
  const url = String(raw.url || "");
  const cardText = String(raw.cardText || "");
  const dateText = String(raw.dateText || "").trim();
  const publishedAt = parseRelativeDate(dateText, now);
  return {
    slug: slugFromUrl(url),
    url,
    title: String(raw.title || "").replace(/\s+/g, " ").trim(),
    area,
    budget: parseBudget(raw.budgetText || cardText),
    proposals: parseProposals(raw.bidsText || cardText),
    client: normalizeClient(raw.authorText),
    country: normalizeCountry(raw.country),
    publishedText: dateText.replace(/^Publicado:\s*/i, "").trim(),
    publishedAt: publishedAt ? publishedAt.toISOString() : null,
    featured: Boolean(raw.featured),
  };
}
```

- [ ] **Step 4: Ejecutar pruebas y ajustar si algo falla**

Run: `npx vitest run tests/parser.test.js`
Expected: PASS (todos los tests). Si `USD 10 - 15 / hora` no coincide, ajustar la regex de presupuesto y volver a correr.

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/areas.js scripts/lib/parser.js tests/parser.test.js
git commit -m "feat: parser de tarjetas de Workana con pruebas"
```

---

### Task 3: Estado, deduplicación, ventanas horarias y commit

**Files:**
- Create: `scripts/lib/state.js`
- Create: `tests/state.test.js`

- [ ] **Step 1: Escribir `tests/state.test.js` (primero)**

```js
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  clearPending,
  commitPending,
  emptyState,
  loadPending,
  loadState,
  markInitialized,
  pruneState,
  registerProjects,
  savePending,
  saveState,
  selectWindow,
} from "../scripts/lib/state.js";

let dataDir;
beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "workana-state-"));
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

function makeProject(slug, publishedAt, extra = {}) {
  return {
    slug,
    url: `https://www.workana.com/job/${slug}`,
    title: `Proyecto ${slug}`,
    area: "Programación y Tecnología",
    budget: "USD 100 - 200",
    proposals: 3,
    client: "Cliente",
    country: "España",
    publishedText: "Hace 10 minutos",
    publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null,
    featured: false,
    ...extra,
  };
}

describe("persistencia", () => {
  it("guarda y carga estado y pending", () => {
    const state = emptyState();
    state.projects.uno = { slug: "uno", status: "pending" };
    saveState(state, dataDir);
    expect(loadState(dataDir).projects.uno.slug).toBe("uno");

    savePending({ runId: "run1", window: "hour", slugs: ["uno"] }, dataDir);
    expect(loadPending(dataDir).slugs).toEqual(["uno"]);
    clearPending(dataDir);
    expect(loadPending(dataDir)).toBeNull();
  });
});

describe("registro e init", () => {
  it("registra proyectos nuevos una sola vez y actualiza existentes", () => {
    const now = new Date(2026, 11, 24, 9, 0, 0);
    const state = emptyState();
    const added = registerProjects(
      state,
      [makeProject("uno", now.getTime() - 10 * 60000)],
      now,
    );
    expect(added).toEqual(["uno"]);
    expect(state.projects.uno.status).toBe("pending");
    expect(state.projects.uno.firstSeenAt).toBe(now.toISOString());

    const addedAgain = registerProjects(
      state,
      [makeProject("uno", now.getTime() - 10 * 60000, { proposals: 9 })],
      new Date(now.getTime() + 60000),
    );
    expect(addedAgain).toEqual([]);
    expect(state.projects.uno.proposals).toBe(9);
  });

  it("markInitialized siembra proyectos como ignorados", () => {
    const now = new Date(2026, 11, 24, 9, 0, 0);
    const state = emptyState();
    markInitialized(state, [makeProject("viejo", null)], now);
    expect(state.projects.viejo.status).toBe("ignored");
    expect(state.meta.initializedAt).toBe(now.toISOString());
  });
});

describe("selectWindow hour", () => {
  it("incluye nuevos dentro de la hora y descarta destacados viejos", () => {
    const now = new Date(2026, 11, 24, 9, 0, 0);
    const state = emptyState();
    state.meta.lastHourlyRunAt = new Date(2026, 11, 24, 8, 0, 0).toISOString();
    registerProjects(
      state,
      [
        makeProject("nuevo", now.getTime() - 10 * 60000),
        makeProject("viejo", now.getTime() - 5 * 3600000),
      ],
      now,
    );
    const candidates = selectWindow({ state, window: "hour", now, runStart: now });
    expect(candidates.map((p) => p.slug)).toEqual(["nuevo"]);
    expect(state.projects.viejo.status).toBe("ignored");
    expect(state.meta.lastHourlyRunAt).toBe(now.toISOString());
  });

  it("reintenta pendientes de una ejecución fallida anterior", () => {
    const now = new Date(2026, 11, 24, 10, 0, 0);
    const state = emptyState();
    state.meta.lastHourlyRunAt = new Date(2026, 11, 24, 9, 0, 0).toISOString();
    state.projects.fallido = {
      ...makeProject("fallido", now.getTime() - 90 * 60000),
      status: "pending",
      firstSeenAt: new Date(2026, 11, 24, 9, 0, 0).toISOString(),
    };
    const candidates = selectWindow({ state, window: "hour", now, runStart: now });
    expect(candidates.map((p) => p.slug)).toEqual(["fallido"]);
  });
});

describe("selectWindow morning", () => {
  it("incluye la ventana 19:00-07:00 y deja pendientes los posteriores a las 07:00", () => {
    const now = new Date(2026, 11, 24, 7, 30, 0);
    const state = emptyState();
    registerProjects(
      state,
      [
        makeProject("anoche", new Date(2026, 11, 23, 21, 0, 0).getTime()),
        makeProject("tarde", new Date(2026, 11, 23, 18, 30, 0).getTime()),
        makeProject("manana", new Date(2026, 11, 24, 7, 10, 0).getTime()),
      ],
      now,
    );
    const candidates = selectWindow({ state, window: "morning", now, runStart: now });
    expect(candidates.map((p) => p.slug)).toEqual(["anoche"]);
    expect(state.projects.tarde.status).toBe("ignored");
    expect(state.projects.manana.status).toBe("pending");
    expect(state.meta.lastMorningRunAt).toBe(now.toISOString());
  });

  it("en la siguiente hora incluye el pendiente de las 07:10", () => {
    const morning = new Date(2026, 11, 24, 7, 30, 0);
    const hour = new Date(2026, 11, 24, 8, 0, 0);
    const state = emptyState();
    registerProjects(
      state,
      [makeProject("manana", new Date(2026, 11, 24, 7, 10, 0).getTime())],
      morning,
    );
    selectWindow({ state, window: "morning", now: morning, runStart: morning });
    const candidates = selectWindow({ state, window: "hour", now: hour, runStart: hour });
    expect(candidates.map((p) => p.slug)).toEqual(["manana"]);
  });
});

describe("commit y poda", () => {
  it("commitPending marca enviados solo los slugs del pending", () => {
    const now = new Date(2026, 11, 24, 9, 0, 0);
    const state = emptyState();
    registerProjects(state, [makeProject("uno", now.getTime()), makeProject("dos", now.getTime())], now);
    const count = commitPending(state, { slugs: ["uno"] }, now);
    expect(count).toBe(1);
    expect(state.projects.uno.status).toBe("sent");
    expect(state.projects.uno.notifiedAt).toBe(now.toISOString());
    expect(state.projects.dos.status).toBe("pending");
  });

  it("pruneState elimina antiguos no pendientes", () => {
    const now = new Date(2026, 11, 24, 9, 0, 0);
    const state = emptyState();
    state.projects.viejo = {
      ...makeProject("viejo", null),
      status: "sent",
      firstSeenAt: new Date(2026, 9, 1).toISOString(),
    };
    state.projects.pendiente = {
      ...makeProject("pendiente", null),
      status: "pending",
      firstSeenAt: new Date(2026, 9, 1).toISOString(),
    };
    pruneState(state, now, 60);
    expect(state.projects.viejo).toBeUndefined();
    expect(state.projects.pendiente).toBeDefined();
  });
});
```

Run: `npx vitest run tests/state.test.js`
Expected: FAIL porque `scripts/lib/state.js` no existe.

- [ ] **Step 2: Crear `scripts/lib/state.js`**

```js
import fs from "node:fs";
import path from "node:path";

export const DEFAULT_DATA_DIR = path.resolve(process.cwd(), "data");

export function stateFilePath(dataDir = DEFAULT_DATA_DIR) {
  return path.join(dataDir, "state.json");
}

export function pendingFilePath(dataDir = DEFAULT_DATA_DIR) {
  return path.join(dataDir, "pending.json");
}

export function emptyState() {
  return {
    projects: {},
    meta: {
      initializedAt: null,
      lastHourlyRunAt: null,
      lastMorningRunAt: null,
    },
  };
}

export function loadState(dataDir = DEFAULT_DATA_DIR) {
  const file = stateFilePath(dataDir);
  if (!fs.existsSync(file)) return emptyState();
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  return {
    ...emptyState(),
    ...parsed,
    meta: { ...emptyState().meta, ...(parsed.meta || {}) },
    projects: parsed.projects || {},
  };
}

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

export function saveState(state, dataDir = DEFAULT_DATA_DIR) {
  writeJsonAtomic(stateFilePath(dataDir), state);
}

export function savePending(pending, dataDir = DEFAULT_DATA_DIR) {
  writeJsonAtomic(pendingFilePath(dataDir), pending);
}

export function loadPending(dataDir = DEFAULT_DATA_DIR) {
  const file = pendingFilePath(dataDir);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function clearPending(dataDir = DEFAULT_DATA_DIR) {
  const file = pendingFilePath(dataDir);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

export function registerProjects(state, projects, now = new Date()) {
  const added = [];
  const nowIso = now.toISOString();
  for (const project of projects) {
    if (!project?.slug) continue;
    const existing = state.projects[project.slug];
    if (!existing) {
      state.projects[project.slug] = {
        ...project,
        status: "pending",
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
        notifiedAt: null,
        ignoredAt: null,
      };
      added.push(project.slug);
    } else {
      existing.lastSeenAt = nowIso;
      for (const key of [
        "url",
        "title",
        "area",
        "budget",
        "proposals",
        "client",
        "country",
        "publishedText",
        "publishedAt",
        "featured",
      ]) {
        const value = project[key];
        if (value !== undefined && value !== null && value !== "") {
          existing[key] = value;
        }
      }
    }
  }
  return added;
}

export function markInitialized(state, projects, now = new Date()) {
  const nowIso = now.toISOString();
  for (const project of projects) {
    if (!project?.slug) continue;
    if (!state.projects[project.slug]) {
      state.projects[project.slug] = {
        ...project,
        status: "ignored",
        firstSeenAt: nowIso,
        lastSeenAt: nowIso,
        notifiedAt: null,
        ignoredAt: nowIso,
      };
    } else {
      state.projects[project.slug].lastSeenAt = nowIso;
    }
  }
  state.meta.initializedAt = nowIso;
}

export function selectWindow({ state, window, now = new Date(), runStart = now }) {
  const candidates = [];
  const nowMs = now.getTime();
  const runStartMs = new Date(runStart).getTime();

  for (const project of Object.values(state.projects)) {
    if (project.status !== "pending") continue;
    const seenBeforeThisRun =
      new Date(project.firstSeenAt).getTime() < runStartMs - 1000;

    if (window === "hour") {
      const last = state.meta.lastHourlyRunAt
        ? new Date(state.meta.lastHourlyRunAt)
        : null;
      const windowStart = last || new Date(nowMs - 60 * 60 * 1000);
      const overlapStart = windowStart.getTime() - 5 * 60 * 1000;

      if (seenBeforeThisRun) {
        candidates.push(project);
        continue;
      }
      const publishedMs = project.publishedAt
        ? new Date(project.publishedAt).getTime()
        : null;
      if (publishedMs === null || publishedMs >= overlapStart) {
        candidates.push(project);
      } else {
        project.status = "ignored";
        project.ignoredAt = now.toISOString();
      }
    } else if (window === "morning") {
      const start = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - 1,
        19,
        0,
        0,
        0,
      ).getTime();
      const end = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        7,
        0,
        0,
        0,
      ).getTime();
      const endWithTolerance = end + 5 * 60 * 1000;

      if (seenBeforeThisRun) {
        candidates.push(project);
        continue;
      }
      const publishedMs = project.publishedAt
        ? new Date(project.publishedAt).getTime()
        : null;
      if (publishedMs === null || publishedMs >= start) {
        if (publishedMs === null || publishedMs <= endWithTolerance) {
          candidates.push(project);
        }
      } else {
        project.status = "ignored";
        project.ignoredAt = now.toISOString();
      }
    }
  }

  if (window === "hour") state.meta.lastHourlyRunAt = now.toISOString();
  if (window === "morning") state.meta.lastMorningRunAt = now.toISOString();
  return candidates;
}

export function commitPending(state, pending, now = new Date()) {
  const nowIso = now.toISOString();
  let count = 0;
  for (const slug of pending?.slugs || []) {
    const project = state.projects[slug];
    if (project && project.status === "pending") {
      project.status = "sent";
      project.notifiedAt = nowIso;
      count += 1;
    }
  }
  return count;
}

export function pruneState(state, now = new Date(), retentionDays = 60) {
  const cutoff = now.getTime() - retentionDays * 86400000;
  for (const [slug, project] of Object.entries(state.projects)) {
    if (project.status === "pending") continue;
    const firstSeen = new Date(project.firstSeenAt).getTime();
    if (Number.isFinite(firstSeen) && firstSeen < cutoff) {
      delete state.projects[slug];
    }
  }
}
```

- [ ] **Step 3: Ejecutar pruebas y corregir si es necesario**

Run: `npx vitest run tests/state.test.js`
Expected: PASS. Si falla la ventana morning por zona horaria, recordar que las fechas de prueba se construyen en hora local y el sistema está en `America/Caracas`.

- [ ] **Step 4: Commit**

```bash
git add scripts/lib/state.js tests/state.test.js
git commit -m "feat: estado, ventanas horarias y deduplicación con pruebas"
```

---

### Task 4: Formateo de mensajes HTML y partición para Telegram

**Files:**
- Create: `scripts/lib/format.js`
- Create: `tests/format.test.js`

- [ ] **Step 1: Escribir `tests/format.test.js` (primero)**

```js
import { describe, expect, it } from "vitest";
import { escapeHtml, formatMessages, formatDisplayDate } from "../scripts/lib/format.js";

function project(n, area = "Programación y Tecnología", extra = {}) {
  return {
    slug: `p-${n}`,
    url: `https://www.workana.com/job/p-${n}`,
    title: `Proyecto ${n}`,
    area,
    budget: "USD 100 - 200",
    proposals: n,
    client: "Cliente Prueba",
    country: "España",
    ...extra,
  };
}

describe("formatDisplayDate", () => {
  it("formatea en español con zona America/Caracas", () => {
    const text = formatDisplayDate(new Date(Date.UTC(2026, 11, 24, 12, 0, 0)));
    expect(text).toBe("24 dic, 8:00 a.m.");
  });
});

describe("formatMessages", () => {
  it("devuelve arreglo vacío sin proyectos", () => {
    expect(formatMessages({ projects: [], window: "hour" })).toEqual([]);
  });

  it("incluye título con enlace, presupuesto, propuestas, cliente y área", () => {
    const [msg] = formatMessages({
      projects: [project(1)],
      window: "hour",
      now: new Date(Date.UTC(2026, 11, 24, 13, 0, 0)),
    });
    expect(msg).toContain("Proyectos nuevos");
    expect(msg).toContain('href="https://www.workana.com/job/p-1"');
    expect(msg).toContain("Proyecto 1");
    expect(msg).toContain("USD 100 - 200");
    expect(msg).toContain("1 propuesta");
    expect(msg).toContain("Cliente Prueba");
    expect(msg).toContain("Programación y Tecnología (1)");
    expect(msg).not.toContain("Diseño y Multimedia");
  });

  it("agrupa por área en el orden definido y escapa HTML", () => {
    const projects = [
      project(1, "Redacción y Traducción", { title: "Art <b>&</b>", client: "A & B" }),
      project(2, "Programación y Tecnología"),
      project(3, "Diseño y Multimedia"),
    ];
    const [msg] = formatMessages({
      projects,
      window: "hour",
      now: new Date(Date.UTC(2026, 11, 24, 13, 0, 0)),
    });
    const idxProgramacion = msg.indexOf("Programación y Tecnología");
    const idxDiseno = msg.indexOf("Diseño y Multimedia");
    const idxRedaccion = msg.indexOf("Redacción y Traducción");
    expect(idxProgramacion).toBeLessThan(idxDiseno);
    expect(idxDiseno).toBeLessThan(idxRedaccion);
    expect(msg).toContain("Art &lt;b&gt;&amp;&lt;/b&gt;");
    expect(msg).toContain("A &amp; B");
    expect(msg).not.toContain("<b>&</b>");
  });

  it("usa encabezado nocturno", () => {
    const [msg] = formatMessages({
      projects: [project(1)],
      window: "morning",
      now: new Date(Date.UTC(2026, 11, 24, 11, 30, 0)),
    });
    expect(msg).toContain("Resumen nocturno");
    expect(msg).toContain("7:00 p.m. y las 7:00 a.m.");
  });

  it("parte en varios mensajes sin perder proyectos ni superar 4096 caracteres", () => {
    const projects = Array.from({ length: 60 }, (_, i) =>
      project(i + 1, "Programación y Tecnología", {
        title: `Proyecto bastante largo número ${i + 1} con detalles adicionales para ocupar espacio en el mensaje`,
      }),
    );
    const messages = formatMessages({
      projects,
      window: "hour",
      now: new Date(Date.UTC(2026, 11, 24, 13, 0, 0)),
    });
    expect(messages.length).toBeGreaterThan(1);
    for (const m of messages) {
      expect(m.length).toBeLessThanOrEqual(4096);
    }
    const joined = messages.join("\n");
    for (let i = 1; i <= 60; i++) {
      expect(joined).toContain(`/job/p-${i}`);
    }
  });
});

describe("escapeHtml", () => {
  it("escapa los caracteres peligrosos", () => {
    expect(escapeHtml('<a href="x">&')).toBe("&lt;a href=&quot;x&quot;&gt;&amp;");
  });
});
```

Run: `npx vitest run tests/format.test.js`
Expected: FAIL porque `scripts/lib/format.js` no existe.

- [ ] **Step 2: Crear `scripts/lib/format.js`**

```js
import { AREAS } from "./areas.js";

export const TELEGRAM_MAX_LENGTH = 4096;
const TZ = "America/Caracas";
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const AREA_EMOJI = {
  "Programación y Tecnología": "💻",
  "Diseño y Multimedia": "🎨",
  "Redacción y Traducción": "✍️",
};

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function formatDisplayDate(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  );
  const h24 = Number(parts.hour);
  const suffix = h24 < 12 ? "a.m." : "p.m.";
  const h12 = h24 % 12 || 12;
  return `${Number(parts.day)} ${MONTHS[Number(parts.month) - 1]}, ${h12}:${parts.minute} ${suffix}`;
}

function projectBlock(project, index) {
  const country = project.country ? ` (${escapeHtml(project.country)})` : "";
  const proposalsLabel = project.proposals === 1 ? "propuesta" : "propuestas";
  return [
    `${index}. <a href="${escapeHtml(project.url)}">${escapeHtml(project.title)}</a>`,
    `   💰 ${escapeHtml(project.budget)} · 📨 ${project.proposals} ${proposalsLabel}`,
    `   👤 ${escapeHtml(project.client)}${country}`,
  ].join("\n");
}

export function formatMessages({
  projects,
  window = "hour",
  now = new Date(),
  maxLength = TELEGRAM_MAX_LENGTH,
}) {
  if (!Array.isArray(projects) || projects.length === 0) return [];

  const areasCount = AREAS.filter((a) =>
    projects.some((p) => p.area === a.label),
  ).length;
  const isMorning = window === "morning";
  const heading = isMorning
    ? `🌙 <b>Resumen nocturno</b> — ${formatDisplayDate(now)}`
    : `🗂 <b>Proyectos nuevos</b> — ${formatDisplayDate(now)}`;
  const subtitle = isMorning
    ? "Proyectos publicados entre las 7:00 p.m. y las 7:00 a.m."
    : `${projects.length} ${projects.length === 1 ? "proyecto" : "proyectos"} en ${areasCount} ${areasCount === 1 ? "área" : "áreas"}`;
  const firstHeader = `${heading}\n<i>${subtitle}</i>`;

  const blocks = [];
  for (const area of AREAS) {
    const rows = projects.filter((p) => p.area === area.label);
    if (!rows.length) continue;
    const emoji = AREA_EMOJI[area.label] || "📁";
    blocks.push({
      kind: "area",
      text: `${emoji} <b>${escapeHtml(area.label)} (${rows.length})</b>`,
    });
    rows.forEach((project, index) => {
      blocks.push({ kind: "project", text: projectBlock(project, index + 1) });
    });
  }

  const messages = [];
  let current = firstHeader;
  for (const block of blocks) {
    const separator = block.kind === "area" ? "\n\n" : "\n";
    const candidate = `${current}${separator}${block.text}`;
    if (candidate.length > maxLength) {
      messages.push(current);
      const continuation = `${heading} <i>(continuación)</i>`;
      current = `${continuation}${separator}${block.text}`;
    } else {
      current = candidate;
    }
  }
  messages.push(current);
  return messages;
}
```

- [ ] **Step 3: Ejecutar pruebas**

Run: `npx vitest run tests/format.test.js`
Expected: PASS. Si `formatDisplayDate` difiere por versión de ICU, ajustar el test a la salida real de `Intl` en `America/Caracas` (el formato esperado es `24 dic, 8:00 a.m.`).

- [ ] **Step 4: Commit**

```bash
git add scripts/lib/format.js tests/format.test.js
git commit -m "feat: formateo HTML y partición de mensajes para Telegram"
```

---

### Task 5: Navegador persistente, login, scraping y scripts CLI

**Files:**
- Create: `scripts/lib/browser.js`
- Create: `scripts/lib/scrape.js`
- Create: `scripts/login.js`
- Create: `scripts/scan-workana.js`
- Create: `scripts/commit-run.js`

- [ ] **Step 1: Crear `scripts/lib/browser.js`**

```js
import { chromium } from "playwright";
import os from "node:os";
import path from "node:path";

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
  const context = await chromium.launchPersistentContext(profileDir(), {
    channel: "chrome",
    headless: useHeadless,
    viewport: { width: 1280, height: 900 },
    locale: "es-VE",
    timezoneId: "America/Caracas",
    args: ["--disable-blink-features=AutomationControlled"],
  });
  return context;
}
```

- [ ] **Step 2: Crear `scripts/lib/scrape.js`**

```js
import { AREAS, areaUrl } from "./areas.js";
import { buildProject, slugFromUrl } from "./parser.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function maxPages() {
  const parsed = Number.parseInt(process.env.WORKANA_MAX_PAGES || "5", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

async function extractCards(page) {
  return page.$$eval(".project-item", (items) => {
    const budgetRe = /^(?:USD|US\$|EUR|€|£|\$)\s*\d/i;
    return items.map((item) => {
      const link =
        item.querySelector(".project-title a[href*='/job/']") ||
        item.querySelector("a[href*='/job/']");
      const href = link ? link.getAttribute("href") : "";
      let url = href;
      try {
        url = new URL(href, location.origin).href;
      } catch {
        url = href;
      }
      const title = (link?.getAttribute("title") || link?.textContent || "")
        .replace(/\s+/g, " ")
        .trim();
      const authorEl =
        item.querySelector(".project-author .user-name") ||
        item.querySelector(".author-info.user-name") ||
        item.querySelector(".project-author");
      const authorText = (authorEl?.innerText || "").trim();
      const dateEl =
        item.querySelector(".project-main-details .date") ||
        item.querySelector(".date");
      const dateText = (dateEl?.innerText || "").trim();
      const bidsEl = item.querySelector(".bids");
      const bidsText = (bidsEl?.innerText || "").trim();
      const budgetCandidates = [...item.querySelectorAll("span, strong, div")]
        .filter(
          (el) =>
            el.children.length === 0 &&
            budgetRe.test((el.textContent || "").trim()),
        )
        .map((el) => el.textContent.replace(/\s+/g, " ").trim());
      const budgetText = budgetCandidates[budgetCandidates.length - 1] || "";
      const country = (
        item.querySelector(".project-author .country-name")?.innerText || ""
      ).trim();
      return {
        url,
        title,
        cardText: item.innerText || "",
        authorText,
        dateText,
        bidsText,
        budgetText,
        country,
        featured: item.classList.contains("project-item-featured"),
      };
    });
  });
}

async function assertPageReady(page, url, areaLabel) {
  const title = await page.title();
  const hasChallenge =
    /just a moment/i.test(title) ||
    (await page
      .locator("#challenge-form, iframe[src*='challenges.cloudflare.com']")
      .count()) > 0;
  if (hasChallenge) {
    throw new Error(
      "Cloudflare bloqueó la navegación (desafío). Si persiste, ejecuta con WORKANA_HEADLESS=false o vuelve a iniciar sesión con `npm run login`.",
    );
  }
  const count = await page.locator(".project-item").count();
  if (count === 0) {
    const snippet = (await page.locator("body").innerText())
      .replace(/\s+/g, " ")
      .slice(0, 250);
    throw new Error(
      `No se encontraron proyectos en ${areaLabel} (${url}). Revisa la sesión de Workana. Vista: ${snippet}`,
    );
  }
}

async function scrapeArea(page, area, { now, isKnown }) {
  const collected = [];
  const limit = maxPages();
  for (let pageNumber = 1; pageNumber <= limit; pageNumber += 1) {
    const url = areaUrl(area.slug, pageNumber);
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(700 + Math.floor(Math.random() * 600));
    await assertPageReady(page, url, area.label);
    const cards = await extractCards(page);
    let anyUnknownOnPage = false;
    let addedOnPage = 0;

    for (const raw of cards) {
      const slug = slugFromUrl(raw.url);
      if (!slug) continue;
      if (!isKnown || !isKnown(slug)) anyUnknownOnPage = true;
      const project = buildProject(raw, { area: area.label, now });
      if (!project.url || !project.slug || !project.title) continue;
      if (
        project.publishedAt &&
        now.getTime() - new Date(project.publishedAt).getTime() >
          36 * 3600 * 1000
      ) {
        continue;
      }
      if (!collected.some((p) => p.slug === project.slug)) {
        collected.push(project);
        addedOnPage += 1;
      }
    }

    if (isKnown && !anyUnknownOnPage) break;
    if (pageNumber > 1 && addedOnPage === 0) break;
    await sleep(350);
  }
  return collected;
}

export async function scrapeAll({ page, now = new Date(), isKnown }) {
  const bySlug = new Map();
  for (const area of AREAS) {
    const projects = await scrapeArea(page, area, { now, isKnown });
    for (const project of projects) {
      if (!bySlug.has(project.slug)) {
        bySlug.set(project.slug, { ...project, area: area.label });
      }
    }
  }
  return [...bySlug.values()];
}
```

- [ ] **Step 3: Crear `scripts/login.js`**

```js
import fs from "node:fs";
import process from "node:process";
import readline from "node:readline/promises";
import { launchPersistent, profileDir } from "./lib/browser.js";

if (fs.existsSync(".env")) {
  try {
    process.loadEnvFile(".env");
  } catch {
    // .env es opcional para login
  }
}

const context = await launchPersistent({ headless: false });
const page = context.pages()[0] || (await context.newPage());
await page.goto("https://www.workana.com/jobs?category=it-programming", {
  waitUntil: "domcontentloaded",
  timeout: 60000,
});

console.log(`Perfil de Chrome: ${profileDir()}`);
console.log(
  "Inicia sesión en Workana en la ventana de Chrome que se abrió.",
);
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
```

- [ ] **Step 4: Crear `scripts/scan-workana.js`**

```js
#!/usr/bin/env node
import fs from "node:fs";
import process from "node:process";
import { launchPersistent } from "./lib/browser.js";
import { formatMessages } from "./lib/format.js";
import { scrapeAll } from "./lib/scrape.js";
import {
  clearPending,
  DEFAULT_DATA_DIR,
  loadState,
  markInitialized,
  pruneState,
  registerProjects,
  savePending,
  saveState,
  selectWindow,
} from "./lib/state.js";

function arg(name, fallback = null) {
  const hit = process.argv.find(
    (item) => item === `--${name}` || item.startsWith(`--${name}=`),
  );
  if (!hit) return fallback;
  if (hit.includes("=")) return hit.slice(hit.indexOf("=") + 1);
  return true;
}

const windowName = arg("window");
const dryRun = Boolean(arg("dry-run"));
const dataDir = arg("data-dir") || process.env.WORKANA_DATA_DIR || DEFAULT_DATA_DIR;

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
  if (fs.existsSync(".env")) {
    try {
      process.loadEnvFile(".env");
    } catch {
      log(".env no se pudo cargar; sigo con el entorno actual");
    }
  }
  if (!["hour", "morning", "init"].includes(windowName)) {
    throw new Error("Usa --window=hour|morning|init");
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
  });
  pruneState(state, now);

  const messages = formatMessages({
    projects: candidates,
    window: windowName,
    now,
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
  };
  process.stdout.write(JSON.stringify(result));
}

main().catch((error) => {
  console.error(`[scan-workana] ERROR: ${error?.message || error}`);
  process.exit(1);
});
```

- [ ] **Step 5: Crear `scripts/commit-run.js`**

```js
#!/usr/bin/env node
import fs from "node:fs";
import process from "node:process";
import {
  clearPending,
  commitPending,
  DEFAULT_DATA_DIR,
  loadPending,
  loadState,
  saveState,
} from "./lib/state.js";

function arg(name, fallback = null) {
  const hit = process.argv.find(
    (item) => item === `--${name}` || item.startsWith(`--${name}=`),
  );
  if (!hit) return fallback;
  if (hit.includes("=")) return hit.slice(hit.indexOf("=") + 1);
  return true;
}

if (fs.existsSync(".env")) {
  try {
    process.loadEnvFile(".env");
  } catch {
    // entorno opcional
  }
}

const dataDir = arg("data-dir") || process.env.WORKANA_DATA_DIR || DEFAULT_DATA_DIR;

try {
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
  process.stdout.write(JSON.stringify({ ok: true, runId: pending.runId, marked }));
} catch (error) {
  console.error(`[commit-run] ERROR: ${error?.message || error}`);
  process.exit(1);
}
```

- [ ] **Step 6: Verificar sintaxis y ejecutar suite de pruebas**

Run:
```bash
node --check scripts/login.js
node --check scripts/scan-workana.js
node --check scripts/commit-run.js
npm test
```
Expected: sin errores de sintaxis y todos los tests PASS.

- [ ] **Step 7: Commit**

```bash
git add scripts/
git commit -m "feat: scraper Playwright, login y CLI de escaneo/commit"
```

---

### Task 6: Integración real con Workana (login, prueba en seco y ajuste del parser)

**Files:**
- Modify: `scripts/lib/scrape.js` (solo si los selectores reales requieren ajuste)
- Modify: `scripts/lib/parser.js` (solo si el formato real de presupuesto/fecha requiere ajuste)

- [ ] **Step 1: Iniciar sesión en el perfil del bot**

Run: `npm run login`
Expected: se abre una ventana de Chrome con Workana. El usuario inicia sesión (si no lo está) en esa ventana y pulsa Enter en la terminal. La ventana se cierra y el perfil queda en `~/.workana-monitor/chrome-profile`.

- [ ] **Step 2: Probar escaneo real en seco**

Run: `npm run scan:dry`
Expected: imprime JSON en stdout (y logs en stderr) con `scraped > 0` y, si hay proyectos en la última hora, `count > 0`, `messages` con HTML. Verificar que los proyectos incluyen `title`, `budget`, `proposals`, `client` y `area`.

Si falla con desafío de Cloudflare:
1. Probar `WORKANA_HEADLESS=false npm run scan:dry`.
2. Si funciona en visible, añadir `WORKANA_HEADLESS=false` a `.env`.
3. Si falla la sesión, repetir `npm run login`.

Si el presupuesto sale `No especificado` en tarjetas que sí lo tienen, inspeccionar la salida de `extractCards` (añadir un `console.error(JSON.stringify(cards[0]))` temporal) y ajustar `parseBudget`/selectores con un test nuevo en `tests/parser.test.js` antes del cambio.

- [ ] **Step 3: Sembrar el estado (primera ejecución sin envíos)**

Run: `npm run scan:init`
Expected: JSON con `initialized: true`, `scraped > 0`, `count: 0`, `messages: []`. Se crea `data/state.json` con los proyectos actuales en `status: "ignored"`.

- [ ] **Step 4: Verificar que una hora sin novedades no envía nada**

Run: `npm run scan:hour`
Expected: JSON con `count: 0`, `messages: []` si no hay proyectos nuevos desde la siembra. No se crea `data/pending.json`.

- [ ] **Step 5: Commit de ajustes si hubo cambios**

```bash
git add scripts/lib/parser.js scripts/lib/scrape.js tests/parser.test.js
git commit -m "fix: ajuste de parser/selectores a tarjetas reales de Workana"
```
(Si no hubo cambios, no hacer commit vacío.)

---

### Task 7: Flujos de n8n (horario, nocturno y error)

**Files:**
- Create: `workflows/workana-hourly.json`
- Create: `workflows/workana-morning.json`
- Create: `workflows/workana-error.json`

- [ ] **Step 1: Crear `workflows/workana-hourly.json`**

```json
{
  "name": "Workana — Resumen horario",
  "nodes": [
    {
      "parameters": {
        "rule": {
          "interval": [
            { "field": "cronExpression", "expression": "0 8-19 * * *" }
          ]
        }
      },
      "id": "d0e1f2a3-0001-4000-8000-000000000001",
      "name": "Cada hora 8-19",
      "type": "n8n-nodes-base.scheduleTrigger",
      "typeVersion": 1.2,
      "position": [0, 0]
    },
    {
      "parameters": {
        "command": "node /Users/drfcozapata/Sites/Automations/workana-monitor/scripts/scan-workana.js --window=hour"
      },
      "id": "d0e1f2a3-0002-4000-8000-000000000002",
      "name": "Escanear Workana",
      "type": "n8n-nodes-base.executeCommand",
      "typeVersion": 1,
      "position": [260, 0]
    },
    {
      "parameters": {
        "jsCode": "const raw = $input.first().json.stdout;\nconst data = JSON.parse(raw);\nreturn (data.messages || []).map((message) => ({ json: { message } }));"
      },
      "id": "d0e1f2a3-0003-4000-8000-000000000003",
      "name": "Preparar mensajes",
      "type": "n8n-nodes-base.code",
      "typeVersion": 2,
      "position": [520, 0]
    },
    {
      "parameters": {
        "chatId": "TELEGRAM_CHAT_ID",
        "text": "={{ $json.message }}",
        "additionalFields": {
          "parse_mode": "HTML",
          "disable_web_page_preview": true
        }
      },
      "id": "d0e1f2a3-0004-4000-8000-000000000004",
      "name": "Enviar a Telegram",
      "type": "n8n-nodes-base.telegram",
      "typeVersion": 1.2,
      "position": [780, 0]
    },
    {
      "parameters": {
        "command": "node /Users/drfcozapata/Sites/Automations/workana-monitor/scripts/commit-run.js"
      },
      "id": "d0e1f2a3-0005-4000-8000-000000000005",
      "name": "Confirmar envío",
      "type": "n8n-nodes-base.executeCommand",
      "typeVersion": 1,
      "position": [1040, 0],
      "executeOnce": true
    }
  ],
  "connections": {
    "Cada hora 8-19": {
      "main": [[{ "node": "Escanear Workana", "type": "main", "index": 0 }]]
    },
    "Escanear Workana": {
      "main": [[{ "node": "Preparar mensajes", "type": "main", "index": 0 }]]
    },
    "Preparar mensajes": {
      "main": [[{ "node": "Enviar a Telegram", "type": "main", "index": 0 }]]
    },
    "Enviar a Telegram": {
      "main": [[{ "node": "Confirmar envío", "type": "main", "index": 0 }]]
    }
  },
  "settings": {
    "executionOrder": "v1",
    "timezone": "America/Caracas"
  },
  "staticData": null,
  "pinData": {},
  "active": false
}
```

- [ ] **Step 2: Crear `workflows/workana-morning.json`**

Copiar el JSON anterior y cambiar únicamente:
- `name`: `"Workana — Resumen nocturno"`
- nodo trigger: `id` `d0e1f2a3-0011-4000-8000-000000000011`, `name` `"Cada día 7:30"`, `expression` `"30 7 * * *"`
- nodo scan: `id` `d0e1f2a3-0012-4000-8000-000000000012`, `command` con `--window=morning`
- nodo mensajes: `id` `d0e1f2a3-0013-4000-8000-000000000013`
- nodo Telegram: `id` `d0e1f2a3-0014-4000-8000-000000000014`
- nodo commit: `id` `d0e1f2a3-0015-4000-8000-000000000015`
- conexiones con los nombres nuevos del trigger.

- [ ] **Step 3: Crear `workflows/workana-error.json`**

```json
{
  "name": "Workana — Alerta de error",
  "nodes": [
    {
      "parameters": {},
      "id": "d0e1f2a3-0021-4000-8000-000000000021",
      "name": "Error Trigger",
      "type": "n8n-nodes-base.errorTrigger",
      "typeVersion": 1,
      "position": [0, 0]
    },
    {
      "parameters": {
        "chatId": "TELEGRAM_CHAT_ID",
        "text": "=⚠️ <b>Workana Monitor</b>: falló el flujo \"{{ $json.workflow?.name || 'desconocido' }}\". Nodo: {{ $json.execution?.lastNodeExecuted || 'desconocido' }}. Detalle: {{ $json.execution?.error?.message || 'revisa la ejecución en n8n' }}",
        "additionalFields": {
          "parse_mode": "HTML",
          "disable_web_page_preview": true
        }
      },
      "id": "d0e1f2a3-0022-4000-8000-000000000022",
      "name": "Avisar error por Telegram",
      "type": "n8n-nodes-base.telegram",
      "typeVersion": 1.2,
      "position": [280, 0]
    }
  ],
  "connections": {
    "Error Trigger": {
      "main": [[{ "node": "Avisar error por Telegram", "type": "main", "index": 0 }]]
    }
  },
  "settings": {
    "executionOrder": "v1",
    "timezone": "America/Caracas"
  },
  "staticData": null,
  "pinData": {},
  "active": false
}
```

- [ ] **Step 4: Iniciar n8n por primera vez y crear la cuenta local**

Run (en segundo plano o terminal aparte):
```bash
cd /Users/drfcozapata/Sites/Automations/workana-monitor
export N8N_USER_FOLDER="$PWD/.n8n"
export N8N_PORT=5678
export N8N_HOST=127.0.0.1
export N8N_LISTEN_ADDRESS=127.0.0.1
export N8N_SECURE_COOKIE=false
export N8N_DIAGNOSTICS_ENABLED=false
export N8N_PERSONALIZATION_ENABLED=false
export GENERIC_TIMEZONE=America/Caracas
export TZ=America/Caracas
npm run n8n
```
Expected: n8n accesible en `http://localhost:5678`. En la UI, completar el registro del propietario local (email/clave locales; no son secretos del repo) y entrar al editor.

- [ ] **Step 5: Crear credencial de Telegram en n8n**

En la UI de n8n:
1. Ir a **Credentials → Add credential → Telegram**.
2. Nombre: `Workana Monitor Telegram`.
3. Access Token: pegar el valor de `TELEGRAM_BOT_TOKEN` desde `.env` (no imprimirlo en la terminal).
4. Guardar y probar si la UI lo permite.

- [ ] **Step 6: Importar workflows y asignar credencial**

Run:
```bash
export N8N_USER_FOLDER="$PWD/.n8n"
npm run n8n:import
```
Expected: importa los 3 workflows. En la UI de n8n:
1. Abrir `Workana — Resumen horario`, seleccionar el nodo **Enviar a Telegram**, elegir la credencial `Workana Monitor Telegram`, guardar.
2. Abrir `Workana — Resumen nocturno`, hacer lo mismo.
3. Abrir `Workana — Alerta de error`, seleccionar su nodo Telegram y asignar la misma credencial, guardar.
4. En las Settings de los workflows horario y nocturno, asignar `Workana — Alerta de error` como **Error Workflow**.
5. Verificar que el trigger de cada workflow tenga la zona horaria `America/Caracas` y la expresión cron correcta.

- [ ] **Step 7: Exportar workflows configurados al repo**

Run:
```bash
export N8N_USER_FOLDER="$PWD/.n8n"
npm run n8n:export
git diff --stat workflows/
```
Expected: los JSON de `workflows/` ahora incluyen la referencia a la credencial de Telegram (id, no token) y el `errorWorkflow` en los flujos correspondientes. Revisar que no aparezca ningún token en `git diff workflows/`.

- [ ] **Step 8: Probar manualmente el flujo horario**

En la UI de n8n, abrir `Workana — Resumen horario` y pulsar **Execute Workflow**.
Expected:
- Si hay proyectos nuevos desde el último estado: llega un mensaje a Telegram con los campos requeridos y `data/pending.json` desaparece tras `Confirmar envío`.
- Si no hay novedades: la ejecución termina sin enviar Telegram y sin error.
- En `data/state.json`, los proyectos enviados quedan `status: "sent"`.

Para forzar una prueba de envío sin esperar un proyecto nuevo real, usar un directorio de datos temporal y un proyecto de prueba:
```bash
mkdir -p /tmp/workana-test
node scripts/scan-workana.js --window=init --data-dir /tmp/workana-test
```
No modificar el estado real para pruebas.

- [ ] **Step 9: Commit**

```bash
git add workflows/
git commit -m "feat: workflows de n8n para resúmenes y alertas de error"
```

---

### Task 8: Arranque automático en macOS, despertador y documentación

**Files:**
- Create: `ops/launchd/com.workana-monitor.n8n.plist`
- Create: `README.md`

- [ ] **Step 1: Crear `ops/launchd/com.workana-monitor.n8n.plist`**

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.workana-monitor.n8n</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>-lc</string>
    <string>cd /Users/drfcozapata/Sites/Automations/workana-monitor &amp;&amp; export N8N_USER_FOLDER="$PWD/.n8n" N8N_PORT=5678 N8N_HOST=127.0.0.1 N8N_LISTEN_ADDRESS=127.0.0.1 N8N_SECURE_COOKIE=false N8N_DIAGNOSTICS_ENABLED=false N8N_PERSONALIZATION_ENABLED=false GENERIC_TIMEZONE=America/Caracas TZ=America/Caracas &amp;&amp; exec npm run n8n</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/Users/drfcozapata/Sites/Automations/workana-monitor/logs/n8n.out.log</string>
  <key>StandardErrorPath</key>
  <string>/Users/drfcozapata/Sites/Automations/workana-monitor/logs/n8n.err.log</string>
  <key>WorkingDirectory</key>
  <string>/Users/drfcozapata/Sites/Automations/workana-monitor</string>
</dict>
</plist>
```

- [ ] **Step 2: Instalar y probar el LaunchAgent**

Run:
```bash
mkdir -p logs ~/Library/LaunchAgents
cp ops/launchd/com.workana-monitor.n8n.plist ~/Library/LaunchAgents/
# Detener la instancia manual de n8n antes de instalar el agente
launchctl bootout gui/$(id -u) ~/Library/LaunchAgents/com.workana-monitor.n8n.plist 2>/dev/null || true
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.workana-monitor.n8n.plist
sleep 3
launchctl print gui/$(id -u)/com.workana-monitor.n8n | grep -E "state =|pid =|last exit code" | head -5
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:5678/
```
Expected: `state = running`, código HTTP 200 (o 302). Revisar `logs/n8n.err.log` si no arranca.

- [ ] **Step 3: Programar el despertar de la Mac a las 7:20**

Run (pide contraseña de administrador; no ejecutar en automático sin el usuario):
```bash
sudo pmset repeat wakeorpoweron MTWRFSU 07:20:00
pmset -g sched
```
Expected: aparece una entrada `wakeorpoweron` a las 07:20:00 todos los días.

- [ ] **Step 4: Activar los workflows**

En la UI de n8n, activar `Workana — Resumen horario` y `Workana — Resumen nocturno` (toggle Active). No hace falta activar el flujo de error.
Expected: ambos aparecen activos; el de error queda inactivo pero referenciado.

- [ ] **Step 5: Crear `README.md`**

```markdown
# Workana Monitor

Avisos por Telegram de proyectos nuevos publicados en Workana en:

- Programación y Tecnología
- Diseño y Multimedia
- Redacción y Traducción

## Horario (America/Caracas)

- Cada hora entre las 8:00 y las 19:00: proyectos nuevos desde la ejecución anterior.
- 7:30 a.m.: resumen de proyectos publicados entre las 7:00 p.m. y las 7:00 a.m.
- Si no hay proyectos nuevos, no se envía mensaje.

## Requisitos

- macOS con Chrome instalado
- Node.js 26 (probado con 26.13.0)
- Cuenta de Telegram con el bot `@workana_monitor_drf_bot` creado
- n8n local (dependencia npm `n8n@2.50.19`)

## Instalación

```bash
npm install
cp .env.example .env   # completar TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID
```

## Iniciar sesión en Workana (una vez)

```bash
npm run login
```

Se abre Chrome con el perfil `~/.workana-monitor/chrome-profile`. Inicia sesión en Workana y pulsa Enter en la terminal.

## Sembrar estado inicial

```bash
npm run scan:init
```

Marca los proyectos ya publicados como vistos sin enviar mensajes.

## Pruebas

```bash
npm test
npm run scan:dry
```

`npm run scan:dry` imprime el JSON del escaneo sin modificar `data/`.

## Operación diaria

n8n corre como LaunchAgent y ejecuta:

- `Workana — Resumen horario` (`0 8-19 * * *`, America/Caracas)
- `Workana — Resumen nocturno` (`30 7 * * *`, America/Caracas)
- `Workana — Alerta de error` (se dispara si falla un flujo)

UI local: `http://localhost:5678`

Para revisar el servicio:

```bash
launchctl print gui/$(id -u)/com.workana-monitor.n8n
tail -f logs/n8n.err.log
```

## Estado y recuperación

- `data/state.json`: proyectos vistos, enviados o ignorados.
- `data/pending.json`: proyectos en espera de confirmación de Telegram.
- Si falla un envío, los proyectos quedan pendientes y se reintentan en la siguiente ejecución.
- Si la sesión de Workana caduca: ejecutar `npm run login` de nuevo.
- Si Cloudflare bloquea el modo headless: poner `WORKANA_HEADLESS=false` en `.env`.
- Si la Mac está apagada a las 7:30, el resumen se envía al encenderla.

## Seguridad

- No commitear `.env`, `data/`, `logs/`, `.n8n/` ni el perfil de Chrome.
- El token del bot vive en `.env` y en la credencial cifrada de n8n.
```

- [ ] **Step 6: Verificación final**

Run:
```bash
npm test
git status --short
```
Expected: tests PASS; no aparecen `.env`, `.n8n/`, `data/`, `logs/` ni `node_modules/` como tracked.

- [ ] **Step 7: Commit**

```bash
git add ops/launchd/com.workana-monitor.n8n.plist README.md
git commit -m "chore: LaunchAgent de n8n, pmset y documentación"
```

---

## Verificación final contra el spec

- [ ] Las 3 categorías se consultan por separado y las etiquetas de área coinciden con las pedidas.
- [ ] El mensaje incluye título con enlace, presupuesto, propuestas y cliente.
- [ ] Horario: cron `0 8-19 * * *` y `30 7 * * *` en `America/Caracas`.
- [ ] Sin proyectos nuevos no se envía nada (ni horario ni nocturno).
- [ ] No hay duplicados: estado + pending + commit posterior al envío.
- [ ] Error de Cloudflare/sesión/Telegram: workflow de error avisa por Telegram y los pendientes se reintentan.
- [ ] `.env`, tokens, `.n8n/`, `data/`, `logs/` y perfil de Chrome fuera de git.
- [ ] `npm test` pasa y README documenta instalación, operación y recuperación.
