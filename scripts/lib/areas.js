export const AREAS = [
  { slug: "it-programming", label: "Programación y Tecnología" },
  { slug: "design-multimedia", label: "Diseño y Multimedia" },
  { slug: "writing-translation", label: "Redacción y Traducción" },
];

export const JOBS_BASE_URL = "https://www.workana.com/jobs";

export function areaUrl(slug, page = 1) {
  const base = (process.env.WORKANA_BASE_URL || "https://www.workana.com")
    .replace(/\/+$/, "");
  const url = new URL("/jobs", base);
  url.searchParams.set("category", slug);
  if (page > 1) url.searchParams.set("page", String(page));
  return url.href;
}
