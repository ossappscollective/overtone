# Music player

One native player for **Tidal**, **YouTube Music** and your **local files**: browse and search each alone, or all together with the source shown on every song, an order of preference between sources, and playback that falls through to the next source when one cannot play a track.

- Native controls: Material 3 Expressive on Android, UIKit with Liquid Glass on iOS (`ui-native-components`).
- Full media notification on Android (`MediaSession`, notification buttons, headset keys) and lock screen / remote commands on iOS.
- Similar artists from every source, merged.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how sources are mixed and [docs/ROADMAP.md](docs/ROADMAP.md) for the state of each part.

```bash
yarn install
./node_modules/.bin/vitest run
set -a; . ./.env.ci; set +a
ns run android --no-hmr --env.devlog      # or ios
```

The `tools` folder is a git submodule (`git submodule update --init`). `ui-native-components` must sit next to this folder.
