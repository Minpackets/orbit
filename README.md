# Orbit Snake

A 3D snake game for the browser, built with [three.js](https://threejs.org/) and [Vite](https://vite.dev/).

**▶ [Play it on GitHub Pages](https://dcbz.github.io/orbit/)**

Steer the snake, eat, grow, and thread the lanes. Every run regenerates the
arena layout: two rings of lane walls with open gaps, radial fins between them,
and a central plaza to maneuver out of.

Three rooms to play in: the **Neon Reef** with rising bubbles and a rippling
tide sheet, the **Crystal Cavern** — pitch dark, lit only by flickering torches
and your own glow — and the **Cloud Garden** with drifting pollen.

## Controls

| Key | Action |
| --- | --- |
| Arrow keys / WASD / mouse | Steer |
| Space / P | Pause · resume |
| R | Restart the run |
| F | Toggle fullscreen (locks the page against text selection) |

Note: browsers reserve `Esc` to leave fullscreen, so use `Space` or `P` to pause while fullscreened.

## Development

```sh
npm install
npm run dev        # Vite dev server (with LAN race rooms, see below)
npm run build      # static build in dist/
```

## Multiplayer race rooms (optional, needs a server)

The "Race" mode syncs players through a small WebSocket server (`server/`), which
is included for running the game on your own machine or LAN:

```sh
npm run build
npm start          # serves dist/ + race rooms on http://<host>:4173
```

GitHub Pages only hosts static files, so race rooms can't connect there — the
button will report "Could not reach the room server." Single-player works
everywhere.

## Deployment

Pushes to `main` build the site and publish it to GitHub Pages via
[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
