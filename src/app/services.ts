import { chessRules } from '../core/game/chessRules';
import { repos } from '../data';
import { createEngineClient, DEPTH_DEFAULT, type WorkerLike } from '../engine/engineClient';
import { createGameImport } from '../services/gameImport';
import { createRepertoireService } from '../services/repertoireService';
import { createPuzzleSource } from '../services/puzzleSource';
import { createTraining, scheduler } from '../services/training';

/** App-wide service singletons (imported by feature chunks, not by the shell). */
export const training = createTraining(repos);

export const puzzleSource = createPuzzleSource({
  puzzles: repos.puzzles,
  settings: repos.settings,
  async fetchJson<T>(path: string): Promise<T> {
    const res = await fetch(import.meta.env.BASE_URL + path);
    if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`);
    return (await res.json()) as T;
  },
});

export { repos };

export const repertoireService = createRepertoireService(repos, chessRules, scheduler);

/** Stockfish (lite, single-threaded WASM). The worker starts on the first request and stops when idle. */
export const ENGINE_DEPTH_KEY = 'engineDepth';
export const engine = createEngineClient({
  createWorker: () => new Worker(import.meta.env.BASE_URL + 'engine/stockfish-19-lite-single.js') as unknown as WorkerLike,
  maxDepth: async () => (await repos.settings.get<number>(ENGINE_DEPTH_KEY)) ?? DEPTH_DEFAULT,
});

/** Paste-a-game import: Stockfish reviews the user's moves and their mistakes become SRS puzzles. */
export const gameImport = createGameImport({
  repos,
  rules: chessRules,
  scheduler,
  analyse: (fen, o) => engine.analyse(fen, o),
});
