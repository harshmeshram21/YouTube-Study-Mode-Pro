import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  BookPlus,
  CheckCircle2,
  Clock3,
  Cloud,
  CloudOff,
  Download,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Lock,
  Maximize2,
  Power,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal
} from "lucide-react";
import {
  DEFAULTS,
  forceChromeSync,
  getChromeSyncStatus,
  getLocal,
  getSettings,
  isRecentSyncWrite,
  markDeletedRecord,
  normalizeCourse,
  openFullWorkspaceTab,
  pullAndMergeFromChromeSync,
  saveLocal,
  saveSettings,
  scheduleChromeSyncPush,
  sendBackground,
  toDateKey
} from "../lib/storage";
import { importCourseFromYouTube } from "../lib/youtubeClient";
import { AddCourseModal } from "./components/AddCourseModal";
import { AnalyticsView } from "./components/AnalyticsView";
import { BackupModal } from "./components/BackupModal";
import { CourseWorkspace } from "./components/CourseWorkspace";
import { CoursesView } from "./components/CoursesView";
import { DashboardView } from "./components/DashboardView";
import { FocusView } from "./components/FocusView";
import { NotesView } from "./components/NotesView";
import { StudyGuardView } from "./components/StudyGuardView";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "courses", label: "My Courses", icon: GraduationCap },
  { id: "notes", label: "Notes Hub", icon: FileText },
  { id: "focus", label: "Focus Timer", icon: Clock3 },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "guard", label: "Study Guard", icon: SlidersHorizontal }
];

const PAGE_HEADERS = {
  dashboard: {
    title: "Learning Dashboard",
    subtitle: "Pick up where you left off and keep your daily study momentum."
  },
  courses: {
    title: "My Courses",
    subtitle: "Structured curricula imported from your YouTube playlists."
  },
  notes: {
    title: "Notes Hub",
    subtitle: "Search and review timestamped notes across all enrolled courses."
  },
  focus: {
    title: "Focus Timer",
    subtitle: "Protect deep study blocks with Strict Mode locking."
  },
  analytics: {
    title: "Learning Analytics",
    subtitle: "Track daily consistency, weekly volume, and syllabus completion."
  },
  guard: {
    title: "YouTube Study Guard",
    subtitle: "Configure distraction filters when browsing YouTube directly."
  }
};

export function App() {
  const [nav, setNav] = useState("dashboard");
  const [settings, setSettings] = useState(DEFAULTS);
  const [local, setLocal] = useState({
    watchSeconds: 0,
    dailyWatch: {},
    sessions: [],
    notes: [],
    bookmarks: [],
    courses: [],
    recentlyWatched: []
  });

  const [activeWorkspace, setActiveWorkspace] = useState(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [prefillImportUrl, setPrefillImportUrl] = useState("");
  const [toast, setToast] = useState("");
  const [minutes, setMinutes] = useState(25);
  const [busySession, setBusySession] = useState(false);
  const [tick, setTick] = useState(Date.now());
  const [syncStatus, setSyncStatus] = useState(() => getChromeSyncStatus());

  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const isExtensionPopup =
    typeof chrome !== "undefined" &&
    Boolean(chrome.runtime?.id) &&
    urlParams.get("mode") === "popup";

  const notify = useCallback((msg) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  const refresh = useCallback(async () => {
    const [s, l] = await Promise.all([
      getSettings(),
      getLocal([
        "watchSeconds",
        "dailyWatch",
        "sessions",
        "notes",
        "bookmarks",
        "courses",
        "recentlyWatched"
      ])
    ]);
    setSettings(s);
    setLocal({
      watchSeconds: 0,
      dailyWatch: {},
      sessions: [],
      notes: [],
      bookmarks: [],
      recentlyWatched: [],
      ...l,
      courses: Array.isArray(l.courses) ? l.courses.map(normalizeCourse).filter(Boolean) : []
    });
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      await pullAndMergeFromChromeSync();
      if (active) {
        setSyncStatus(getChromeSyncStatus());
        await refresh();
      }
    })();
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    const onSyncStatus = (e) => setSyncStatus(e.detail || getChromeSyncStatus());
    window.addEventListener("study-sync-status", onSyncStatus);
    return () => {
      window.removeEventListener("study-sync-status", onSyncStatus);
    };
  }, []);

  // Handle query-string deep links (e.g. from YouTube "Open in Course Workspace")
  useEffect(() => {
    const courseId = urlParams.get("courseId");
    const importUrl = urlParams.get("import");
    if (courseId) {
      setActiveWorkspace({ courseId, lessonId: null, seekSeconds: null });
    } else if (importUrl) {
      try {
        const listId = new URL(importUrl).searchParams.get("list");
        const existing = listId && local.courses.find((c) => c.playlistId === listId);
        if (existing) {
          setActiveWorkspace({ courseId: existing.id, lessonId: null, seekSeconds: null });
          return;
        }
      } catch {
        // Fallback to opening modal pre-filled
      }
      setPrefillImportUrl(importUrl);
      setAddModalOpen(true);
    }
  }, [urlParams, local.courses.length]);

  useEffect(() => {
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (typeof chrome !== "undefined" && chrome.storage) {
      const onChange = async (changes, area) => {
        const keys = Object.keys(changes || {});
        if (area === "sync" && keys.some((k) => k.startsWith("smp_")) && !isRecentSyncWrite()) {
          await pullAndMergeFromChromeSync();
        }
        if (area === "local" && keys.includes("smpLastYtSyncAt")) {
          scheduleChromeSyncPush();
        }
        refresh();
      };
      chrome.storage.onChanged.addListener(onChange);
      return () => chrome.storage.onChanged.removeListener(onChange);
    }
    const onWebChange = async (e) => {
      const { area, keys = [] } = e.detail || {};
      if (area === "sync" && keys.some((k) => k.startsWith("smp_")) && !isRecentSyncWrite()) {
        await pullAndMergeFromChromeSync();
      }
      if (area === "local" && keys.includes("smpLastYtSyncAt")) {
        scheduleChromeSyncPush();
      }
      refresh();
    };
    window.addEventListener("study-storage-change", onWebChange);
    return () => window.removeEventListener("study-storage-change", onWebChange);
  }, [refresh]);

  const focusLocked = Boolean(
    settings.strictMode && settings.sessionEndAt && settings.sessionEndAt > tick
  );
  const focusRemaining = settings.sessionEndAt
    ? Math.max(0, Math.ceil((settings.sessionEndAt - tick) / 1000))
    : 0;

  const updateSettings = async (patch) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    await saveSettings(patch);
    notify("Preferences saved");
  };

  const toggleStudyMode = async () => {
    if (focusLocked) {
      notify("Study Mode is locked while your Focus session is active.");
      return;
    }
    const nextEnabled = !settings.enabled;
    setSettings((prev) => ({ ...prev, enabled: nextEnabled }));
    await saveSettings({ enabled: nextEnabled });
    notify(nextEnabled ? "Study Mode turned ON" : "Study Mode turned OFF");
  };

  const persistCourses = async (nextCourses) => {
    const allowedIds = [
      ...new Set(nextCourses.map((c) => c.playlistId).filter(Boolean))
    ];
    setLocal((prev) => ({ ...prev, courses: nextCourses }));
    await Promise.all([
      saveLocal({ courses: nextCourses }, { immediate: true }),
      saveSettings({ allowedPlaylistIds: allowedIds })
    ]);
  };

  const handleCourseCreated = async (newCourse) => {
    const normalized = normalizeCourse(newCourse);
    const existsIdx = local.courses.findIndex(
      (c) => normalized.playlistId && c.playlistId === normalized.playlistId
    );
    let nextCourses;
    let targetId = normalized.id;
    if (existsIdx !== -1) {
      targetId = local.courses[existsIdx].id;
      nextCourses = local.courses.map((c, idx) =>
        idx === existsIdx ? { ...normalized, id: targetId } : c
      );
      notify("Course syllabus updated");
    } else {
      nextCourses = [normalized, ...local.courses];
      notify(`Enrolled in "${normalized.title}"`);
    }
    await persistCourses(nextCourses);
    setActiveWorkspace({ courseId: targetId, lessonId: normalized.lastLessonId || null, seekSeconds: null });
  };

  const handleUpdateCourse = useCallback(
    async (courseId, updater) => {
      let updatedCourses = null;
      let immediate = false;
      setLocal((prev) => {
        const prevCourse = prev.courses.find((c) => c.id === courseId);
        const nextCourses = prev.courses.map((c) =>
          c.id === courseId ? (typeof updater === "function" ? updater(c) : { ...c, ...updater }) : c
        );
        const nextCourse = nextCourses.find((c) => c.id === courseId);
        if (prevCourse && nextCourse) {
          const prevDone = (prevCourse.sections || []).flatMap((s) => s.lessons || []).filter((l) => l.completed).length;
          const nextDone = (nextCourse.sections || []).flatMap((s) => s.lessons || []).filter((l) => l.completed).length;
          if (
            prevDone !== nextDone ||
            prevCourse.title !== nextCourse.title ||
            prevCourse.sequentialLock !== nextCourse.sequentialLock
          ) {
            immediate = true;
          }
        }
        updatedCourses = nextCourses;
        return { ...prev, courses: nextCourses };
      });
      if (updatedCourses) {
        saveLocal({ courses: updatedCourses }, { immediate });
      }
    },
    []
  );

  const handleRenameCourse = async (courseId, nextTitle) => {
    await handleUpdateCourse(courseId, (c) => ({ ...c, title: nextTitle }));
    notify("Course renamed");
  };

  const handleSyncCourse = async (course) => {
    if (!course.playlistId && !course.url) return;
    try {
      const updated = await importCourseFromYouTube(course.url, {
        existingId: course.id,
        customTitle: course.title,
        subject: course.subject,
        objectives: course.objectives,
        resources: course.resources,
        sequentialLock: course.sequentialLock,
        createdAt: course.createdAt,
        lastLessonId: course.lastLessonId,
        existingSections: course.sections
      });
      const nextCourses = local.courses.map((c) => (c.id === course.id ? updated : c));
      await persistCourses(nextCourses);
      notify("Playlist syllabus synced");
    } catch (err) {
      notify(err?.message || "Failed to sync playlist");
    }
  };

  const handleDeleteCourse = async (courseId) => {
    markDeletedRecord("course", courseId);
    const nextCourses = local.courses.filter((c) => c.id !== courseId);
    await persistCourses(nextCourses);
    if (activeWorkspace?.courseId === courseId) {
      setActiveWorkspace(null);
    }
    notify("Course removed");
  };

  const handleWatchSeconds = useCallback(async (delta) => {
    const safeDelta = Math.max(1, Math.min(60, Math.round(Number(delta) || 0)));
    const todayKey = toDateKey(new Date());
    setLocal((prev) => {
      const dailyWatch = { ...(prev.dailyWatch || {}) };
      dailyWatch[todayKey] = (dailyWatch[todayKey] || 0) + safeDelta;
      return {
        ...prev,
        watchSeconds: (prev.watchSeconds || 0) + safeDelta,
        dailyWatch
      };
    });
    await sendBackground({ type: "WATCH_SECONDS", seconds: safeDelta }).catch(() => {});
  }, []);

  const handleRecordRecent = useCallback(async (course, lesson) => {
    const entry = {
      courseId: course.id,
      courseTitle: course.title,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      videoId: lesson.videoId,
      thumbnail: lesson.thumbnail,
      timestamp: lesson.lastPositionSec || 0,
      watchedAt: Date.now()
    };
    setLocal((prev) => {
      const filtered = (prev.recentlyWatched || []).filter(
        (r) => !(r.courseId === course.id && r.lessonId === lesson.id)
      );
      const next = [entry, ...filtered].slice(0, 12);
      saveLocal({ recentlyWatched: next });
      return { ...prev, recentlyWatched: next };
    });
  }, []);

  const handleAddNote = async (noteData) => {
    const note = {
      id: crypto.randomUUID(),
      ...noteData,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    const nextNotes = [note, ...(local.notes || [])];
    setLocal((prev) => ({ ...prev, notes: nextNotes }));
    await saveLocal({ notes: nextNotes }, { immediate: true });
    notify("Note saved");
  };

  const handleUpdateNote = async (noteId, nextBody) => {
    const nextNotes = (local.notes || []).map((n) =>
      n.id === noteId ? { ...n, body: nextBody, updatedAt: Date.now() } : n
    );
    setLocal((prev) => ({ ...prev, notes: nextNotes }));
    await saveLocal({ notes: nextNotes }, { immediate: true });
    notify("Note updated");
  };

  const handleDeleteNote = async (noteId) => {
    markDeletedRecord("note", noteId);
    const nextNotes = (local.notes || []).filter((n) => n.id !== noteId);
    setLocal((prev) => ({ ...prev, notes: nextNotes }));
    await saveLocal({ notes: nextNotes }, { immediate: true });
    notify("Note deleted");
  };

  const handleAddBookmark = async (bookmarkData) => {
    const bm = {
      id: crypto.randomUUID(),
      ...bookmarkData,
      createdAt: Date.now()
    };
    const nextBookmarks = [bm, ...(local.bookmarks || [])];
    setLocal((prev) => ({ ...prev, bookmarks: nextBookmarks }));
    await saveLocal({ bookmarks: nextBookmarks }, { immediate: true });
    notify("Timestamp bookmarked");
  };

  const handleDeleteBookmark = async (bookmarkId) => {
    markDeletedRecord("bookmark", bookmarkId);
    const nextBookmarks = (local.bookmarks || []).filter((b) => b.id !== bookmarkId);
    setLocal((prev) => ({ ...prev, bookmarks: nextBookmarks }));
    await saveLocal({ bookmarks: nextBookmarks }, { immediate: true });
    notify("Bookmark removed");
  };

  const handleForceSync = async () => {
    const nextStatus = await forceChromeSync();
    setSyncStatus(nextStatus);
    await refresh();
    if (nextStatus.mode === "local") {
      notify("Running in local web preview. Chrome Sync runs automatically inside the extension.");
    } else if (nextStatus.status === "error") {
      notify(nextStatus.error || "Chrome Sync failed.");
    } else {
      notify("Synced with Chrome");
    }
  };

  const startFocusSession = async () => {
    setBusySession(true);
    try {
      await sendBackground({ type: "START_SESSION", minutes });
      await refresh();
      notify("Focus session started");
    } catch (err) {
      notify(err?.message || "Could not start session");
    } finally {
      setBusySession(false);
    }
  };

  const endFocusSession = async () => {
    if (
      focusLocked &&
      !window.confirm("End your active focus session early? Strict Mode protection will turn off.")
    ) {
      return;
    }
    await sendBackground({ type: "END_SESSION", confirmed: true });
    await refresh();
    notify("Focus session ended");
  };

  const openCourse = (courseId) => {
    setActiveWorkspace({ courseId, lessonId: null, seekSeconds: null });
  };

  const openLessonAt = (courseId, lessonId, seekSeconds = 0) => {
    setActiveWorkspace({ courseId, lessonId, seekSeconds });
  };

  const activeCourse = activeWorkspace
    ? local.courses.find((c) => c.id === activeWorkspace.courseId) || null
    : null;

  const headerInfo = PAGE_HEADERS[nav] || PAGE_HEADERS.dashboard;

  return (
    <div className={`app-root ${isExtensionPopup ? "is-popup" : ""}`}>
      {activeCourse ? (
        <CourseWorkspace
          key={activeCourse.id}
          course={activeCourse}
          initialLessonId={activeWorkspace.lessonId}
          initialSeekSeconds={activeWorkspace.seekSeconds}
          settings={settings}
          local={local}
          focusLocked={focusLocked}
          focusRemaining={focusRemaining}
          onBack={() => setActiveWorkspace(null)}
          onOpenFocus={() => {
            setActiveWorkspace(null);
            setNav("focus");
          }}
          onUpdateCourse={handleUpdateCourse}
          onSyncCourse={handleSyncCourse}
          onUpdateSettings={updateSettings}
          onWatchSeconds={handleWatchSeconds}
          onRecordRecent={handleRecordRecent}
          onAddNote={handleAddNote}
          onUpdateNote={handleUpdateNote}
          onDeleteNote={handleDeleteNote}
          onAddBookmark={handleAddBookmark}
          onDeleteBookmark={handleDeleteBookmark}
        />
      ) : (
        <div className="lms-shell">
          <aside className="lms-sidebar">
            <div className="brand-header">
              <img src="./icon.svg" alt="Study Mode Pro logo" className="brand-logo-img" />
              <div className="brand-copy">
                <strong>Study Mode Pro</strong>
                <span>Course LMS</span>
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-full sidebar-enroll-btn"
              onClick={() => {
                setPrefillImportUrl("");
                setAddModalOpen(true);
              }}
            >
              <BookPlus size={15} /> Enroll Course
            </button>

            <nav className="sidebar-nav">
              <div className="sidebar-section-label">WORKSPACE</div>
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`nav-link ${nav === id ? "active" : ""}`}
                  onClick={() => setNav(id)}
                >
                  <Icon size={16} />
                  <span>{label}</span>
                  {id === "courses" && local.courses.length > 0 && (
                    <span className="nav-badge mono">{local.courses.length}</span>
                  )}
                </button>
              ))}
            </nav>

            <div className="sidebar-footer">
              <div className="sync-status-card">
                <div className="sync-status-row">
                  <span className={`sync-badge ${syncStatus.mode !== "local" ? "connected" : "local"}`}>
                    {syncStatus.mode !== "local" ? <Cloud size={13} /> : <CloudOff size={13} />}
                    <span>
                      {syncStatus.status === "syncing"
                        ? "Syncing Chrome..."
                        : syncStatus.mode !== "local"
                          ? "Chrome Sync active"
                          : "Local browser only"}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="icon-ghost-btn"
                    onClick={handleForceSync}
                    title={
                      syncStatus.mode !== "local"
                        ? "Sync now with Chrome account"
                        : "Chrome Sync activates when running as a Chrome extension"
                    }
                  >
                    <RefreshCw size={12} className={syncStatus.status === "syncing" ? "spin" : ""} />
                  </button>
                </div>
                {syncStatus.mode !== "local" && (
                  <small className="sync-quota-hint mono">
                    {(syncStatus.bytesUsed / 1024).toFixed(1)} / {Math.round(syncStatus.quotaBytes / 1024)} KB synced
                  </small>
                )}
              </div>

              <button
                type="button"
                className="btn btn-secondary btn-full btn-sm"
                onClick={() => setBackupModalOpen(true)}
              >
                <Download size={13} /> Export / Import Data
              </button>

              <div className={`status-indicator ${focusLocked ? "locked" : settings.enabled ? "ready" : "off"}`}>
                <span className="dot" />
                <span>
                  {focusLocked
                    ? `Strict Mode · ${Math.ceil(focusRemaining / 60)}m left`
                    : settings.enabled
                      ? "Study Guard ON"
                      : "Study Guard OFF"}
                </span>
              </div>

              {isExtensionPopup && (
                <button
                  type="button"
                  className="btn btn-secondary btn-full btn-sm"
                  onClick={() => openFullWorkspaceTab()}
                >
                  <Maximize2 size={13} /> Open Full Workspace
                </button>
              )}
            </div>
          </aside>

          <div className="lms-content-area">
            <header className="lms-topbar">
              <div>
                <h1>{headerInfo.title}</h1>
                <p>{headerInfo.subtitle}</p>
              </div>

              <div className="topbar-actions">
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings.enabled)}
                  className={`power-toggle-btn ${settings.enabled ? "on" : "off"} ${focusLocked ? "locked" : ""}`}
                  onClick={toggleStudyMode}
                  title={
                    focusLocked
                      ? "Locked during active Focus session"
                      : settings.enabled
                        ? "Turn Study Mode OFF"
                        : "Turn Study Mode ON"
                  }
                >
                  {focusLocked ? <Lock size={13} /> : <Power size={13} />}
                  <span>Study Mode</span>
                  <span className="power-state mono">{settings.enabled ? "ON" : "OFF"}</span>
                </button>

                {focusLocked && (
                  <button
                    type="button"
                    className="focus-pill locked"
                    onClick={() => setNav("focus")}
                  >
                    <ShieldCheck size={14} />
                    <span className="mono">
                      {String(Math.floor(focusRemaining / 60)).padStart(2, "0")}:
                      {String(focusRemaining % 60).padStart(2, "0")}
                    </span>
                  </button>
                )}

                {isExtensionPopup && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openFullWorkspaceTab()}
                  >
                    <Maximize2 size={13} /> Full Tab
                  </button>
                )}
              </div>
            </header>

            <main className="lms-main">
              {nav === "dashboard" && (
                <DashboardView
                  courses={local.courses}
                  local={local}
                  settings={settings}
                  onOpenAddCourse={() => {
                    setPrefillImportUrl("");
                    setAddModalOpen(true);
                  }}
                  onOpenCourse={openCourse}
                  onOpenLessonAt={openLessonAt}
                  onRenameCourse={handleRenameCourse}
                  onSyncCourse={handleSyncCourse}
                  onDeleteCourse={handleDeleteCourse}
                  onCourseCreated={handleCourseCreated}
                  onNavigate={setNav}
                />
              )}

              {nav === "courses" && (
                <CoursesView
                  courses={local.courses}
                  onOpenAddCourse={() => {
                    setPrefillImportUrl("");
                    setAddModalOpen(true);
                  }}
                  onOpenBackup={() => setBackupModalOpen(true)}
                  onOpenCourse={openCourse}
                  onRenameCourse={handleRenameCourse}
                  onSyncCourse={handleSyncCourse}
                  onDeleteCourse={handleDeleteCourse}
                />
              )}

              {nav === "notes" && (
                <NotesView
                  notes={local.notes}
                  courses={local.courses}
                  onOpenLessonAt={openLessonAt}
                  onUpdateNote={handleUpdateNote}
                  onDeleteNote={handleDeleteNote}
                />
              )}

              {nav === "focus" && (
                <FocusView
                  settings={settings}
                  local={local}
                  minutes={minutes}
                  setMinutes={setMinutes}
                  locked={focusLocked}
                  remaining={focusRemaining}
                  busy={busySession}
                  onStartSession={startFocusSession}
                  onEndSession={endFocusSession}
                />
              )}

              {nav === "analytics" && (
                <AnalyticsView
                  courses={local.courses}
                  local={local}
                  settings={settings}
                  onUpdateSettings={updateSettings}
                />
              )}

              {nav === "guard" && (
                <StudyGuardView
                  settings={settings}
                  syncStatus={syncStatus}
                  onUpdateSettings={updateSettings}
                  onForceSync={handleForceSync}
                  onOpenBackup={() => setBackupModalOpen(true)}
                  onNotify={notify}
                  onRefresh={refresh}
                />
              )}
            </main>
          </div>
        </div>
      )}

      <AddCourseModal
        open={addModalOpen}
        initialUrl={prefillImportUrl}
        onClose={() => setAddModalOpen(false)}
        onCourseCreated={handleCourseCreated}
      />

      <BackupModal
        open={backupModalOpen}
        local={local}
        onClose={() => setBackupModalOpen(false)}
        onImported={refresh}
        onNotify={notify}
      />

      {toast && (
        <div className="toast-pill">
          <CheckCircle2 size={14} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
