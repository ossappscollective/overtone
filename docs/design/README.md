# Design v2: screens

This folder is the visual design of the app. `docs/DESIGN.md` stays the source of truth for tokens, fonts, icons and the component list; this folder shows **what every screen looks like** and gives the measurements.

Read in this order:

1. Look at `previews/` (PNG, all 63 boards, labelled with the board file name).
2. Read [`SCREENS.md`](SCREENS.md): layout, sizes, states and platform differences per screen, and which existing component to use.
3. When you need an exact value (padding, radius, colour of one element), open the board in `boards/` and read its inline `style`. Every number in the design is written there, nothing is computed at run time.

## Where is what

| Path | What |
|---|---|
| `SCREENS.md` | The spec. Start here. |
| `previews/*.png` | Rendered boards. iOS row, Android row, light row, plus the direction board. |
| `boards/Main.dc.html` | Direction board (principles, tokens, shape language, platform mapping). |
| `boards/{Ios,Android}{Home,Search,Artist,Album,NowPlaying,Library,Settings,TrackMenu}.dc.html` | The 16 dark screens, 390 × 844. |
| `boards/{Ios,Android}{Home,NowPlaying,Library,Settings}Light.dc.html` | The light variants. |
| `boards/{Ios,Android}{SearchStart,Playlist,ArtistAbout,Lyrics,Queue,ContextMenu,AddToPlaylist,SortFilter,Downloads,AudioQuality,Welcome}.dc.html` | The 22 second-pass screens (menus, sheets, playlist, lyrics, bio, downloads, audio, onboarding). |
| `boards/{Ios,Android}{SourceDetail,TokenEmpty,TokenBusy,TokenError,TextPrompt}.dc.html` | Text input patterns: source detail page, API token sheet in its three states, short text prompt. |
| `brand/README.md` + `brand/*` | Name (Overtone), the mark, app icon (iOS and Android) and splash screens: spec, SVG sources, Android vector drawables, PNG exports. Boards: `Brand`, `AppIcon`, `Splash*`. |
| `boards/canvas.json` | Position of each board on the design canvas. |
| `generator/build_boards.py` | Python script that writes every board from shared functions (`python3 build_boards.py <out dir>`). Change a shared component there and all screens follow. |

The boards are Design Component pages (`.dc.html`) for the claude.ai design canvas. They need that viewer's `support.js`, so they do not open as plain pages here: use the PNGs, or read the HTML as a spec.

Live canvas (needs the owner's claude.ai account): https://claude.ai/artifact/Xr9qh3XGR4ZQadAVLpj4hg

## Rules for agents

- Artwork in the boards is generated placeholder art (invented artists and albums). Real covers come from `Artwork.svelte`.
- Icons in the boards are hand-drawn stand-ins for Phosphor. Use the Phosphor names in `docs/DESIGN.md`.
- Do not copy hex values from the boards into `.svelte` files. Use tokens. New tokens this design needs are listed in `SCREENS.md` ("Token additions"): add them to `design/tokens.json` and regenerate.
- Platform split is deliberate: the **layout is shared**, the **chrome is native** (Liquid Glass on iOS, Material 3 Expressive on Android). When a board differs between iOS and Android, that difference is intended; when it does not differ, do not invent one.
