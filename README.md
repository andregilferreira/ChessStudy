# ChessStudy

[![Tests](https://github.com/andregilferreira/ChessStudy/actions/workflows/tests.yml/badge.svg)](https://github.com/andregilferreira/ChessStudy/actions/workflows/tests.yml)

**A chess trainer that plans your study for you.** It builds a daily plan from tactics, openings and endgames, and uses spaced repetition so you review each position just before you'd forget it. Endgames are played out against Stockfish, running in the browser.

![Weekly study plan](docs/screenshots/plan.png)

**[Try it live →](https://andregilferreira.github.io/ChessStudy/)**

![Solving a tactics puzzle: a knight fork wins the queen](docs/screenshots/tactics.gif)
*A tactics puzzle from the Lichess database: a knight fork wins the queen, and the puzzle rating updates.*

## Features
- **Onboarding and daily plan** based on your level and the content types you choose.
- **Tactics** puzzles and **opening** repertoire training.
- **Endgames vs Stockfish:** 11 key endgames. A position counts as mastered after 3 wins in a row.

  <img src="docs/screenshots/endgame.png" alt="Lucena position drill against Stockfish" width="600">

- **Review your own games:** paste a PGN and Stockfish marks your inaccuracies, mistakes and blunders, with a winning-chances graph. Each mistake and blunder becomes a puzzle you review until you find the better move.
- **Engine strength setting:** trade analysis speed for depth.
- **Spaced repetition (FSRS)** for every puzzle, line, endgame and personal mistake.
- **Dashboard** with progress and what's due.
- **Works offline:** installable PWA, with all data stored locally in IndexedDB.

## Tech
TypeScript · React 18 · Vite · Zustand · Dexie (IndexedDB) · chess.js · chessground · Stockfish 19 (WebAssembly) · ts-fsrs · Vitest

## Run it

```bash
npm install
npm run engine:copy   # copies the Stockfish engine into public/
npm run dev
```

## Tests

```bash
npm test          # Vitest suite (100+ tests)
npm run typecheck
```

## Roadmap
- Import games straight from a Lichess / Chess.com account
- Guess-the-move, visualisation training, Puzzle Rush

## What I learned
- **Spaced repetition (FSRS):** reviewing a position just before you would forget it beats drilling the same thing every day, and it turned the app from a puzzle collection into a study plan.
- **Heavy work in the browser:** Stockfish runs as WebAssembly in a Web Worker, and all progress lives in IndexedDB, so the app works offline with no server.
- **Building in stages:** I agreed a plan first, then shipped one feature at a time with tests at every step (100+ tests), which kept a growing app from breaking.

## License
The app's code is MIT-licensed (see `LICENSE`). Stockfish, bundled in `public/engine/`, is GPLv3 (see `public/engine/COPYING.txt`). Puzzles come from the Lichess puzzle database (CC0).
