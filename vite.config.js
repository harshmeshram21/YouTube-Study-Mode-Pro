import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import https from "node:https";

function extractJsonObject(text, startIndex) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIndex; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === "\"") {
        inString = false;
      }
      continue;
    }
    if (ch === "\"") {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return text.slice(startIndex, i + 1);
      }
    }
  }
  return null;
}

function extractInitialData(html) {
  const markers = ["var ytInitialData = ", "window[\"ytInitialData\"] = ", "ytInitialData = "];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx !== -1) {
      const braceStart = html.indexOf("{", idx + marker.length);
      if (braceStart !== -1) {
        const jsonStr = extractJsonObject(html, braceStart);
        if (jsonStr) {
          return JSON.parse(jsonStr);
        }
      }
    }
  }
  return null;
}

function fetchHttpsText(targetUrl, redirectsLeft = 3) {
  return new Promise((resolvePromise, rejectPromise) => {
    const parsed = new URL(targetUrl);
    if (!["www.youtube.com", "youtube.com", "m.youtube.com"].includes(parsed.hostname)) {
      rejectPromise(new Error("Only YouTube URLs are permitted."));
      return;
    }
    const req = https.get(
      targetUrl,
      {
        family: 4,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
          "Accept": "text/html,application/xhtml+xml"
        }
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          res.resume();
          fetchHttpsText(nextUrl, redirectsLeft - 1).then(resolvePromise, rejectPromise);
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          rejectPromise(new Error(`YouTube responded with status ${res.statusCode}`));
          return;
        }
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => resolvePromise(Buffer.concat(chunks).toString("utf8")));
      }
    );
    req.setTimeout(12000, () => {
      req.destroy(new Error("Request to YouTube timed out."));
    });
    req.on("error", rejectPromise);
  });
}

function attachYouTubeProxy(middlewares) {
  middlewares.use("/api/youtube-fetch", async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    try {
      const reqUrl = new URL(req.url, "http://localhost");
      const playlistId = reqUrl.searchParams.get("list");
      const videoId = reqUrl.searchParams.get("v");

      let target = null;
      if (playlistId && /^[a-zA-Z0-9_-]{6,100}$/.test(playlistId)) {
        target = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
      } else if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
        target = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
      } else {
        res.statusCode = 400;
        res.end(JSON.stringify({ ok: false, error: "Provide a valid YouTube playlist or video ID." }));
        return;
      }

      const html = await fetchHttpsText(target);
      const initialData = extractInitialData(html);
      if (!initialData) {
        res.statusCode = 502;
        res.end(JSON.stringify({ ok: false, error: "Could not parse playlist metadata from YouTube." }));
        return;
      }
      res.statusCode = 200;
      res.end(JSON.stringify({ ok: true, initialData }));
    } catch (err) {
      res.statusCode = 502;
      res.end(JSON.stringify({ ok: false, error: err?.message || "Failed to fetch YouTube data." }));
    }
  });
}

function youtubeCourseProxyPlugin() {
  return {
    name: "youtube-course-proxy",
    configureServer(server) {
      attachYouTubeProxy(server.middlewares);
    },
    configurePreviewServer(server) {
      attachYouTubeProxy(server.middlewares);
    }
  };
}

export default defineConfig({
  plugins: [react(), youtubeCourseProxyPlugin()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(process.cwd(), "index.html")
      }
    }
  }
});
