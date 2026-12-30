# CreyoCo

One transparent PNG in. Out: a 300 DPI print file, 9 chest mockups, a promo video, and a title with tags. All of it renders in the browser and downloads from the dashboard.

## Run

Needs Node 20.9+ and a current Chrome, Edge, Firefox or Safari.

```bash
npm install     # also copies ffmpeg.wasm into public/ffmpeg
npm run dev     # http://localhost:3000
```

Optional AI titles: `cp .env.example .env.local`, set `ANTHROPIC_API_KEY`, restart. Without a key, a deterministic fallback builds the title and tags from the file name and colours.

Other commands: `npm test`, `npm run typecheck`, `npm run build && npm start`.

## Layout

| Path | Role |
|---|---|
| `components/` | Dashboard UI (`Studio.tsx` holds the state) |
| `lib/pngDpi.ts` | Lossless `pHYs` injector (11811 px/m) |
| `lib/upload.ts` | Validation, alpha scan, trimming |
| `lib/templates.ts` | The 9 templates and their print quads |
| `lib/garmentPainter.ts` | Code-drawn garments |
| `lib/chestMockupRenderer.ts` | Perspective warp, wrinkle displacement, shading |
| `lib/mockup.worker.ts`, `lib/renderClient.ts` | Off-main-thread rendering |
| `lib/videoBuilder.ts` | Ken Burns + crossfades, encoded with ffmpeg.wasm |
| `lib/zipExporter.ts` | ZIP bundle |
| `app/api/generate-metadata/` | `POST {fileName, colors, image}` → `{title, tags, source, notice?}` |

## Behaviour worth knowing

- **Print file:** your original bytes with only the `pHYs` chunk changed, so it is *not* trimmed. Mockups use the trimmed artwork.
- **Mockup size:** "Match source" uses the PNG's dimensions, capped at 6000 px. Ratios outside 3:4 to 4:3 keep the whole square scene over a soft backdrop.
- **Limits:** 25 MB, 12000 px per side, 50 megapixels.
- **Tags:** up to 20, each 20 characters or fewer. Etsy accepts 13, so use "Copy first 13".
- **Video:** 720×1280 or 1080×1080 H.264 MP4. If ffmpeg.wasm cannot load, MediaRecorder is used (usually WebM).

## Placeholder mockups and using real photos

The built-in garments are illustrations drawn in code. Blank versions:

| | | |
|---|---|---|
| ![](public/mockups/placeholders/01_studio-white.jpg) | ![](public/mockups/placeholders/02_studio-black.jpg) | ![](public/mockups/placeholders/03_studio-lavender.jpg) |
| ![](public/mockups/placeholders/04_flat-white.jpg) | ![](public/mockups/placeholders/05_flat-charcoal.jpg) | ![](public/mockups/placeholders/06_flat-heather.jpg) |
| ![](public/mockups/placeholders/07_flat-navy.jpg) | ![](public/mockups/placeholders/08_flat-olive.jpg) | ![](public/mockups/placeholders/09_hanging-crew.jpg) |

For photographic results, put square photos (2000 px or larger, cropped chin-down to above the waist) in `public/mockups/` and list them in `manifest.json`:

```json
{
  "photos": {
    "studio-white": {
      "src": "studio-white.jpg",
      "quad": [[360, 335], [640, 335], [634, 705], [366, 705]],
      "curve": 0.55
    }
  }
}
```

`quad` is the print area (top-left, top-right, bottom-right, bottom-left) on a 1000×1000 grid. `curve` wraps the art around the chest (0 for flat). Shading and wrinkles come from the photo itself. Template ids are in `lib/templates.ts`. Use only photos you are licensed to use.

## Before you deploy publicly

- Add authentication or rate limiting to `/api/generate-metadata`; it spends your API credit.
- `@ffmpeg/core` includes x264 and is licensed GPL-2.0-or-later. Check that this suits how you distribute the app. H.264 may also carry patent licensing obligations.

## Deploy to Vercel

Import the repository (framework preset: Next.js, default build settings, Node 20.9+). `npm install` copies ffmpeg.wasm into `public/`. Optionally set `ANTHROPIC_API_KEY` in the project's environment variables. Or run `npx vercel --prod` from this folder.
