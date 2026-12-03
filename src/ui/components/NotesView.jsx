import React, { useMemo, useState } from "react";
import { FileText, Pencil, Play, Search, Trash2 } from "lucide-react";
import { formatTimestamp } from "../../lib/youtubeParser";

export function NotesView({
  notes,
  courses,
  onOpenLessonAt,
  onUpdateNote,
  onDeleteNote
}) {
  const [query, setQuery] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [editingId, setEditingId] = useState(null);
  const [draftBody, setDraftBody] = useState("");

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (notes || []).filter((n) => {
      if (courseFilter !== "all" && n.courseId !== courseFilter) return false;
      if (q) {
        return (
          (n.body || "").toLowerCase().includes(q) ||
          (n.courseTitle || "").toLowerCase().includes(q) ||
          (n.lessonTitle || n.title || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [notes, query, courseFilter]);

  const groupedByCourse = useMemo(() => {
    const map = new Map();
    for (const note of filteredNotes) {
      const key = note.courseId || "standalone";
      if (!map.has(key)) {
        map.set(key, {
          courseId: note.courseId,
          courseTitle: note.courseTitle || "General Study Notes",
          items: []
        });
      }
      map.get(key).items.push(note);
    }
    return Array.from(map.values());
  }, [filteredNotes]);

  return (
    <div className="page-stack">
      <div className="toolbar-row">
        <div className="search-box">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes across all courses and lessons..."
          />
        </div>

        <select
          className="compact-select"
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
        >
          <option value="all">All courses ({(notes || []).length} notes)</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </div>

      {groupedByCourse.length === 0 ? (
        <div className="empty-card">
          <FileText size={26} />
          <h4>{(notes || []).length === 0 ? "No notes saved yet" : "No matching notes"}</h4>
          <p>
            {(notes || []).length === 0
              ? "Open any course and capture timestamped notes as you watch lessons. All notes appear here organized by course."
              : "Try another search phrase or clear your course filter."}
          </p>
        </div>
      ) : (
        <div className="notes-hub-groups">
          {groupedByCourse.map((group) => (
            <section key={group.courseId || group.courseTitle} className="panel-card">
              <div className="notes-group-header">
                <h3>{group.courseTitle}</h3>
                <span className="count-badge mono">{group.items.length}</span>
              </div>

              <div className="notes-stack">
                {group.items.map((note) => {
                  const isEditing = editingId === note.id;
                  const canJump = Boolean(
                    note.courseId && courses.some((c) => c.id === note.courseId)
                  );
                  return (
                    <article key={note.id} className="lesson-note-item">
                      <div className="lesson-note-head">
                        <div className="lesson-note-meta">
                          {canJump ? (
                            <button
                              type="button"
                              className="timestamp-link mono"
                              onClick={() =>
                                onOpenLessonAt(
                                  note.courseId,
                                  note.lessonId,
                                  note.timestamp || 0
                                )
                              }
                              title="Open lesson at this timestamp"
                            >
                              <Play size={10} fill="currentColor" />
                              {formatTimestamp(note.timestamp || 0)}
                            </button>
                          ) : (
                            <span className="timestamp-link mono static">
                              {formatTimestamp(note.timestamp || 0)}
                            </span>
                          )}
                          <span className="note-lesson-title">
                            {note.lessonTitle || note.title}
                          </span>
                          <span className="note-date">
                            {new Date(note.createdAt).toLocaleDateString()}
                          </span>
                        </div>

                        <div className="note-item-actions">
                          <button
                            type="button"
                            className="icon-ghost-btn"
                            onClick={() => {
                              setEditingId(note.id);
                              setDraftBody(note.body);
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="icon-ghost-btn danger"
                            onClick={() => onDeleteNote(note.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="note-edit-box">
                          <textarea
                            rows={3}
                            value={draftBody}
                            onChange={(e) => setDraftBody(e.target.value)}
                          />
                          <div className="note-edit-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => setEditingId(null)}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => {
                                if (draftBody.trim()) {
                                  onUpdateNote(note.id, draftBody.trim());
                                }
                                setEditingId(null);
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
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
