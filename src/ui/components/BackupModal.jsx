import React, { useRef, useState } from "react";
import {
  Check,
  ClipboardCopy,
  Download,
  FileJson,
  Upload,
  X
} from "lucide-react";
import {
  exportAllData,
  importAllData,
  summarizeBackupPayload
} from "../../lib/storage";
import { formatStudyDuration } from "../../lib/youtubeParser";

export function BackupModal({ open, local, onClose, onImported, onNotify }) {
  const fileInputRef = useRef(null);
  const [pasteMode, setPasteMode] = useState(false);
  const [rawJson, setRawJson] = useState("");
  const [parsedPayload, setParsedPayload] = useState(null);
  const [preview, setPreview] = useState(null);
  const [importMode, setImportMode] = useState("merge");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const currentCoursesCount = (local.courses || []).length;
  const currentNotesCount = (local.notes || []).length;
  const currentBookmarksCount = (local.bookmarks || []).length;

  const parseAndPreview = (text) => {
    setError("");
    setRawJson(text);
    if (!text.trim()) {
      setParsedPayload(null);
      setPreview(null);
      return;
    }
    try {
      const obj = JSON.parse(text);
      const summary = summarizeBackupPayload(obj);
      setParsedPayload(obj);
      setPreview(summary);
    } catch (err) {
      setParsedPayload(null);
      setPreview(null);
      setError(err?.message || "Invalid JSON backup format.");
    }
  };

  const handleDownloadExport = async () => {
    const data = await exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `study-mode-pro-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.("Workspace backup downloaded");
  };

  const handleCopyExport = async () => {
    try {
      const data = await exportAllData();
      await navigator.clipboard.writeText(JSON.stringify(data));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      onNotify?.("Backup JSON copied to clipboard");
    } catch {
      onNotify?.("Clipboard unavailable — use Download JSON instead.");
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      parseAndPreview(text);
    } catch {
      setError("Could not read selected file.");
    } finally {
      e.target.value = "";
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      parseAndPreview(text);
    } catch {
      setError("Could not read dropped file.");
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedPayload) return;
    setBusy(true);
    setError("");
    try {
      const summary = await importAllData(parsedPayload, { mode: importMode });
      await onImported?.();
      onNotify?.(
        `Imported ${summary.coursesCount} courses and ${summary.notesCount} notes (${importMode})`
      );
      setRawJson("");
      setParsedPayload(null);
      setPreview(null);
      onClose();
    } catch (err) {
      setError(err?.message || "Failed to import backup.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <header className="modal-header">
          <div>
            <h2>Export & Import Workspace</h2>
            <p>
              Transfer all your courses, lesson progress, notes, bookmarks, and analytics to another browser or workspace.
            </p>
          </div>
          <button type="button" className="icon-ghost-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <div className="backup-section">
          <div className="backup-section-head">
            <div>
              <strong>Export Current Workspace</strong>
              <small>
                {currentCoursesCount} courses · {currentNotesCount} notes · {currentBookmarksCount} bookmarks ·{" "}
                {formatStudyDuration(local.watchSeconds || 0)} tracked
              </small>
            </div>
          </div>

          <div className="backup-actions-row">
            <button type="button" className="btn btn-primary" onClick={handleDownloadExport}>
              <Download size={14} /> Download Backup (.json)
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleCopyExport}>
              {copied ? <Check size={14} /> : <ClipboardCopy size={14} />}
              {copied ? "Copied!" : "Copy Backup JSON"}
            </button>
          </div>
        </div>

        <div className="backup-divider" />

        <div className="backup-section">
          <div className="backup-section-head">
            <div>
              <strong>Import Into This Workspace</strong>
              <small>Load a `.json` backup file or paste copied backup JSON.</small>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setPasteMode((p) => !p)}
            >
              {pasteMode ? "Use File Upload" : "Paste JSON"}
            </button>
          </div>

          {error && <div className="alert-error">{error}</div>}

          {!pasteMode ? (
            <div
              className="dropzone-box"
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileJson size={22} />
              <span>Click to choose a `.json` backup file or drop it here</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                style={{ display: "none" }}
                onChange={handleFileChange}
              />
            </div>
          ) : (
            <div className="field">
              <textarea
                rows={4}
                value={rawJson}
                onChange={(e) => parseAndPreview(e.target.value)}
                placeholder='Paste exported JSON starting with {"app":"YouTube Study Mode Pro"...}'
              />
            </div>
          )}

          {preview && (
            <div className="import-preview-card">
              <div className="preview-stats-row">
                <span><strong>{preview.coursesCount}</strong> courses</span>
                <span><strong>{preview.completedLessons}</strong> completed lessons</span>
                <span><strong>{preview.notesCount}</strong> notes</span>
                <span><strong>{formatStudyDuration(preview.watchSeconds)}</strong> study time</span>
              </div>
              {preview.exportedAt && (
                <small className="field-hint">
                  Exported: {new Date(preview.exportedAt).toLocaleString()}
                </small>
              )}

              <div className="import-mode-group">
                <label className={`mode-option ${importMode === "merge" ? "selected" : ""}`}>
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === "merge"}
                    onChange={() => setImportMode("merge")}
                  />
                  <div>
                    <strong>Merge with existing data</strong>
                    <small>Keeps your current courses & notes and combines incoming progress.</small>
                  </div>
                </label>

                <label className={`mode-option ${importMode === "replace" ? "selected" : ""}`}>
                  <input
                    type="radio"
                    name="importMode"
                    checked={importMode === "replace"}
                    onChange={() => setImportMode("replace")}
                  />
                  <div>
                    <strong>Replace current workspace</strong>
                    <small>Restores this workspace to match the backup file exactly.</small>
                  </div>
                </label>
              </div>
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!parsedPayload || busy}
              onClick={handleConfirmImport}
            >
              <Upload size={14} /> {busy ? "Importing..." : "Import & Restore"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
