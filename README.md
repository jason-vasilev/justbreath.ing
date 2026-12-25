# justbreath.ing

Your guide into the world of breathwork.

A breathing-exercise app built with Preact, TypeScript and Vite. Pick a protocol
(Box Breathing, Relaxation (4-7-8), Coherent Breathing, Power Breathing) or set up
your own timings, then follow the animated lungs through each phase.

Features:

- Preset and custom breathing protocols
- Looping sessions and a cycle counter
- Optional voice cues, ticks each second and vibration, each set on its own
- Works offline once visited (service worker)
- Light and dark themes, sharing a design with wandomize.me
- Space starts and pauses; the screen stays awake during a session
- Curated breathwork resources

## Run locally

Prerequisite: Node.js 22.12 or later.

```sh
npm install
npm run dev       # dev server on http://localhost:3000
npm run build     # production build to dist/
npm run preview   # serve the production build
```

No API keys or environment variables are needed.

## Project structure

```text
index.html            HTML shell and pre-paint theme script
index.css             All styles: tokens, then BEM blocks with short names
index.tsx             Preact entry point
App.tsx               App layout and state
components/           BreathCircle (lungs), Sidebar (controls), Logo, Icons
assets/logo.svg       Header logo, made by scripts/build-logo.py
public/               Static files (favicon, sounds, share image, logo options)
public/sw.js          Service worker: the cache policy
hooks/useBreathTimer  Breathing phase timer
hooks/sounds.ts       Loads and plays the voice cues and ticks
scripts/              Make the logo, favicon and share image
vite.config.ts        Build, plus minifying SVG, HTML and the service worker
constants.ts          Protocol presets, phase labels and duration limits
settings.ts           Saved-settings parsing and panel width limits
types.ts              Shared types
```

## Tests

`npm test` runs the unit tests (Vitest), which sit next to the code they
test as `*.test.ts`. The deploy workflow runs them before each build.

## Dependency overrides

`overrides` in `package.json` moves `css-select`, `css-what` and
`node-html-parser` to versions without known vulnerabilities. `svgo` and
`vite-prerender-plugin` (part of the Preact preset) still ask for older ones.
Remove each override once those packages accept the fixed versions and
`npm audit` stays clean without it.

## Deployment

Pushing to `main` builds the app and publishes `dist/` to GitHub Pages
(`.github/workflows/deploy.yml`). The repository's Pages source must be set to
"GitHub Actions".

## Generated files

Do not edit these by hand; change the script and run it again.

- `assets/logo.svg`, `public/favicon.svg` and `public/logo-options/a-swell*`:
  `python scripts/build-logo.py`. Needs Python with `fonttools`; it downloads
  the Nunito font to `scripts/.cache/`.
- `public/og.png`, the share image: `node scripts/og.mjs`. Needs Google Chrome
  and `pngquant` (`brew install pngquant`). Its lung drawing is a copy of the
  one in `components/BreathCircle.tsx`.

## Sound files

The sounds in `public/sounds/` are mono AAC in `.m4a`, made on macOS from the
sources in `sound/`:

```sh
afconvert -f m4af -d aac@48000 -s 3 -u vbrq 45 in.wav out.m4a   # voice
afconvert -f m4af -d aac@48000 -s 3 -u vbrq 100 in.wav out.m4a  # ticks
```

Before encoding, pad each 48 kHz source with silence at the end until its
length in frames is 512 past a multiple of 1024. AAC adds 2112 silent frames
at the start; `dropPriming` in `hooks/sounds.ts` uses that length to tell
whether the browser removed them, and removes them if not. A file of any
other length may lose 44 ms of its start.

## Sound credits

- Tick sounds from [Interface Sounds](https://kenney.nl/assets/interface-sounds) by Kenney, licensed CC0.

## License

See [LICENSE](LICENSE).
