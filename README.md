# DFlix BDIX — Nuvio Local Provider

A Nuvio streaming provider plugin for your local BDIX server at **https://dflix.live**. It scrapes your site for movies & TV shows and returns directly playable streams to the Nuvio app.

Modeled after the [NuvioPlugin/All-in-One-Nuvio](https://github.com/NuvioPlugin/All-in-One-Nuvio) and [SA7ANI/cb-providers](https://github.com/SA7ANI/cb-providers) collections.

---

## 🔍 Discovered dflix.live structure

From inspecting your site, the provider is already tuned to these endpoints:

| Feature | URL pattern | Notes |
|---|---|---|
| Search | `https://dflix.live/search?q=QUERY` | HTML results page with links to watch pages |
| Watch page | `https://dflix.live/watch/{id}` | Contains `<video slot="media" src="/api/stream/{id}">` |
| Direct stream | `https://dflix.live/api/stream/{id}` | Returned to Nuvio as the playable URL |
| Poster image | `https://dflix.live/api/image/poster/{hash}` | - |
| Backdrop image | `https://dflix.live/api/image/backdrop/{hash}` | - |
| Auth | None (open on BDIX) | No login required |

Example: a watch page for *Avengers: Age of Ultron* has `<video ... src="/api/stream/500">`, so the stream URL becomes `https://dflix.live/api/stream/500`.

---

## 📦 Install in Nuvio

1. Open the **Nuvio** app.
2. Go to **Settings → Plugins** (or **Local Scrapers**, depending on your build).
3. Add the repository URL pointing to this folder's `manifest.json`:
   - If hosted on GitHub:
     ```
     https://raw.githubusercontent.com/YOUR_USER/dflix/main/manifest.json
     ```
4. Tap **Add / Refresh**, then enable **DFlix BDIX**.
5. Prioritize it in your provider list so BDIX streams are tried first.

---

## 📁 Project structure

```
dflix/
├── manifest.json      # Provider registry (Nuvio reads this)
├── providers/
│   └── dflix.js       # getStreams() scraper
└── README.md
```

---

## ⚙️ Configuration (in manifest.json)

Edit `manifest.json` → `userConfig` if your server URL or search path differs:

```json
"userConfig": [
  { "key": "baseUrl", "default": "https://dflix.live", ... },
  { "key": "searchPath", "default": "/search?q=", ... }
]
```

If you later change the site structure, edit the `CONFIG` object at the top of `providers/dflix.js`:
- `searchPath` — the search URL path
- `watchLinkRegexes` — regexes to find watch-page links on search results
- The stream is pulled from `<video src="...">` on the watch page

---

## 🧪 How it works

1. Nuvio calls `getStreams(tmdbId, mediaType, season, episode)`.
2. The provider searches `https://dflix.live/search?q={tmdbId}`.
3. It parses watch-page links (`/watch/{id}`) from the results.
4. It opens each watch page and extracts `<video src="/api/stream/{id}">`.
5. That URL is returned to Nuvio as a playable stream (with `Referer`/`Origin` headers set to your BDIX server).

Because dflix is on your local BDIX network, streams are **direct** — no proxy. The client device just needs to reach `dflix.live`.

---

## 🔒 Notes

- Streams are not proxied — your playback device must be on the BDIX/LAN network and able to reach `dflix.live`.
- Headers (`User-Agent`, `Referer`, `Origin`) are sent with every request so your server accepts them.
- Nuvio passes the TMDB id as the search query. If your site's search doesn't index by TMDB id, you may need to search by title instead — let me know and I can adjust the provider.

---

## 📄 License

GPLv3 — see the upstream Nuvio provider repositories referenced above for the plugin convention.
