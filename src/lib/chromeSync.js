const textEncoder = new TextEncoder();

export const SYNC_PREFIX = "smp_";
export const SYNC_META_KEY = "smp_meta";
export const SYNC_STATS_KEY = "smp_stats";
const MAX_ITEM_BYTES = 7200; // Strictly under Chrome's 8,192-byte QUOTA_BYTES_PER_ITEM
const MAX_TOTAL_QUOTA = 102400; // Chrome QUOTA_BYTES = 100 KB

function utf8Bytes(str) {
  return textEncoder.encode(str).length;
}

export function chunkJsonForSync(keyPrefix, value) {
  const json = JSON.stringify(value);
  const chunks = [];
  let cursor = 0;

  while (cursor < json.length) {
    const chunkKey = `${keyPrefix}_${chunks.length}`;
    let end = Math.min(json.length, cursor + 6000);
    // Avoid splitting inside a UTF-16 surrogate pair
    if (end < json.length && json.charCodeAt(end - 1) >= 0xd800 && json.charCodeAt(end - 1) <= 0xdbff) {
      end -= 1;
    }
    let slice = json.slice(cursor, end);
    while (
      slice.length > 1 &&
      utf8Bytes(chunkKey) + utf8Bytes(JSON.stringify(slice)) > MAX_ITEM_BYTES
    ) {
      end = cursor + Math.max(1, Math.floor(slice.length * 0.8));
      if (end < json.length && json.charCodeAt(end - 1) >= 0xd800 && json.charCodeAt(end - 1) <= 0xdbff) {
        end -= 1;
      }
      slice = json.slice(cursor, end);
    }
    chunks.push([chunkKey, slice]);
    cursor = end;
  }

  return chunks;
}

export function reassembleChunks(syncData, keyPrefix, count) {
  if (!count || count <= 0) return null;
  let joined = "";
  for (let i = 0; i < count; i++) {
    const part = syncData[`${keyPrefix}_${i}`];
    if (typeof part !== "string") return null;
    joined += part;
  }
  try {
    return JSON.parse(joined);
  } catch {
    return null;
  }
}

export function encodeCourse(course) {
  return {
    id: course.id,
    t: course.title,
    pid: course.playlistId || "",
    u: course.url || "",
    i: course.instructor || "",
    s: course.subject || "",
    d: String(course.description || "").slice(0, 500),
    sl: course.sequentialLock ? 1 : 0,
    ca: course.createdAt || 0,
    lo: course.lastOpenedAt || 0,
    ll: course.lastLessonId || "",
    obj: (course.objectives || []).map((o) =>
      typeof o === "string" ? [o, 0] : [o.text, o.done ? 1 : 0, o.id || ""]
    ),
    res: (course.resources || []).map((r) => [r.title, r.url, r.id || ""]),
    sec: (course.sections || []).map((sec) => ({
      id: sec.id,
      t: sec.title,
      l: (sec.lessons || []).map((l) => [
        l.id,
        l.videoId || "",
        l.title || "",
        l.durationSeconds || 0,
        l.completed ? 1 : 0,
        l.completedAt || 0,
        l.bookmarked ? 1 : 0,
        Math.floor(l.lastPositionSec || 0),
        l.unavailable ? 1 : 0
      ])
    }))
  };
}

export function decodeCourse(compact) {
  if (!compact || !compact.id) return null;
  const sections = (compact.sec || []).map((sec) => ({
    id: sec.id,
    title: sec.t,
    lessons: (sec.l || []).map((tuple) => {
      const [id, videoId, title, durSec, completed, completedAt, bookmarked, lastPos, unavailable] = tuple;
      return {
        id,
        videoId: videoId || "",
        title: title || "Untitled lesson",
        instructor: compact.i || "",
        durationText: durSec > 0 ? formatSecAsClock(durSec) : "",
        durationSeconds: Number(durSec) || 0,
        thumbnail: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "",
        completed: Boolean(completed),
        completedAt: completedAt || null,
        bookmarked: Boolean(bookmarked),
        lastPositionSec: Number(lastPos) || 0,
        watchedSeconds: 0,
        unavailable: Boolean(unavailable)
      };
    })
  }));

  const firstPlayable = sections.flatMap((s) => s.lessons).find((l) => l.videoId && !l.unavailable);

  return {
    id: compact.id,
    title: compact.t || "Untitled Course",
    playlistId: compact.pid || "",
    url: compact.u || "",
    instructor: compact.i || "YouTube Instructor",
    subject: compact.s || "Web Development",
    thumbnail: firstPlayable?.thumbnail || "",
    description: compact.d || "",
    sequentialLock: Boolean(compact.sl),
    createdAt: compact.ca || Date.now(),
    lastOpenedAt: compact.lo || compact.ca || Date.now(),
    lastLessonId: compact.ll || firstPlayable?.id || "",
    objectives: (compact.obj || []).map((o, idx) => ({
      id: o[2] || `obj-${idx}`,
      text: o[0] || "",
      done: Boolean(o[1])
    })),
    resources: (compact.res || []).map((r, idx) => ({
      id: r[2] || `res-${idx}`,
      title: r[0] || "Resource",
      url: r[1] || ""
    })),
    sections
  };
}

function formatSecAsClock(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function encodeNotes(notes = []) {
  return notes.slice(0, 150).map((n) => ({
    id: n.id,
    cid: n.courseId || "",
    ct: n.courseTitle || "",
    lid: n.lessonId || "",
    lt: n.lessonTitle || n.title || "",
    vid: n.videoId || "",
    ts: Math.floor(n.timestamp || 0),
    b: n.body || "",
    ca: n.createdAt || 0,
    ua: n.updatedAt || n.createdAt || 0
  }));
}

export function decodeNotes(items = []) {
  if (!Array.isArray(items)) return [];
  return items.map((n) => ({
    id: n.id,
    courseId: n.cid || "",
    courseTitle: n.ct || "",
    lessonId: n.lid || "",
    lessonTitle: n.lt || "",
    videoId: n.vid || "",
    title: n.lt || "",
    url: n.vid ? `https://www.youtube.com/watch?v=${n.vid}&t=${n.ts || 0}s` : "",
    timestamp: Number(n.ts) || 0,
    body: n.b || "",
    createdAt: n.ca || Date.now(),
    updatedAt: n.ua || n.ca || Date.now()
  }));
}

export function encodeBookmarks(bookmarks = []) {
  return bookmarks.slice(0, 120).map((b) => ({
    id: b.id,
    cid: b.courseId || "",
    lid: b.lessonId || "",
    lt: b.lessonTitle || "",
    vid: b.videoId || "",
    ts: Math.floor(b.timestamp || 0),
    lbl: b.label || "",
    ca: b.createdAt || 0
  }));
}

export function decodeBookmarks(items = []) {
  if (!Array.isArray(items)) return [];
  return items.map((b) => ({
    id: b.id,
    courseId: b.cid || "",
    lessonId: b.lid || "",
    lessonTitle: b.lt || "",
    videoId: b.vid || "",
    timestamp: Number(b.ts) || 0,
    label: b.lbl || "",
    createdAt: b.ca || Date.now()
  }));
}

export function encodeStats(localData) {
  const dwEntries = Object.entries(localData.dailyWatch || {})
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 90);
  const dailyWatch = Object.fromEntries(dwEntries);

  const recents = (localData.recentlyWatched || []).slice(0, 10).map((r) => [
    r.courseId,
    r.courseTitle,
    r.lessonId,
    r.lessonTitle,
    r.videoId || "",
    Math.floor(r.timestamp || 0),
    r.watchedAt || 0
  ]);

  const sessions = (localData.sessions || []).slice(0, 20).map((s) => [
    s.startedAt || 0,
    s.endedAt || 0,
    s.completed ? 1 : 0
  ]);

  return {
    ws: localData.watchSeconds || 0,
    dw: dailyWatch,
    rw: recents,
    ss: sessions
  };
}

export function decodeStats(compact) {
  if (!compact || typeof compact !== "object") {
    return { watchSeconds: 0, dailyWatch: {}, recentlyWatched: [], sessions: [] };
  }
  return {
    watchSeconds: Number(compact.ws) || 0,
    dailyWatch: compact.dw || {},
    recentlyWatched: (compact.rw || []).map((r) => ({
      courseId: r[0],
      courseTitle: r[1],
      lessonId: r[2],
      lessonTitle: r[3],
      videoId: r[4] || "",
      thumbnail: r[4] ? `https://i.ytimg.com/vi/${r[4]}/hqdefault.jpg` : "",
      timestamp: Number(r[5]) || 0,
      watchedAt: Number(r[6]) || 0
    })),
    sessions: (compact.ss || []).map((s) => ({
      startedAt: s[0],
      endedAt: s[1],
      completed: Boolean(s[2])
    }))
  };
}

export function buildSyncPayload(localData, prevMeta = {}, tombstones = {}) {
  const meta = {
    v: 2,
    updatedAt: Date.now(),
    courseIds: [],
    courseChunks: {},
    noteChunks: 0,
    bookmarkChunks: 0,
    deletedCourses: pruneTombstones({ ...(prevMeta.deletedCourses || {}), ...(tombstones.deletedCourses || {}) }, 30),
    deletedNotes: pruneTombstones({ ...(prevMeta.deletedNotes || {}), ...(tombstones.deletedNotes || {}) }, 50),
    deletedBookmarks: pruneTombstones({ ...(prevMeta.deletedBookmarks || {}), ...(tombstones.deletedBookmarks || {}) }, 50)
  };

  const toSet = {};

  for (const course of localData.courses || []) {
    if (!course?.id) continue;
    // If recreated after deletion, drop tombstone
    if (meta.deletedCourses[course.id] && (course.createdAt || 0) >= meta.deletedCourses[course.id]) {
      delete meta.deletedCourses[course.id];
    }
    const chunks = chunkJsonForSync(`smp_c_${course.id}`, encodeCourse(course));
    meta.courseIds.push(course.id);
    meta.courseChunks[course.id] = chunks.length;
    for (const [k, v] of chunks) toSet[k] = v;
  }

  const noteChunks = chunkJsonForSync("smp_n", encodeNotes(localData.notes || []));
  meta.noteChunks = noteChunks.length;
  for (const [k, v] of noteChunks) toSet[k] = v;

  const bmChunks = chunkJsonForSync("smp_b", encodeBookmarks(localData.bookmarks || []));
  meta.bookmarkChunks = bmChunks.length;
  for (const [k, v] of bmChunks) toSet[k] = v;

  toSet[SYNC_STATS_KEY] = encodeStats(localData);
  toSet[SYNC_META_KEY] = meta;

  const toRemove = [];
  for (const oldId of prevMeta.courseIds || []) {
    const oldCount = prevMeta.courseChunks?.[oldId] || 0;
    const newCount = meta.courseChunks[oldId] || 0;
    for (let i = newCount; i < oldCount; i++) {
      toRemove.push(`smp_c_${oldId}_${i}`);
    }
  }
  for (let i = meta.noteChunks; i < (prevMeta.noteChunks || 0); i++) {
    toRemove.push(`smp_n_${i}`);
  }
  for (let i = meta.bookmarkChunks; i < (prevMeta.bookmarkChunks || 0); i++) {
    toRemove.push(`smp_b_${i}`);
  }

  const estimatedBytes = Object.entries(toSet).reduce(
    (sum, [k, v]) => sum + utf8Bytes(k) + utf8Bytes(JSON.stringify(v)),
    0
  );

  return { toSet, toRemove, meta, estimatedBytes, quotaBytes: MAX_TOTAL_QUOTA };
}

function pruneTombstones(obj, maxCount) {
  const entries = Object.entries(obj || {})
    .sort(([, a], [, b]) => b - a)
    .slice(0, maxCount);
  return Object.fromEntries(entries);
}

export function extractFromSyncSnapshot(syncAll = {}) {
  const meta = syncAll[SYNC_META_KEY];
  if (!meta || meta.v !== 2) return null;

  const courses = [];
  for (const courseId of meta.courseIds || []) {
    const count = meta.courseChunks?.[courseId] || 0;
    const raw = reassembleChunks(syncAll, `smp_c_${courseId}`, count);
    const decoded = decodeCourse(raw);
    if (decoded) courses.push(decoded);
  }

  const notesRaw = meta.noteChunks > 0 ? reassembleChunks(syncAll, "smp_n", meta.noteChunks) : [];
  const bmRaw = meta.bookmarkChunks > 0 ? reassembleChunks(syncAll, "smp_b", meta.bookmarkChunks) : [];
  const stats = decodeStats(syncAll[SYNC_STATS_KEY]);

  return {
    meta,
    courses,
    notes: decodeNotes(notesRaw || []),
    bookmarks: decodeBookmarks(bmRaw || []),
    ...stats
  };
}

export function mergeLocalAndSynced(localData, syncedSnapshot) {
  if (!syncedSnapshot) return localData;
  const meta = syncedSnapshot.meta || {};
  const delCourses = meta.deletedCourses || {};
  const delNotes = meta.deletedNotes || {};
  const delBookmarks = meta.deletedBookmarks || {};

  // Merge courses
  const courseMap = new Map();
  for (const sc of syncedSnapshot.courses || []) {
    const delAt = delCourses[sc.id];
    if (delAt && (sc.createdAt || 0) < delAt) continue;
    courseMap.set(sc.id, sc);
  }
  for (const lc of localData.courses || []) {
    const delAt = delCourses[lc.id];
    if (delAt && (lc.createdAt || 0) < delAt) continue;
    const existing = courseMap.get(lc.id);
    if (!existing) {
      courseMap.set(lc.id, lc);
    } else {
      courseMap.set(lc.id, mergeSingleCourse(lc, existing));
    }
  }

  // Merge notes
  const noteMap = new Map();
  for (const n of [...(syncedSnapshot.notes || []), ...(localData.notes || [])]) {
    const delAt = delNotes[n.id];
    if (delAt && (n.createdAt || 0) < delAt) continue;
    const prev = noteMap.get(n.id);
    if (!prev || (n.updatedAt || n.createdAt || 0) >= (prev.updatedAt || prev.createdAt || 0)) {
      noteMap.set(n.id, n);
    }
  }

  // Merge bookmarks
  const bmMap = new Map();
  for (const b of [...(syncedSnapshot.bookmarks || []), ...(localData.bookmarks || [])]) {
    const delAt = delBookmarks[b.id];
    if (delAt && (b.createdAt || 0) < delAt) continue;
    if (!bmMap.has(b.id)) bmMap.set(b.id, b);
  }

  // Merge dailyWatch
  const dailyWatch = { ...(syncedSnapshot.dailyWatch || {}) };
  for (const [day, secs] of Object.entries(localData.dailyWatch || {})) {
    dailyWatch[day] = Math.max(Number(dailyWatch[day]) || 0, Number(secs) || 0);
  }
  const dwSum = Object.values(dailyWatch).reduce((sum, s) => sum + (Number(s) || 0), 0);
  const watchSeconds = Math.max(
    Number(localData.watchSeconds) || 0,
    Number(syncedSnapshot.watchSeconds) || 0,
    dwSum
  );

  // Merge recents
  const recentMap = new Map();
  for (const r of [...(localData.recentlyWatched || []), ...(syncedSnapshot.recentlyWatched || [])]) {
    if (!r?.courseId || !r?.lessonId) continue;
    const key = `${r.courseId}:${r.lessonId}`;
    const prev = recentMap.get(key);
    if (!prev || (r.watchedAt || 0) > (prev.watchedAt || 0)) {
      recentMap.set(key, r);
    }
  }
  const recentlyWatched = Array.from(recentMap.values())
    .sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0))
    .slice(0, 12);

  // Merge sessions
  const sessionMap = new Map();
  for (const s of [...(localData.sessions || []), ...(syncedSnapshot.sessions || [])]) {
    if (s?.startedAt) sessionMap.set(s.startedAt, s);
  }
  const sessions = Array.from(sessionMap.values())
    .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0))
    .slice(0, 50);

  return {
    courses: Array.from(courseMap.values()).sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0)),
    notes: Array.from(noteMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    bookmarks: Array.from(bmMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    dailyWatch,
    watchSeconds,
    recentlyWatched,
    sessions
  };
}

function mergeSingleCourse(localCourse, syncCourse) {
  const localNewer = (localCourse.lastOpenedAt || 0) >= (syncCourse.lastOpenedAt || 0);
  const primary = localNewer ? localCourse : syncCourse;
  const secondary = localNewer ? syncCourse : localCourse;

  const secondaryLessonMap = new Map();
  for (const sec of secondary.sections || []) {
    for (const l of sec.lessons || []) {
      secondaryLessonMap.set(l.id, l);
    }
  }

  const mergedSections = (primary.sections || []).map((sec) => ({
    ...sec,
    lessons: (sec.lessons || []).map((l) => {
      const other = secondaryLessonMap.get(l.id);
      if (!other) return l;
      const completed = Boolean(l.completed || other.completed);
      return {
        ...l,
        completed,
        completedAt: completed ? (l.completedAt || other.completedAt || Date.now()) : null,
        bookmarked: localNewer ? l.bookmarked : other.bookmarked,
        lastPositionSec: localNewer
          ? l.lastPositionSec || other.lastPositionSec || 0
          : other.lastPositionSec || l.lastPositionSec || 0,
        durationSeconds: l.durationSeconds || other.durationSeconds || 0
      };
    })
  }));

  return {
    ...primary,
    sections: mergedSections
  };
}
