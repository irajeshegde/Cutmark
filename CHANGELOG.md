# Changelog

## Unreleased

### Added
- Merge songs: open up to five songs in **Edit & Merge** with **Add song**, insert a whole song at the playhead (the clip there is split around it), add it to the end, or keep parts of several songs and join them into one file. Each song has its own colour, and the clip list shows where each clip comes from.
- Format choice (MP3, WAV, M4A) for merges; merged files are named `{first song}_mix_{date}`.
- Timeline: the finished track as coloured blocks (width = length, colour = song) that drag to reorder, with **Play all** and a play button per clip. Clips from any song play back to back with their gain, straight from the timeline.
- Edit a clip's start and end in place (type a time, or paste a whole `m:ss-m:ss` range); gain is a compact −/+ stepper.
- Preview deployments: every branch gets a Vercel preview, and a GitHub workflow runs the browser tests against it. `E2E_BASE_URL` points the tests at any deployed URL.
- Reload guard: while a file is open, the first F5 / Ctrl+R / Cmd+R is held back with a warning that the work lives only in this tab (press again to reload); the browser's reload button, closing the tab or leaving asks first.
- Analytics: page views per page (Guide, Capabilities, About were all counted as the home page before) and anonymous export and merge counts. Never audio, file names or times.

### Changed
- Editor layout: wider canvas, source panel and timeline on the left, options on the right, export bar with join and format always at the bottom. Fullscreen now uses the whole screen.
- The site opens in light mode unless dark mode was chosen with the toggle; the system setting no longer switches it.
- "Manual Editor" is now "Edit & Merge". Find Timestamp and Equal Split work on the song that is selected.

### Fixed
- The export button no longer reads "Export 0 files (ZIP)" before any clip exists.

## 0.2.0

A ground-up rewrite. See [docs/REVIEW.md](docs/REVIEW.md) for the findings behind it.

### Added
- Live **Original / Spoilt** switch while audio plays, a "how spoilt" meter, and Subtle / Medium / Heavy presets.
- Playback of the real exported files before downloading.
- Single-file exports download directly; multi-file exports download as one ZIP.
- Filenames: `{name}_{YYYY-MM-DD}[_vN][_spoilt][_partNN].{ext}`.
- Cancel for long exports; "Back to editing" after an export.
- Spoil option in Equal Split.
- "Cut these in the editor" from Find Timestamp.
- Animated landing page, Guide, Capabilities and About pages; footer with AI disclosure and contributing links.
- Mobile layout with 44 px touch targets and a sticky export bar.
- Installable, offline-capable PWA: install popup plus a footer control (and iPhone steps), service worker for the app shell, the 32 MB audio engine cached on first use or via "Save for offline use", updates that wait for a reload.
- In-app 404 route (`#/anything-unknown`) with an illustration, a not-found tab title, and clean-URL redirects for /guide, /capabilities and /about. The footer year is computed at render time.
- Own `404.html`, `favicon.ico` and `robots.txt`, so no host-default error page or icon ever shows.
- `vercel.json`: the old audio-slice.vercel.app address redirects to cutmark.vercel.app.
- Vercel Web Analytics (cookieless page views, off on localhost); `npm run brand-images` regenerates the Open Graph image and app icons from the brand tokens.
- Unit, component and browser (Playwright) tests; CI; CONTRIBUTING, Code of Conduct, issue and PR templates.

### Changed
- New design system (paper/ink/vermilion, Instrument Serif + Geist + JetBrains Mono, light and dark).
- FFmpeg core is self-hosted instead of loaded from a CDN.
- "Delete selection" now removes the range from every clip.
- File limits: warn at 512 MB, hard cap 1 GB (was 1 GB / 2 GB).
- ZIP manifest renamed `manifest.txt`; no longer auto-downloads.

### Fixed
- Failed FFmpeg runs are reported instead of returning a broken file.
- Space no longer steals activation from focused buttons.
- Undo no longer mutates state inside an updater.
- Waveform follows the theme toggle.
- Non-Latin file names are preserved in output names.
- Gain boosts above 0 dB are audible in the preview.
- Drop zone is keyboard accessible.

### Removed
- `metadata.json`, AI Studio leftovers, the unused `motion` dependency.
