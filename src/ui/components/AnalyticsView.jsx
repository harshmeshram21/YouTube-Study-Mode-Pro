import React, { useMemo } from "react";
import { Award, Calendar, Clock3, Flame } from "lucide-react";
import {
  computeStreak,
  computeTimeStats,
  getCourseStats
} from "../../lib/storage";
import { formatStudyDuration } from "../../lib/youtubeParser";

const DAILY_GOAL_OPTIONS = [30, 45, 60, 90, 120];

export function AnalyticsView({ courses, local, settings, onUpdateSettings }) {
  const timeStats = useMemo(
    () => computeTimeStats(local.dailyWatch, local.watchSeconds),
    [local.dailyWatch, local.watchSeconds]
  );
  const streak = useMemo(() => computeStreak(local.dailyWatch), [local.dailyWatch]);

  const dailyGoalMin = settings.dailyGoalMinutes || 60;
  const dailyGoalSec = dailyGoalMin * 60;
  const maxWeekSec = Math.max(dailyGoalSec, ...timeStats.last7Days.map((d) => d.seconds), 1800);

  const courseRows = useMemo(
    () =>
      courses.map((c) => ({
        course: c,
        stats: getCourseStats(c)
      })),
    [courses]
  );

  const getHeatLevel = (seconds) => {
    if (!seconds || seconds < 60) return 0;
    const ratio = seconds / dailyGoalSec;
    if (ratio < 0.35) return 1;
    if (ratio < 0.75) return 2;
    if (ratio < 1.1) return 3;
    return 4;
  };

  return (
    <div className="page-stack">
      <div className="analytics-header-bar">
        <div className="metrics-grid compact">
          <div className="metric-card">
            <div className="metric-head">
              <span>TODAY</span>
              <Clock3 size={15} />
            </div>
            <strong className="mono">{formatStudyDuration(timeStats.todaySeconds)}</strong>
            <small>Goal: {dailyGoalMin}m daily</small>
          </div>

          <div className="metric-card">
            <div className="metric-head">
              <span>THIS WEEK (7D)</span>
              <Calendar size={15} />
            </div>
            <strong className="mono">{formatStudyDuration(timeStats.weekSeconds)}</strong>
            <small>Avg {formatStudyDuration(Math.round(timeStats.weekSeconds / 7))}/day</small>
          </div>

          <div className="metric-card">
            <div className="metric-head">
              <span>THIS MONTH (30D)</span>
              <Award size={15} />
            </div>
            <strong className="mono">{formatStudyDuration(timeStats.monthSeconds)}</strong>
            <small>Total lifetime: {formatStudyDuration(timeStats.totalSeconds)}</small>
          </div>

          <div className="metric-card">
            <div className="metric-head">
              <span>STUDY STREAK</span>
              <Flame size={15} />
            </div>
            <strong className="mono">{streak.currentStreak} days</strong>
            <small>Best record: {streak.bestStreak} days</small>
          </div>
        </div>
      </div>

      <div className="analytics-split">
        <section className="panel-card">
          <div className="panel-card-head">
            <div>
              <h3>Weekly Study Breakdown</h3>
              <p>Daily tracked learning time against your {dailyGoalMin}m target.</p>
            </div>
            <div className="goal-selector">
              <span>Daily goal</span>
              <select
                value={dailyGoalMin}
                onChange={(e) => onUpdateSettings({ dailyGoalMinutes: Number(e.target.value) })}
              >
                {DAILY_GOAL_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}m
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="weekly-chart">
            {timeStats.last7Days.map((day) => {
              const pct = day.seconds > 0 ? Math.max(5, Math.round((day.seconds / maxWeekSec) * 100)) : 0;
              return (
                <div key={day.key} className="weekly-col">
                  <span className="mono weekly-val">
                    {day.seconds > 0 ? formatStudyDuration(day.seconds) : "—"}
                  </span>
                  <div className="weekly-track">
                    <div className="weekly-fill" style={{ height: `${pct}%` }} />
                  </div>
                  <span className="weekly-day">{day.label}</span>
                  <small className="weekly-date">{day.dateLabel}</small>
                </div>
              );
            })}
          </div>
        </section>

        <section className="panel-card">
          <div className="panel-card-head">
            <div>
              <h3>30-Day Consistency Heatmap</h3>
              <p>Days with at least 1 minute of active learning count toward your streak.</p>
            </div>
          </div>

          <div className="heatmap-grid">
            {timeStats.last30Days.map((day) => (
              <div
                key={day.key}
                className={`heatmap-cell level-${getHeatLevel(day.seconds)}`}
                title={`${day.dateLabel}: ${formatStudyDuration(day.seconds)}`}
              />
            ))}
          </div>

          <div className="heatmap-legend">
            <span>Less</span>
            <i className="heatmap-cell level-0" />
            <i className="heatmap-cell level-1" />
            <i className="heatmap-cell level-2" />
            <i className="heatmap-cell level-3" />
            <i className="heatmap-cell level-4" />
            <span>More</span>
          </div>
        </section>
      </div>

      <section className="panel-card">
        <div className="panel-card-head">
          <div>
            <h3>Course Completion Progress</h3>
            <p>Syllabus progress across all enrolled courses.</p>
          </div>
        </div>

        {courseRows.length === 0 ? (
          <div className="empty-inline">
            <p>No enrolled courses yet.</p>
          </div>
        ) : (
          <div className="course-progress-table">
            {courseRows.map(({ course, stats }) => (
              <div key={course.id} className="course-progress-row">
                <div className="cp-title">
                  <strong>{course.title}</strong>
                  <small>{course.instructor} · {course.subject}</small>
                </div>
                <div className="cp-bar-wrap">
                  <div className="progress-track">
                    <div
                      className={`progress-fill ${stats.isCompleted ? "done" : ""}`}
                      style={{ width: `${stats.percent}%` }}
                    />
                  </div>
                </div>
                <div className="cp-nums mono">
                  {stats.completedCount}/{stats.totalCount} ({stats.percent}%)
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
