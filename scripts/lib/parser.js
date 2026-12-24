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
  if (/^hace\s+media\s+hora/.test(normalized)) {
    return new Date(now.getTime() - 30 * 60000);
  }
  if (/^hace\s+una\s+semana/.test(normalized)) {
    return new Date(now.getTime() - 7 * 86400000);
  }
  match = normalized.match(/^hace\s+(\d+)\s+semanas?/);
  if (match) {
    return new Date(now.getTime() - Number(match[1]) * 7 * 86400000);
  }
  if (/^hace\s+un\s+mes\b/.test(normalized)) {
    return new Date(now.getTime() - 30 * 86400000);
  }
  match = normalized.match(/^hace\s+(\d+)\s+mes(?:es)?\b/);
  if (match) {
    return new Date(now.getTime() - Number(match[1]) * 30 * 86400000);
  }
  if (/^hace\s+un\s+a[nñ]o\b/.test(normalized)) {
    return new Date(now.getTime() - 365 * 86400000);
  }
  match = normalized.match(/^hace\s+(\d+)\s+a[nñ]os?\b/);
  if (match) {
    return new Date(now.getTime() - Number(match[1]) * 365 * 86400000);
  }
  if (/^ayer\b/.test(normalized)) {
    // En Workana "Ayer" aparece para proyectos con más de ~16 h: se aproxima
    // a las 08:00 del día anterior para dejarlo fuera de la ventana 19:00-07:00.
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - 1,
      8,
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
    title: String(raw.title || "")
      .replace(/\s+/g, " ")
      .trim(),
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
