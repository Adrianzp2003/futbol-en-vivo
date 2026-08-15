# Fútbol en Vivo — Resultados y Penales

A dependency-free static website for Spanish-speaking football fans. It shows
live football results and today's scheduled/finished matches, plus an
interactive penalty shootout mini-game. Vanilla HTML/CSS/JS only — no build
tools, no frameworks, no external libraries.

Designed to work on GitHub Pages or any static host, with no server-side code.

## Features

- **Live scores** — fetched every 60 seconds (plus a manual "Actualizar" button)
  from TheSportsDB's free, key-less JSON API:
  - Live matches (score, minute, league, team badges).
  - Today's matches with status badges: "En vivo", kickoff time, or
    "Finalizado".
  - League filter dropdown populated dynamically from the fetched data.
  - Team badge images with a graceful fallback: if an image fails to load, it is
    replaced by a colored circle with the team's initial.
  - Empty state and fetch-failure warning bar that keeps the previous content.
- **Penalty shootout mini-game** (canvas, ~900x520, responsive):
  - Click to aim and shoot; the keeper dives to a random zone.
  - Outcome logic: goal / save / miss based on the aim zone vs. the dive zone.
  - Best-of-5 shootout: the player shoots, then the rival AI shoots (~70% goal
    probability) each round.
  - Scoreboard ("Tú X - Y Rival", "Ronda N de 5"), early end when a side cannot
    catch up, final result message, and a "Reiniciar" button.
  - Optional WebAudio beeps on goal/save (no audio files needed).

## Live data attribution

Match data is provided by **TheSportsDB** — a free sports API that needs no API
key for its basic tier and supports CORS. See:

- https://www.thesportsdb.com
- Live scores endpoint: `https://www.thesportsdb.com/api/v1/json/3/livescore.php?s=Soccer`
- Today's events endpoint: `https://www.thesportsdb.com/api/v1/json/3/eventsday.php?d=YYYY-MM-DD&s=Soccer`

## Run locally

Because the app uses `fetch()` to call a remote API, you must serve it over HTTP:

```bash
python3 -m http.server 8000
```

then open http://localhost:8000 in your browser.

> **Important:** do not open `index.html` directly via `file://`. Browsers block
> `fetch()` requests on `file://` origins, so the live scores would not load
> (the penalty mini-game would still work).

## File overview

| File       | Purpose                                                                 |
| ---------- | ----------------------------------------------------------------------- |
| `index.html` | Page structure: header, results section, penalty section, footer.     |
| `styles.css` | Dark modern theme, responsive layout, match cards, and UI styling.     |
| `app.js`    | Live-scores logic (fetch, filter, render) and the canvas penalty game. |
| `README.md` | This file.                                                             |