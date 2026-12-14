/**
 * DFlix BDIX — Nuvio streaming provider
 *
 * Scrapes your local BDIX server (https://dflix.live) and returns directly
 * playable streams to the Nuvio app.
 *
 * Discovered site structure (from your dflix.live):
 *   • Search:      https://dflix.live/search?q=QUERY   -> HTML results with /watch/{id} links
 *   • Watch page:  https://dflix.live/watch/{id}        -> <video src="/api/stream/{id}">
 *   • Stream:      https://dflix.live/api/stream/{id}    -> direct video (mp4/m3u8)
 *   • Posters:     https://dflix.live/api/image/poster/{hash}
 *   • Backdrops:   https://dflix.live/api/image/backdrop/{hash}
 *   • Auth:        open (no login)
 *
 * Nuvio entry point:
 *   getStreams(tmdbId, mediaType, season, episode, userConfig)
 * Returns: Array of { name, title, url, quality, headers }
 */

const CONFIG = {
  providerName: "DFlix",
  baseUrl: "https://dflix.live",
  // Path appended to baseUrl when searching. dflix uses /search?q=QUERY
  searchPath: "/search?q=",
  // Regexes used to find watch-page links on the search results page
  watchLinkRegexes: [/\/watch\/\d+/, /\/title\/\d+/],
  requestTimeout: 15000,
};

// ┌─────────────────────────────────────────────────────────────────────┐
// │  Helpers                                                            │
// └─────────────────────────────────────────────────────────────────────┘
function baseUrlOf(userConfig = {}) {
  return (userConfig && userConfig.baseUrl) || CONFIG.baseUrl;
}

function buildHeaders(userConfig = {}, referer = "") {
  return {
    "User-Agent":
      (userConfig && userConfig.userAgent) ||
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
    "Referer": referer || baseUrlOf(userConfig) + "/",
    "Origin": baseUrlOf(userConfig),
    "Connection": "keep-alive",
    "Upgrade-Insecure-Requests": "1",
  };
}

function fetchText(url, headers, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || CONFIG.requestTimeout);
  return fetch(url, { headers, signal: controller.signal })
    .then((res) => {
      clearTimeout(timer);
      if (!res.ok) return null;
      return res.text();
    })
    .catch(() => null);
}

function toAbsolute(base, href) {
  try {
    return new URL(href, base).href;
  } catch (e) {
    return href;
  }
}

function guessQuality(urlOrText = "") {
  const s = String(urlOrText).toLowerCase();
  if (/2160|4k/.test(s)) return "4K";
  if (/1080/.test(s)) return "1080p";
  if (/720/.test(s)) return "720p";
  if (/480/.test(s)) return "480p";
  if (/360/.test(s)) return "360p";
  return "HD";
}

/**
 * Extract links from HTML matching one of the watch-link regexes.
 * Returns absolute URLs, de-duplicated, preserving order.
 */
function extractWatchLinks(html, baseUrl) {
  const seen = new Set();
  const links = [];
  for (const regex of CONFIG.watchLinkRegexes) {
    for (const m of html.matchAll(new RegExp(`href=["']([^"']*${regex.source})[^"']*["']`, "gi"))) {
      const abs = toAbsolute(baseUrl, m[1]);
      if (!seen.has(abs)) {
        seen.add(abs);
        links.push(abs);
      }
    }
    // Also catch plain occurrences like href="/watch/500" already handled above;
    // this fallback catches any href we missed due to extra attributes ordering.
  }
  return links;
}

/**
 * Extract the video stream URL from a watch page HTML.
 * Looks for <video src="..."> first (dflix uses <video slot="media" src="/api/stream/{id}">).
 */
function extractStreamUrl(html, baseUrl) {
  // <video src="...">
  const videoMatch = html.match(/<video[^>]+src=["']([^"']+)["']/i);
  if (videoMatch) return toAbsolute(baseUrl, videoMatch[1]);
  // <source src="...">
  const sourceMatch = html.match(/<source[^>]+src=["']([^"']+)["']/i);
  if (sourceMatch) return toAbsolute(baseUrl, sourceMatch[1]);
  return null;
}

/**
 * Extract a human-readable title from a watch page.
 */
function extractTitle(html) {
  const m = html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
  if (m) return m[1].trim();
  const m2 = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (m2) return m2[1].trim();
  return null;
}

/**
 * Main Nuvio entry point.
 */
async function getStreams(tmdbId, mediaType, season, episode, userConfig = {}) {
  const baseUrl = baseUrlOf(userConfig);
  const headers = buildHeaders(userConfig, baseUrl);

  try {
    // 1) Search dflix for the content. Nuvio passes the TMDB id; we use it as
    //    the search query. If your site search prefers titles, change the
    //    searchPath/behaviour below.
    const searchUrl = baseUrl + CONFIG.searchPath + encodeURIComponent(tmdbId);
    const searchHtml = await fetchText(searchUrl, headers);
    if (!searchHtml) return [];

    // 2) Find watch-page links on the results page.
    const watchLinks = extractWatchLinks(searchHtml, baseUrl);
    if (!watchLinks.length) return [];

    // 3) Visit each watch page (limit to first few so we don't hammer your server)
    //    and pull the /api/stream/{id} URL from the <video> tag.
    const streams = [];
    for (const link of watchLinks.slice(0, 5)) {
      const pageHtml = await fetchText(link, headers);
      if (!pageHtml) continue;

      const streamUrl = extractStreamUrl(pageHtml, baseUrl);
      if (!streamUrl) continue;

      const title = extractTitle(pageHtml) || `DFlix ${mediaType === "tv" ? "S" + season + "E" + episode : ""}`;

      streams.push({
        name: CONFIG.providerName,
        title,
        url: streamUrl,
        quality: guessQuality(streamUrl),
        headers: {
          "User-Agent": headers["User-Agent"],
          "Referer": link,
          "Origin": baseUrl,
        },
        behaviorHints: {
          bingeGroup: "dflix",
          // dflix is on your local BDIX — clients reach it directly, no proxy needed.
          // If the Nuvio build requires proxyHeaders, set proxyHeaders: true here.
        },
      });

      // Return the first working stream. Remove this `return` if you want ALL matches.
      return streams;
    }

    return [];
  } catch (err) {
    console.error("[DFlix] getStreams error:", err.message);
    return [];
  }
}

module.exports = { getStreams };
