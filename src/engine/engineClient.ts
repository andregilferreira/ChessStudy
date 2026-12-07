import { parseBestMove, parseInfo, type InfoLine, type Score } from './uci';

/** The bits of a Web Worker the client uses, so tests can pass a fake. */
export interface WorkerLike {
  postMessage(msg: string): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  terminate(): void;
}

export interface AnalyseOptions {
  /** Requested depth; capped by the user's depth setting. */
  depth?: number;
  /** Time limit in ms (the search stops at whichever limit comes first). */
  movetimeMs?: number;
  multipv?: number;
  onInfo?: (info: InfoLine) => void;
}

export interface Analysis {
  bestMove: string | null;
  /** Score of the best line, from the side to move's point of view. */
  score: Score | null;
  pv: string[];
  depth: number;
  /** Best line per multipv index (1-based → index 0). */
  lines: InfoLine[];
}

export class EngineCancelled extends Error {
  constructor() {
    super('Engine request cancelled');
    this.name = 'EngineCancelled';
  }
}

export interface EngineClientOptions {
  createWorker: () => WorkerLike;
  /** Depth cap from settings (default 18). */
  maxDepth?: () => number | Promise<number>;
  hashMb?: number;
  /** Terminate the worker after this long without requests. */
  idleMs?: number;
}

export const DEPTH_MIN = 10;
export const DEPTH_MAX = 22;
export const DEPTH_DEFAULT = 18;

export const clampDepth = (d: number) => Math.min(DEPTH_MAX, Math.max(DEPTH_MIN, Math.round(d)));

/**
 * Time budget for a search at a given depth setting: `baseMs` at the default
 * depth, doubling every 4 plies above it and halving every 4 below, so a
 * higher setting actually gets the time to reach its depth.
 */
export const timeForDepth = (depth: number, baseMs: number) => Math.round(baseMs * 2 ** ((clampDepth(depth) - DEPTH_DEFAULT) / 4));

/**
 * Promise API over a UCI engine in a worker. The worker starts on the first
 * request. One search runs at a time: a new request stops the running one,
 * which then rejects with EngineCancelled.
 */
export function createEngineClient(opts: EngineClientOptions) {
  const hashMb = opts.hashMb ?? 32;
  const idleMs = opts.idleMs ?? 60_000;
  let worker: WorkerLike | null = null;
  let ready: Promise<void> | null = null;
  let listener: ((line: string) => void) | null = null;
  let chain: Promise<unknown> = Promise.resolve();
  let active: { cancelled: boolean; searching: boolean } | null = null;
  let multipv = 1;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  const send = (cmd: string) => worker?.postMessage(cmd);

  function boot(): Promise<void> {
    if (ready) return ready;
    ready = new Promise<void>((resolve, reject) => {
      worker = opts.createWorker();
      worker.onmessage = (e) => {
        for (const line of String(e.data).split('\n')) {
          const l = line.trim();
          if (l) listener?.(l);
        }
      };
      worker.onerror = (e) => {
        dispose();
        reject(e instanceof Error ? e : new Error('Engine failed to load'));
      };
      listener = (line) => {
        if (line === 'uciok') {
          send(`setoption name Hash value ${hashMb}`);
          send('setoption name Threads value 1');
          send('isready');
        } else if (line === 'readyok') {
          listener = null;
          resolve();
        }
      };
      multipv = 1;
      send('uci');
    });
    return ready;
  }

  function dispose() {
    clearTimeout(idleTimer);
    worker?.terminate();
    worker = null;
    ready = null;
    listener = null;
  }

  async function search(fen: string, o: AnalyseOptions, token: { cancelled: boolean; searching: boolean }): Promise<Analysis> {
    clearTimeout(idleTimer);
    if (token.cancelled) throw new EngineCancelled();
    await boot();
    if (token.cancelled) throw new EngineCancelled();
    const cap = clampDepth((await opts.maxDepth?.()) ?? DEPTH_DEFAULT);
    const depth = Math.min(o.depth ?? cap, cap);
    const want = o.multipv ?? 1;
    if (want !== multipv) {
      send(`setoption name MultiPV value ${want}`);
      multipv = want;
    }
    const lines: InfoLine[] = [];
    const result = await new Promise<Analysis>((resolve) => {
      listener = (line) => {
        const info = parseInfo(line);
        if (info) {
          // Bound scores come from unfinished iterations; keep the previous exact line.
          if (!info.bound || !lines[info.multipv - 1]) lines[info.multipv - 1] = info;
          if (info.multipv === 1) o.onInfo?.(info);
          return;
        }
        const best = parseBestMove(line);
        if (best !== undefined) {
          listener = null;
          resolve({ bestMove: best, score: lines[0]?.score ?? null, pv: lines[0]?.pv ?? [], depth: lines[0]?.depth ?? 0, lines: lines.filter(Boolean) });
        }
      };
      token.searching = true;
      send(`position fen ${fen}`);
      send(`go depth ${depth}${o.movetimeMs ? ` movetime ${Math.round(o.movetimeMs)}` : ''}`);
    });
    token.searching = false;
    if (token.cancelled) throw new EngineCancelled();
    return result;
  }

  function scheduleIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!active) dispose();
    }, idleMs);
  }

  return {
    /** Analyse `fen`. Cancels any search still running. */
    analyse(fen: string, o: AnalyseOptions = {}): Promise<Analysis> {
      this.stop();
      const token = { cancelled: false, searching: false };
      active = token;
      const run = chain.then(() => search(fen, o, token));
      chain = run.then(
        () => undefined,
        () => undefined,
      );
      run.then(
        () => {
          if (active === token) active = null;
          scheduleIdle();
        },
        () => {
          if (active === token) active = null;
          scheduleIdle();
        },
      );
      return run;
    },

    /** Stop the running search; its promise rejects with EngineCancelled. */
    stop() {
      if (!active) return;
      active.cancelled = true;
      if (active.searching) send('stop');
      active = null;
    },

    /** Start a new game (clears the engine's hash between unrelated positions). */
    newGame() {
      if (worker) send('ucinewgame');
    },

    dispose() {
      this.stop();
      dispose();
    },

    get running() {
      return worker !== null;
    },
  };
}

export type EngineClient = ReturnType<typeof createEngineClient>;
