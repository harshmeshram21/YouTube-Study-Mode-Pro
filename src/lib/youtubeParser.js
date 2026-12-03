export function parseYouTubeUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) throw new Error("Paste a YouTube playlist or video URL.");

  if (/^PL[a-zA-Z0-9_-]{8,}$/.test(trimmed)) {
    return {
      type: "playlist",
      playlistId: trimmed,
      videoId: null,
      canonicalUrl: `https://www.youtube.com/playlist?list=${trimmed}`
    };
  }

  let parsed;
  try {
    parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error("Enter a valid YouTube playlist or video URL.");
  }

  const host = parsed.hostname.toLowerCase();
  const isYtHost = ["www.youtube.com", "youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"].includes(host);
  if (!isYtHost) {
    throw new Error("URL must point to YouTube (youtube.com or youtu.be).");
  }

  const playlistId = parsed.searchParams.get("list");
  let videoId = parsed.searchParams.get("v");
  if (!videoId && host === "youtu.be") {
    videoId = parsed.pathname.replace(/^\/+/, "").split("/")[0] || null;
  }
  if (!videoId && parsed.pathname.startsWith("/embed/")) {
    videoId = parsed.pathname.split("/")[2] || null;
  }

  if (playlistId) {
    return {
      type: "playlist",
      playlistId,
      videoId: videoId || null,
      canonicalUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`
    };
  }

  if (videoId) {
    return {
      type: "video",
      playlistId: null,
      videoId,
      canonicalUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
    };
  }

  throw new Error("Could not find a playlist (?list=...) or video (?v=...) ID in that URL.");
}

export function parseDurationToSeconds(text) {
  if (typeof text === "number" && Number.isFinite(text)) return Math.max(0, Math.round(text));
  const raw = String(text || "").trim();
  if (!raw) return 0;
  const parts = raw.split(":").map((part) => Number(part.trim()));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

export function formatTimestamp(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatStudyDuration(seconds) {
  const safe = Math.max(0, Math.round(Number(seconds) || 0));
  if (safe < 60) return `${safe}s`;
  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

function cleanChannelName(text) {
  return String(text || "").replace(/^by\s+/i, "").trim();
}

function pickThumbnail(sources, videoId) {
  if (Array.isArray(sources) && sources.length) {
    const sorted = [...sources].sort((a, b) => (b.width || 0) - (a.width || 0));
    if (sorted[0]?.url) return sorted[0].url;
  }
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "";
}

function extractLockupChannel(lockup) {
  const rows = lockup?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows;
  if (!Array.isArray(rows)) return "";
  for (const row of rows) {
    for (const part of row?.metadataParts || []) {
      const hasChannelBrowse = part?.text?.commandRuns?.some(
        (run) => run?.onTap?.innertubeCommand?.browseEndpoint
      );
      if (hasChannelBrowse && part?.text?.content) {
        return part.text.content.trim();
      }
    }
  }
  return "";
}

function extractLockupDuration(lockup) {
  const overlays = lockup?.contentImage?.thumbnailViewModel?.overlays || [];
  for (const overlay of overlays) {
    const badges = overlay?.thumbnailBottomOverlayViewModel?.badges || [];
    for (const badge of badges) {
      const text = badge?.thumbnailBadgeViewModel?.text;
      if (text && /^\d+(:\d{2}){1,2}$/.test(text.trim())) {
        return text.trim();
      }
    }
  }
  return "";
}

function isUnavailableTitle(title) {
  const lower = String(title || "").trim().toLowerCase();
  return lower === "[deleted video]" || lower === "[private video]" || lower === "deleted video" || lower === "private video";
}

function extractLessonFromNode(node, fallbackInstructor) {
  if (node?.lockupViewModel) {
    const l = node.lockupViewModel;
    const videoId = l.contentId || "";
    const title = l.metadata?.lockupMetadataViewModel?.title?.content?.trim() || "Untitled lesson";
    const durationText = extractLockupDuration(l);
    const durationSeconds = parseDurationToSeconds(durationText);
    const instructor = extractLockupChannel(l) || fallbackInstructor;
    const unavailable = !videoId || isUnavailableTitle(title);
    return {
      id: videoId || crypto.randomUUID(),
      videoId,
      title,
      instructor,
      durationText,
      durationSeconds,
      thumbnail: pickThumbnail(l.contentImage?.thumbnailViewModel?.image?.sources, videoId),
      unavailable
    };
  }

  if (node?.playlistVideoRenderer) {
    const v = node.playlistVideoRenderer;
    const videoId = v.videoId || "";
    const title = v.title?.runs?.map((r) => r.text).join("") || v.title?.simpleText || "Untitled lesson";
    const durationText = v.lengthText?.simpleText || "";
    const durationSeconds = Number(v.lengthSeconds) || parseDurationToSeconds(durationText);
    const instructor = v.shortBylineText?.runs?.[0]?.text || fallbackInstructor;
    const unavailable = !videoId || !v.isPlayable || isUnavailableTitle(title);
    return {
      id: videoId || crypto.randomUUID(),
      videoId,
      title: title.trim(),
      instructor,
      durationText,
      durationSeconds,
      thumbnail: pickThumbnail(v.thumbnail?.thumbnails, videoId),
      unavailable
    };
  }

  if (node?.playlistPanelVideoRenderer) {
    const p = node.playlistPanelVideoRenderer;
    const videoId = p.videoId || "";
    const title = p.title?.simpleText || p.title?.runs?.map((r) => r.text).join("") || "Untitled lesson";
    const durationText = p.lengthText?.simpleText || "";
    const durationSeconds = parseDurationToSeconds(durationText);
    const instructor = p.shortBylineText?.runs?.[0]?.text || fallbackInstructor;
    const unavailable = !videoId || isUnavailableTitle(title);
    return {
      id: videoId || crypto.randomUUID(),
      videoId,
      title: title.trim(),
      instructor,
      durationText,
      durationSeconds,
      thumbnail: pickThumbnail(p.thumbnail?.thumbnails, videoId),
      unavailable
    };
  }

  return null;
}

export function parsePlaylistInitialData(data, playlistId) {
  if (!data || typeof data !== "object") {
    throw new Error("Invalid YouTube playlist payload.");
  }

  const pageHeader = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;
  const legacyHeader = data?.header?.playlistHeaderRenderer;
  const meta = data?.metadata?.playlistMetadataRenderer;

  const title =
    meta?.title ||
    legacyHeader?.title?.simpleText ||
    pageHeader?.title?.dynamicTextViewModel?.text?.content ||
    "Untitled Course";

  const description =
    meta?.description ||
    legacyHeader?.descriptionText?.simpleText ||
    "";

  const pageHeaderChannel = cleanChannelName(
    pageHeader?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.avatarStack?.avatarStackViewModel?.text?.content
  );
  const legacyChannel = legacyHeader?.ownerText?.runs?.[0]?.text?.trim() || "";
  let instructor = pageHeaderChannel || legacyChannel || "";

  const rawLessons = [];
  const seenIds = new Set();

  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const extracted = extractLessonFromNode(node, instructor);
    if (extracted) {
      const dedupeKey = extracted.videoId || extracted.title;
      if (!seenIds.has(dedupeKey)) {
        seenIds.add(dedupeKey);
        rawLessons.push(extracted);
      }
      return;
    }
    for (const key of Object.keys(node)) {
      walk(node[key]);
    }
  };

  walk(data.contents);

  if (!instructor) {
    instructor = rawLessons.find((l) => l.instructor)?.instructor || "YouTube Instructor";
  }

  const lessons = rawLessons.map((lesson) => ({
    ...lesson,
    instructor: lesson.instructor || instructor
  }));

  if (!lessons.length) {
    throw new Error("No playable lessons were found in this playlist. It may be private or empty.");
  }

  const firstPlayable = lessons.find((l) => l.videoId && !l.unavailable);
  const thumbnail =
    firstPlayable?.thumbnail ||
    lessons[0]?.thumbnail ||
    "";

  return {
    playlistId,
    title: title.trim(),
    description: description.trim(),
    instructor,
    thumbnail,
    lessons
  };
}

export function parseSingleVideoInitialData(data, videoId) {
  const title =
    data?.contents?.twoColumnWatchNextResults?.results?.results?.contents?.[0]
      ?.videoPrimaryInfoRenderer?.title?.runs?.map((r) => r.text).join("") ||
    data?.playerOverlays?.playerOverlayRenderer?.videoDetails?.playerOverlayVideoDetailsRenderer?.title?.simpleText ||
    "YouTube Lecture";

  const instructor =
    data?.contents?.twoColumnWatchNextResults?.results?.results?.contents?.[1]
      ?.videoSecondaryInfoRenderer?.owner?.videoOwnerRenderer?.title?.runs?.[0]?.text ||
    "YouTube Instructor";

  return {
    playlistId: "",
    title: title.trim(),
    description: "",
    instructor: instructor.trim(),
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    lessons: [
      {
        id: videoId,
        videoId,
        title: title.trim(),
        instructor: instructor.trim(),
        durationText: "",
        durationSeconds: 0,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        unavailable: false
      }
    ]
  };
}

export function groupLessonsIntoModules(lessons, existingSections = []) {
  const existingMap = new Map();
  for (const sec of existingSections || []) {
    for (const lesson of sec.lessons || []) {
      if (lesson.videoId) existingMap.set(lesson.videoId, { ...lesson, sectionTitle: sec.title, sectionId: sec.id });
    }
  }

  const mergedLessons = lessons.map((lesson) => {
    const prev = lesson.videoId ? existingMap.get(lesson.videoId) : null;
    return {
      id: prev?.id || lesson.id || lesson.videoId || crypto.randomUUID(),
      videoId: lesson.videoId || "",
      title: lesson.title,
      instructor: lesson.instructor || prev?.instructor || "",
      durationText: lesson.durationText || prev?.durationText || "",
      durationSeconds: lesson.durationSeconds || prev?.durationSeconds || 0,
      thumbnail: lesson.thumbnail || prev?.thumbnail || "",
      unavailable: Boolean(lesson.unavailable),
      completed: Boolean(prev?.completed),
      completedAt: prev?.completedAt || null,
      bookmarked: Boolean(prev?.bookmarked),
      lastPositionSec: prev?.lastPositionSec || 0,
      watchedSeconds: prev?.watchedSeconds || 0
    };
  });

  if (existingSections?.length) {
    const sectionOrder = [];
    const bySection = new Map();
    const unplaced = [];

    for (const sec of existingSections) {
      sectionOrder.push({ id: sec.id, title: sec.title });
      bySection.set(sec.id, []);
    }

    for (const lesson of mergedLessons) {
      const prev = lesson.videoId ? existingMap.get(lesson.videoId) : null;
      if (prev && bySection.has(prev.sectionId)) {
        bySection.get(prev.sectionId).push(lesson);
      } else {
        unplaced.push(lesson);
      }
    }

    const sections = sectionOrder
      .map((sec) => ({ id: sec.id, title: sec.title, lessons: bySection.get(sec.id) || [] }))
      .filter((sec) => sec.lessons.length > 0);

    if (unplaced.length) {
      if (sections.length) {
        sections[sections.length - 1].lessons.push(...unplaced);
      } else {
        return chunkLessonsIntoModules(unplaced);
      }
    }
    return sections;
  }

  return chunkLessonsIntoModules(mergedLessons);
}

function chunkLessonsIntoModules(lessons) {
  if (lessons.length <= 6) {
    return [
      {
        id: crypto.randomUUID(),
        title: "Module 1 · Course Curriculum",
        lessons
      }
    ];
  }

  const chunkSize = lessons.length <= 16 ? 5 : 6;
  const modules = [];
  for (let i = 0; i < lessons.length; i += chunkSize) {
    const slice = lessons.slice(i, i + chunkSize);
    const startNum = i + 1;
    const endNum = i + slice.length;
    modules.push({
      id: crypto.randomUUID(),
      title: `Module ${modules.length + 1} · Lessons ${startNum}–${endNum}`,
      lessons: slice
    });
  }
  return modules;
}

export function parseManualLessonLines(rawText, defaultInstructor = "Self-Paced Course") {
  const lines = String(rawText || "")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const lessons = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const parts = line.includes("|") ? line.split("|").map((p) => p.trim()) : [null, line];
    const urlCandidate = parts.length > 1 ? parts[parts.length - 1] : line;
    const customTitle = parts.length > 1 && parts[0] ? parts[0] : null;
    try {
      const parsed = parseYouTubeUrl(urlCandidate);
      if (parsed.videoId) {
        lessons.push({
          id: parsed.videoId,
          videoId: parsed.videoId,
          title: customTitle || `Lesson ${lessons.length + 1}`,
          instructor: defaultInstructor,
          durationText: "",
          durationSeconds: 0,
          thumbnail: `https://i.ytimg.com/vi/${parsed.videoId}/hqdefault.jpg`,
          unavailable: false
        });
      }
    } catch {
      // Skip lines that do not contain a valid YouTube video URL
    }
  }
  return lessons;
}
