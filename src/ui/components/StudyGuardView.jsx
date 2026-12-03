import React, { useEffect, useRef, useState } from "react";
import { Cloud, CloudOff, Download, RefreshCw, Save } from "lucide-react";
import { exportAllData, importAllData } from "../../lib/storage";

const splitList = (value) =>
  value
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

function ToggleRow({ label, desc, value, onChange, disabled = false }) {
  return (
    <div className={`guard-toggle-row ${disabled ? "disabled" : ""}`}>
      <div>
        <strong>{label}</strong>
        <p>{desc}</p>
      </div>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        className={`switch-pill ${value ? "on" : ""}`}
        onClick={() => onChange(!value)}
      >
        <span />
      </button>
    </div>
  );
}

function ListEditor({ label, value, onSave, placeholder, hint }) {
  const [text, setText] = useState((value || []).join("\n"));

  useEffect(() => {
    setText((value || []).join("\n"));
  }, [JSON.stringify(value)]);

  return (
    <div className="field">
      <label>{label}</label>
      <textarea
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
      />
      <div className="list-editor-foot">
        <span className="field-hint">{hint || "One entry per line."}</span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onSave(splitList(text))}
        >
          <Save size={13} /> Save
        </button>
      </div>
    </div>
  );
}

export function StudyGuardView({
  settings,
  syncStatus,
  onUpdateSettings,
  onForceSync,
  onOpenBackup,
  onNotify,
  onRefresh
}) {
  const fileInputRef = useRef(null);
  const isConnected = syncStatus?.mode && syncStatus.mode !== "local";
  const quotaPct = Math.min(
    100,
    Math.round(((syncStatus?.bytesUsed || 0) / (syncStatus?.quotaBytes || 102400)) * 100)
  );

  async function handleExport() {
    const data = await exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `study-mode-pro-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.("Backup exported");
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importAllData(JSON.parse(text));
      await onRefresh?.();
      onNotify?.("Backup imported and synced");
    } catch (err) {
      onNotify?.(err?.message || "Invalid backup file");
    } finally {
      e.target.value = "";
    }
  }

  return (
    <div className="guard-grid">
      <section className="panel-card">
        <h3>YouTube Distraction Guard</h3>
        <p className="muted-sm">
          Controls applied automatically when browsing youtube.com with the extension enabled.
        </p>

        <ToggleRow
          label="Enable Study Mode"
          desc="Apply distraction controls and educational filtering on YouTube."
          value={settings.enabled}
          disabled={settings.strictMode}
          onChange={(v) => onUpdateSettings({ enabled: v })}
        />

        <div className="field">
          <label>FILTERING MODE</label>
          <select
            value={settings.filterMode}
            onChange={(e) => onUpdateSettings({ filterMode: e.target.value })}
          >
            <option value="balanced">Balanced — educational keywords or approved channels</option>
            <option value="strict">Strict — approved channels and enrolled playlists only</option>
            <option value="custom">Custom — keyword or channel match</option>
          </select>
        </div>

        <ToggleRow
          label="Hide Home feed"
          desc="Replace YouTube homepage recommendations with a quiet study launcher."
          value={settings.hideHome}
          onChange={(v) => onUpdateSettings({ hideHome: v })}
        />
        <ToggleRow
          label="Hide Shorts"
          desc="Hide Shorts shelves and redirect Shorts URLs away from distractions."
          value={settings.hideShorts}
          onChange={(v) => onUpdateSettings({ hideShorts: v })}
        />
        <ToggleRow
          label="Hide sidebar recommendations"
          desc="Remove suggested up-next video feeds on watch pages."
          value={settings.hideSidebar}
          onChange={(v) => onUpdateSettings({ hideSidebar: v })}
        />
        <ToggleRow
          label="Hide comments"
          desc="Remove comment threads below YouTube videos."
          value={settings.hideComments}
          onChange={(v) => onUpdateSettings({ hideComments: v })}
        />
        <ToggleRow
          label="Hide end-screen cards"
          desc="Suppress end-screen video overlays."
          value={settings.hideEndScreens}
          onChange={(v) => onUpdateSettings({ hideEndScreens: v })}
        />
        <ToggleRow
          label="Disable YouTube autoplay"
          desc="Turn off YouTube's built-in autoplay toggle on watch pages."
          value={settings.disableAutoplay}
          onChange={(v) => onUpdateSettings({ disableAutoplay: v })}
        />
      </section>

      <div className="page-stack">
        <section className="panel-card">
          <div className="panel-card-head">
            <div>
              <h3>Chrome Account Sync & Backup</h3>
              <p>
                {isConnected
                  ? "Courses, lesson progress, notes, bookmarks, and analytics sync automatically across your signed-in Chrome browsers via chrome.storage.sync."
                  : "Running in standalone browser storage. In the Chrome extension, your data syncs automatically across Chrome browsers."}
              </p>
            </div>
            <span className={`sync-badge ${isConnected ? "connected" : "local"}`}>
              {isConnected ? <Cloud size={13} /> : <CloudOff size={13} />}
              <span>{isConnected ? "Connected" : "Local"}</span>
            </span>
          </div>

          {isConnected && (
            <div className="sync-quota-box">
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${quotaPct}%` }} />
              </div>
              <div className="progress-meta">
                <span>Chrome Sync Storage</span>
                <span className="mono">
                  {(syncStatus.bytesUsed / 1024).toFixed(1)} KB / {Math.round(syncStatus.quotaBytes / 1024)} KB ({quotaPct}%)
                </span>
              </div>
              {syncStatus.lastSyncedAt && (
                <small className="field-hint">
                  Last synced: {new Date(syncStatus.lastSyncedAt).toLocaleTimeString()}
                </small>
              )}
              {syncStatus.error && <div className="alert-error">{syncStatus.error}</div>}
            </div>
          )}

          <div className="sync-actions-row">
            <button type="button" className="btn btn-primary btn-sm" onClick={onForceSync}>
              <RefreshCw size={13} className={syncStatus?.status === "syncing" ? "spin" : ""} />
              Sync Now
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenBackup}>
              <Download size={13} /> Export / Import Backup
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleExport}>
              Quick Export JSON
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              Quick Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              style={{ display: "none" }}
              onChange={handleImportFile}
            />
          </div>
        </section>

        <section className="panel-card">
          <h3>Keyword & Channel Rules</h3>
          <p className="muted-sm">
            Enrolled course playlists are automatically approved. Blocked keywords always take priority.
          </p>

          <ListEditor
            label="ALLOWED EDUCATIONAL KEYWORDS"
            value={settings.keywords}
            onSave={(v) => onUpdateSettings({ keywords: v })}
            placeholder={"tutorial\nsystem design\nreact"}
          />

          <ListEditor
            label="BLOCKED KEYWORDS"
            value={settings.blockedKeywords}
            onSave={(v) => onUpdateSettings({ blockedKeywords: v })}
            placeholder={"gaming\nreaction\nshorts"}
          />

          <ListEditor
            label="APPROVED CHANNELS WHITELIST"
            value={settings.channels}
            onSave={(v) => onUpdateSettings({ channels: v })}
            placeholder={"freeCodeCamp.org\nMIT OpenCourseWare"}
            hint="Use visible channel names (case-insensitive partial matching)."
          />
        </section>
      </div>
    </div>
  );
}
