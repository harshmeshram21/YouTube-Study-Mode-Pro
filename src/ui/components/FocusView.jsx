import React from "react";
import { CheckCircle2, LockKeyhole, Play, Square } from "lucide-react";

const PRESETS = [25, 45, 60, 90, 120];

export function FocusView({
  settings,
  local,
  minutes,
  setMinutes,
  locked,
  remaining,
  busy,
  onStartSession,
  onEndSession
}) {
  const totalSeconds =
    settings.sessionStartedAt && settings.sessionEndAt
      ? Math.max(60, (settings.sessionEndAt - settings.sessionStartedAt) / 1000)
      : minutes * 60;

  const progress = locked
    ? Math.max(0, Math.min(100, (1 - remaining / totalSeconds) * 100))
    : 0;

  const displayTime = locked
    ? `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:00`;

  const sessions = local.sessions || [];

  return (
    <div className="focus-layout">
      <section className="panel-card timer-card">
        <div className="panel-card-head">
          <div>
            <h3>{locked ? "Deep focus session active" : "Start a focus session"}</h3>
            <p>
              {locked
                ? "Strict Mode is active until your study block finishes."
                : "Lock in a distraction-free block to build steady learning momentum."}
            </p>
          </div>
          <span className={`status-pill ${locked ? "locked" : "ready"}`}>
            {locked ? "LOCKED" : "READY"}
          </span>
        </div>

        <div className="timer-ring" style={{ "--progress": `${progress}%` }}>
          <div className="timer-ring-inner">
            <strong className="mono">{displayTime}</strong>
            <span>{locked ? "REMAINING" : "MINUTES"}</span>
          </div>
        </div>

        {!locked ? (
          <>
            <div className="duration-presets">
              {PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={minutes === n ? "selected" : ""}
                  onClick={() => setMinutes(n)}
                >
                  <span className="mono">{n}</span>
                  <small>min</small>
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={busy}
              onClick={onStartSession}
            >
              <Play size={14} fill="currentColor" />
              {busy ? "Starting session..." : "Start strict focus session"}
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-danger btn-full" onClick={onEndSession}>
            <Square size={13} fill="currentColor" /> End session early
          </button>
        )}

        <div className="timer-footnote">
          <LockKeyhole size={13} />
          <span>
            {locked
              ? "Study Mode guard rules remain locked until the timer completes."
              : "Strict Mode enables automatically for the duration of your session."}
          </span>
        </div>
      </section>

      <div className="page-stack">
        <section className="panel-card">
          <h3>Session Protections</h3>
          <div className="rules-list">
            <div className="rule-row">
              <CheckCircle2 size={15} />
              <div>
                <strong>Distraction filters enforced</strong>
                <p>YouTube home feed, Shorts, comments, and recommendations stay suppressed.</p>
              </div>
            </div>
            <div className="rule-row">
              <CheckCircle2 size={15} />
              <div>
                <strong>Persistent end timestamp</strong>
                <p>Your timer persists across tab switches, popup closures, and browser restarts.</p>
              </div>
            </div>
            <div className="rule-row">
              <CheckCircle2 size={15} />
              <div>
                <strong>Automatic completion unlock</strong>
                <p>Background alarms unlock Strict Mode automatically when the block ends.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="panel-card">
          <h3>Recent Sessions</h3>
          {sessions.length === 0 ? (
            <p className="muted-sm">Completed focus sessions will be logged here.</p>
          ) : (
            <div className="simple-list">
              {sessions.slice(0, 5).map((s, idx) => {
                const durMin = Math.max(
                  1,
                  Math.round(((s.endedAt || Date.now()) - (s.startedAt || Date.now())) / 60000)
                );
                return (
                  <div key={idx} className="simple-list-row">
                    <span className="mono">{durMin}m</span>
                    <div className="simple-list-copy">
                      <strong>{s.completed ? "Completed block" : "Ended early"}</strong>
                      <small>{new Date(s.startedAt).toLocaleString()}</small>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
