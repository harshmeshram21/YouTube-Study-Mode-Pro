import React, { useEffect, useState } from "react";
import {
  Bookmark,
  Check,
  Clock,
  ExternalLink,
  FileText,
  Link2,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2
} from "lucide-react";
import { flattenLessons } from "../../lib/storage";
import { formatStudyDuration, formatTimestamp } from "../../lib/youtubeParser";

export function LearningInfoPanel({
  course,
  lesson,
  notes,
  bookmarks,
  noteDraftSignal,
  getCurrentTimestamp,
  onSeekTo,
  onSelectLesson,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onAddBookmark,
  onDeleteBookmark,
  onToggleLessonBookmark,
  onUpdateCourseMeta
}) {
  const [activeTab, setActiveTab] = useState("notes");
  const [noteScope, setNoteScope] = useState("lesson");
  const [noteSearch, setNoteSearch] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [noteTimestamp, setNoteTimestamp] = useState(0);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [editingNoteBody, setEditingNoteBody] = useState("");

  const [bookmarkLabel, setBookmarkLabel] = useState("");

  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState(course.description || "");
  const [newObjective, setNewObjective] = useState("");
  const [resTitle, setResTitle] = useState("");
  const [resUrl, setResUrl] = useState("");

  const noteInputRef = React.useRef(null);

  useEffect(() => {
    setDescDraft(course.description || "");
  }, [course.id, course.description]);

  useEffect(() => {
    if (noteDraftSignal && noteDraftSignal.tick > 0) {
      setActiveTab("notes");
      setNoteTimestamp(noteDraftSignal.timestamp || 0);
      setTimeout(() => noteInputRef.current?.focus(), 40);
    }
  }, [noteDraftSignal]);

  const courseNotes = (notes || []).filter((n) => n.courseId === course.id);
  const filteredNotes = courseNotes.filter((n) => {
    if (noteScope === "lesson" && n.lessonId !== lesson?.id) return false;
    if (noteSearch.trim()) {
      const q = noteSearch.toLowerCase();
      return (
        n.body.toLowerCase().includes(q) ||
        (n.lessonTitle || "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const courseBookmarks = (bookmarks || []).filter((b) => b.courseId === course.id);
  const bookmarkedLessons = flattenLessons(course).filter((l) => l.bookmarked);

  const handleSaveNewNote = (e) => {
    e.preventDefault();
    if (!noteBody.trim() || !lesson) return;
    const ts = noteTimestamp > 0 ? noteTimestamp : getCurrentTimestamp();
    onAddNote({
      courseId: course.id,
      courseTitle: course.title,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      videoId: lesson.videoId,
      title: lesson.title,
      url: `https://www.youtube.com/watch?v=${lesson.videoId}&t=${ts}s`,
      timestamp: ts,
      body: noteBody.trim()
    });
    setNoteBody("");
    setNoteTimestamp(0);
  };

  const handleAddTimestampBookmark = (e) => {
    e.preventDefault();
    if (!lesson) return;
    const ts = getCurrentTimestamp();
    onAddBookmark({
      courseId: course.id,
      lessonId: lesson.id,
      lessonTitle: lesson.title,
      videoId: lesson.videoId,
      timestamp: ts,
      label: bookmarkLabel.trim() || `Key moment in ${lesson.title}`
    });
    setBookmarkLabel("");
  };

  const handleAddObjective = (e) => {
    e.preventDefault();
    if (!newObjective.trim()) return;
    const next = [
      ...(course.objectives || []),
      { id: crypto.randomUUID(), text: newObjective.trim(), done: false }
    ];
    onUpdateCourseMeta({ objectives: next });
    setNewObjective("");
  };

  const handleToggleObjective = (objId) => {
    const next = (course.objectives || []).map((item) => {
      if (typeof item === "string") return item;
      return item.id === objId ? { ...item, done: !item.done } : item;
    });
    onUpdateCourseMeta({ objectives: next });
  };

  const handleDeleteObjective = (idx) => {
    const next = (course.objectives || []).filter((_, i) => i !== idx);
    onUpdateCourseMeta({ objectives: next });
  };

  const handleAddResource = (e) => {
    e.preventDefault();
    if (!resTitle.trim() || !resUrl.trim()) return;
    const cleanUrl = resUrl.startsWith("http") ? resUrl.trim() : `https://${resUrl.trim()}`;
    const next = [
      ...(course.resources || []),
      { id: crypto.randomUUID(), title: resTitle.trim(), url: cleanUrl }
    ];
    onUpdateCourseMeta({ resources: next });
    setResTitle("");
    setResUrl("");
  };

  const normalizedObjectives = (course.objectives || []).map((item, idx) =>
    typeof item === "string" ? { id: `obj-${idx}`, text: item, done: false } : item
  );

  const totalCourseSeconds = flattenLessons(course).reduce(
    (sum, l) => sum + (Number(l.durationSeconds) || 0),
    0
  );

  return (
    <section className="info-panel">
      <div className="info-tabs">
        <button
          type="button"
          className={activeTab === "notes" ? "active" : ""}
          onClick={() => setActiveTab("notes")}
        >
          <FileText size={14} /> Notes
          <span className="tab-count">{courseNotes.length}</span>
        </button>
        <button
          type="button"
          className={activeTab === "bookmarks" ? "active" : ""}
          onClick={() => setActiveTab("bookmarks")}
        >
          <Bookmark size={14} /> Bookmarks
          <span className="tab-count">{courseBookmarks.length + bookmarkedLessons.length}</span>
        </button>
        <button
          type="button"
          className={activeTab === "overview" ? "active" : ""}
          onClick={() => setActiveTab("overview")}
        >
          <Target size={14} /> Overview & Objectives
        </button>
        <button
          type="button"
          className={activeTab === "resources" ? "active" : ""}
          onClick={() => setActiveTab("resources")}
        >
          <Link2 size={14} /> Resources
          <span className="tab-count">{(course.resources || []).length}</span>
        </button>
      </div>

      {activeTab === "notes" && (
        <div className="info-tab-body">
          <form onSubmit={handleSaveNewNote} className="note-composer">
            <div className="note-composer-top">
              <button
                type="button"
                className="timestamp-capture-pill mono"
                onClick={() => setNoteTimestamp(getCurrentTimestamp())}
                title="Refresh timestamp from video player"
              >
                <Clock size={12} />
                Timestamp: {formatTimestamp(noteTimestamp > 0 ? noteTimestamp : getCurrentTimestamp())}
              </button>
              <span className="composer-lesson-ref">
                {lesson?.title}
              </span>
            </div>
            <textarea
              ref={noteInputRef}
              rows={3}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  handleSaveNewNote(e);
                }
              }}
              placeholder="Write a key concept, summary, or question at this timestamp... (Ctrl+Enter to save)"
            />
            <div className="note-composer-actions">
              <span className="field-hint">Click any saved timestamp below to jump right back to that moment.</span>
              <button type="submit" className="btn btn-primary btn-sm" disabled={!noteBody.trim()}>
                <Plus size={14} /> Save Note
              </button>
            </div>
          </form>

          <div className="info-toolbar">
            <div className="pill-filter-group">
              <button
                type="button"
                className={noteScope === "lesson" ? "active" : ""}
                onClick={() => setNoteScope("lesson")}
              >
                This lesson
              </button>
              <button
                type="button"
                className={noteScope === "course" ? "active" : ""}
                onClick={() => setNoteScope("course")}
              >
                All course notes ({courseNotes.length})
              </button>
            </div>

            <div className="search-input-sm">
              <Search size={13} />
              <input
                value={noteSearch}
                onChange={(e) => setNoteSearch(e.target.value)}
                placeholder="Search notes..."
              />
            </div>
          </div>

          {filteredNotes.length === 0 ? (
            <div className="empty-inline">
              <p>
                {noteSearch
                  ? "No notes match your search."
                  : "No notes recorded yet. Capture timestamped takeaways as you study."}
              </p>
            </div>
          ) : (
            <div className="notes-stack">
              {filteredNotes.map((note) => {
                const isEditing = editingNoteId === note.id;
                return (
                  <article key={note.id} className="lesson-note-item">
                    <div className="lesson-note-head">
                      <div className="lesson-note-meta">
                        <button
                          type="button"
                          className="timestamp-link mono"
                          onClick={() => {
                            if (note.lessonId === lesson?.id) {
                              onSeekTo(note.timestamp || 0);
                            } else {
                              onSelectLesson(note.lessonId, note.timestamp || 0);
                            }
                          }}
                        >
                          {formatTimestamp(note.timestamp || 0)}
                        </button>
                        <span className="note-lesson-title">{note.lessonTitle || note.title}</span>
                      </div>
                      <div className="note-item-actions">
                        <button
                          type="button"
                          className="icon-ghost-btn"
                          onClick={() => {
                            setEditingNoteId(note.id);
                            setEditingNoteBody(note.body);
                          }}
                          title="Edit note"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-ghost-btn danger"
                          onClick={() => onDeleteNote(note.id)}
                          title="Delete note"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="note-edit-box">
                        <textarea
                          rows={3}
                          value={editingNoteBody}
                          onChange={(e) => setEditingNoteBody(e.target.value)}
                        />
                        <div className="note-edit-actions">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setEditingNoteId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              if (editingNoteBody.trim()) {
                                onUpdateNote(note.id, editingNoteBody.trim());
                              }
                              setEditingNoteId(null);
                            }}
                          >
                            Save changes
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="lesson-note-body">{note.body}</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === "bookmarks" && (
        <div className="info-tab-body">
          <form onSubmit={handleAddTimestampBookmark} className="inline-add-row">
            <input
              type="text"
              value={bookmarkLabel}
              onChange={(e) => setBookmarkLabel(e.target.value)}
              placeholder={`Bookmark current moment (${formatTimestamp(getCurrentTimestamp())}) — e.g. Key diagram`}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              <Bookmark size={14} /> Save Moment
            </button>
          </form>

          <div className="bookmark-columns">
            <div className="bookmark-section">
              <h4>Timestamp Bookmarks</h4>
              {courseBookmarks.length === 0 ? (
                <p className="muted-sm">No timestamp moments saved yet.</p>
              ) : (
                <div className="simple-list">
                  {courseBookmarks.map((bm) => (
                    <div key={bm.id} className="simple-list-row">
                      <button
                        type="button"
                        className="timestamp-link mono"
                        onClick={() => {
                          if (bm.lessonId === lesson?.id) onSeekTo(bm.timestamp);
                          else onSelectLesson(bm.lessonId, bm.timestamp);
                        }}
                      >
                        {formatTimestamp(bm.timestamp)}
                      </button>
                      <div className="simple-list-copy">
                        <strong>{bm.label}</strong>
                        <small>{bm.lessonTitle}</small>
                      </div>
                      <button
                        type="button"
                        className="icon-ghost-btn danger"
                        onClick={() => onDeleteBookmark(bm.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bookmark-section">
              <h4>Bookmarked Lessons</h4>
              {bookmarkedLessons.length === 0 ? (
                <p className="muted-sm">Bookmark full lessons using the bookmark button under the video.</p>
              ) : (
                <div className="simple-list">
                  {bookmarkedLessons.map((bl) => (
                    <div key={bl.id} className="simple-list-row">
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => onSelectLesson(bl.id)}
                      >
                        {bl.title}
                      </button>
                      <button
                        type="button"
                        className="icon-ghost-btn"
                        onClick={() => onToggleLessonBookmark(bl.id)}
                        title="Remove bookmark"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === "overview" && (
        <div className="info-tab-body">
          <div className="overview-grid">
            <div className="overview-block">
              <div className="block-head">
                <h4>Course Description</h4>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    if (editingDesc) {
                      onUpdateCourseMeta({ description: descDraft.trim() });
                    }
                    setEditingDesc(!editingDesc);
                  }}
                >
                  {editingDesc ? "Save" : "Edit"}
                </button>
              </div>
              {editingDesc ? (
                <textarea
                  rows={4}
                  className="full-textarea"
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                />
              ) : (
                <p className="overview-desc">
                  {course.description || "No description provided for this course yet."}
                </p>
              )}

              <div className="meta-kv-grid">
                <div>
                  <span>Instructor</span>
                  <strong>{course.instructor}</strong>
                </div>
                <div>
                  <span>Subject</span>
                  <strong>{course.subject}</strong>
                </div>
                <div>
                  <span>Total Duration</span>
                  <strong>{totalCourseSeconds > 0 ? formatStudyDuration(totalCourseSeconds) : "Self-paced"}</strong>
                </div>
                <div>
                  <span>Enrolled</span>
                  <strong>{new Date(course.createdAt || Date.now()).toLocaleDateString()}</strong>
                </div>
              </div>
            </div>

            <div className="overview-block">
              <h4>Learning Objectives</h4>
              <div className="objectives-list">
                {normalizedObjectives.map((obj, idx) => (
                  <div key={obj.id} className="objective-row">
                    <button
                      type="button"
                      className={`lesson-check ${obj.done ? "checked" : ""}`}
                      onClick={() => handleToggleObjective(obj.id)}
                    >
                      {obj.done && <Check size={12} strokeWidth={2.5} />}
                    </button>
                    <span className={obj.done ? "done-text" : ""}>{obj.text}</span>
                    <button
                      type="button"
                      className="icon-ghost-btn danger"
                      onClick={() => handleDeleteObjective(idx)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
              <form onSubmit={handleAddObjective} className="inline-add-row compact">
                <input
                  value={newObjective}
                  onChange={(e) => setNewObjective(e.target.value)}
                  placeholder="Add a learning objective..."
                />
                <button type="submit" className="btn btn-secondary btn-sm">
                  <Plus size={14} /> Add
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {activeTab === "resources" && (
        <div className="info-tab-body">
          <form onSubmit={handleAddResource} className="inline-add-row">
            <input
              value={resTitle}
              onChange={(e) => setResTitle(e.target.value)}
              placeholder="Resource title (e.g. Official Docs)"
            />
            <input
              value={resUrl}
              onChange={(e) => setResUrl(e.target.value)}
              placeholder="https://..."
            />
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={14} /> Add Link
            </button>
          </form>

          {!(course.resources || []).length ? (
            <div className="empty-inline">
              <p>Attach official documentation, GitHub repositories, slides, or cheat sheets for quick reference.</p>
            </div>
          ) : (
            <div className="simple-list">
              {(course.resources || []).map((res) => (
                <div key={res.id} className="simple-list-row">
                  <Link2 size={14} className="dim-icon" />
                  <div className="simple-list-copy">
                    <a href={res.url} target="_blank" rel="noreferrer">
                      {res.title} <ExternalLink size={12} />
                    </a>
                    <small>{res.url}</small>
                  </div>
                  <button
                    type="button"
                    className="icon-ghost-btn danger"
                    onClick={() => {
                      const next = (course.resources || []).filter((r) => r.id !== res.id);
                      onUpdateCourseMeta({ resources: next });
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
