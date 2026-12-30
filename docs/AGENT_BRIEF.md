# Brief for agents working in this repo in parallel

Read first: `.claude/CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, and for any screen or component `docs/design/README.md` (then `docs/design/SCREENS.md`). Caveman style is not needed in code or docs: write normal code, comments only for a non-obvious why.

## Rules (several agents share this one checkout)

- **Own your files.** Each task lists the files you own. Shared files (`app/bootstrap.ts`, `app/services/app.ts`, `app/services/settings.ts`, `package.json`, `App_Resources/Android/native-api-usage.json`, `App_Resources/Android/src/main/AndroidManifest.xml`, `docs/ROADMAP.md`): edit only with small additive `Edit` calls, never rewrite or reformat them, re-read right before editing (another agent may have changed them).
- **Never** `git commit`, `git stash`, `git checkout`, `git reset` or touch the `tools` submodule. Do not run `yarn install` (add dependencies to `package.json` only if you must, say so in your report; the parent installs).
- **Builds and the emulator are shared.** Anything touching `platforms/` or a device goes through the lock: `scripts/with-lock.sh scripts/build-android.sh`, and install/launch/screenshot via the deckhand tools only while holding no build. Use emulator `Medium_Phone_2` only. Keep each lock short.
- **Checks you can run without the lock**: `./node_modules/.bin/vitest run` (node tests, must stay green), `./node_modules/.bin/svelte-check --tsconfig tsconfig.json --output machine | grep -v tools/app` (must show no error in `app/`).
- Core (`app/core`, `app/sources/*`) stays pure TypeScript with injected ports and is tested in node. Native code lives under `app/services`. New native classes used from JS must be in `App_Resources/Android/native-api-usage.json` `whitelist` (the build uses a metadata whitelist: a missing class shows up as `cannot read property 'extend' of undefined` or `not a function` at run time) and must not be listed in its `blacklist`.
- Network only through `HttpPort` (`@nativescript-community/https` underneath), with an `AbortSignal` and an explicit cache policy. Images only through ui-image (`<image>`). Controls only from `ui-native-components`. svelte 5 runes, no legacy syntax.
- Add tests for pure logic. Update the relevant row of `docs/ROADMAP.md` honestly (written / verified on device / open).
- The `AbortController` runtime polyfill exists (`app/core/http/abortPolyfill.ts`); `AudioEngine` is the only thing the player talks to.
- Finish with a short report: what works and how you verified it, what you could not verify, files touched, anything the parent must do (install, whitelist, manifest).

## Design v2 rollout (docs/design)

The whole UI is being rebuilt to `docs/design/SCREENS.md` (previews in `docs/design/previews`, exact values in `docs/design/boards`). Layout is shared, chrome is native: iOS = Liquid Glass, Android = Material 3 Expressive.

**Keep platform conditionals minimal.** Order of preference:
1. One shared component, platform look from scss: same class names, styled in `app/_components.scss` (shared), `app/_android.scss` / `app/_ios.scss` (differences). Tokens carry the numbers.
2. A value that differs (a radius factor, a shape): read it from `app/utils/platform.ts` (`isIOS` / `isAndroid` consts), never an inline `#if` or `__IOS__` block of markup.
3. `X.ios.svelte` / `X.android.svelte` only when the markup truly differs (seek bar, scope control), and only if the build resolves them (check once).
Do not add `__ANDROID__` / `__IOS__` branches outside `platform.ts` and `app/services/**` native code.

Waves: 1 = tokens + shared components + chrome (UI) in parallel with the data model (playlists, likes, history, recents); 2 = screens (Home+Search, Artist/Album/Playlist+menus, Now playing/Queue/Lyrics, Library/Settings/Downloads/Audio/Welcome). Each screen agent checks its screens against the preview PNG on the emulator, dark and light, and reports.

### Wave 2 rules (screens)

Wave 1 is in: tokens, common components (`RowGroup`, `ScopeControl`, `SeekBar`, `LargeHeader`, `MixCard`, `Tile`, `ButtonGroup`, `toast.ts`...), tab bar, mini player (see `docs/DESIGN.md`), and the data layer (`~/services/library`: playlists, favourites, playHistory, recentSearches, loadHomeFeed, getLyrics, queryLibrary; API in `docs/ARCHITECTURE.md` "Library data"). Use them: no private copies of a common component, no hex, no new `__IOS__` / `__ANDROID__` blocks (use `app/utils/platform.ts` and scss). Pass `segment` to `TrackRow` / `ListRow` / `SwitchRow` inside a `RowGroup`.

- **Tidal is already working in `/Volumes/dev/macos/TidalSwift`** (favourites, playlists CRUD, home and mixes, lyrics, downloads, artist and album pages). Before writing any Tidal client method, grep TidalSwift for the endpoint and port the request shape, params and parsing. List what you ported in your report. Tidal client methods you add go in `app/sources/tidal/**` with node tests on the parsing (fixtures from the TidalSwift shapes).
- Look at the preview PNG of each of your screens (iOS and Android) before building, check the board for exact numbers with grep/sed slices. Done = each screen matches its preview on the emulator in dark and light.
- The emulator and builds are shared with 3 other agents: build at most about 3 times, only via `scripts/with-lock.sh scripts/build-android.sh`, hold the device briefly, and re-take a screenshot before trusting it (another agent may have changed the screen). If the build breaks in a file you do not own, wait a minute and retry; do not edit it, tell the owner's area in your report.
- Navigation and the tab bar live in `app/components/MainPage.svelte` and `app/services/app.ts`: add your routes with small additive Edits.
- Wire what the data layer left open in your area (`playHistory.record`, `recentSearches.*`, favourites toggles).
- Tests red then green for logic. Update `docs/ROADMAP.md` rows you touch (small Edit). Never commit. Report: short, verified vs not, files, what the parent must do. iOS is not built: keep it type-correct and list the iOS differences you implemented as unverified.
