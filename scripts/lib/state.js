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

export function selectWindow({
  state,
  window,
  now = new Date(),
  runStart = now,
  since = null,
}) {
  const candidates = [];
  const nowMs = now.getTime();
  const runStartMs = new Date(runStart).getTime();
  const nowIso = now.toISOString();
  let customStartMs = null;
  if (window === "custom") {
    customStartMs = new Date(since).getTime();
    if (!Number.isFinite(customStartMs)) {
      throw new Error("La ventana custom requiere un --since válido");
    }
  }

  for (const project of Object.values(state.projects)) {
    if (project.status !== "pending") continue;
    const seenBeforeThisRun =
      new Date(project.firstSeenAt).getTime() < runStartMs - 1000;

    if (window === "custom") {
      if (seenBeforeThisRun) {
        candidates.push(project);
        continue;
      }
      const publishedMs = project.publishedAt
        ? new Date(project.publishedAt).getTime()
        : null;
      if (
        publishedMs !== null &&
        publishedMs >= customStartMs &&
        publishedMs <= nowMs + 5 * 60 * 1000
      ) {
        candidates.push(project);
      } else {
        project.status = "ignored";
        project.ignoredAt = nowIso;
      }
    } else if (window === "hour") {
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

  if (window === "hour") state.meta.lastHourlyRunAt = nowIso;
  if (window === "morning") state.meta.lastMorningRunAt = nowIso;
  if (window === "custom") {
    state.meta.lastHourlyRunAt = nowIso;
    if (!state.meta.initializedAt) state.meta.initializedAt = nowIso;
  }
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
