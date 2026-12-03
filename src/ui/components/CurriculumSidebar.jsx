import React, { useState } from "react";
import {
  AlertCircle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Lock,
  Pencil,
  PlayCircle
} from "lucide-react";
import { getCourseStats, isLessonLocked } from "../../lib/storage";
import { formatStudyDuration, formatTimestamp } from "../../lib/youtubeParser";

export function CurriculumSidebar({
  course,
  activeLessonId,
  autoAdvance,
  onToggleAutoAdvance,
  onToggleSequentialLock,
  onSelectLesson,
  onToggleComplete,
  onRenameSection
}) {
  const [filter, setFilter] = useState("all");
  const [collapsedIds, setCollapsedIds] = useState({});
  const [editingSecId, setEditingSecId] = useState(null);
  const [secDraft, setSecDraft] = useState("");

  const stats = getCourseStats(course);

  const toggleCollapse = (sectionId) => {
    setCollapsedIds((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  let runningNumber = 0;

  return (
    <aside className="curriculum-sidebar">
      <div className="curriculum-header">
        <div className="curriculum-title-row">
          <div>
            <span className="eyebrow-sm">COURSE CURRICULUM</span>
            <h2>{course.title}</h2>
            <p className="curriculum-instructor">{course.instructor}</p>
          </div>
        </div>

        <div className="curriculum-progress">
          <div className="progress-track">
            <div
              className={`progress-fill ${stats.isCompleted ? "done" : ""}`}
              style={{ width: `${stats.percent}%` }}
            />
          </div>
          <div className="progress-meta">
            <span>
              {stats.completedCount} of {stats.totalCount} lessons completed
            </span>
            <span className="mono">{stats.percent}%</span>
          </div>
        </div>

        <div className="curriculum-controls">
          <div className="pill-filter-group">
            <button
              type="button"
              className={filter === "all" ? "active" : ""}
              onClick={() => setFilter("all")}
            >
              All
            </button>
            <button
              type="button"
              className={filter === "remaining" ? "active" : ""}
              onClick={() => setFilter("remaining")}
            >
              Remaining
            </button>
            <button
              type="button"
              className={filter === "bookmarked" ? "active" : ""}
              onClick={() => setFilter("bookmarked")}
            >
              Bookmarked
            </button>
          </div>
        </div>

        <div className="curriculum-toggles">
          <label className="mini-switch-row">
            <span>Auto-advance next lesson</span>
            <input
              type="checkbox"
              checked={autoAdvance}
              onChange={(e) => onToggleAutoAdvance(e.target.checked)}
            />
          </label>
          <label className="mini-switch-row">
            <span>Sequential lock</span>
            <input
              type="checkbox"
              checked={Boolean(course.sequentialLock)}
              onChange={(e) => onToggleSequentialLock(e.target.checked)}
            />
          </label>
        </div>
      </div>

      <div className="curriculum-sections">
        {(course.sections || []).map((section) => {
          const isCollapsed = Boolean(collapsedIds[section.id]);
          const playableInSection = section.lessons.filter((l) => !l.unavailable);
          const completedInSection = playableInSection.filter((l) => l.completed).length;
          const sectionSeconds = playableInSection.reduce(
            (sum, l) => sum + (Number(l.durationSeconds) || 0),
            0
          );

          const visibleLessons = section.lessons.filter((lesson) => {
            if (filter === "remaining") return !lesson.completed && !lesson.unavailable;
            if (filter === "bookmarked") return Boolean(lesson.bookmarked);
            return true;
          });

          const startIdx = runningNumber;
          runningNumber += section.lessons.length;

          if (filter !== "all" && visibleLessons.length === 0) return null;

          return (
            <div key={section.id} className="module-group">
              <div className="module-header">
                <button
                  type="button"
                  className="module-toggle"
                  onClick={() => toggleCollapse(section.id)}
                >
                  {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                  <div className="module-title-block">
                    {editingSecId === section.id ? (
                      <input
                        className="module-rename-input"
                        value={secDraft}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setSecDraft(e.target.value)}
                        onBlur={() => {
                          if (secDraft.trim()) onRenameSection(section.id, secDraft.trim());
                          setEditingSecId(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            if (secDraft.trim()) onRenameSection(section.id, secDraft.trim());
                            setEditingSecId(null);
                          }
                        }}
                        autoFocus
                      />
                    ) : (
                      <strong>{section.title}</strong>
                    )}
                    <small>
                      {completedInSection}/{playableInSection.length} completed
                      {sectionSeconds > 0 ? ` · ${formatStudyDuration(sectionSeconds)}` : ""}
                    </small>
                  </div>
                </button>
                <button
                  type="button"
                  className="icon-ghost-btn module-edit-btn"
                  title="Rename module"
                  onClick={() => {
                    setEditingSecId(section.id);
                    setSecDraft(section.title);
                  }}
                >
                  <Pencil size={12} />
                </button>
              </div>

              {!isCollapsed && (
                <div className="module-lessons">
                  {visibleLessons.map((lesson) => {
                    const globalIdx = startIdx + section.lessons.indexOf(lesson);
                    const isActive = lesson.id === activeLessonId;
                    const locked = isLessonLocked(course, lesson.id);
                    const resumePct =
                      lesson.durationSeconds > 0 && lesson.lastPositionSec > 0 && !lesson.completed
                        ? Math.min(95, Math.round((lesson.lastPositionSec / lesson.durationSeconds) * 100))
                        : 0;

                    return (
                      <div
                        key={lesson.id}
                        className={`lesson-row ${isActive ? "active" : ""} ${
                          lesson.completed ? "completed" : ""
                        } ${locked ? "locked" : ""} ${lesson.unavailable ? "unavailable" : ""}`}
                      >
                        <button
                          type="button"
                          className={`lesson-check ${lesson.completed ? "checked" : ""}`}
                          disabled={locked || lesson.unavailable}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleComplete(lesson.id);
                          }}
                          title={
                            lesson.unavailable
                              ? "Unavailable"
                              : locked
                                ? "Complete previous lesson first"
                                : lesson.completed
                                  ? "Completed"
                                  : "Mark lesson completed"
                          }
                        >
                          {lesson.unavailable ? (
                            <AlertCircle size={12} />
                          ) : locked ? (
                            <Lock size={11} />
                          ) : lesson.completed ? (
                            <Check size={12} strokeWidth={2.5} />
                          ) : null}
                        </button>

                        <button
                          type="button"
                          className="lesson-select-btn"
                          onClick={() => onSelectLesson(lesson.id)}
                        >
                          <div className="lesson-row-top">
                            <span className="lesson-index mono">
                              {String(globalIdx + 1).padStart(2, "0")}
                            </span>
                            <span className="lesson-name">{lesson.title}</span>
                          </div>
                          <div className="lesson-row-meta">
                            {isActive && !locked && !lesson.unavailable && (
                              <span className="playing-badge">
                                <PlayCircle size={11} /> Current
                              </span>
                            )}
                            {lesson.unavailable && <span>Unavailable</span>}
                            {locked && <span>Locked</span>}
                            {!lesson.unavailable && lesson.durationText && (
                              <span className="mono">{lesson.durationText}</span>
                            )}
                            {!lesson.completed && lesson.lastPositionSec > 8 && (
                              <span className="mono resume-tag">
                                @ {formatTimestamp(lesson.lastPositionSec)}
                              </span>
                            )}
                            {lesson.bookmarked && (
                              <Bookmark size={11} className="bookmark-flag" fill="currentColor" />
                            )}
                          </div>
                          {resumePct > 0 && (
                            <div className="lesson-mini-progress">
                              <div style={{ width: `${resumePct}%` }} />
                            </div>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
