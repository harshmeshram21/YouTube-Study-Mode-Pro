import React, { useMemo, useState } from "react";
import { ArrowDownUp, BookOpen, BookPlus, Search } from "lucide-react";
import { getCourseStats } from "../../lib/storage";
import { CourseCard } from "./CourseCard";

export function CoursesView({
  courses,
  onOpenAddCourse,
  onOpenBackup,
  onOpenCourse,
  onRenameCourse,
  onSyncCourse,
  onDeleteCourse
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("All");

  const subjects = useMemo(() => {
    const set = new Set(courses.map((c) => c.subject || "Other"));
    return ["All", ...Array.from(set)];
  }, [courses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses
      .filter((course) => {
        const stats = getCourseStats(course);
        if (statusFilter === "in_progress" && stats.isCompleted) return false;
        if (statusFilter === "completed" && !stats.isCompleted) return false;
        if (subjectFilter !== "All" && (course.subject || "Other") !== subjectFilter) return false;
        if (q) {
          return (
            course.title.toLowerCase().includes(q) ||
            (course.instructor || "").toLowerCase().includes(q) ||
            (course.subject || "").toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0));
  }, [courses, search, statusFilter, subjectFilter]);

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div className="search-box">
          <Search size={15} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search courses by title, instructor, or subject..."
          />
        </div>

        <div className="toolbar-filters">
          <div className="pill-filter-group">
            <button
              type="button"
              className={statusFilter === "all" ? "active" : ""}
              onClick={() => setStatusFilter("all")}
            >
              All
            </button>
            <button
              type="button"
              className={statusFilter === "in_progress" ? "active" : ""}
              onClick={() => setStatusFilter("in_progress")}
            >
              In Progress
            </button>
            <button
              type="button"
              className={statusFilter === "completed" ? "active" : ""}
              onClick={() => setStatusFilter("completed")}
            >
              Completed
            </button>
          </div>

          <select
            className="compact-select"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
          >
            {subjects.map((sub) => (
              <option key={sub} value={sub}>
                {sub === "All" ? "All subjects" : sub}
              </option>
            ))}
          </select>

          <button type="button" className="btn btn-secondary" onClick={onOpenBackup}>
            <ArrowDownUp size={14} /> Export / Import
          </button>

          <button type="button" className="btn btn-primary" onClick={onOpenAddCourse}>
            <BookPlus size={15} /> Import Playlist
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-card">
          <BookOpen size={26} />
          <h4>{courses.length === 0 ? "Your course catalog is empty" : "No matching courses"}</h4>
          <p>
            {courses.length === 0
              ? "Paste a YouTube playlist URL to generate a complete course syllabus with modules, progress tracking, and timestamped notes."
              : "Adjust your search or filters to view your courses."}
          </p>
          {courses.length === 0 && (
            <button type="button" className="btn btn-primary" onClick={onOpenAddCourse}>
              <BookPlus size={15} /> Enroll in your first course
            </button>
          )}
        </div>
      ) : (
        <div className="courses-grid">
          {filtered.map((course) => (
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
    </div>
  );
}
