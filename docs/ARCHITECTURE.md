# Architecture

Cutmark is a static single-page app. There is no backend; everything happens in the browser tab.

## Layers

```
components/  render + wire events
hooks/       shared stateful behaviour
services/    side effects: FFmpeg, Web Audio, ZIP
lib/         pure functions (no DOM, no React): naming, spoil model, clip maths
```

Dependencies point downward only. `lib/` imports nothing from the layers above it, which is why it is the most heavily tested part.

## Data flow

1. **Open.** `DropZone` validates the file (`lib/validateFile.ts`); `utils/audioMetadata.ts` reads its duration through an `<audio>` element, falling back to Web Audio decoding.
2. **Workspace** (lazy-loaded) hosts the three tools. It owns the open songs (`AudioSource[]`, up to `MAX_SOURCES`), the active song, the Editor's clips, undo history, spoil settings, join flag and merge format, so switching tabs never loses work. Every `EditorClip` carries the `sourceId` of the song it is cut from; Find Timestamp and Equal Split work on the active song.
3. **Waveform session** (`hooks/useWaveformSession.ts`) wraps wavesurfer: playhead, selection region, zoom, "play this range once". Editor and Finder share it.
4. **Render job** (`hooks/useRenderJob.ts`) runs an export or split, tracks progress, supports cancel (`AbortController` terminates the FFmpeg worker), and holds the finished `OutputBundle`.
5. **Services** render clips (`services/audioEditorService.ts`, `services/ffmpegService.ts`) into `RenderedClip[]` (blob + metadata, no filename yet).
6. **Packaging** (`lib/outputs.ts`) names the files (`lib/filenames.ts`) and, only when there is more than one, builds the ZIP (`services/zipService.ts`).
7. **Result** (`components/ResultView.tsx`) asks `lib/downloadPlan.ts` what to offer: one file -> direct download; several -> ZIP only. Downloads happen only on a click.

## Merging songs

`lib/clipOps.ts` does the arrangement: `insertAt` splits the clip under the playhead and puts a song between the halves, and `subtractRange`/`splitClipAt` take a `sourceId` so they only touch the song on screen. `lib/merge.ts` picks the output format (first used song's, unless one is chosen) and the file stem (`{first}_mix` for a merge). `exportClips` writes each used song into the engine once. When a joined export mixes songs it renders every part at 44.1 kHz stereo (`UNIFORM_FORMAT_ARGS`), because the final concat copies streams and would break on mismatched sample rates or channel counts.

## FFmpeg

`@ffmpeg/core` is a dev dependency. `scripts/copy-ffmpeg-core.mjs` copies the ESM core into `public/ffmpeg/` before `dev` and `build`, and `ffmpegService` loads it from the same origin. There are no CDN fallbacks on purpose.

`ffmpeg.exec` resolves with an exit code instead of throwing; `execChecked` turns non-zero codes into errors. Cancelling terminates the worker; the next job loads a fresh instance.

## Spoil ("Protect Original")

`lib/spoil.ts` is the single source of the parameter mappings (cutoff Hz, vibrato depth, noise gain). Two consumers:

- **Export:** `buildFilterArgs()` -> FFmpeg `-af` / `filter_complex`.
- **Live preview:** `services/previewChain.ts` builds a Web Audio graph on the waveform's `<audio>` element: `gain -> lowpass -> delay+LFO (vibrato)`, plus a pink-noise bed. Parameters are switched with short ramps for the Original/Spoilt A/B, so there is no re-connecting and no clicks.

The preview is close to, not bit-identical with, FFmpeg's output; the result view plays the real exported file for the final check. `createMediaElementSource` may be called once per element, so `useSpoilPreview` rebuilds the chain only when the element changes.

## Offline and install (PWA)

- `vite.config.ts` configures `vite-plugin-pwa` (generateSW). The service worker precaches the app shell only (about 800 KB). The 32 MB FFmpeg core under `/ffmpeg/` is **not** precached: it is cached on first use (`CacheFirst`, cache `cutmark-engine`) or on demand through "Save for offline use", so a casual visit never downloads it.
- `registerType: 'prompt'`: a new version waits until the person taps Reload. An automatic reload would wipe clips mid-edit, so do not switch this to `autoUpdate`.
- `src/lib/pwa.ts` is a small external store (install event, installed state, offline readiness, pending update). Listeners are attached in `main.tsx` before React mounts because `beforeinstallprompt` fires early and only once.
- UI: `InstallBanner` (popup, home screen only, hides while the footer panel is in view) and `AppControls` (footer panel, always available). iOS Safari has no install event, so both show Add to Home Screen steps.
- Icons come from `npm run brand-images`, including a maskable icon with the mark inside the 80% safe zone.
- `e2e/pwa.spec.ts` covers the manifest, opening offline, cutting and downloading offline, and the popup/footer flow. Install itself cannot be automated; the test dispatches a synthetic `beforeinstallprompt`.

## Hosting

Static site on Vercel, through Vercel's GitHub integration:

- **Production:** pushing to `main` deploys to cutmark.vercel.app.
- **Previews:** every other pushed branch (and every pull request) gets its own preview URL. Vercel reports it to GitHub as a deployment, and `.github/workflows/preview-e2e.yml` runs the Playwright suite against that URL. Locally: `E2E_BASE_URL=<preview url> npm run test:e2e`. If Deployment Protection covers previews, add the project's *Protection Bypass for Automation* secret as the repo secret `VERCEL_AUTOMATION_BYPASS_SECRET`.
- **Analytics:** `lib/analytics.ts`. Vercel Web Analytics with auto-tracking off: the app routes by hash, so `App` sends one page view per route as a clean path (`/guide`), and the editor and Equal Split send anonymous `Export`, `Song added` and `Song inserted` counts (numbers and fixed words only, never file names or times). Previews are tagged as such by Vercel. Custom events need a Pro plan; on Hobby they are dropped and page views still work. Off on localhost.

`vercel.json` permanently redirects the old `audio-slice.vercel.app` host to `cutmark.vercel.app` (path kept). The rule matches the old host only, so the new host can never loop. Remove it if the old domain is ever released. `public/404.html` is the branded not-found page (Vercel serves it for unknown paths); `public/favicon.ico` is generated by `npm run brand-images` so browsers' automatic `/favicon.ico` request never hits a host default.

## Routing

`hooks/useHashRoute.ts`: `#/`, `#/guide`, `#/capabilities`, `#/about`, and anything else under `#/` is the `notfound` route (plain anchors like the skip link's `#main` are not routes and stay on the current page). Hash routing needs no rewrite rules on a static host.

## Testing

| Layer | Tool | Where |
| --- | --- | --- |
| Pure logic, shortcuts, contrast | Vitest | `tests/*.test.ts` |
| Components | Vitest + Testing Library (jsdom) | `tests/components.test.tsx` |
| Real flows: load, cut, spoil, download, mobile, no third-party requests | Playwright (Chromium, production build) | `e2e/app.spec.ts` |
| Install popup, offline use, manifest | Playwright (Chromium, production build) | `e2e/pwa.spec.ts` |

jsdom has no Web Audio and no WASM, so anything that needs them is covered in e2e.

## Renaming the product

Edit `src/brand.ts`, then `package.json` (`name`), `index.html` (title, meta tags and the theme-key script, which must match `BRAND.slug`), and `public/favicon.svg`, plus the manifest in `vite.config.ts` and `npm run brand-images`.
