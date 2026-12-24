import { describe, expect, it } from "vitest";
import { launchPersistent } from "../../scripts/lib/browser.js";
import { scrapeAll } from "../../scripts/lib/scrape.js";

const runLive = process.env.RUN_LIVE_E2E === "1";

(runLive ? describe : describe.skip)("E2E live Workana", () => {
  it(
    "obtiene proyectos reales de las categorías con los cuatro campos requeridos",
    async () => {
      const previousMaxPages = process.env.WORKANA_MAX_PAGES;
      process.env.WORKANA_MAX_PAGES = "1";
      const context = await launchPersistent();
      try {
        const page = context.pages()[0] || (await context.newPage());
        const projects = await scrapeAll({
          page,
          now: new Date(),
          isKnown: () => false,
        });
        expect(projects.length).toBeGreaterThan(0);
        for (const project of projects) {
          expect(project.title).toBeTruthy();
          expect(project.url).toMatch(/workana\.com\/job\//);
          expect(project.budget).toBeTruthy();
          expect(Number.isInteger(project.proposals)).toBe(true);
          expect(project.proposals).toBeGreaterThanOrEqual(0);
          expect(project.client).toBeTruthy();
          expect(project.client).not.toBe("Cliente no especificado");
          expect(project.area).toBeTruthy();
        }
        const areas = new Set(projects.map((project) => project.area));
        expect(areas.size).toBeGreaterThan(0);
      } finally {
        await context.close();
        if (previousMaxPages === undefined) delete process.env.WORKANA_MAX_PAGES;
        else process.env.WORKANA_MAX_PAGES = previousMaxPages;
      }
    },
    120000,
  );
});
