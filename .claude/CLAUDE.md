# Music player — working agreement

Shared agent docs live in the `tools` submodule ([`tools/agents/README.md`](../tools/agents/README.md)).

@../tools/agents/principles.md

@../tools/agents/running-the-app.md

## What this is

A svelte 5 NativeScript app that plays Tidal, YouTube Music and local files, alone or merged. Read [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) first; [`docs/ROADMAP.md`](../docs/ROADMAP.md) says what is real and what is not.

For any UI work read [`docs/design/README.md`](../docs/design/README.md) first: previews and the measured spec of every screen on iOS (Liquid Glass) and Android (Material 3 Expressive). Do not invent layouts that are not in it; if a screen is missing, extend the design in the same style and say so in your report.

## Repo facts

- **Package manager is yarn 4.** `portal:` dependencies point at `../ui-native-components/packages/*`; their transitive deps are pinned with `resolutions` in `package.json`, keep both in step.
- **Tests**: `./node_modules/.bin/vitest run` (not `npx`: under yarn 4 it can rewrite the lockfile). Everything under `app/core` and `app/sources/*` runs in node: no NativeScript import there, HTTP through `HttpPort`, SQL through `SqlPort`. Keep it that way, it is what makes the source mixing testable.
- **Types**: `./node_modules/.bin/svelte-check --tsconfig tsconfig.json --output machine | grep -v tools/app`. The remaining errors are in unused shared files of the `tools` submodule.
- **Bundle check**: `set -a; . ./.env.ci; set +a; ns prepare android --no-hmr --env.devlog` runs webpack and prepares the native project without Gradle.
- **UI**: only `ui-native-components` for controls (`uibutton`, `uisearchbar`, `uibottomnavigation`...), registered in `app/main.ts`; lists are `CollectionView`; images are `ui-image` (`<image>`), never `<img>`. Network is `@nativescript-community/https` only (`services/http.ts`): every request goes through `nativeHttp`, takes an `AbortSignal`, and states its cache policy.
- **Player**: the controller only knows `AudioEngine`. Android notification code is `app/services/player/android/`, iOS is `NowPlayingPublisher.ios.ts`; both consume `NowPlayingInfo`.
- **Never store a stream url in the queue**: queue items carry `SourceRef`s, `resolveStream` runs right before play (urls expire).
- Code style: [`.prettierrc.js`](../.prettierrc.js), no single-letter names, no `!`, comments only for a non-obvious why.
