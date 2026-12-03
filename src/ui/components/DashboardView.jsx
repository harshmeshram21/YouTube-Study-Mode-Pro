import React, { useMemo, useState } from "react";
import {
  Award,
  BookOpen,
  BookPlus,
  CheckCircle2,
  Clock3,
  Flame,
  Play,
  Sparkles
} from "lucide-react";
import {
  computeStreak,
  computeTimeStats,
  getCourseStats
} from "../../lib/storage";
import { CURATED_STARTER_COURSES, enrollStarterCourse } from "../../lib/youtubeClient";
import { formatStudyDuration, formatTimestamp } from "../../lib/youtubeParser";
import { CourseCard } from "./CourseCard";

export function DashboardView({
  courses,
  local,
  settings,
  onOpenAddCourse,
  onOpenCourse,
  onOpenLessonAt,
  onRenameCourse,
  onSyncCourse,
  onDeleteCourse,
  onCourseCreated,
  onNavigate
}) {
  const [courseTab, setCourseTab] = useState("all");
  const [enrollingStarter, setEnrollingStarter] = useState("");

  const timeStats = useMemo(
    () => computeTimeStats(local.dailyWatch, local.watchSeconds),
    [local.dailyWatch, local.watchSeconds]
  );
  const streak = useMemo(() => computeStreak(local.dailyWatch), [local.dailyWatch]);

  const enrichedCourses = useMemo(
    () =>
      [...courses]
        .map((c) => ({ course: c, stats: getCourseStats(c) }))
        .sort((a, b) => (b.course.lastOpenedAt || 0) - (a.course.lastOpenedAt || 0)),
    [courses]
  );

  const totalLessons = enrichedCourses.reduce((sum, item) => sum + item.stats.totalCount, 0);
  const completedLessons = enrichedCourses.reduce((sum, item) => sum + item.stats.completedCount, 0);
  const completedCoursesCount = enrichedCourses.filter((item) => item.stats.isCompleted).length;

  const continueTarget =
    enrichedCourses.find((item) => !item.stats.isCompleted && item.stats.totalCount > 0) ||
    enrichedCourses[0] ||
    null;

  const filteredCourses = enrichedCourses.filter(({ stats }) => {
    if (courseTab === "in_progress") return !stats.isCompleted;
    if (courseTab === "completed") return stats.isCompleted;
    return true;
  });

  const weeklyMax = Math.max(
    (settings.dailyGoalMinutes || 60) * 60,
    ...timeStats.last7Days.map((d) => d.seconds),
    1800
  );

  const dailyGoalSeconds = (settings.dailyGoalMinutes || 60) * 60;
  const todayGoalPct = Math.min(100, Math.round((timeStats.todaySeconds / dailyGoalSeconds) * 100));

  async function handleQuickStarter(starter) {
    setEnrollingStarter(starter.key);
    try {
      const course = await enrollStarterCourse(starter);
      onCourseCreated(course);
    } finally {
      setEnrollingStarter("");
    }
  }

  return (
    <div className="page-stack">
      {/* Continue Learning Spotlight */}
      {continueTarget ? (
        <section className="continue-spotlight">
          <div
            className="spotlight-thumb"
            onClick={() =>
              onOpenLessonAt(
                continueTarget.course.id,
                continueTarget.stats.lastLesson?.id,
                continueTarget.stats.lastLesson?.lastPositionSec || 0
              )
            }
          >
            {continueTarget.course.thumbnail ? (
              <img
                src={continueTarget.course.thumbnail}
                alt={continueTarget.course.title}
              />
            ) : (
              <div className="course-thumb-fallback">
                <BookOpen size={28} />
              </div>
            )}
          </div>

          <div className="spotlight-body">
            <div className="spotlight-eyebrow">
              <span>CONTINUE LEARNING</span>
              <span className="subject-tag">{continueTarget.course.subject}</span>
            </div>
            <h2>{continueTarget.course.title}</h2>
            <p className="spotlight-lesson">
              {continueTarget.stats.lastLesson ? (
                <>
                  Lesson: <strong>{continueTarget.stats.lastLesson.title}</strong>
                  {(continueTarget.stats.lastLesson.lastPositionSec || 0) > 8 && (
                    <span className="mono resume-inline">
                      · Resume at {formatTimestamp(continueTarget.stats.lastLesson.lastPositionSec)}
                    </span>
                  )}
                </>
              ) : (
                "Ready to begin your first lesson"
              )}
            </p>

            <div className="spotlight-progress-row">
              <div className="progress-track">
                <div
                  className={`progress-fill ${continueTarget.stats.isCompleted ? "done" : ""}`}
                  style={{ width: `${continueTarget.stats.percent}%` }}
                />
              </div>
              <span className="mono spotlight-pct">
                {continueTarget.stats.completedCount}/{continueTarget.stats.totalCount} lessons ({continueTarget.stats.percent}%)
              </span>
            </div>

            <div className="spotlight-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  onOpenLessonAt(
                    continueTarget.course.id,
                    continueTarget.stats.lastLesson?.id,
                    continueTarget.stats.lastLesson?.lastPositionSec || 0
                  )
                }
              >
                <Play size={14} fill="currentColor" />
                {continueTarget.stats.isCompleted ? "Review Course" : "Resume Lesson"}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onOpenAddCourse}
              >
                <BookPlus size={14} /> Add Course
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="onboarding-card">
          <div className="onboarding-copy">
            <span className="eyebrow-sm">WELCOME TO YOUR LEARNING WORKSPACE</span>
            <h2>Turn any YouTube playlist into a structured online course.</h2>
            <p>
              Paste a YouTube playlist link to import lessons into modules, track completion, take
              timestamped notes, and study without YouTube recommendations or clutter.
            </p>
            <div className="onboarding-actions">
              <button type="button" className="btn btn-primary" onClick={onOpenAddCourse}>
                <BookPlus size={15} /> Import YouTube Playlist
              </button>
            </div>
          </div>

          <div className="starter-quick-panel">
            <div className="starter-quick-head">
              <Sparkles size={14} />
              <span>Quick-start curated courses</span>
            </div>
            <div className="starter-quick-list">
              {CURATED_STARTER_COURSES.map((starter) => (
                <button
                  key={starter.key}
                  type="button"
                  className="starter-quick-item"
                  disabled={Boolean(enrollingStarter)}
                  onClick={() => handleQuickStarter(starter)}
                >
                  <div>
                    <strong>{starter.title}</strong>
                    <small>{starter.instructor} · {starter.subject}</small>
                  </div>
                  <span className="btn-inline-tag">
                    {enrollingStarter === starter.key ? "Importing..." : "Enroll"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4 Core LMS Metrics */}
      <section className="metrics-grid">
        <div className="metric-card">
          <div className="metric-head">
            <span>STUDY STREAK</span>
            <Flame size={15} />
          </div>
          <strong className="mono">{streak.currentStreak} {streak.currentStreak === 1 ? "day" : "days"}</strong>
          <small>Best streak: {streak.bestStreak} days</small>
        </div>

        <div className="metric-card">
          <div className="metric-head">
            <span>TOTAL LEARNING</span>
            <Clock3 size={15} />
          </div>
          <strong className="mono">{formatStudyDuration(timeStats.totalSeconds)}</strong>
          <small>Today: {formatStudyDuration(timeStats.todaySeconds)} ({todayGoalPct}% of goal)</small>
        </div>

        <div className="metric-card">
          <div className="metric-head">
            <span>LESSONS PROGRESS</span>
            <CheckCircle2 size={15} />
          </div>
          <strong className="mono">
            {completedLessons} / {totalLessons}
          </strong>
          <small>
            {totalLessons > 0
              ? `${Math.round((completedLessons / totalLessons) * 100)}% overall completion`
              : "Enroll in a course to start"}
          </small>
        </div>

        <div className="metric-card">
          <div className="metric-head">
            <span>COMPLETED COURSES</span>
            <Award size={15} />
          </div>
          <strong className="mono">{completedCoursesCount}</strong>
          <small>{courses.length} total enrolled</small>
        </div>
      </section>

      {/* My Courses Section */}
      <section className="dashboard-section">
        <div className="section-header-row">
          <div>
            <h3>My Courses</h3>
            <p>Resume active tracks or manage your enrolled playlists.</p>
          </div>
          <div className="section-header-tools">
            <div className="pill-filter-group">
              <button
                type="button"
                className={courseTab === "all" ? "active" : ""}
                onClick={() => setCourseTab("all")}
              >
                All ({courses.length})
              </button>
              <button
                type="button"
                className={courseTab === "in_progress" ? "active" : ""}
                onClick={() => setCourseTab("in_progress")}
              >
                In Progress
              </button>
              <button
                type="button"
                className={courseTab === "completed" ? "active" : ""}
                onClick={() => setCourseTab("completed")}
              >
                Completed ({completedCoursesCount})
              </button>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenAddCourse}>
              <BookPlus size={14} /> Add Course
            </button>
          </div>
        </div>

        {filteredCourses.length === 0 ? (
          <div className="empty-card">
            <BookOpen size={24} />
            <h4>No courses in this view</h4>
            <p>
              {courses.length === 0
                ? "Import any YouTube playlist to build your personal course library."
                : "Try switching tabs above or enroll in a new course."}
            </p>
          </div>
        ) : (
          <div className="courses-grid">
            {filteredCourses.slice(0, 6).map(({ course }) => (
              <CourseCard
                key={course.id}
                course={course}
                onOpenCourse={onOpenCourse}
                onRenameCourse={onRenameCourse}
                onSyncCourse={onSyncCourse}
                onDeleteCourse={onDeleteCourse}
              />
            ))}
          </div>
        )}
      </section>

      {/* Recently Watched + Weekly Activity Split */}
      <section className="dashboard-split">
        <div className="panel-card">
          <div className="panel-card-head">
            <div>
              <h3>Recently Watched</h3>
              <p>Jump straight back into your recent lessons.</p>
            </div>
          </div>

          {!(local.recentlyWatched || []).length ? (
            <div className="empty-inline">
              <p>Lessons you open in the Course Workspace will appear here for quick access.</p>
            </div>
          ) : (
            <div className="recent-list">
              {(local.recentlyWatched || []).slice(0, 5).map((item) => (
                <button
                  key={`${item.courseId}-${item.lessonId}`}
                  type="button"
                  className="recent-row"
                  onClick={() => onOpenLessonAt(item.courseId, item.lessonId, item.timestamp || 0)}
                >
                  <img
                    src={item.thumbnail || `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`}
                    alt=""
                  />
                  <div className="recent-copy">
                    <strong>{item.lessonTitle}</strong>
                    <small>
                      {item.courseTitle}
                      {item.timestamp > 5 ? ` · @ ${formatTimestamp(item.timestamp)}` : ""}
                    </small>
                  </div>
                  <span className="recent-play-icon">
                    <Play size={13} fill="currentColor" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="panel-card">
          <div className="panel-card-head">
            <div>
              <h3>Weekly Learning Activity</h3>
              <p>
                {formatStudyDuration(timeStats.weekSeconds)} studied over the last 7 days
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigate("analytics")}
            >
              Details
            </button>
          </div>

          <div className="mini-bar-chart">
            {timeStats.last7Days.map((day) => {
              const pct = day.seconds > 0 ? Math.max(6, Math.round((day.seconds / weeklyMax) * 100)) : 0;
              return (
                <div key={day.key} className="mini-bar-col" title={`${day.dateLabel}: ${formatStudyDuration(day.seconds)}`}>
                  <span className="mini-bar-val mono">
                    {day.seconds > 0 ? formatStudyDuration(day.seconds) : ""}
                  </span>
                  <div className="mini-bar-track">
                    <div className="mini-bar-fill" style={{ height: `${pct}%` }} />
                  </div>
                  <span className="mini-bar-day">{day.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
