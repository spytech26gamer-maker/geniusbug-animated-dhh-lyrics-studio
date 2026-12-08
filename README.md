# Genius Bug Animated DHH Lyrics Studio V2.0.3

## What's included
- Multi-stage desktop workspace: import/sync, storyboard, footage, Dinoctor production, quality gate, settings.
- Drag-and-drop and file-picker imports for audio, lyrics, LRC, video and images.
- Local project library and Cmd+S save.
- Exact lyric lock. User-provided lyric text is the source of truth.
- Gemini 3.5 Transcribe word-level `word_info` annotation parser and source-token alignment.
- Line-by-line storyboard with lyric-responsive art direction.
- Local stock footage library with Pixabay video search/download, creator/source attribution and 24-hour search caching; Mixkit official category browsing with manual download/import.
- Official Dinoctor MCP bridge: create vertical project, apply exact lyric-line text plus an oversized word timed to the vocal, choose place/light presets, camera moves, transitions, selected video backgrounds and attach the original track with Dinoctor's `music` tool; then start draft render.
- Fail-fast quality gate: lyric integrity, exact word-sync coverage, scene coverage, visual variety, Dinoctor build, video footage, no-avatar rule, MP4 stream integrity and Gemini frame-based visual audit.
- Final render blocked until all automated quality checks pass.
- GitHub updater integration retained.

## Requirements
- macOS Apple Silicon.
- Node.js 22 LTS recommended.
- Dinoctor desktop app installed and updated.
- FFmpeg/ffprobe: `brew install ffmpeg`.
- Gemini API key for word timing and visual QC.
- Pixabay API key for in-app video search (see https://pixabay.com/api/docs/). Results are cached for 24 hours and contributors are credited. Mixkit browsing requires no key; download selected clips from its official pages and import them. For monetized music videos, use Mixkit Free License items only.

## Run
```bash
npm install
npm start
```
If Electron's postinstall script is blocked:
```bash
npm install-scripts approve electron
node node_modules/electron/install.js
```
Verify `node_modules/electron/dist/Electron.app` exists before `npm start`.

## Workflow
1. Import song and exact lyrics; lock the lyrics.
2. Use Gemini Transcribe to request word-level timestamps; approve only after exact token-match threshold passes.
3. Build and edit the storyboard.
4. Import local footage, search Pixabay with an API key, or browse Mixkit and import selected clips.
5. Connect Dinoctor, then build a vertical project. A confirmation is required because the open Dinoctor project may be replaced.
6. The studio directs shots with animated lyric text, camera moves, transitions, footage backgrounds and the original music.
7. Run the fail-fast quality gate. A failed check blocks final render.
8. After passing, click Render final MP4 in Production.

## Honest limitations
- The Gemini Interactions API and response schema can change; integration reports errors rather than making up word timings.
- Gemini audio recognition can mishear Hinglish, slang, ad-libs and overlapping vocals. The app aligns recognized tokens to your supplied lyrics and flags non-matches; review them.
- The visual discriminator samples frames and checks readability, visual variety and visible stillness. It is an AI assistant to QC, not an infallible human director; watch the full draft.
- Dinoctor must be separately installed. No paid image-generation credits are spent automatically.
- Pixabay search requires a free API key. Mixkit category browsing requires no API key and uses manual downloads.
- The app is an early V2 production prototype, not a polished commercial nonlinear editor.
- Auto-updates require signed/notarized macOS builds and real published GitHub Releases.

Made by Genius Bug.


## V2.0.1 fixes
- Parses Gemini Interactions API `steps[].content[].annotations[]` items with `type: word_info` (the documented word-timestamp response shape).
- Attaches the master audio with Dinoctor's `music` tool instead of treating it as a generic upload.
- Uses selected scene footage, adds lyric-theme-based place/light selection, removes default cast characters, and preserves intro/inter-line gaps in the shot timeline.
- Shows each exact lyric line plus a time-matched punch-word overlay.

- V2.0.1 also lets you adjust individual word start/end times and manually accept a recognizer mismatch only after listening to the source audio.

- Gemini audio uploads now wait for Files API `ACTIVE` state and are deleted after the transcription request completes.


## One-time GitHub publishing and in-app updates (unsigned macOS route)

This project uses a custom updater that replaces only the app's `Contents/Resources/app.asar` after downloading and verifying a GitHub Release asset. It does not use `electron-updater` or Apple Developer ID signing.

### One-time repository bootstrap

1. Extract the whole project folder.
2. Make sure the GitHub repository `spytech26gamer-maker/geniusbug-animated-dhh-lyrics-studio` is empty.
3. In Terminal, `cd` into the project folder and run:

```bash
chmod +x PUBLISH_TO_GITHUB.command
./PUBLISH_TO_GITHUB.command
```

The script uses GitHub CLI browser login (no PAT pasted into chat), pushes the `main` branch and pushes tag `v2.0.2`. GitHub Actions then builds an unsigned Apple Silicon DMG and the verified `app.asar` update package using the repository's built-in `GITHUB_TOKEN`.

### First and only manual app installation

- Download the DMG from the first GitHub Release.
- Copy `Genius Bug Lyrics Studio.app` to `~/Applications` (your home-folder Applications directory). Create that folder if it does not exist.
- On the first launch, macOS may show an unidentified-developer warning because the build is unsigned and not notarized. Use Finder's Control-click > Open flow if macOS presents that warning, and only proceed if you trust the release you built from your own repository.
- Keep the app in `~/Applications`. The updater checks that the app bundle's Resources folder is writable before replacing `app.asar`.

### Later updates

1. Increase the `version` in `package.json` (for example `2.0.2` to `2.0.3`).
2. Commit and push the changes, then create/push the matching tag (for example `v2.0.3`).
3. GitHub Actions publishes a release with `latest.json`, `geniusbug-app-update.zip` and a DMG.
4. In the installed app, open Settings > Check updates > Download > Install & Relaunch. The updater checks the archive SHA-256 before staging it and replaces `app.asar` after the app quits. User projects and settings remain in Electron's userData folder and are not overwritten.

### Security and limitations

- This is an unsigned, non-notarized distribution. It is not as secure or seamless as a Developer ID-signed and notarized build. The updater verifies the downloaded archive against the SHA-256 published in the same GitHub Release over HTTPS; this is not a substitute for an Apple code signature.
- The updater refuses to modify the app if the installed bundle's Resources directory is not writable. Keep the app in `~/Applications` to avoid admin prompts.
- The updater changes only `app.asar`. Future updates that add native Node modules, change Electron itself, or require different native binaries will need a full DMG reinstall rather than an app.asar-only update.
- Keep your GitHub account secure and review public source before publishing. No API keys or project media should be committed.

## V2.0.3 updates
- Gemini word timing parser now traverses nested Interactions API steps, content and annotations. This fixes the previous parser's failure to visit object-valued content nodes. Offsets such as "0.4s" are parsed as seconds.
- Pixabay: official video API search, visible creator/source attribution, local clip downloads and 24-hour query caching.
- Mixkit: official catalogue category shortcuts. Download selected clips manually from Mixkit and import them; the app does not scrape or bulk-download its site.
- For monetized music videos, verify that each Mixkit asset is under the Free License. Restricted License is for personal, non-commercial projects.
- Gemini word-level timestamping is experimental and may reduce transcription accuracy. Review Hinglish lyrics and flagged words manually before approval.


## V2.0.3 release notes
- Gemini word-level sync: automatic language detection is enabled and the request asks for word timestamps in VERBATIM mode. The parser is an isolated, tested module that walks nested Interactions API step/content/annotation objects and parses offsets such as "0.4s". It does not enable speaker diarization for this solo-vocal workflow. If Gemini returns no usable word_info annotations, the app reports diagnostics rather than fabricating timings.
- Pixabay: search the official video API in Footage & Assets, see contributor/source attribution, and download selected clips directly into the project media bin. Identical searches are cached locally for 24 hours as required by the API policy.
- Mixkit: open official categories for all videos, vertical, city, night, fire, space, party and music. Download selected video clips from Mixkit and import them into Studio; the app does not scrape Mixkit.
- Licence reminder: Mixkit Stock Video Free License permits YouTube/music videos and commercial projects. Restricted License is for personal, non-commercial projects only. Check the licence shown for every asset.

- GitHub Actions runs a dedicated parser test against a documented Gemini `word_info` response fixture before building the Mac app.

- Restored the missing `readGeminiWords` parser used by the transcription handler. It reads Gemini `word_info` annotations from `steps[].content[].annotations[]` and parses timestamp offsets such as `0.100s`; it does not create estimated timestamps.


## V2.0.4 transcription reliability and build checks
- Gemini VERBATIM transcription requests automatic language detection and word-level timestamps without speaker diarization. This solo-vocal workflow avoids an unnecessary experimental feature.
- The transcript fallback now reads text-type Interactions API content blocks only; it no longer recursively joins each `word_info` annotation a second time.
- The macOS GitHub Actions build now runs the standalone word-timing parser test suite before packaging.
