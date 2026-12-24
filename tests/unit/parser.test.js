import { describe, expect, it } from "vitest";
import { AREAS, areaUrl } from "../../scripts/lib/areas.js";
import {
  buildProject,
  normalizeClient,
  parseBudget,
  parseProposals,
  parseRelativeDate,
  slugFromUrl,
} from "../../scripts/lib/parser.js";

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

  it("permite sobrescribir la URL base con WORKANA_BASE_URL", () => {
    const previous = process.env.WORKANA_BASE_URL;
    process.env.WORKANA_BASE_URL = "http://127.0.0.1:4321";
    try {
      expect(areaUrl("it-programming", 2)).toBe(
        "http://127.0.0.1:4321/jobs?category=it-programming&page=2",
      );
    } finally {
      if (previous === undefined) delete process.env.WORKANA_BASE_URL;
      else process.env.WORKANA_BASE_URL = previous;
    }
  });
});

describe("parseBudget", () => {
  it("extrae un rango fijo en dólares al final de la tarjeta", () => {
    const text = "Diseño de piezas Envía una propuesta USD 250 - 500";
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

  it("interpreta Ayer como las 08:00 del día anterior (fuera de la ventana nocturna)", () => {
    const d = parseRelativeDate("Ayer", now);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(23);
    expect(d.getHours()).toBe(8);
    expect(d.getMinutes()).toBe(0);
  });

  it("interpreta días y devuelve null si no reconoce el formato", () => {
    expect(parseRelativeDate("Hace 3 días", now).getTime()).toBe(
      now.getTime() - 3 * 86400000,
    );
    expect(
      parseRelativeDate("Publicado el 20 Diciembre, 2026", now),
    ).toBeNull();
  });

  it("interpreta semanas, meses y años como fechas antiguas", () => {
    expect(parseRelativeDate("Hace 2 semanas", now).getTime()).toBe(
      now.getTime() - 14 * 86400000,
    );
    expect(parseRelativeDate("Hace una semana", now).getTime()).toBe(
      now.getTime() - 7 * 86400000,
    );
    expect(parseRelativeDate("Hace 4 semanas", now).getTime()).toBe(
      now.getTime() - 28 * 86400000,
    );
    expect(parseRelativeDate("Hace 1 mes", now).getTime()).toBe(
      now.getTime() - 30 * 86400000,
    );
    expect(parseRelativeDate("Hace 2 meses", now).getTime()).toBe(
      now.getTime() - 60 * 86400000,
    );
    expect(parseRelativeDate("Hace un año", now).getTime()).toBe(
      now.getTime() - 365 * 86400000,
    );
  });
});

describe("normalizeClient y slugFromUrl", () => {
  it("normaliza espacios y devuelve fallback", () => {
    expect(normalizeClient("  Dionisio   E. A. ")).toBe("Dionisio E. A.");
    expect(normalizeClient("")).toBe("Cliente no especificado");
  });

  it("recorta metadatos del bloque de autor", () => {
    expect(
      normalizeClient(
        "Dionisio E. A. España Método de pago: Verificado",
      ),
    ).toBe("Dionisio E. A. España");
    expect(
      normalizeClient("Dionisio E. A. Método de pago: Verificado"),
    ).toBe("Dionisio E. A.");
  });

  it("extrae el slug final de la URL", () => {
    expect(
      slugFromUrl("https://www.workana.com/job/diseno-de-pagina-web?ref=abc"),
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
      client: "Dionisio E. A. España",
      country: "España",
      publishedText: "Hace 8 minutos",
      featured: false,
    });
    expect(new Date(p.publishedAt).getTime()).toBe(now.getTime() - 8 * 60000);
  });
});
