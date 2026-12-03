(() => {
  if (window.__studyModeProLoaded) return;
  window.__studyModeProLoaded = true;

  const DEFAULTS = {
    enabled: true,
    strictMode: false,
    keywords: [
      "tutorial", "course", "lecture", "html", "css", "javascript", "coding",
      "programming", "python", "java", "dsa", "web development", "explained",
      "full course", "lesson", "react", "angular"
    ],
    blockedKeywords: ["gaming", "prank", "reaction", "challenge", "shorts"],
    channels: ["coding shuttle", "anuj bhaiya"],
    allowedPlaylistIds: [],
    filterMode: "balanced",
    hideHome: true,
    hideShorts: true,
    hideSidebar: true,
    hideComments: true,
    hideEndScreens: true,
    disableAutoplay: true
  };

  let settings = { ...DEFAULTS };
  let lastUrl = location.href;
  let watchTicker = null;
  let lastTick = Date.now();
  let lastSyncedVideoPos = { videoId: "", time: 0 };

  const storageGet = (keys) => new Promise(resolve => chrome.storage.sync.get(keys, resolve));

  async function loadSettings() {
    const saved = await storageGet(Object.keys(DEFAULTS));
    settings = { ...DEFAULTS, ...saved };
    applyPageRules();
    filterCards();
    syncCourseLauncher();
  }

  function applyPageRules() {
    const body = document.body;
    body?.classList.toggle("study-mode-enabled", Boolean(settings.enabled));
    body?.classList.toggle("study-hide-home", Boolean(settings.enabled && settings.hideHome));
    body?.classList.toggle("study-hide-shorts", Boolean(settings.enabled && settings.hideShorts));
    body?.classList.toggle("study-hide-sidebar", Boolean(settings.enabled && settings.hideSidebar));
    body?.classList.toggle("study-hide-comments", Boolean(settings.enabled && settings.hideComments));
    body?.classList.toggle("study-hide-endscreens", Boolean(settings.enabled && settings.hideEndScreens));
    if (!settings.enabled) return;

    const path = location.pathname;
    if (settings.hideShorts && path.startsWith("/shorts/")) {
      history.replaceState(null, "", "/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
    if (settings.disableAutoplay) {
      const autoplay = document.querySelector(".ytp-autonav-toggle-button");
      if (autoplay?.getAttribute("aria-checked") === "true") autoplay.click();
    }
    if (settings.hideHome && path === "/") addNotice();
  }

  function addNotice() {
    const host = document.querySelector("ytd-browse[page-subtype='home'] #primary");
    if (!host || host.querySelector(".study-mode-notice")) return;
    const notice = document.createElement("div");
    notice.className = "study-mode-notice";
    const title = document.createElement("strong");
    title.textContent = "Study Mode Pro is active";
    const copy = document.createElement("span");
    copy.textContent = "Home feed distractions are hidden. Open your structured Course Workspace to continue studying without YouTube clutter.";
    const btn = document.createElement("button");
    btn.className = "study-mode-launch-btn";
    btn.textContent = "Open Course Workspace";
    btn.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_WORKSPACE" }).catch(() => {});
    });
    notice.append(title, copy, btn);
    host.prepend(notice);
  }

  function syncCourseLauncher() {
    const existing = document.querySelector(".study-mode-course-pill");
    const params = new URLSearchParams(location.search);
    const hasList = Boolean(params.get("list"));
    const isPlaylistOrWatch = location.pathname === "/playlist" || (location.pathname === "/watch" && hasList);

    if (!settings.enabled || !isPlaylistOrWatch) {
      existing?.remove();
      return;
    }

    if (!existing && document.body) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "study-mode-course-pill";
      pill.textContent = "Open in Course Workspace";
      pill.addEventListener("click", () => {
        chrome.runtime.sendMessage({
          type: "OPEN_WORKSPACE",
          importUrl: location.href
        }).catch(() => {});
      });
      document.body.appendChild(pill);
    }
  }

  function getCardText(card) {
    const title = card.querySelector("#video-title, a#video-title, h3")?.textContent || "";
    const channel = card.querySelector("#channel-name, ytd-channel-name")?.textContent || "";
    const href = card.querySelector("a#thumbnail, a#video-title")?.href || "";
    return { title: title.trim(), channel: channel.trim(), href };
  }

  function matchesAllowedPlaylist(href) {
    if (!href) return false;
    try {
      const id = new URL(href).searchParams.get("list");
      return Boolean(id && settings.allowedPlaylistIds.includes(id));
    } catch { return false; }
  }

  function shouldAllow(card) {
    const { title, channel, href } = getCardText(card);
    const haystack = `${title} ${channel}`.toLowerCase();
    const blocked = (settings.blockedKeywords || []).some(word => word && haystack.includes(word.toLowerCase()));
    if (blocked) return false;

    const channelMatch = (settings.channels || []).some(name => name && channel.toLowerCase().includes(name.toLowerCase()));
    if (channelMatch || matchesAllowedPlaylist(href)) return true;

    const keywordMatch = (settings.keywords || []).some(word => word && haystack.includes(word.toLowerCase()));
    if (settings.filterMode === "strict") return channelMatch || matchesAllowedPlaylist(href);
    return keywordMatch || channelMatch || matchesAllowedPlaylist(href);
  }

  function filterCards() {
    if (!document.body || !settings.enabled) {
      document.querySelectorAll("[data-study-hidden='true']").forEach(el => {
        el.style.removeProperty("display");
        delete el.dataset.studyHidden;
      });
      return;
    }
    const selectors = "ytd-video-renderer, ytd-grid-video-renderer, ytd-rich-item-renderer, ytd-compact-video-renderer";
    document.querySelectorAll(selectors).forEach(card => {
      if (card.closest("ytd-playlist-video-renderer")) return;
      const path = location.pathname;
      if (path.startsWith("/watch") && card.matches("ytd-compact-video-renderer") && settings.hideSidebar) return;
      const allow = shouldAllow(card);
      card.style.display = allow ? "" : "none";
      if (!allow) card.dataset.studyHidden = "true";
      else delete card.dataset.studyHidden;
    });
  }

  function sendWatchSeconds(seconds) {
    chrome.runtime.sendMessage({ type: "WATCH_SECONDS", seconds }).catch(() => {});
  }

  function syncVideoProgress(completed = false) {
    if (location.pathname !== "/watch") return;
    const params = new URLSearchParams(location.search);
    const videoId = params.get("v");
    const playlistId = params.get("list") || "";
    const video = document.querySelector("video");
    if (!videoId || !video) return;

    const pos = Math.floor(video.currentTime || 0);
    const dur = Math.floor(video.duration || 0);
    if (
      !completed &&
      lastSyncedVideoPos.videoId === videoId &&
      Math.abs(pos - lastSyncedVideoPos.time) < 10
    ) {
      return;
    }
    lastSyncedVideoPos = { videoId, time: pos };
    chrome.runtime.sendMessage({
      type: "SYNC_YOUTUBE_WATCH",
      videoId,
      playlistId,
      currentTime: pos,
      duration: dur,
      completed
    }).catch(() => {});
  }

  function attachVideoEndedHook() {
    const video = document.querySelector("video");
    if (video && !video.dataset.studyHooked) {
      video.dataset.studyHooked = "1";
      video.addEventListener("ended", () => syncVideoProgress(true));
      video.addEventListener("pause", () => syncVideoProgress(false));
    }
  }

  function trackPlayback() {
    clearInterval(watchTicker);
    watchTicker = setInterval(() => {
      attachVideoEndedHook();
      const video = document.querySelector("video");
      if (video && !video.paused && !document.hidden && settings.enabled) {
        const now = Date.now();
        const seconds = Math.min(35, Math.round((now - lastTick) / 1000));
        if (seconds > 0) sendWatchSeconds(seconds);
        lastTick = now;
        syncVideoProgress(false);
      } else {
        lastTick = Date.now();
      }
    }, 15000);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    for (const [key, change] of Object.entries(changes)) settings[key] = change.newValue;
    applyPageRules();
    filterCards();
    syncCourseLauncher();
  });

  const observer = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      applyPageRules();
      syncCourseLauncher();
    }
    attachVideoEndedHook();
    filterCards();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("yt-navigate-finish", () => {
    applyPageRules();
    filterCards();
    syncCourseLauncher();
    attachVideoEndedHook();
  });

  loadSettings();
  trackPlayback();
})();
