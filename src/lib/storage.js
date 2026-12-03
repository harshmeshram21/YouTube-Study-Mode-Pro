import {
  SYNC_META_KEY,
  buildSyncPayload,
  extractFromSyncSnapshot,
  mergeLocalAndSynced
} from "./chromeSync.js";

export const DEFAULTS = {
  enabled: true,
  strictMode: false,
  sessionEndAt: null,
  sessionStartedAt: null,
  keywords: [
    "tutorial", "course", "lecture", "html", "css", "javascript", "coding",
    "programming", "python", "java", "dsa", "web development", "explained",
    "full course", "lesson", "react", "angular"
  ],
  blockedKeywords: ["gaming", "prank", "reaction", "challenge", "shorts"],
  channels: ["coding shuttle", "anuj bhaiya"],
  allowedPlaylistIds: [],
  filterMode: "balanced",
  hideHome: true,
  hideShorts: true,
  hideSidebar: true,
  hideComments: true,
  hideEndScreens: true,
  disableAutoplay: true,
  autoAdvance: true,
  defaultPlaybackRate: 1,
  dailyGoalMinutes: 60
};

const WEB_SYNC_KEY = "studyModePro:sync:v2";
const WEB_LOCAL_KEY = "studyModePro:local:v2";

const LOCAL_DEFAULTS = {
  watchSeconds: 0,
  dailyWatch: {},
  sessions: [],
  notes: [],
  bookmarks: [],
  courses: [],
  recentlyWatched: []
};

let syncState = {
  mode: "local", // "extension" | "local"
  status: "idle", // "synced" | "syncing" | "local-only" | "error"
  lastSyncedAt: null,
  bytesUsed: 0,
  quotaBytes: 102400,
  error: ""
};

let pendingTombstones = {
  deletedCourses: {},
  deletedNotes: {},
  deletedBookmarks: {}
};

let pushTimer = null;
let lastSyncWriteAt = 0;

function hasDirectChromeStorage() {
  return typeof chrome !== "undefined" && Boolean(chrome.storage?.sync);
}

export async function detectChromeConnection() {
  if (hasDirectChromeStorage()) {
    syncState.mode = "extension";
    return "extension";
  }
  syncState.mode = "local";
  return "local";
}

async function rawStorageGet(area, keys = null) {
  const mode = await detectChromeConnection();
  if (mode === "extension") {
    return chrome.storage[area].get(keys);
  }
  const webKey = area === "sync" ? WEB_SYNC_KEY : WEB_LOCAL_KEY;
  const fallback = area === "sync" ? DEFAULTS : LOCAL_DEFAULTS;
  const full = readWebStore(webKey, fallback);
  if (!keys) return full;
  const list = Array.isArray(keys) ? keys : [keys];
  const out = {};
  for (const k of list) out[k] = full[k];
  return out;
}

async function rawStorageSet(area, items) {
  const mode = await detectChromeConnection();
  if (mode === "extension") {
    await chrome.storage[area].set(items);
    return;
  }
  const webKey = area === "sync" ? WEB_SYNC_KEY : WEB_LOCAL_KEY;
  writeWebStore(webKey, items);
  window.dispatchEvent(new CustomEvent("study-storage-change", { detail: { area } }));
}

async function rawStorageRemove(area, keys) {
  if (!keys || !keys.length) return;
  const mode = await detectChromeConnection();
  if (mode === "extension") {
    await chrome.storage[area].remove(keys);
  }
}

async function fetchSyncBytesInUse() {
  const mode = await detectChromeConnection();
  if (mode === "extension") {
    const bytes = await new Promise((resolve) => {
      if (chrome.storage.sync.getBytesInUse) {
        chrome.storage.sync.getBytesInUse(null, resolve);
      } else {
        resolve(0);
      }
    });
    return { bytes, quota: chrome.storage.sync.QUOTA_BYTES || 102400 };
  }
  return { bytes: 0, quota: 102400 };
}

function readWebStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}

function writeWebStore(key, patch) {
  const current = readWebStore(key, {});
  const next = { ...current, ...patch };
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}

function updateSyncStatus(patch) {
  syncState = { ...syncState, ...patch };
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("study-sync-status", { detail: syncState }));
  }
}

export function getChromeSyncStatus() {
  return { ...syncState };
}

export function markDeletedRecord(type, id) {
  if (!id) return;
  const now = Date.now();
  if (type === "course") pendingTombstones.deletedCourses[id] = now;
  if (type === "note") pendingTombstones.deletedNotes[id] = now;
  if (type === "bookmark") pendingTombstones.deletedBookmarks[id] = now;
}

export async function getSettings() {
  const keys = Object.keys(DEFAULTS);
  const data = await rawStorageGet("sync", keys);
  return { ...DEFAULTS, ...data };
}

export async function saveSettings(patch) {
  await rawStorageSet("sync", patch);
}

export async function getLocal(keys) {
  return rawStorageGet("local", keys);
}

export async function saveLocal(value, options = {}) {
  await rawStorageSet("local", value);
  const touchesSyncedDomain =
    "courses" in value ||
    "notes" in value ||
    "bookmarks" in value ||
    "dailyWatch" in value ||
    "watchSeconds" in value ||
    "recentlyWatched" in value ||
    "sessions" in value;

  if (touchesSyncedDomain && !options.skipChromeSync) {
    if (options.immediate) {
      await pushToChromeSync();
    } else {
      scheduleChromeSyncPush();
    }
  }
}

export function scheduleChromeSyncPush() {
  if (pushTimer) clearTimeout(pushTimer);
  const elapsed = Date.now() - lastSyncWriteAt;
  const delay = elapsed > 12000 ? 600 : 8000;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    pushToChromeSync().catch(() => {});
  }, delay);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => {
    if (pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
      pushToChromeSync().catch(() => {});
    }
  });
}

export async function pushToChromeSync() {
  const mode = await detectChromeConnection();
  if (mode === "local") {
    updateSyncStatus({ mode: "local", status: "local-only" });
    return getChromeSyncStatus();
  }

  try {
    updateSyncStatus({ mode, status: "syncing", error: "" });
    const [localData, prevSyncMetaWrap] = await Promise.all([
      rawStorageGet("local", Object.keys(LOCAL_DEFAULTS)),
      rawStorageGet("sync", [SYNC_META_KEY])
    ]);
    const normalizedLocal = { ...LOCAL_DEFAULTS, ...localData };
    const prevMeta = prevSyncMetaWrap?.[SYNC_META_KEY] || {};

    const { toSet, toRemove, estimatedBytes, quotaBytes } = buildSyncPayload(
      normalizedLocal,
      prevMeta,
      pendingTombstones
    );

    lastSyncWriteAt = Date.now();
    await rawStorageSet("sync", toSet);
    if (toRemove.length) {
      await rawStorageRemove("sync", toRemove);
    }

    pendingTombstones = { deletedCourses: {}, deletedNotes: {}, deletedBookmarks: {} };
    lastSyncWriteAt = Date.now();
    const usage = await fetchSyncBytesInUse().catch(() => ({ bytes: estimatedBytes, quota: quotaBytes }));

    updateSyncStatus({
      mode,
      status: "synced",
      lastSyncedAt: Date.now(),
      bytesUsed: usage.bytes || estimatedBytes,
      quotaBytes: usage.quota || quotaBytes,
      error: ""
    });
  } catch (err) {
    updateSyncStatus({
      mode,
      status: "error",
      error: err?.message || "Chrome Sync write failed."
    });
  }

  return getChromeSyncStatus();
}

export async function pullAndMergeFromChromeSync() {
  const mode = await detectChromeConnection();
  if (mode === "local") {
    updateSyncStatus({ mode: "local", status: "local-only" });
    return null;
  }

  try {
    updateSyncStatus({ mode, status: "syncing", error: "" });
    const [allSync, localData] = await Promise.all([
      rawStorageGet("sync", null),
      rawStorageGet("local", Object.keys(LOCAL_DEFAULTS))
    ]);

    const normalizedLocal = { ...LOCAL_DEFAULTS, ...localData };

    const syncedSnapshot = extractFromSyncSnapshot(allSync);
    if (syncedSnapshot) {
      const merged = mergeLocalAndSynced(normalizedLocal, syncedSnapshot);
      await rawStorageSet("local", merged);

      const allowedIds = [...new Set((merged.courses || []).map((c) => c.playlistId).filter(Boolean))];
      const prevAllowed = Array.isArray(allSync.allowedPlaylistIds) ? allSync.allowedPlaylistIds : [];
      if (JSON.stringify(allowedIds) !== JSON.stringify(prevAllowed)) {
        lastSyncWriteAt = Date.now();
        await rawStorageSet("sync", { allowedPlaylistIds: allowedIds });
      }
    } else if (
      normalizedLocal.courses?.length ||
      normalizedLocal.notes?.length ||
      normalizedLocal.watchSeconds > 0
    ) {
      // First-time push of existing local data into Chrome Sync
      await rawStorageSet("local", normalizedLocal);
      await pushToChromeSync();
    }

    const usage = await fetchSyncBytesInUse().catch(() => ({ bytes: 0, quota: 102400 }));
    updateSyncStatus({
      mode,
      status: "synced",
      lastSyncedAt: Date.now(),
      bytesUsed: usage.bytes || 0,
      quotaBytes: usage.quota || 102400,
      error: ""
    });
    return getChromeSyncStatus();
  } catch (err) {
    updateSyncStatus({
      mode,
      status: "error",
      error: err?.message || "Failed to read Chrome Sync."
    });
    return getChromeSyncStatus();
  }
}

export function isRecentSyncWrite() {
  return Date.now() - lastSyncWriteAt < 2500;
}

export async function forceChromeSync() {
  await pullAndMergeFromChromeSync();
  return pushToChromeSync();
}

export async function exportAllData() {
  const [settings, local] = await Promise.all([
    getSettings(),
    getLocal(Object.keys(LOCAL_DEFAULTS))
  ]);
  return {
    app: "YouTube Study Mode Pro",
    version: 2,
    exportedAt: new Date().toISOString(),
    settings,
    local: {
      ...LOCAL_DEFAULTS,
      ...local,
      courses: Array.isArray(local.courses) ? local.courses.map(normalizeCourse).filter(Boolean) : []
    }
  };
}

export function summarizeBackupPayload(payload) {
  if (!payload || typeof payload !== "object" || !payload.local || typeof payload.local !== "object") {
    throw new Error("Invalid Study Mode Pro backup file.");
  }
  const courses = Array.isArray(payload.local.courses)
    ? payload.local.courses.map(normalizeCourse).filter(Boolean)
    : [];
  const notes = Array.isArray(payload.local.notes) ? payload.local.notes : [];
  const bookmarks = Array.isArray(payload.local.bookmarks) ? payload.local.bookmarks : [];
  const watchSeconds = Number(payload.local.watchSeconds) || 0;
  const completedLessons = courses.reduce(
    (sum, c) => sum + flattenLessons(c).filter((l) => l.completed).length,
    0
  );
  return {
    exportedAt: payload.exportedAt || null,
    coursesCount: courses.length,
    notesCount: notes.length,
    bookmarksCount: bookmarks.length,
    completedLessons,
    watchSeconds
  };
}

export async function importAllData(payload, { mode = "merge" } = {}) {
  const summary = summarizeBackupPayload(payload);
  const incomingCourses = Array.isArray(payload.local.courses)
    ? payload.local.courses.map(normalizeCourse).filter(Boolean)
    : [];
  const incomingLocal = {
    ...LOCAL_DEFAULTS,
    ...payload.local,
    courses: incomingCourses
  };

  let nextLocal;
  if (mode === "replace") {
    nextLocal = incomingLocal;
    pendingTombstones = { deletedCourses: {}, deletedNotes: {}, deletedBookmarks: {} };
  } else {
    const currentLocal = { ...LOCAL_DEFAULTS, ...(await getLocal(Object.keys(LOCAL_DEFAULTS))) };
    nextLocal = mergeLocalAndSynced(
      {
        ...currentLocal,
        courses: Array.isArray(currentLocal.courses)
          ? currentLocal.courses.map(normalizeCourse).filter(Boolean)
          : []
      },
      {
        ...incomingLocal,
        meta: {}
      }
    );
  }

  await rawStorageSet("local", nextLocal);

  const allowedIds = [...new Set((nextLocal.courses || []).map((c) => c.playlistId).filter(Boolean))];
  const syncPatch = { allowedPlaylistIds: allowedIds };
  if (payload.settings && typeof payload.settings === "object") {
    for (const k of Object.keys(DEFAULTS)) {
      if (k !== "allowedPlaylistIds" && k in payload.settings) {
        syncPatch[k] = payload.settings[k];
      }
    }
  }
  await rawStorageSet("sync", syncPatch);
  await pushToChromeSync();
  return summary;
}

export async function sendBackground(message) {
  const mode = await detectChromeConnection();
  if (mode === "extension") {
    return chrome.runtime.sendMessage(message);
  }

  // Standalone web simulation when Chrome extension is not installed
  if (message?.type === "START_SESSION") {
    const minutes = Math.max(1, Math.min(240, Number(message.minutes) || 25));
    const now = Date.now();
    const endAt = now + minutes * 60 * 1000;
    await saveSettings({ strictMode: true, sessionStartedAt: now, sessionEndAt: endAt });
    return { ok: true, endAt };
  }

  if (message?.type === "END_SESSION") {
    const settings = await getSettings();
    if (settings.sessionEndAt && Date.now() < settings.sessionEndAt && !message.confirmed) {
      return { ok: false, reason: "SESSION_LOCKED" };
    }
    if (settings.sessionStartedAt) {
      const localData = await getLocal(["sessions"]);
      const sessions = Array.isArray(localData.sessions) ? localData.sessions : [];
      sessions.unshift({
        startedAt: settings.sessionStartedAt,
        endedAt: Date.now(),
        completed: Boolean(settings.sessionEndAt && Date.now() >= settings.sessionEndAt)
      });
      await saveLocal({ sessions: sessions.slice(0, 50) }, { immediate: true });
    }
    await saveSettings({ strictMode: false, sessionStartedAt: null, sessionEndAt: null });
    return { ok: true };
  }

  if (message?.type === "WATCH_SECONDS") {
    const today = toDateKey(new Date());
    const data = await getLocal(["watchSeconds", "dailyWatch"]);
    const dailyWatch = { ...(data.dailyWatch || {}) };
    const delta = Math.max(0, Math.min(60, Number(message.seconds) || 0));
    dailyWatch[today] = (dailyWatch[today] || 0) + delta;
    await saveLocal({
      watchSeconds: (data.watchSeconds || 0) + delta,
      dailyWatch
    });
    return { ok: true };
  }

  throw new Error("Unsupported background message.");
}

export async function openFullWorkspaceTab(params = {}) {
  const mode = await detectChromeConnection();
  if (mode === "extension") {
    await sendBackground({ type: "OPEN_WORKSPACE", ...params });
  }
}

export function normalizeCourse(course) {
  if (!course) return null;
  if (Array.isArray(course.sections) && course.sections.length) {
    return {
      objectives: [],
      resources: [],
      description: "",
      sequentialLock: false,
      ...course
    };
  }

  const fallbackVideoId = (() => {
    try {
      return new URL(course.url || "").searchParams.get("v") || "";
    } catch {
      return "";
    }
  })();

  return {
    id: course.id || crypto.randomUUID(),
    title: course.title || "Untitled Course",
    playlistId: course.playlistId || "",
    url: course.url || "",
    instructor: course.instructor || "YouTube Course",
    subject: course.subject || "Web Development",
    thumbnail: fallbackVideoId ? `https://i.ytimg.com/vi/${fallbackVideoId}/hqdefault.jpg` : "",
    description: course.description || "Sync this playlist to load all course modules and video lessons.",
    objectives: course.objectives || [],
    resources: course.resources || (course.url ? [{ id: crypto.randomUUID(), title: "YouTube Playlist", url: course.url }] : []),
    sequentialLock: false,
    createdAt: course.createdAt || Date.now(),
    lastOpenedAt: course.lastOpenedAt || course.createdAt || Date.now(),
    lastLessonId: fallbackVideoId || "",
    sections: fallbackVideoId
      ? [
          {
            id: crypto.randomUUID(),
            title: "Module 1 · Course Curriculum",
            lessons: [
              {
                id: fallbackVideoId,
                videoId: fallbackVideoId,
                title: course.title || "Course Video",
                instructor: course.instructor || "YouTube",
                durationText: "",
                durationSeconds: 0,
                thumbnail: `https://i.ytimg.com/vi/${fallbackVideoId}/hqdefault.jpg`,
                completed: false,
                completedAt: null,
                bookmarked: false,
                lastPositionSec: 0,
                watchedSeconds: 0,
                unavailable: false
              }
            ]
          }
        ]
      : []
  };
}

export function flattenLessons(course) {
  if (!course?.sections) return [];
  const list = [];
  for (const section of course.sections) {
    for (const lesson of section.lessons || []) {
      list.push({ ...lesson, sectionId: section.id, sectionTitle: section.title });
    }
  }
  return list;
}

export function getCourseStats(course) {
  const lessons = flattenLessons(course);
  const playable = lessons.filter((l) => !l.unavailable);
  const completedCount = playable.filter((l) => l.completed).length;
  const totalCount = playable.length;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const totalSeconds = playable.reduce((sum, l) => sum + (Number(l.durationSeconds) || 0), 0);
  const lastLesson =
    lessons.find((l) => l.id === course?.lastLessonId && !l.unavailable) ||
    playable.find((l) => !l.completed) ||
    playable[0] ||
    null;

  return {
    totalCount,
    completedCount,
    percent,
    totalSeconds,
    isCompleted: totalCount > 0 && completedCount === totalCount,
    lastLesson
  };
}

export function isLessonLocked(course, lessonId) {
  if (!course?.sequentialLock) return false;
  const playable = flattenLessons(course).filter((l) => !l.unavailable);
  const idx = playable.findIndex((l) => l.id === lessonId);
  if (idx <= 0) return false;
  return !playable[idx - 1].completed;
}

export function toDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function computeStreak(dailyWatch = {}) {
  const minThresholdSeconds = 60;
  const activeDates = new Set(
    Object.entries(dailyWatch)
      .filter(([, secs]) => (Number(secs) || 0) >= minThresholdSeconds)
      .map(([k]) => k)
  );

  let currentStreak = 0;
  const cursor = new Date();
  if (!activeDates.has(toDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (activeDates.has(toDateKey(cursor))) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  const sorted = [...activeDates].sort();
  let bestStreak = 0;
  let run = 0;
  let prevTime = null;
  for (const key of sorted) {
    const t = new Date(`${key}T00:00:00`).getTime();
    if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prevTime = t;
  }

  return { currentStreak, bestStreak: Math.max(bestStreak, currentStreak) };
}

export function computeTimeStats(dailyWatch = {}, totalWatchSeconds = 0) {
  const todayKey = toDateKey(new Date());
  const todaySeconds = Number(dailyWatch[todayKey]) || 0;

  const last7Days = [];
  let weekSeconds = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = toDateKey(d);
    const seconds = Number(dailyWatch[key]) || 0;
    weekSeconds += seconds;
    last7Days.push({
      key,
      label: d.toLocaleDateString(undefined, { weekday: "short" }),
      dateLabel: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      seconds
    });
  }

  const last30Days = [];
  let monthSeconds = 0;
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = toDateKey(d);
    const seconds = Number(dailyWatch[key]) || 0;
    monthSeconds += seconds;
    last30Days.push({
      key,
      dateLabel: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      seconds
    });
  }

  const fallbackTotal = Object.values(dailyWatch).reduce((sum, v) => sum + (Number(v) || 0), 0);

  return {
    todaySeconds,
    weekSeconds,
    monthSeconds,
    totalSeconds: Math.max(Number(totalWatchSeconds) || 0, fallbackTotal),
    last7Days,
    last30Days
  };
}
