import React, { useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  MoreHorizontal,
  Pencil,
  Play,
  RefreshCw,
  Trash2
} from "lucide-react";
import { getCourseStats } from "../../lib/storage";
import { formatStudyDuration } from "../../lib/youtubeParser";

export function CourseCard({
  course,
  onOpenCourse,
  onRenameCourse,
  onSyncCourse,
  onDeleteCourse
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftTitle, setDraftTitle] = useState(course.title);
  const stats = getCourseStats(course);

  const ctaLabel = stats.isCompleted
    ? "Review Course"
    : stats.completedCount > 0 || (stats.lastLesson?.lastPositionSec || 0) > 0
      ? "Continue Learning"
      : "Start Course";

  const handleRenameSubmit = (e) => {
    e.preventDefault();
    const cleaned = draftTitle.trim();
    if (cleaned && cleaned !== course.title) {
      onRenameCourse(course.id, cleaned);
    }
    setRenaming(false);
  };

  return (
    <article className="course-card">
      <div className="course-thumb-wrap" onClick={() => onOpenCourse(course.id)}>
        {course.thumbnail ? (
          <img
            src={course.thumbnail}
            alt={course.title}
            className="course-thumb"
            loading="lazy"
          />
        ) : (
          <div className="course-thumb-fallback">
            <BookOpen size={24} />
          </div>
        )}
        <div className="course-thumb-meta">
          <span>{stats.totalCount} lessons</span>
          {stats.totalSeconds > 0 && <span>{formatStudyDuration(stats.totalSeconds)}</span>}
        </div>
        <div className="course-thumb-progress">
          <div style={{ width: `${stats.percent}%` }} />
        </div>
      </div>

      <div className="course-card-body">
        <div className="course-card-top">
          <span className="subject-tag">{course.subject || "Course"}</span>
          <div className="card-menu-wrap">
            <button
              type="button"
              className="icon-ghost-btn"
              aria-label="Course options"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <MoreHorizontal size={15} />
            </button>
            {menuOpen && (
              <div className="dropdown-menu" onMouseLeave={() => setMenuOpen(false)}>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setDraftTitle(course.title);
                    setRenaming(true);
                  }}
                >
                  <Pencil size={13} /> Rename course
                </button>
                {course.playlistId && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onSyncCourse(course);
                    }}
                  >
                    <RefreshCw size={13} /> Sync playlist
                  </button>
                )}
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeleteCourse(course.id);
                  }}
                >
                  <Trash2 size={13} /> Remove course
                </button>
              </div>
            )}
          </div>
        </div>

        {renaming ? (
          <form onSubmit={handleRenameSubmit} className="inline-rename-form">
            <input
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              autoFocus
              onBlur={handleRenameSubmit}
            />
          </form>
        ) : (
          <h3 className="course-card-title" onClick={() => onOpenCourse(course.id)}>
            {course.title}
          </h3>
        )}

        <p className="course-instructor">{course.instructor || "Self-Paced Track"}</p>

        <div className="course-last-lesson">
          {stats.isCompleted ? (
            <span className="completed-label">
              <CheckCircle2 size={13} /> All lessons completed
            </span>
          ) : stats.lastLesson ? (
            <span>
              Up next: <strong>{stats.lastLesson.title}</strong>
            </span>
          ) : (
            <span>Ready to start</span>
          )}
        </div>

        <div className="course-progress-block">
          <div className="progress-track">
            <div
              className={`progress-fill ${stats.isCompleted ? "done" : ""}`}
              style={{ width: `${stats.percent}%` }}
            />
          </div>
          <div className="progress-meta">
            <span>
              {stats.completedCount} / {stats.totalCount} lessons
            </span>
            <span className="mono">{stats.percent}%</span>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-full"
          onClick={() => onOpenCourse(course.id)}
        >
          <Play size={14} fill="currentColor" />
          {ctaLabel}
        </button>
      </div>
    </article>
  );
}
