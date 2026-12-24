import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

function readWorkflow(name) {
  return JSON.parse(
    fs.readFileSync(path.join(projectRoot, "workflows", name), "utf8"),
  );
}

function nodeByType(workflow, type) {
  return workflow.nodes.find((node) => node.type === type);
}

describe("E2E configuración de workflows n8n", () => {
  for (const [file, windowName, expression] of [
    ["workana-hourly.json", "hour", "0 9-19 * * *"],
    ["workana-morning.json", "morning", "30 8 * * *"],
  ]) {
    it(`${file} programa ${expression} y escanea --window=${windowName}`, () => {
      const workflow = readWorkflow(file);
      expect(workflow.active).toBe(true);
      expect(workflow.settings.timezone).toBe("America/Caracas");
      const trigger = nodeByType(workflow, "n8n-nodes-base.scheduleTrigger");
      expect(trigger.parameters.rule.interval[0]).toMatchObject({
        field: "cronExpression",
        expression,
      });
      const scan = workflow.nodes.find((node) =>
        node.parameters?.command?.includes("scan-workana.js"),
      );
      expect(scan.parameters.command).toContain(`--window=${windowName}`);
      const telegram = nodeByType(workflow, "n8n-nodes-base.telegram");
      expect(telegram.parameters.chatId).toBe("={{ $env.TELEGRAM_CHAT_ID }}");
      expect(telegram.parameters.additionalFields.parse_mode).toBe("HTML");
      expect(telegram.credentials.telegramApi.id).toBeTruthy();
      const code = nodeByType(workflow, "n8n-nodes-base.code");
      const commit = workflow.nodes.find((node) =>
        node.parameters?.command?.includes("commit-run.js"),
      );
      expect(commit.executeOnce).toBe(true);
      expect(workflow.connections[scan.name].main[0][0].node).toBe(code.name);
      expect(workflow.connections[code.name].main[0][0].node).toBe(
        telegram.name,
      );
      expect(workflow.connections[telegram.name].main[0][0].node).toBe(
        commit.name,
      );
    });
  }

  it("workana-error.json tiene Error Trigger y notificación por Telegram", () => {
    const workflow = readWorkflow("workana-error.json");
    expect(workflow.active).toBe(true);
    expect(
      nodeByType(workflow, "n8n-nodes-base.errorTrigger"),
    ).toBeDefined();
    const telegram = nodeByType(workflow, "n8n-nodes-base.telegram");
    expect(telegram.parameters.chatId).toBe("={{ $env.TELEGRAM_CHAT_ID }}");
    expect(telegram.credentials.telegramApi.id).toBeTruthy();
  });

  it("no incluye el chat_id literal en ningún workflow versionado", () => {
    for (const file of [
      "workana-hourly.json",
      "workana-morning.json",
      "workana-error.json",
    ]) {
      const raw = fs.readFileSync(
        path.join(projectRoot, "workflows", file),
        "utf8",
      );
      expect(raw).not.toMatch(/"chatId"\s*:\s*"\d+"/);
    }
  });
});
