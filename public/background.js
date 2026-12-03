const DEFAULTS = {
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
  channels: [""],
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

const get = (area, keys) => new Promise(resolve => chrome.storage[area].get(keys, resolve));
const set = (area, value) => new Promise(resolve => chrome.storage[area].set(value, resolve));

function extractJsonObject(text, startIndex) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIndex; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(startIndex, i + 1);
    }
  }
  return null;
}

function extractInitialData(html) {
  const markers = ["var ytInitialData = ", "window[\"ytInitialData\"] = ", "ytInitialData = "];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx !== -1) {
      const braceStart = html.indexOf("{", idx + marker.length);
      if (braceStart !== -1) {
        const jsonStr = extractJsonObject(html, braceStart);
        if (jsonStr) return JSON.parse(jsonStr);
      }
    }
  }
  return null;
}

async function handleWatchSeconds(seconds) {
  const today = new Date().toISOString().slice(0, 10);
  const data = await chrome.storage.local.get(["watchSeconds", "dailyWatch"]);
  const dailyWatch = data.dailyWatch || {};
  const delta = Math.max(0, Math.min(60, Number(seconds) || 0));
  if (delta <= 0) return { ok: true };
  dailyWatch[today] = (dailyWatch[today] || 0) + delta;
  await chrome.storage.local.set({
    watchSeconds: (data.watchSeconds || 0) + delta,
    dailyWatch
  });
  return { ok: true };
}

async function handleStartSession(minutesInput) {
  const minutes = Math.max(1, Math.min(240, Number(minutesInput) || 25));
  const now = Date.now();
  const endAt = now + minutes * 60 * 1000;
  await set("sync", { strictMode: true, sessionStartedAt: now, sessionEndAt: endAt });
  return { ok: true, endAt };
}

async function handleEndSession(confirmed) {
  const { sessionEndAt, sessionStartedAt } = await get("sync", ["sessionEndAt", "sessionStartedAt"]);
  if (sessionEndAt && Date.now() < sessionEndAt && !confirmed) {
    return { ok: false, reason: "SESSION_LOCKED" };
  }
  if (sessionStartedAt) {
    const localData = await chrome.storage.local.get(["sessions"]);
    const sessions = Array.isArray(localData.sessions) ? localData.sessions : [];
    sessions.unshift({
      startedAt: sessionStartedAt,
      endedAt: Date.now(),
      completed: Boolean(sessionEndAt && Date.now() >= sessionEndAt)
    });
    await chrome.storage.local.set({ sessions: sessions.slice(0, 50) });
  }
  await set("sync", { strictMode: false, sessionStartedAt: null, sessionEndAt: null });
  return { ok: true };
}

async function handleFetchYouTubeData(playlistId, videoId) {
  let url = null;
  if (playlistId && /^[a-zA-Z0-9_-]{6,100}$/.test(playlistId)) {
    url = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
  } else if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
    url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  } else {
    return { ok: false, error: "Invalid playlist or video identifier." };
  }
  const res = await fetch(url, {
    headers: { "Accept-Language": "en-US,en;q=0.9" }
  });
  if (!res.ok) {
    return { ok: false, error: `YouTube returned HTTP ${res.status}` };
  }
  const html = await res.text();
  const initialData = extractInitialData(html);
  if (!initialData) {
    return { ok: false, error: "Unable to parse YouTube page metadata." };
  }
  return { ok: true, initialData };
}

async function handleOpenWorkspace(message) {
  const params = new URLSearchParams({ mode: "workspace" });
  if (message.courseId) params.set("courseId", message.courseId);
  if (message.importUrl) params.set("import", message.importUrl);
  const targetUrl = chrome.runtime.getURL(`index.html?${params.toString()}`);
  await chrome.tabs.create({ url: targetUrl });
  return { ok: true };
}

async function handleSyncYouTubeWatch(message) {
  const { videoId, playlistId, currentTime, duration, completed } = message;
  if (!videoId) return { ok: false };
  const data = await chrome.storage.local.get(["courses", "recentlyWatched"]);
  const courses = Array.isArray(data.courses) ? data.courses : [];
  let changed = false;
  let matchedCourse = null;
  let matchedLesson = null;

  const nextCourses = courses.map((course) => {
    if (!Array.isArray(course.sections)) return course;
    if (playlistId && course.playlistId && course.playlistId !== playlistId) {
      // Allow matching by videoId even when opened outside playlist URL
    }
    let courseModified = false;
    const nextSections = course.sections.map((sec) => ({
      ...sec,
      lessons: (sec.lessons || []).map((lesson) => {
        if (lesson.videoId !== videoId) return lesson;
        courseModified = true;
        changed = true;
        const pos = Math.max(0, Math.floor(Number(currentTime) || 0));
        const dur = Math.max(0, Math.floor(Number(duration) || 0));
        const nextCompleted = Boolean(lesson.completed || completed);
        const updated = {
          ...lesson,
          lastPositionSec: pos > 0 ? pos : lesson.lastPositionSec || 0,
          durationSeconds: dur > 0 && !lesson.durationSeconds ? dur : lesson.durationSeconds,
          completed: nextCompleted,
          completedAt: nextCompleted ? lesson.completedAt || Date.now() : null
        };
        matchedLesson = updated;
        return updated;
      })
    }));

    if (!courseModified) return course;
    matchedCourse = {
      ...course,
      lastLessonId: matchedLesson.id,
      lastOpenedAt: Date.now(),
      sections: nextSections
    };
    return matchedCourse;
  });

  if (!changed) return { ok: true, matched: false };

  const prevRecent = Array.isArray(data.recentlyWatched) ? data.recentlyWatched : [];
  const filteredRecent = prevRecent.filter(
    (r) => !(r.courseId === matchedCourse.id && r.lessonId === matchedLesson.id)
  );
  const nextRecent = [
    {
      courseId: matchedCourse.id,
      courseTitle: matchedCourse.title,
      lessonId: matchedLesson.id,
      lessonTitle: matchedLesson.title,
      videoId: matchedLesson.videoId,
      thumbnail: matchedLesson.thumbnail,
      timestamp: matchedLesson.lastPositionSec || 0,
      watchedAt: Date.now()
    },
    ...filteredRecent
  ].slice(0, 12);

  await chrome.storage.local.set({
    courses: nextCourses,
    recentlyWatched: nextRecent,
    smpLastYtSyncAt: Date.now()
  });

  return { ok: true, matched: true };
}

async function syncActionBadge(enabledOverride = null) {
  let enabled = enabledOverride;
  if (enabled === null) {
    const data = await get("sync", ["enabled"]);
    enabled = data.enabled !== false;
  }
  await chrome.action.setBadgeText({ text: enabled ? "" : "OFF" }).catch(() => {});
  if (!enabled) {
    await chrome.action.setBadgeBackgroundColor({ color: "#4b5563" }).catch(() => {});
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const current = await get("sync", Object.keys(DEFAULTS));
  const missing = {};
  for (const [key, value] of Object.entries(DEFAULTS)) {
    if (current[key] === undefined) missing[key] = value;
  }
  if (Object.keys(missing).length) await set("sync", missing);
  const existingLocal = await get("local", ["watchSeconds", "dailyWatch", "sessions"]);
  const localPatch = {};
  if (existingLocal.watchSeconds === undefined) localPatch.watchSeconds = 0;
  if (existingLocal.dailyWatch === undefined) localPatch.dailyWatch = {};
  if (existingLocal.sessions === undefined) localPatch.sessions = [];
  if (Object.keys(localPatch).length) await set("local", localPatch);
  await chrome.alarms.create("study-session-check", { periodInMinutes: 1 });
  await syncActionBadge();
});

chrome.runtime.onStartup.addListener(() => {
  syncActionBadge();
});

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name !== "study-session-check") return;
  const { sessionEndAt } = await get("sync", ["sessionEndAt"]);
  if (sessionEndAt && Date.now() >= sessionEndAt) {
    await set("sync", { strictMode: false, sessionEndAt: null, sessionStartedAt: null });
  }
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes?.enabled) {
    syncActionBadge(Boolean(changes.enabled.newValue));
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      if (message?.type === "WATCH_SECONDS") {
        sendResponse(await handleWatchSeconds(message.seconds));
        return;
      }
      if (message?.type === "START_SESSION") {
        sendResponse(await handleStartSession(message.minutes));
        return;
      }
      if (message?.type === "END_SESSION") {
        sendResponse(await handleEndSession(message.confirmed));
        return;
      }
      if (message?.type === "FETCH_YOUTUBE_DATA") {
        sendResponse(await handleFetchYouTubeData(message.playlistId, message.videoId));
        return;
      }
      if (message?.type === "OPEN_WORKSPACE") {
        sendResponse(await handleOpenWorkspace(message));
        return;
      }
      if (message?.type === "SYNC_YOUTUBE_WATCH") {
        sendResponse(await handleSyncYouTubeWatch(message));
        return;
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || "Background worker error" });
    }
  })();
  return true;
});
