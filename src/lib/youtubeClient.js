import {
  groupLessonsIntoModules,
  parseManualLessonLines,
  parsePlaylistInitialData,
  parseSingleVideoInitialData,
  parseYouTubeUrl
} from "./youtubeParser.js";

function hasChromeRuntime() {
  return typeof chrome !== "undefined" && Boolean(chrome.runtime?.id);
}

async function fetchInitialData({ playlistId, videoId }) {
  if (hasChromeRuntime()) {
    const response = await chrome.runtime.sendMessage({
      type: "FETCH_YOUTUBE_DATA",
      playlistId,
      videoId
    });
    if (!response?.ok || !response.initialData) {
      throw new Error(response?.error || "Unable to load playlist from YouTube.");
    }
    return response.initialData;
  }

  const query = playlistId
    ? `list=${encodeURIComponent(playlistId)}`
    : `v=${encodeURIComponent(videoId)}`;
  const res = await fetch(`/api/youtube-fetch?${query}`);
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.ok || !payload.initialData) {
    throw new Error(payload?.error || "Unable to fetch YouTube playlist metadata.");
  }
  return payload.initialData;
}

export async function importCourseFromYouTube(rawUrl, options = {}) {
  const parsed = parseYouTubeUrl(rawUrl);
  const initialData = await fetchInitialData({
    playlistId: parsed.playlistId,
    videoId: parsed.videoId
  });

  const data = parsed.playlistId
    ? parsePlaylistInitialData(initialData, parsed.playlistId)
    : parseSingleVideoInitialData(initialData, parsed.videoId);

  const sections = groupLessonsIntoModules(data.lessons, options.existingSections);
  const firstPlayable = data.lessons.find((l) => !l.unavailable) || data.lessons[0];

  return {
    id: options.existingId || crypto.randomUUID(),
    title: options.customTitle?.trim() || data.title,
    playlistId: data.playlistId,
    url: parsed.canonicalUrl,
    instructor: data.instructor,
    subject: options.subject || "Web Development",
    thumbnail: data.thumbnail,
    description:
      data.description ||
      `Structured curriculum imported from ${data.instructor}. Follow each lesson sequentially, take timestamped notes, and track completion.`,
    objectives: options.objectives || [
      `Complete all ${data.lessons.filter((l) => !l.unavailable).length} lessons in ${data.title}`,
      "Capture timestamped notes and key takeaways for revision",
      "Practice concepts after finishing each module"
    ],
    resources: options.resources || [
      {
        id: crypto.randomUUID(),
        title: "Original YouTube Syllabus",
        url: parsed.canonicalUrl
      }
    ],
    sequentialLock: Boolean(options.sequentialLock),
    createdAt: options.createdAt || Date.now(),
    lastOpenedAt: Date.now(),
    lastLessonId: options.lastLessonId || firstPlayable?.id || "",
    sections
  };
}

export function buildManualCourse({ title, instructor, subject, description, rawLessons }) {
  const lessons = parseManualLessonLines(rawLessons, instructor || "Self-Paced Instructor");
  if (!lessons.length) {
    throw new Error("Add at least one valid YouTube video URL (optionally formatted as Title | URL).");
  }
  const sections = groupLessonsIntoModules(lessons);
  return {
    id: crypto.randomUUID(),
    title: title?.trim() || "Custom Study Course",
    playlistId: "",
    url: `https://www.youtube.com/watch?v=${lessons[0].videoId}`,
    instructor: instructor?.trim() || "Self-Paced Instructor",
    subject: subject || "Web Development",
    thumbnail: lessons[0].thumbnail,
    description: description?.trim() || "Custom curated YouTube lecture syllabus.",
    objectives: [
      `Master the ${lessons.length} lessons in this curated track`,
      "Document key timestamps and review summaries"
    ],
    resources: [],
    sequentialLock: false,
    createdAt: Date.now(),
    lastOpenedAt: Date.now(),
    lastLessonId: lessons[0].id,
    sections
  };
}

export const CURATED_STARTER_COURSES = [
  {
    key: "react-modern",
    title: "Full Modern React Tutorial",
    instructor: "Net Ninja",
    subject: "React",
    playlistId: "PL4cUxeGkcC9gZD-Tvwfod2gaISzfRiP9d",
    url: "https://www.youtube.com/playlist?list=PL4cUxeGkcC9gZD-Tvwfod2gaISzfRiP9d",
    description: "Complete modern React curriculum covering components, props, hooks, state management, async data fetching, and routing.",
    lessonCountLabel: "32 lessons · Live Sync",
    thumbnail: "https://i.ytimg.com/vi/j942wKiXFu8/hqdefault.jpg",
    fallbackLessons: [
      { videoId: "j942wKiXFu8", title: "Full React Tutorial #1 - Introduction", durationText: "6:07", durationSeconds: 367 },
      { videoId: "kVeOpcw4GWY", title: "Full React Tutorial #2 - Creating a React Application", durationText: "13:02", durationSeconds: 782 },
      { videoId: "9D1x7-2FmTA", title: "Full React Tutorial #3 - Components & Templates", durationText: "6:37", durationSeconds: 397 }
    ]
  },
  {
    key: "html-css",
    title: "HTML and CSS Tutorials",
    instructor: "freeCodeCamp.org",
    subject: "Web Development",
    playlistId: "PLWKjhJtqVAbnSe1qUNMG7AbPmjIG54u88",
    url: "https://www.youtube.com/playlist?list=PLWKjhJtqVAbnSe1qUNMG7AbPmjIG54u88",
    description: "Comprehensive HTML5 and CSS3 mastery series covering semantic markup, Flexbox, CSS Grid, and responsive layouts.",
    lessonCountLabel: "10 lessons · Live Sync",
    thumbnail: "https://i.ytimg.com/vi/kUMe1FH4CHE/hqdefault.jpg",
    fallbackLessons: [
      { videoId: "kUMe1FH4CHE", title: "Learn HTML – Full Tutorial for Beginners", durationText: "4:07:30", durationSeconds: 14850 },
      { videoId: "a_iQb1lnAEQ", title: "Learn HTML & CSS – Full Course for Beginners", durationText: "5:21:44", durationSeconds: 19304 },
      { videoId: "1Rs2ND1ryYc", title: "CSS Tutorial - Zero to Hero (Complete Course)", durationText: "6:18:38", durationSeconds: 22718 }
    ]
  },
  {
    key: "vanilla-js",
    title: "Vanilla JavaScript",
    instructor: "Traversy Media",
    subject: "JavaScript",
    playlistId: "PLillGF-RfqbbnEGy3ROiLWk7JMCuSyQtX",
    url: "https://www.youtube.com/playlist?list=PLillGF-RfqbbnEGy3ROiLWk7JMCuSyQtX",
    description: "Hands-on JavaScript fundamentals, DOM manipulation, events, asynchronous programming, and real browser projects.",
    lessonCountLabel: "60 lessons · Live Sync",
    thumbnail: "https://i.ytimg.com/vi/hdI2bqOjy3c/hqdefault.jpg",
    fallbackLessons: [
      { videoId: "hdI2bqOjy3c", title: "JavaScript Crash Course For Beginners", durationText: "1:40:30", durationSeconds: 6030 },
      { videoId: "0ik6X4DJKCc", title: "JavaScript DOM Crash Course - Part 1", durationText: "39:01", durationSeconds: 2341 },
      { videoId: "mPd2aJXCZ2g", title: "JavaScript DOM Crash Course - Part 2", durationText: "21:21", durationSeconds: 1281 }
    ]
  }
];

export async function enrollStarterCourse(starter) {
  try {
    return await importCourseFromYouTube(starter.url, { subject: starter.subject });
  } catch {
    const lessons = starter.fallbackLessons.map((l) => ({
      id: l.videoId,
      videoId: l.videoId,
      title: l.title,
      instructor: starter.instructor,
      durationText: l.durationText,
      durationSeconds: l.durationSeconds,
      thumbnail: `https://i.ytimg.com/vi/${l.videoId}/hqdefault.jpg`,
      unavailable: false
    }));
    const sections = groupLessonsIntoModules(lessons);
    return {
      id: crypto.randomUUID(),
      title: starter.title,
      playlistId: starter.playlistId,
      url: starter.url,
      instructor: starter.instructor,
      subject: starter.subject,
      thumbnail: starter.thumbnail,
      description: starter.description,
      objectives: [
        `Complete all lessons in ${starter.title}`,
        "Take structured timestamped notes",
        "Apply concepts through practice"
      ],
      resources: [
        {
          id: crypto.randomUUID(),
          title: "Original YouTube Playlist",
          url: starter.url
        }
      ],
      sequentialLock: false,
      createdAt: Date.now(),
      lastOpenedAt: Date.now(),
      lastLessonId: lessons[0].id,
      sections
    };
  }
}
