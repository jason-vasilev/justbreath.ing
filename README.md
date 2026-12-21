# justbreath.ing

Your guide into the world of breathwork.

A breathing-exercise app built with Preact, TypeScript and Vite. Pick a protocol
(Box Breathing, Relaxation (4-7-8), Coherent Breathing, Power Breathing) or set up
your own timings, then follow the animated circle through each phase.

Features:

- Preset and custom breathing protocols
- Looping sessions, a cycle counter and optional voice guidance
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
public/               Static files (favicon, sounds, logo options)
hooks/useBreathTimer  Breathing phase timer
constants.ts          Protocol presets and phase labels
types.ts              Shared types
```

## Deployment

Pushing to `main` builds the app and publishes `dist/` to GitHub Pages
(`.github/workflows/deploy.yml`). The repository's Pages source must be set to
"GitHub Actions".

## Sound credits

- Tick sounds from [Interface Sounds](https://kenney.nl/assets/interface-sounds) by Kenney, licensed CC0.

## License

See [LICENSE](LICENSE).
