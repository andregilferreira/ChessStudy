import type { PuzzleRecord } from '../data/models';
import type { PuzzleRepo, SettingsRepo } from '../data/repositories/types';

type Row = [id: string, fen: string, moves: string, rating: number, themes: string];
type Tier = 'core' | 'extra';

export interface ShardIndex {
  bands: { id: string; min: number; max: number }[];
  tiers: Record<Tier, Record<string, Record<string, number>>>;
}

export interface PuzzleQuery {
  themes: string[];
  rating: number;
  /** Half-width of the rating window. */
  window?: number;
}

/**
 * Loads puzzle shards on demand (static JSON under /puzzles) into IndexedDB
 * and picks the next puzzle. Only the shards a query needs are fetched; the
 * "extra" tier is fetched only when the core pool for a theme/band runs out.
 */
export function createPuzzleSource(deps: {
  puzzles: PuzzleRepo;
  settings: SettingsRepo;
  fetchJson: <T>(path: string) => Promise<T>;
  random?: () => number;
}) {
  const { puzzles, settings, fetchJson } = deps;
  const random = deps.random ?? Math.random;
  let index: ShardIndex | null = null;
  let loaded: Set<string> | null = null;
  let attempted: Set<string> | null = null;
  const inflight = new Map<string, Promise<void>>();

  async function getIndex() {
    index ??= await fetchJson<ShardIndex>('puzzles/index.json');
    return index;
  }
  async function getLoaded() {
    loaded ??= new Set((await settings.get<string[]>('loadedShards')) ?? []);
    return loaded;
  }

  async function loadShard(tier: Tier, theme: string, band: string): Promise<void> {
    const key = `${tier}/${theme}/${band}`;
    const done = await getLoaded();
    if (done.has(key)) return;
    const existing = inflight.get(key);
    if (existing) return existing;
    const p = (async () => {
      const rows = await fetchJson<Row[]>(`puzzles/${key}.json`);
      const records: PuzzleRecord[] = rows.map(([id, fen, moves, rating, themes]) => ({
        id,
        fen,
        moves: moves.split(' '),
        rating,
        themes: themes.split(' '),
        source: 'lichess',
        shard: key,
      }));
      await puzzles.bulkPut(records);
      done.add(key);
      await settings.set('loadedShards', [...done]);
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  /** Bands overlapping [min, max]. */
  function bandsFor(idx: ShardIndex, min: number, max: number) {
    return idx.bands.filter((b) => b.max > min && b.min <= max).map((b) => b.id);
  }

  async function ensureShards(tier: Tier, theme: string, min: number, max: number): Promise<boolean> {
    const idx = await getIndex();
    const available = idx.tiers[tier][theme] ?? {};
    const bands = bandsFor(idx, min, max).filter((b) => available[b]);
    await Promise.all(bands.map((b) => loadShard(tier, theme, b)));
    return bands.length > 0;
  }

  return {
    /** Themes that have at least one shipped puzzle. */
    async availableThemes(): Promise<string[]> {
      const idx = await getIndex();
      return Object.keys(idx.tiers.core);
    },

    markAttempted(id: string) {
      attempted?.add(id);
    },

    /**
     * Next unseen puzzle for one of `themes` near `rating`. Widens the window,
     * then falls back to the extra tier, then to already-seen puzzles.
     */
    async next(q: PuzzleQuery): Promise<PuzzleRecord | null> {
      attempted ??= await puzzles.attemptedIds();
      const themes = q.themes.length ? q.themes : await this.availableThemes();
      const order = [...themes].sort(() => random() - 0.5);
      const base = q.window ?? 150;
      for (const tier of ['core', 'extra'] as Tier[]) {
        for (const w of [base, base * 2, base * 4]) {
          const min = q.rating - w;
          const max = q.rating + w;
          for (const theme of order) {
            await ensureShards(tier, theme, min, max);
            const found = await puzzles.find(theme, min, max, attempted, 20);
            if (found.length) return found[Math.floor(random() * found.length)];
          }
        }
      }
      // Everything nearby has been seen: allow repeats.
      for (const theme of order) {
        const found = await puzzles.find(theme, q.rating - 400, q.rating + 400, new Set(), 20);
        if (found.length) return found[Math.floor(random() * found.length)];
      }
      return null;
    },
  };
}

export type PuzzleSource = ReturnType<typeof createPuzzleSource>;
