# YouTube Study Mode Pro

A self-contained Chrome/Edge Manifest V3 Learning Management System (LMS) extension that turns YouTube playlists into a structured, distraction-free online course experience — with zero external servers or accounts required.

## Key Features
- **Structured Course Workspace**: Distraction-free embedded video player with custom playback controls, speed selector (`0.75x–2x`), previous/next lesson navigation, auto-resume from last watched position, auto-advance, and keyboard shortcuts.
- **Course Curriculum Sidebar**: Expandable modules, completion checkmarks, lesson durations, sequential progression lock, and unavailable lesson handling.
- **Learning Info Panel**: Timestamp-linked lesson notes, timestamp bookmarks, editable course objectives, and resource links.
- **Course Dashboard & Analytics**: Continue Learning spotlight, study streak, total learning hours, daily/weekly charts, and 30-day consistency heatmap.
- **YouTube Study Guard & Strict Focus Timer**: Top-level Study Mode ON/OFF switch, toolbar `OFF` badge, distraction hiding (home feed, Shorts, sidebar, comments, end screens, autoplay), educational filtering, and persistent Strict Mode focus blocks.
- **Automatic Chrome Sync + JSON Backup**: Uses `chrome.storage.sync` (with UTF-8 chunking under Chrome's 8 KB item quota) plus `chrome.storage.local` and JSON export/import — completely free and independent of any third-party backend.

## Requirements
- Node.js 18.18+ (Node 20 LTS recommended)
- Chrome or Edge with Manifest V3 support

## Build & Package for Chrome Web Store
```bash
npm install
npm run build
```

To generate a ready-to-upload Chrome Web Store `.zip` archive (`youtube-study-mode-pro-store.zip`):
```bash
npm run package:store
```

For local unpacked testing:
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the generated `dist/` folder.

For UI development preview:
```bash
npm run dev
```

## Chrome Web Store Privacy & Permissions Justification
- **`storage`**: Stores user preferences, courses, lesson progress, notes, bookmarks, and study analytics locally and in the user's Chrome Sync storage (`chrome.storage.sync`). No external servers or tracking are used.
- **`alarms`**: Enforces Focus Timer expiration in the Manifest V3 service worker.
- **`host_permissions` (`https://www.youtube.com/*`)**: Applies Study Guard distraction filtering on YouTube pages and fetches public playlist metadata when a user imports a YouTube playlist URL into a course.
- **Zero third-party servers**: All course data, notes, and analytics remain inside the user's browser and Google Chrome Sync profile.
