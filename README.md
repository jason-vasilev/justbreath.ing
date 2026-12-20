# justbreath.ing

Your guide into the world of breathwork.

A breathing-exercise app built with React, TypeScript and Vite. Pick a protocol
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
index.css             Tailwind v4 entry, theme tokens and global styles
index.tsx             React entry point
App.tsx               App layout and state
components/           BreathCircle (animation) and Sidebar (controls)
public/               Static files (favicon, CNAME)
hooks/useBreathTimer  Breathing phase timer
constants.ts          Protocol presets and phase labels
types.ts              Shared types
```

## Deployment

Pushing to `main` builds the app and publishes `dist/` to GitHub Pages
(`.github/workflows/deploy.yml`). The repository's Pages source must be set to
"GitHub Actions".

## Sound credits

- Voice cues ("inhale", "exhale", "hold") are [inhale.wav](https://freesound.org/people/tim.kahn/sounds/106888/), [exhale.wav](https://freesound.org/people/tim.kahn/sounds/106887/) and [hold_me_down.wav](https://freesound.org/people/tim.kahn/sounds/80917/) by [tim.kahn](https://freesound.org/people/tim.kahn/), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They are trimmed and sped up for this app, and the settings panel shows the same credit.
- Tick sounds from [Interface Sounds](https://kenney.nl/assets/interface-sounds) by Kenney, licensed CC0.

## License

See [LICENSE](LICENSE).
