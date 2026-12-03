import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Gauge,
  Keyboard,
  Lock,
  MessageSquarePlus,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward
} from "lucide-react";
import { formatTimestamp } from "../../lib/youtubeParser";

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export const VideoPlayerPanel = React.forwardRef(function VideoPlayerPanel(
  {
    course,
    lesson,
    lessonIndex,
    totalPlayable,
    locked,
    hasPrev,
    hasNext,
    playbackRate,
    onChangePlaybackRate,
    onPrevLesson,
    onNextLesson,
    onToggleComplete,
    onToggleBookmark,
    onCaptureNoteAt,
    onProgressUpdate,
    onWatchSeconds,
    onVideoEnded,
    autoAdvanceCountdown,
    onCancelAutoAdvance,
    onUnlockCourseLock
  },
  ref
) {
  const iframeRef = useRef(null);
  const lastSavedPosRef = useRef(0);
  const pendingWatchRef = useRef(0);
  const lastPlayingTickRef = useRef(null);
  const initialStartRef = useRef(Math.floor(lesson?.lastPositionSec || 0));
  const callbacksRef = useRef({ onProgressUpdate, onWatchSeconds, onVideoEnded });
  callbacksRef.current = { onProgressUpdate, onWatchSeconds, onVideoEnded };

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(lesson?.lastPositionSec || 0);
  const [duration, setDuration] = useState(lesson?.durationSeconds || 0);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [resumedFrom, setResumedFrom] = useState(
    (lesson?.lastPositionSec || 0) > 8 && !lesson?.completed ? Math.floor(lesson.lastPositionSec) : 0
  );

  // Reset per-lesson playback telemetry cleanly when lesson changes
  useEffect(() => {
    const startSec = Math.floor(lesson?.lastPositionSec || 0);
    const shouldResume = startSec > 8 && (!lesson?.durationSeconds || startSec < lesson.durationSeconds - 10);
    initialStartRef.current = shouldResume ? startSec : 0;
    lastSavedPosRef.current = startSec;
    pendingWatchRef.current = 0;
    lastPlayingTickRef.current = null;
    setIsPlaying(false);
    setCurrentTime(shouldResume ? startSec : 0);
    setDuration(lesson?.durationSeconds || 0);
    setResumedFrom(shouldResume ? startSec : 0);
  }, [lesson?.id]);

  const sendCommand = (func, args = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "*"
    );
  };

  const registerListener = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: "listening", id: 1, channel: "widget" }),
      "*"
    );
  };

  useImperativeHandle(ref, () => ({
    seekTo(seconds, autoPlay = true) {
      const target = Math.max(0, Math.floor(Number(seconds) || 0));
      setCurrentTime(target);
      sendCommand("seekTo", [target, true]);
      if (autoPlay) sendCommand("playVideo", []);
    },
    togglePlay() {
      if (isPlaying) sendCommand("pauseVideo", []);
      else sendCommand("playVideo", []);
    },
    seekBy(delta) {
      const target = Math.max(0, Math.floor(currentTime + delta));
      setCurrentTime(target);
      sendCommand("seekTo", [target, true]);
    },
    getCurrentTime() {
      return Math.floor(currentTime);
    }
  }));

  // Listen to YouTube postMessage telemetry
  useEffect(() => {
    if (!lesson?.videoId || locked || lesson?.unavailable) return;

    let handshakeInterval = setInterval(registerListener, 700);
    const stopHandshakeTimeout = setTimeout(() => clearInterval(handshakeInterval), 7000);

    const handleMessage = (event) => {
      if (!String(event.origin || "").includes("youtube")) return;
      if (typeof event.data !== "string") return;

      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }

      if (data.event === "onReady" || data.event === "initialDelivery") {
        clearInterval(handshakeInterval);
        sendCommand("setPlaybackRate", [playbackRate]);
      }

      if (data.event === "infoDelivery" && data.info) {
        clearInterval(handshakeInterval);

        if (typeof data.info.duration === "number" && data.info.duration > 0) {
          setDuration(data.info.duration);
        }

        if (typeof data.info.currentTime === "number") {
          const ct = data.info.currentTime;
          setCurrentTime(ct);
          if (Math.abs(ct - lastSavedPosRef.current) >= 5) {
            lastSavedPosRef.current = ct;
            callbacksRef.current.onProgressUpdate(lesson.id, Math.floor(ct), Math.floor(data.info.duration || duration));
          }
        }

        if (typeof data.info.playerState === "number") {
          const state = data.info.playerState;
          if (state === 1) {
            setIsPlaying(true);
            sendCommand("setPlaybackRate", [playbackRate]);
            lastPlayingTickRef.current = Date.now();
          } else {
            if (lastPlayingTickRef.current) {
              const elapsed = Math.round((Date.now() - lastPlayingTickRef.current) / 1000);
              if (elapsed > 0) pendingWatchRef.current += Math.min(elapsed, 15);
              lastPlayingTickRef.current = null;
            }
            setIsPlaying(false);
            if (pendingWatchRef.current >= 3) {
              const flush = pendingWatchRef.current;
              pendingWatchRef.current = 0;
              callbacksRef.current.onWatchSeconds(flush);
            }
            if (state === 0) {
              callbacksRef.current.onVideoEnded(lesson);
            }
          }
        }
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      clearInterval(handshakeInterval);
      clearTimeout(stopHandshakeTimeout);
      window.removeEventListener("message", handleMessage);
      if (lastPlayingTickRef.current) {
        const elapsed = Math.round((Date.now() - lastPlayingTickRef.current) / 1000);
        if (elapsed > 0) pendingWatchRef.current += Math.min(elapsed, 15);
      }
      if (pendingWatchRef.current >= 2) {
        callbacksRef.current.onWatchSeconds(pendingWatchRef.current);
        pendingWatchRef.current = 0;
      }
    };
  }, [lesson?.id, lesson?.videoId, locked, lesson?.unavailable, playbackRate]);

  // Periodic watch time flush while playing
  useEffect(() => {
    if (!isPlaying) return;
    const id = setInterval(() => {
      const now = Date.now();
      if (lastPlayingTickRef.current) {
        const delta = Math.round((now - lastPlayingTickRef.current) / 1000);
        if (delta > 0) pendingWatchRef.current += Math.min(delta, 10);
      }
      lastPlayingTickRef.current = now;
      if (pendingWatchRef.current >= 5) {
        const flush = pendingWatchRef.current;
        pendingWatchRef.current = 0;
        onWatchSeconds(flush);
      }
    }, 5000);
    return () => clearInterval(id);
  }, [isPlaying, onWatchSeconds]);

  const embedUrl = useMemo(() => {
    if (!lesson?.videoId) return "";
    const params = new URLSearchParams({
      enablejsapi: "1",
      rel: "0",
      iv_load_policy: "3",
      playsinline: "1"
    });
    if (initialStartRef.current > 0) {
      params.set("start", String(initialStartRef.current));
    }
    if (window.location.protocol.startsWith("http")) {
      params.set("origin", window.location.origin);
    }
    return `https://www.youtube.com/embed/${encodeURIComponent(lesson.videoId)}?${params.toString()}`;
  }, [lesson?.id, lesson?.videoId]);

  const handleSpeedChange = (nextRate) => {
    onChangePlaybackRate(nextRate);
    sendCommand("setPlaybackRate", [nextRate]);
  };

  const handleScrubClick = (e) => {
    if (!duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const target = Math.floor(ratio * duration);
    setCurrentTime(target);
    sendCommand("seekTo", [target, true]);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <section className="learning-stage">
      <div className="video-viewport">
        {locked ? (
          <div className="video-state-overlay">
            <div className="state-icon">
              <Lock size={24} />
            </div>
            <h3>Lesson locked</h3>
            <p>
              Sequential progression is enabled for this course. Complete the preceding lesson first,
              or unlock free navigation.
            </p>
            <div className="state-actions">
              {hasPrev && (
                <button type="button" className="btn btn-primary" onClick={onPrevLesson}>
                  Go to previous lesson
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={onUnlockCourseLock}>
                Disable sequential lock
              </button>
            </div>
          </div>
        ) : lesson?.unavailable || !lesson?.videoId ? (
          <div className="video-state-overlay">
            <div className="state-icon">
              <AlertCircle size={24} />
            </div>
            <h3>Lesson unavailable</h3>
            <p>
              This video was removed or marked private by the creator on YouTube. You can skip ahead to the next lesson.
            </p>
            {hasNext && (
              <button type="button" className="btn btn-primary" onClick={onNextLesson}>
                Continue to next lesson
              </button>
            )}
          </div>
        ) : (
          <iframe
            key={lesson.id}
            ref={iframeRef}
            className="video-iframe"
            src={embedUrl}
            title={lesson.title}
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            onLoad={registerListener}
          />
        )}

        {autoAdvanceCountdown !== null && (
          <div className="autonext-banner">
            <div className="autonext-copy">
              <SkipForward size={15} />
              <span>
                Lesson finished. Starting next lesson in <strong>{autoAdvanceCountdown}s</strong>
              </span>
            </div>
            <div className="autonext-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={onCancelAutoAdvance}>
                Stay here
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={onNextLesson}>
                Play next now
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Custom LMS Scrub & Control Bar */}
      <div className="lms-controls-bar">
        <div
          className="lms-scrub-track"
          onClick={handleScrubClick}
          title="Click to seek"
          role="slider"
          aria-valuenow={Math.floor(currentTime)}
          aria-valuemin={0}
          aria-valuemax={Math.floor(duration)}
        >
          <div className="lms-scrub-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="lms-controls-row">
          <div className="lms-controls-left">
            <button
              type="button"
              className="ctrl-btn"
              onClick={() => (isPlaying ? sendCommand("pauseVideo") : sendCommand("playVideo"))}
              disabled={locked || lesson?.unavailable}
              title="Play / Pause (Space)"
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} fill="currentColor" />}
            </button>

            <button
              type="button"
              className="ctrl-btn"
              onClick={() => {
                const t = Math.max(0, Math.floor(currentTime - 10));
                setCurrentTime(t);
                sendCommand("seekTo", [t, true]);
              }}
              disabled={locked || lesson?.unavailable}
              title="Rewind 10s (J)"
            >
              <RotateCcw size={14} />
              <span>10</span>
            </button>

            <button
              type="button"
              className="ctrl-btn"
              onClick={() => {
                const t = Math.floor(currentTime + 10);
                setCurrentTime(t);
                sendCommand("seekTo", [t, true]);
              }}
              disabled={locked || lesson?.unavailable}
              title="Forward 10s (L)"
            >
              <RotateCw size={14} />
              <span>10</span>
            </button>

            <div className="time-readout mono">
              <span>{formatTimestamp(currentTime)}</span>
              <span className="dim">/</span>
              <span className="dim">
                {duration > 0 ? formatTimestamp(duration) : lesson?.durationText || "--:--"}
              </span>
            </div>

            {resumedFrom > 0 && (
              <button
                type="button"
                className="resume-chip"
                onClick={() => {
                  setCurrentTime(0);
                  setResumedFrom(0);
                  sendCommand("seekTo", [0, true]);
                }}
                title="Click to restart from 00:00"
              >
                Resumed from {formatTimestamp(resumedFrom)} · Restart
              </button>
            )}
          </div>

          <div className="lms-controls-right">
            <div className="speed-control" title="Playback speed">
              <Gauge size={13} />
              <select
                value={playbackRate}
                onChange={(e) => handleSpeedChange(Number(e.target.value))}
                aria-label="Playback speed"
              >
                {SPEED_OPTIONS.map((rate) => (
                  <option key={rate} value={rate}>
                    {rate}x
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="ctrl-btn"
              onClick={() => onCaptureNoteAt(Math.floor(currentTime))}
              title="Add timestamped note (C)"
            >
              <MessageSquarePlus size={14} />
              <span className="hide-compact">Note</span>
            </button>

            <button
              type="button"
              className={`ctrl-btn ${lesson?.bookmarked ? "bookmarked" : ""}`}
              onClick={() => onToggleBookmark(lesson.id)}
              title="Bookmark lesson (B)"
            >
              <Bookmark size={14} fill={lesson?.bookmarked ? "currentColor" : "none"} />
            </button>

            <button
              type="button"
              className="ctrl-btn"
              onClick={() => setShowShortcuts((s) => !s)}
              title="Keyboard shortcuts"
            >
              <Keyboard size={14} />
            </button>
          </div>
        </div>

        {showShortcuts && (
          <div className="shortcuts-strip">
            <span><kbd>Space</kbd> Play / Pause</span>
            <span><kbd>J</kbd> / <kbd>L</kbd> -10s / +10s</span>
            <span><kbd>P</kbd> / <kbd>N</kbd> Prev / Next</span>
            <span><kbd>M</kbd> Mark Complete</span>
            <span><kbd>B</kbd> Bookmark</span>
            <span><kbd>C</kbd> Add Note</span>
          </div>
        )}
      </div>

      {/* Lesson Identity & Navigation Bar */}
      <div className="lesson-header-bar">
        <div className="lesson-header-copy">
          <div className="lesson-breadcrumb">
            <span>{course.title}</span>
            <span>/</span>
            <span>{lesson?.sectionTitle || "Curriculum"}</span>
            <span>·</span>
            <span className="mono">Lesson {lessonIndex + 1} of {totalPlayable}</span>
          </div>
          <h1>{lesson?.title}</h1>
          <div className="lesson-meta-sub">
            <span>{lesson?.instructor || course.instructor}</span>
            {lesson?.completed && lesson?.completedAt && (
              <span className="completed-meta">
                <CheckCircle2 size={13} />
                Completed {new Date(lesson.completedAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>

        <div className="lesson-nav-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!hasPrev}
            onClick={onPrevLesson}
            title="Previous lesson (P)"
          >
            <ChevronLeft size={15} /> Previous
          </button>

          <button
            type="button"
            className={`btn ${lesson?.completed ? "btn-success" : "btn-primary"}`}
            onClick={() => onToggleComplete(lesson.id)}
            disabled={lesson?.unavailable}
            title="Mark as completed (M)"
          >
            <CheckCircle2 size={15} />
            {lesson?.completed ? "Completed" : "Mark Complete"}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={!hasNext}
            onClick={onNextLesson}
            title="Next lesson (N)"
          >
            Next <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </section>
  );
});
