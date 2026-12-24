import { describe, expect, it } from "vitest";
import {
  escapeHtml,
  formatDisplayDate,
  formatMessages,
} from "../../scripts/lib/format.js";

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

  it("usa p.m. para horas de la tarde", () => {
    const text = formatDisplayDate(new Date(Date.UTC(2026, 11, 24, 23, 5, 0)));
    expect(text).toBe("24 dic, 7:05 p.m.");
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
      project(1, "Redacción y Traducción", {
        title: "Art <b>&</b>",
        client: "A & B",
      }),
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
    expect(msg).toContain("7:00 p.m. de ayer y el momento del resumen");
  });

  it("usa subtítulo con la fecha de inicio en ventana custom", () => {
    const [msg] = formatMessages({
      projects: [project(1)],
      window: "custom",
      since: new Date(Date.UTC(2026, 11, 23, 22, 0, 0)),
      now: new Date(Date.UTC(2026, 11, 24, 13, 40, 0)),
    });
    expect(msg).toContain("Proyectos nuevos");
    expect(msg).toContain("desde el 23 dic, 6:00 p.m.");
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

  it("cuenta áreas y proyectos correctamente en el subtítulo", () => {
    const [msg] = formatMessages({
      projects: [project(1), project(2, "Diseño y Multimedia")],
      window: "hour",
      now: new Date(Date.UTC(2026, 11, 24, 13, 0, 0)),
    });
    expect(msg).toContain("2 proyectos en 2 áreas");
  });
});

describe("escapeHtml", () => {
  it("escapa los caracteres peligrosos", () => {
    expect(escapeHtml('<a href="x">&')).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;",
    );
  });
});
