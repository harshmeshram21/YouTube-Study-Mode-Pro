import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Clock3,
  PanelRightClose,
  PanelRightOpen,
  RefreshCw,
  ShieldCheck
} from "lucide-react";
import { flattenLessons, getCourseStats, isLessonLocked } from "../../lib/storage";
import { VideoPlayerPanel } from "./VideoPlayerPanel";
import { CurriculumSidebar } from "./CurriculumSidebar";
import { LearningInfoPanel } from "./LearningInfoPanel";

export function CourseWorkspace({
  course,
  initialLessonId,
  initialSeekSeconds,
  settings,
  local,
  focusLocked,
  focusRemaining,
  onBack,
  onOpenFocus,
  onUpdateCourse,
  onSyncCourse,
  onUpdateSettings,
  onWatchSeconds,
  onRecordRecent,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onAddBookmark,
  onDeleteBookmark
}) {
  const playerRef = useRef(null);
  const autoAdvanceTimerRef = useRef(null);

  const lessons = useMemo(() => flattenLessons(course), [course]);
  const playableLessons = useMemo(() => lessons.filter((l) => !l.unavailable), [lessons]);

  const [activeLessonId, setActiveLessonId] = useState(() => {
    if (initialLessonId && lessons.some((l) => l.id === initialLessonId)) return initialLessonId;
    if (course.lastLessonId && lessons.some((l) => l.id === course.lastLessonId)) return course.lastLessonId;
    return playableLessons[0]?.id || lessons[0]?.id || "";
  });

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [noteDraftSignal, setNoteDraftSignal] = useState({ tick: 0, timestamp: 0 });
  const [autoAdvanceCountdown, setAutoAdvanceCountdown] = useState(null);
  const [syncing, setSyncing] = useState(false);

  // Sync activeLessonId when opening a specific lesson externally (e.g. from Notes Hub)
  useEffect(() => {
    if (initialLessonId && lessons.some((l) => l.id === initialLessonId)) {
      setActiveLessonId(initialLessonId);
    }
  }, [initialLessonId, course.id]);

  // Apply explicit seek target if coming from a timestamped note
  useEffect(() => {
    if (typeof initialSeekSeconds === "number" && initialSeekSeconds > 0) {
      const t = setTimeout(() => {
        playerRef.current?.seekTo(initialSeekSeconds, true);
      }, 900);
      return () => clearTimeout(t);
    }
  }, [initialSeekSeconds, activeLessonId]);

  const activeLesson = useMemo(
    () => lessons.find((l) => l.id === activeLessonId) || playableLessons[0] || lessons[0] || null,
    [lessons, playableLessons, activeLessonId]
  );

  const playableIndex = useMemo(
    () => playableLessons.findIndex((l) => l.id === activeLesson?.id),
    [playableLessons, activeLesson?.id]
  );

  const hasPrev = playableIndex > 0;
  const hasNext = playableIndex >= 0 && playableIndex < playableLessons.length - 1;
  const locked = activeLesson ? isLessonLocked(course, activeLesson.id) : false;

  // Record recently watched whenever active lesson changes
  useEffect(() => {
    if (!activeLesson || activeLesson.unavailable || locked) return;
    onRecordRecent(course, activeLesson);
    if (course.lastLessonId !== activeLesson.id) {
      onUpdateCourse(course.id, (c) => ({
        ...c,
        lastLessonId: activeLesson.id,
        lastOpenedAt: Date.now()
      }));
    }
  }, [activeLesson?.id]);

  // Clear auto-advance countdown on unmount or lesson switch
  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) clearInterval(autoAdvanceTimerRef.current);
    };
  }, [activeLesson?.id]);

  const selectLesson = (lessonId, seekToSec = null) => {
    if (autoAdvanceTimerRef.current) {
      clearInterval(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
      setAutoAdvanceCountdown(null);
    }
    setActiveLessonId(lessonId);
    if (typeof seekToSec === "number") {
      setTimeout(() => {
        playerRef.current?.seekTo(seekToSec, true);
      }, 750);
    }
  };

  const goPrev = () => {
    if (!hasPrev) return;
    selectLesson(playableLessons[playableIndex - 1].id);
  };

  const goNext = () => {
    if (!hasNext) return;
    selectLesson(playableLessons[playableIndex + 1].id);
  };

  const toggleLessonComplete = (lessonId, forceComplete = null) => {
    onUpdateCourse(course.id, (prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => ({
        ...sec,
        lessons: sec.lessons.map((l) => {
          if (l.id !== lessonId) return l;
          const nextDone = forceComplete !== null ? forceComplete : !l.completed;
          return {
            ...l,
            completed: nextDone,
            completedAt: nextDone ? l.completedAt || Date.now() : null
          };
        })
      }))
    }));
  };

  const toggleLessonBookmark = (lessonId) => {
    onUpdateCourse(course.id, (prev) => ({
      ...prev,
      sections: prev.sections.map((sec) => ({
        ...sec,
        lessons: sec.lessons.map((l) =>
          l.id === lessonId ? { ...l, bookmarked: !l.bookmarked } : l
        )
      }))
    }));
  };

  const handleProgressUpdate = (lessonId, posSec, durSec) => {
    onUpdateCourse(course.id, (prev) => ({
      ...prev,
      lastOpenedAt: Date.now(),
      sections: prev.sections.map((sec) => ({
        ...sec,
        lessons: sec.lessons.map((l) =>
          l.id === lessonId
            ? {
                ...l,
                lastPositionSec: posSec,
                durationSeconds: durSec > 0 ? durSec : l.durationSeconds
              }
            : l
        )
      }))
    }));
  };

  const handleVideoEnded = (endedLesson) => {
    if (!endedLesson.completed) {
      toggleLessonComplete(endedLesson.id, true);
    }
    if (settings.autoAdvance && hasNext) {
      if (autoAdvanceTimerRef.current) clearInterval(autoAdvanceTimerRef.current);
      let count = 4;
      setAutoAdvanceCountdown(count);
      autoAdvanceTimerRef.current = setInterval(() => {
        count -= 1;
        if (count <= 0) {
          clearInterval(autoAdvanceTimerRef.current);
          autoAdvanceTimerRef.current = null;
          setAutoAdvanceCountdown(null);
          goNext();
        } else {
          setAutoAdvanceCountdown(count);
        }
      }, 1000);
    }
  };

  const cancelAutoAdvance = () => {
    if (autoAdvanceTimerRef.current) {
      clearInterval(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    setAutoAdvanceCountdown(null);
  };

  const handleRenameSection = (sectionId, nextTitle) => {
    onUpdateCourse(course.id, (prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === sectionId ? { ...s, title: nextTitle } : s))
    }));
  };

  // Global keyboard shortcuts inside the Course Workspace
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) {
        return;
      }
      if (!activeLesson) return;

      if (e.code === "Space" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        playerRef.current?.togglePlay();
      } else if (e.key.toLowerCase() === "j" || e.key === "ArrowLeft") {
        e.preventDefault();
        playerRef.current?.seekBy(-10);
      } else if (e.key.toLowerCase() === "l" || e.key === "ArrowRight") {
        e.preventDefault();
        playerRef.current?.seekBy(10);
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        goNext();
      } else if (e.key.toLowerCase() === "p") {
        e.preventDefault();
        goPrev();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleLessonComplete(activeLesson.id);
      } else if (e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleLessonBookmark(activeLesson.id);
      } else if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        const ts = playerRef.current?.getCurrentTime() || 0;
        setNoteDraftSignal({ tick: Date.now(), timestamp: ts });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeLesson?.id, playableIndex, playableLessons.length]);

  const stats = getCourseStats(course);

  return (
    <div className="workspace-shell">
      <header className="workspace-topbar">
        <div className="workspace-topbar-left">
          <button type="button" className="btn btn-ghost" onClick={onBack}>
            <ArrowLeft size={15} /> Back to Courses
          </button>
          <span className="topbar-divider" />
          <div className="workspace-course-meta">
            <strong>{course.title}</strong>
            <span className="progress-pill mono">
              {stats.completedCount}/{stats.totalCount} · {stats.percent}%
            </span>
          </div>
        </div>

        <div className="workspace-topbar-right">
          {focusLocked ? (
            <button type="button" className="focus-pill locked" onClick={onOpenFocus}>
              <ShieldCheck size={14} />
              <span className="mono">
                {String(Math.floor(focusRemaining / 60)).padStart(2, "0")}:
                {String(focusRemaining % 60).padStart(2, "0")}
              </span>
            </button>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenFocus}>
              <Clock3 size={14} /> Focus Timer
            </button>
          )}

          {course.playlistId && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={syncing}
              onClick={async () => {
                setSyncing(true);
                await onSyncCourse(course);
                setSyncing(false);
              }}
              title="Refresh playlist lessons from YouTube"
            >
              <RefreshCw size={14} className={syncing ? "spin" : ""} />
              <span className="hide-compact">Sync</span>
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setSidebarOpen((o) => !o)}
          >
            {sidebarOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            <span className="hide-compact">{sidebarOpen ? "Theater" : "Curriculum"}</span>
          </button>
        </div>
      </header>

      <div className={`workspace-grid ${sidebarOpen ? "with-sidebar" : "theater"}`}>
        <main className="workspace-main">
          {activeLesson && (
            <>
              <VideoPlayerPanel
                ref={playerRef}
                course={course}
                lesson={activeLesson}
                lessonIndex={Math.max(0, playableIndex)}
                totalPlayable={playableLessons.length || lessons.length}
                locked={locked}
                hasPrev={hasPrev}
                hasNext={hasNext}
                playbackRate={settings.defaultPlaybackRate || 1}
                onChangePlaybackRate={(rate) => onUpdateSettings({ defaultPlaybackRate: rate })}
                onPrevLesson={goPrev}
                onNextLesson={goNext}
                onToggleComplete={toggleLessonComplete}
                onToggleBookmark={toggleLessonBookmark}
                onCaptureNoteAt={(ts) => setNoteDraftSignal({ tick: Date.now(), timestamp: ts })}
                onProgressUpdate={handleProgressUpdate}
                onWatchSeconds={onWatchSeconds}
                onVideoEnded={handleVideoEnded}
                autoAdvanceCountdown={autoAdvanceCountdown}
                onCancelAutoAdvance={cancelAutoAdvance}
                onUnlockCourseLock={() =>
                  onUpdateCourse(course.id, (c) => ({ ...c, sequentialLock: false }))
                }
              />

              <LearningInfoPanel
                course={course}
                lesson={activeLesson}
                notes={local.notes}
                bookmarks={local.bookmarks}
                noteDraftSignal={noteDraftSignal}
                getCurrentTimestamp={() => playerRef.current?.getCurrentTime() || 0}
                onSeekTo={(sec) => playerRef.current?.seekTo(sec, true)}
                onSelectLesson={(lessonId, seekSec) => selectLesson(lessonId, seekSec)}
                onAddNote={onAddNote}
                onUpdateNote={onUpdateNote}
                onDeleteNote={onDeleteNote}
                onAddBookmark={onAddBookmark}
                onDeleteBookmark={onDeleteBookmark}
                onToggleLessonBookmark={toggleLessonBookmark}
                onUpdateCourseMeta={(patch) =>
                  onUpdateCourse(course.id, (c) => ({ ...c, ...patch }))
                }
              />
            </>
          )}
        </main>

        {sidebarOpen && (
          <CurriculumSidebar
            course={course}
            activeLessonId={activeLesson?.id}
            autoAdvance={Boolean(settings.autoAdvance)}
            onToggleAutoAdvance={(val) => onUpdateSettings({ autoAdvance: val })}
            onToggleSequentialLock={(val) =>
              onUpdateCourse(course.id, (c) => ({ ...c, sequentialLock: val }))
            }
            onSelectLesson={(lessonId) => selectLesson(lessonId)}
            onToggleComplete={toggleLessonComplete}
            onRenameSection={handleRenameSection}
          />
        )}
      </div>
    </div>
  );
}
