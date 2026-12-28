# Ashta Chamma — King Edition

A browser-based 5×5 Ashta Chamma board game with Parent & Child rules, animated black-and-white token throws, and a customizable festive lobby. Built with HTML, CSS, and vanilla JavaScript.

## Features

- Individual matches with 2–4 active players, local pass-and-play and AI opponents.
- Team Up (2 vs 2): Red + Green vs Blue + Yellow.
- Five two-sided tokens, special Chamma and Ashta rolls, bonus roll queues, captures and exact-roll finishing.
- Animated board pieces, token throws, optional path overlay, synthesized sound effects using Web Audio, and looping background music for the lobby, matches and each event.
- Player profiles, avatars, local stats, messages, friends UI, daily rewards, and a virtual currency skin store.
- Board, coin, token and drop cosmetics, including Christmas, Diwali, Halloween, Galaxy and Royal themes.
- Web app manifest for standalone display and a custom SVG icon.

## Run locally

No build step or package installation is required. From the project folder, start a local server:

```powershell
python -m http.server 8000
```

Open http://localhost:8000 in your browser. Sign in or play as a guest, then choose Offline and configure the seats. Sound may require a user interaction to start.

## Project structure

```text
.
├── index.html
├── style.css
├── game.js
├── audio.js
├── music/
├── manifest.json
├── icon.svg
└── README.md
```

- `index.html`: screens, lobby, board and dialogs.
- `style.css`: layout, themes and animations.
- `game.js`: game rules, turns, AI, lobby and local persistence.
- `audio.js`: synthesized sound effects and background music playback.
- `music/`: lobby, gameplay and event tracks (MP3).
- `manifest.json` and `icon.svg`: web app metadata and icon.

## How to play

Each player has three Child pieces and one Parent. Roll five tokens: 1, 2 or 3 white faces give that many moves; 4 white faces give Chamma (4); all white or all black gives Ashta (8). Chamma and Ashta grant another roll and unlock the starting position. Choose the order of collected rolls.

Children move the full value; Parents move half of even rolls only. A piece can capture an enemy of the same type outside safe X squares. Only one piece may occupy a non-safe square. Reach the center with an exact roll. In Individual mode, finish all four pieces to win. In Team Up, finish all eight team pieces; a finished player can move their teammate's pieces.

## Current scope

The game is a client-side prototype. Profiles, rewards and cosmetics are stored in browser local storage. The Online, room-code and friends interfaces are present, but the supplied project does not include a multiplayer server or real matchmaking. Room codes alone do not connect devices. Clearing browser storage may reset local progress.

## Deployment

Publish the files together on a static host such as GitHub Pages. Keep relative asset paths intact. The manifest provides app metadata; full offline installation behavior depends on browser support and any future service worker implementation.
