import { AREAS } from "./areas.js";

export const TELEGRAM_MAX_LENGTH = 4096;
const TZ = "America/Caracas";
const MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];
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
  since = null,
  maxLength = TELEGRAM_MAX_LENGTH,
}) {
  if (!Array.isArray(projects) || projects.length === 0) return [];

  const areasCount = AREAS.filter((area) =>
    projects.some((project) => project.area === area.label),
  ).length;
  const isMorning = window === "morning";
  const sinceDate = since ? new Date(since) : null;
  const isCustom = window === "custom" && sinceDate && !Number.isNaN(sinceDate.getTime());
  const heading = isMorning
    ? `🌙 <b>Resumen nocturno</b> — ${formatDisplayDate(now)}`
    : `🗂 <b>Proyectos nuevos</b> — ${formatDisplayDate(now)}`;
  const subtitle = isMorning
    ? "Proyectos publicados entre las 7:00 p.m. de ayer y el momento del resumen."
    : isCustom
      ? `Proyectos publicados desde el ${formatDisplayDate(sinceDate)}`
      : `${projects.length} ${projects.length === 1 ? "proyecto" : "proyectos"} en ${areasCount} ${areasCount === 1 ? "área" : "áreas"}`;
  const firstHeader = `${heading}\n<i>${subtitle}</i>`;

  const blocks = [];
  for (const area of AREAS) {
    const rows = projects.filter((project) => project.area === area.label);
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
