import React, { useState } from "react";
import {
  BookPlus,
  Check,
  GraduationCap,
  Link2,
  ListVideo,
  Loader2,
  Sparkles,
  X
} from "lucide-react";
import {
  CURATED_STARTER_COURSES,
  buildManualCourse,
  enrollStarterCourse,
  importCourseFromYouTube
} from "../../lib/youtubeClient";

const SUBJECTS = [
  "Web Development",
  "React",
  "JavaScript",
  "Python",
  "Computer Science",
  "DSA",
  "System Design",
  "AI & ML",
  "Design",
  "Other"
];

export function AddCourseModal({
  open,
  initialUrl = "",
  onClose,
  onCourseCreated
}) {
  const [tab, setTab] = useState("playlist");
  const [url, setUrl] = useState(initialUrl);
  const [customTitle, setCustomTitle] = useState("");
  const [subject, setSubject] = useState("Web Development");
  const [sequentialLock, setSequentialLock] = useState(false);

  const [manualTitle, setManualTitle] = useState("");
  const [manualInstructor, setManualInstructor] = useState("");
  const [manualDesc, setManualDesc] = useState("");
  const [manualLines, setManualLines] = useState("");

  const [loading, setLoading] = useState(false);
  const [loadingStarter, setLoadingStarter] = useState("");
  const [error, setError] = useState("");

  React.useEffect(() => {
    if (open) {
      setUrl(initialUrl || "");
      setError("");
    }
  }, [open, initialUrl]);

  if (!open) return null;

  async function handlePlaylistSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const course = await importCourseFromYouTube(url, {
        customTitle,
        subject,
        sequentialLock
      });
      onCourseCreated(course);
      setUrl("");
      setCustomTitle("");
      onClose();
    } catch (err) {
      setError(err?.message || "Failed to import YouTube playlist.");
    } finally {
      setLoading(false);
    }
  }

  function handleManualSubmit(e) {
    e.preventDefault();
    setError("");
    try {
      const course = buildManualCourse({
        title: manualTitle,
        instructor: manualInstructor,
        subject,
        description: manualDesc,
        rawLessons: manualLines
      });
      onCourseCreated(course);
      setManualTitle("");
      setManualInstructor("");
      setManualDesc("");
      setManualLines("");
      onClose();
    } catch (err) {
      setError(err?.message || "Could not create custom course.");
    }
  }

  async function handleStarterEnroll(starter) {
    setError("");
    setLoadingStarter(starter.key);
    try {
      const course = await enrollStarterCourse(starter);
      onCourseCreated(course);
      onClose();
    } catch (err) {
      setError(err?.message || "Failed to enroll in starter course.");
    } finally {
      setLoadingStarter("");
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <div>
            <h2>Enroll in a Course</h2>
            <p>Import a YouTube playlist into a structured, distraction-free course workspace.</p>
          </div>
          <button type="button" className="icon-ghost-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="segmented-tabs">
          <button
            type="button"
            className={tab === "playlist" ? "active" : ""}
            onClick={() => { setTab("playlist"); setError(""); }}
          >
            <Link2 size={14} /> Import Playlist URL
          </button>
          <button
            type="button"
            className={tab === "starter" ? "active" : ""}
            onClick={() => { setTab("starter"); setError(""); }}
          >
            <Sparkles size={14} /> Starter Catalog
          </button>
          <button
            type="button"
            className={tab === "manual" ? "active" : ""}
            onClick={() => { setTab("manual"); setError(""); }}
          >
            <ListVideo size={14} /> Custom Syllabus
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}

        {tab === "playlist" && (
          <form onSubmit={handlePlaylistSubmit} className="modal-form">
            <div className="field">
              <label>YOUTUBE PLAYLIST OR VIDEO URL</label>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/playlist?list=PL..."
                required
                autoFocus
              />
              <span className="field-hint">
                Supports full playlist URLs, watch URLs with a list parameter, or standalone lecture links.
              </span>
            </div>

            <div className="field-row">
              <div className="field">
                <label>COURSE TITLE (OPTIONAL)</label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Auto-detected from playlist"
                />
              </div>
              <div className="field">
                <label>SUBJECT TRACK</label>
                <select value={subject} onChange={(e) => setSubject(e.target.value)}>
                  {SUBJECTS.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={sequentialLock}
                onChange={(e) => setSequentialLock(e.target.checked)}
              />
              <span>
                <strong>Sequential module progression</strong>
                <small>Lock future lessons until the preceding lesson is completed.</small>
              </span>
            </label>

            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 size={15} className="spin" /> Importing syllabus...
                  </>
                ) : (
                  <>
                    <BookPlus size={15} /> Create Course Workspace
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {tab === "starter" && (
          <div className="starter-list">
            {CURATED_STARTER_COURSES.map((starter) => {
              const isBusy = loadingStarter === starter.key;
              return (
                <div key={starter.key} className="starter-item">
                  <img src={starter.thumbnail} alt={starter.title} />
                  <div className="starter-info">
                    <div className="starter-meta">
                      <span className="subject-tag">{starter.subject}</span>
                      <span>{starter.lessonCountLabel}</span>
                    </div>
                    <h4>{starter.title}</h4>
                    <p>{starter.description}</p>
                    <span className="starter-instructor">Instructor: {starter.instructor}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={Boolean(loadingStarter)}
                    onClick={() => handleStarterEnroll(starter)}
                  >
                    {isBusy ? (
                      <>
                        <Loader2 size={14} className="spin" /> Loading...
                      </>
                    ) : (
                      <>
                        <Check size={14} /> Enroll
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {tab === "manual" && (
          <form onSubmit={handleManualSubmit} className="modal-form">
            <div className="field-row">
              <div className="field">
                <label>COURSE TITLE</label>
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="e.g. Distributed Systems Study Track"
                  required
                />
              </div>
              <div className="field">
                <label>INSTRUCTOR / SOURCE</label>
                <input
                  type="text"
                  value={manualInstructor}
                  onChange={(e) => setManualInstructor(e.target.value)}
                  placeholder="e.g. MIT OpenCourseWare"
                />
              </div>
            </div>

            <div className="field">
              <label>SUBJECT TRACK</label>
              <select value={subject} onChange={(e) => setSubject(e.target.value)}>
                {SUBJECTS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>LESSONS (ONE PER LINE: TITLE | YOUTUBE URL)</label>
              <textarea
                rows={5}
                value={manualLines}
                onChange={(e) => setManualLines(e.target.value)}
                placeholder={"Lesson 1: Introduction | https://www.youtube.com/watch?v=...\nLesson 2: Architecture | https://youtu.be/..."}
                required
              />
            </div>

            <div className="field">
              <label>DESCRIPTION (OPTIONAL)</label>
              <input
                type="text"
                value={manualDesc}
                onChange={(e) => setManualDesc(e.target.value)}
                placeholder="Course goals and overview"
              />
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                <GraduationCap size={15} /> Build Course
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
