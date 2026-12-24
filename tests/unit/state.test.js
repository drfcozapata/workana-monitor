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
} from "../../scripts/lib/state.js";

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

  it("loadState devuelve estado vacío si no existe el archivo", () => {
    const state = loadState(path.join(dataDir, "no-existe"));
    expect(state).toEqual(emptyState());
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
    state.meta.lastHourlyRunAt = new Date(
      2026,
      11,
      24,
      8,
      0,
      0,
    ).toISOString();
    registerProjects(
      state,
      [
        makeProject("nuevo", now.getTime() - 10 * 60000),
        makeProject("viejo", now.getTime() - 5 * 3600000),
      ],
      now,
    );
    const candidates = selectWindow({
      state,
      window: "hour",
      now,
      runStart: now,
    });
    expect(candidates.map((p) => p.slug)).toEqual(["nuevo"]);
    expect(state.projects.viejo.status).toBe("ignored");
    expect(state.meta.lastHourlyRunAt).toBe(now.toISOString());
  });

  it("reintenta pendientes de una ejecución fallida anterior", () => {
    const now = new Date(2026, 11, 24, 10, 0, 0);
    const state = emptyState();
    state.meta.lastHourlyRunAt = new Date(
      2026,
      11,
      24,
      9,
      0,
      0,
    ).toISOString();
    state.projects.fallido = {
      ...makeProject("fallido", now.getTime() - 90 * 60000),
      status: "pending",
      firstSeenAt: new Date(2026, 11, 24, 9, 0, 0).toISOString(),
    };
    const candidates = selectWindow({
      state,
      window: "hour",
      now,
      runStart: now,
    });
    expect(candidates.map((p) => p.slug)).toEqual(["fallido"]);
  });

  it("sin última ejecución usa como ventana la hora anterior y tolera 5 minutos", () => {
    const now = new Date(2026, 11, 24, 9, 0, 0);
    const state = emptyState();
    registerProjects(
      state,
      [
        makeProject("borde", now.getTime() - 64 * 60000),
        makeProject("fuera", now.getTime() - 70 * 60000),
      ],
      now,
    );
    const candidates = selectWindow({
      state,
      window: "hour",
      now,
      runStart: now,
    });
    expect(candidates.map((p) => p.slug)).toEqual(["borde"]);
    expect(state.projects.fuera.status).toBe("ignored");
  });
});

describe("selectWindow morning", () => {
  it("incluye desde las 19:00 del día anterior hasta la hora del despertar (08:30)", () => {
    const now = new Date(2026, 11, 24, 8, 30, 0);
    const state = emptyState();
    registerProjects(
      state,
      [
        makeProject("anoche", new Date(2026, 11, 23, 21, 0, 0).getTime()),
        makeProject("tarde", new Date(2026, 11, 23, 18, 30, 0).getTime()),
        makeProject("madrugada", new Date(2026, 11, 24, 2, 0, 0).getTime()),
        makeProject("manana", new Date(2026, 11, 24, 8, 10, 0).getTime()),
        makeProject("futuro", new Date(2026, 11, 24, 8, 40, 0).getTime()),
      ],
      now,
    );
    const candidates = selectWindow({
      state,
      window: "morning",
      now,
      runStart: now,
    });
    expect(candidates.map((p) => p.slug)).toEqual([
      "anoche",
      "madrugada",
      "manana",
    ]);
    expect(state.projects.tarde.status).toBe("ignored");
    expect(state.projects.futuro.status).toBe("pending");
    expect(state.meta.lastMorningRunAt).toBe(now.toISOString());
  });

  it("no duplica en la hora siguiente los proyectos ya enviados por el resumen matutino", () => {
    const morning = new Date(2026, 11, 24, 8, 30, 0);
    const hour = new Date(2026, 11, 24, 9, 0, 0);
    const state = emptyState();
    registerProjects(
      state,
      [makeProject("manana", new Date(2026, 11, 24, 8, 10, 0).getTime())],
      morning,
    );
    const morningCandidates = selectWindow({
      state,
      window: "morning",
      now: morning,
      runStart: morning,
    });
    expect(morningCandidates.map((p) => p.slug)).toEqual(["manana"]);
    for (const project of morningCandidates) {
      project.status = "sent";
    }
    const candidates = selectWindow({
      state,
      window: "hour",
      now: hour,
      runStart: hour,
    });
    expect(candidates).toEqual([]);
  });

  it("incluye un proyecto de 'Ayer' aproximado a las 08:00", () => {
    const now = new Date(2026, 11, 24, 8, 30, 0);
    const state = emptyState();
    registerProjects(
      state,
      [makeProject("ayer", new Date(2026, 11, 23, 8, 0, 0).getTime())],
      now,
    );
    const candidates = selectWindow({
      state,
      window: "morning",
      now,
      runStart: now,
    });
    expect(candidates.map((p) => p.slug)).toEqual([]);
    expect(state.projects.ayer.status).toBe("ignored");
  });
});

describe("selectWindow custom", () => {
  it("incluye solo publicados desde --since y marca el resto como ignorado", () => {
    const now = new Date(2026, 11, 24, 9, 40, 0);
    const since = new Date(2026, 11, 23, 18, 0, 0);
    const state = emptyState();
    registerProjects(
      state,
      [
        makeProject("dentro", new Date(2026, 11, 23, 19, 0, 0).getTime()),
        makeProject("fuera", new Date(2026, 11, 23, 17, 0, 0).getTime()),
      ],
      now,
    );
    const candidates = selectWindow({
      state,
      window: "custom",
      now,
      runStart: now,
      since,
    });
    expect(candidates.map((p) => p.slug)).toEqual(["dentro"]);
    expect(state.projects.fuera.status).toBe("ignored");
    expect(state.meta.lastHourlyRunAt).toBe(now.toISOString());
  });
});

describe("commit y poda", () => {
  it("commitPending marca enviados solo los slugs del pending", () => {
    const now = new Date(2026, 11, 24, 9, 0, 0);
    const state = emptyState();
    registerProjects(
      state,
      [makeProject("uno", now.getTime()), makeProject("dos", now.getTime())],
      now,
    );
    const count = commitPending(state, { slugs: ["uno"] }, now);
    expect(count).toBe(1);
    expect(state.projects.uno.status).toBe("sent");
    expect(state.projects.uno.notifiedAt).toBe(now.toISOString());
    expect(state.projects.dos.status).toBe("pending");
  });

  it("commitPending ignora slugs inexistentes o ya enviados", () => {
    const now = new Date(2026, 11, 24, 9, 0, 0);
    const state = emptyState();
    registerProjects(state, [makeProject("uno", now.getTime())], now);
    expect(commitPending(state, { slugs: ["no-existe"] }, now)).toBe(0);
    expect(commitPending(state, { slugs: ["uno"] }, now)).toBe(1);
    expect(commitPending(state, { slugs: ["uno"] }, now)).toBe(0);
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
