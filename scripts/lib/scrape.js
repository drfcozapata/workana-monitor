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

async function assertNotChallenged(page, url, areaLabel) {
  const title = await page.title();
  const selectorCount = await page
    .locator(
      "#challenge-form, #challenge-stage, #cf-challenge-running, iframe[src*='challenges.cloudflare.com']",
    )
    .count();
  let bodyText = "";
  if (!/just a moment/i.test(title) && selectorCount === 0) {
    try {
      bodyText = await page.locator("body").innerText({ timeout: 2000 });
    } catch {
      // La página puede estar navegando; el chequeo de tarjetas fallará luego.
    }
  }
  const hasChallenge =
    /just a moment/i.test(title) ||
    selectorCount > 0 ||
    /(verificaci[oó]n de seguridad|checking your browser before accessing|attention required!\s*\|\s*cloudflare|enable javascript and cookies to continue|este sitio web utiliza un servicio de seguridad para protegerse contra bots)/i.test(
      bodyText,
    );
  if (hasChallenge) {
    throw new Error(
      `Cloudflare bloqueó la navegación en ${areaLabel} (${url}). Si persiste, ejecuta con WORKANA_HEADLESS=false o vuelve a iniciar sesión con \`npm run login\`.`,
    );
  }
}

async function loadCategoryPage(page, area, pageNumber, url) {
  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForTimeout(350 + Math.floor(Math.random() * 200));
      await assertNotChallenged(page, url, area.label);
      await page
        .waitForSelector(".project-item", {
          timeout: pageNumber === 1 ? 8000 : 2500,
        })
        .catch(() => {});
      await page.waitForTimeout(150);
      await assertNotChallenged(page, url, area.label);
      const cards = await extractCards(page);
      if (cards.length > 0 || pageNumber > 1) return cards;
      const snippet = (await page.locator("body").innerText())
        .replace(/\s+/g, " ")
        .slice(0, 250);
      lastError = new Error(
        `No se encontraron proyectos en ${area.label} (${url}). Revisa la sesión de Workana. Vista: ${snippet}`,
      );
    } catch (error) {
      lastError = error;
    }
    if (attempt < 2) await sleep(1200);
  }
  throw lastError;
}

async function scrapeArea(page, area, { now, isKnown }) {
  const collected = [];
  const limit = maxPages();
  for (let pageNumber = 1; pageNumber <= limit; pageNumber += 1) {
    const url = areaUrl(area.slug, pageNumber);
    const cards = await loadCategoryPage(page, area, pageNumber, url);
    if (cards.length === 0) break;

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
    await sleep(200);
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
