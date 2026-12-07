/**
 * Builds the curated puzzle subset from the Lichess puzzle database (CC0).
 *
 *   npm run puzzles            # uses .cache/lichess_db_puzzle.csv.zst, downloading it if missing
 *
 * Output (static files, never in the JS bundle):
 *   public/puzzles/index.json
 *   public/puzzles/core/<theme>/<band>.json    ~30k puzzles total, fetched lazily per theme/band
 *   public/puzzles/extra/<theme>/<band>.json   second tier, fetched only when a core pool runs out
 *
 * Each shard is an array of [id, fen, moves, rating, themes] rows.
 * Sampling is stratified (theme x rating band), seeded, so rebuilds are reproducible.
 */
import { closeSync, createWriteStream, existsSync, fstatSync, mkdirSync, openSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { zstdDecompressSync } from 'node:zlib';
import { themes } from '../src/content/chess/themes.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, '.cache', 'lichess_db_puzzle.csv.zst');
const OUT = join(ROOT, 'public', 'puzzles');
const URL_DB = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';

const BANDS = [
  { id: '0-800', min: 0, max: 800 },
  { id: '800-1200', min: 800, max: 1200 },
  { id: '1200-1600', min: 1200, max: 1600 },
  { id: '1600-2000', min: 1600, max: 2000 },
  { id: '2000+', min: 2000, max: Infinity },
];
const CORE_PER_SHARD = Number(process.env.CORE_PER_SHARD ?? 228);
const EXTRA_PER_SHARD = Number(process.env.EXTRA_PER_SHARD ?? 1000);
// Sample more than needed: puzzles carry several themes and are kept in only one shard.
const RESERVOIR = Math.ceil((CORE_PER_SHARD + EXTRA_PER_SHARD) * 2);
const MIN_POPULARITY = 80;
const MIN_PLAYS = 300;
const MAX_RD = 90;

const THEMES = themes.map((t) => t.id);
const THEME_SET = new Set(THEMES);

type Row = [id: string, fen: string, moves: string, rating: number, themes: string];

// Deterministic RNG (mulberry32).
let seed = 0x5eed;
function rand(): number {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

async function download() {
  mkdirSync(dirname(SRC), { recursive: true });
  console.log(`Downloading ${URL_DB} …`);
  const res = await fetch(URL_DB);
  if (!res.ok || !res.body) throw new Error(`Download failed: ${res.status}`);
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(SRC));
}

/**
 * Lichess ships a multi-frame zstd file where each frame is preceded by a
 * skippable frame holding its compressed size. Node's streaming decoder stops
 * at skippable frames, so decode frame by frame.
 */
function* csvLines(file: string): Generator<string> {
  const fd = openSync(file, 'r');
  const size = fstatSync(fd).size;
  const head = Buffer.alloc(12);
  let pos = 0;
  let nextFrameSize: number | null = null;
  let carry = '';
  try {
    while (pos < size) {
      readSync(fd, head, 0, 12, pos);
      const magic = head.readUInt32LE(0);
      if ((magic & 0xfffffff0) === 0x184d2a50) {
        const len = head.readUInt32LE(4);
        nextFrameSize = len === 4 ? head.readUInt32LE(8) : null;
        pos += 8 + len;
        continue;
      }
      if (magic !== 0xfd2fb528 || nextFrameSize === null) throw new Error(`Unexpected data at byte ${pos}`);
      const frame = Buffer.alloc(nextFrameSize);
      readSync(fd, frame, 0, nextFrameSize, pos);
      pos += nextFrameSize;
      nextFrameSize = null;
      const text = carry + zstdDecompressSync(frame).toString('utf8');
      const parts = text.split('\n');
      carry = parts.pop() ?? '';
      yield* parts;
    }
    if (carry) yield carry;
  } finally {
    closeSync(fd);
  }
}

function bandOf(rating: number) {
  return BANDS.find((b) => rating >= b.min && rating < b.max)!;
}

async function main() {
  if (!existsSync(SRC)) await download();

  // Reservoir per theme x band.
  const reservoirs = new Map<string, { seen: number; rows: Row[] }>();
  const key = (theme: string, band: string) => `${theme}|${band}`;
  for (const t of THEMES) for (const b of BANDS) reservoirs.set(key(t, b.id), { seen: 0, rows: [] });

  let total = 0;
  let kept = 0;
  let header = true;
  for (const line of csvLines(SRC)) {
    if (!line) continue;
    if (header) {
      header = false;
      continue;
    }
    total++;
    // PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags
    const f = line.split(',');
    const rating = Number(f[3]);
    if (Number(f[4]) > MAX_RD || Number(f[5]) < MIN_POPULARITY || Number(f[6]) < MIN_PLAYS) continue;
    const tags = f[7].split(' ').filter((t) => THEME_SET.has(t));
    if (tags.length === 0) continue;
    kept++;
    const row: Row = [f[0], f[1], f[2], rating, tags.join(' ')];
    const band = bandOf(rating).id;
    for (const t of tags) {
      const r = reservoirs.get(key(t, band))!;
      r.seen++;
      if (r.rows.length < RESERVOIR) r.rows.push(row);
      else {
        const j = Math.floor(rand() * r.seen);
        if (j < RESERVOIR) r.rows[j] = row;
      }
    }
    if (total % 500_000 === 0) console.log(`  read ${total.toLocaleString()} puzzles, ${kept.toLocaleString()} eligible`);
  }
  console.log(`Read ${total.toLocaleString()} puzzles, ${kept.toLocaleString()} eligible.`);

  // Assign each puzzle to one shard. Rarest themes pick first so they are not starved.
  const order = [...reservoirs.entries()].sort((a, b) => a[1].seen - b[1].seen);
  const used = new Set<string>();
  const core = new Map<string, Row[]>();
  const extra = new Map<string, Row[]>();
  for (const [k, r] of order) {
    const fresh = r.rows.filter((row) => !used.has(row[0]));
    const c = fresh.slice(0, CORE_PER_SHARD);
    const e = fresh.slice(CORE_PER_SHARD, CORE_PER_SHARD + EXTRA_PER_SHARD);
    for (const row of [...c, ...e]) used.add(row[0]);
    core.set(k, c);
    extra.set(k, e);
  }

  rmSync(OUT, { recursive: true, force: true });
  const index: {
    version: number;
    built: string;
    source: string;
    license: string;
    bands: typeof BANDS;
    tiers: Record<'core' | 'extra', Record<string, Record<string, number>>>;
  } = {
    version: 1,
    built: new Date().toISOString(),
    source: URL_DB,
    license: 'CC0 (Lichess puzzle database)',
    bands: BANDS.map((b) => ({ ...b, max: b.max === Infinity ? 99999 : b.max })),
    tiers: { core: {}, extra: {} },
  };
  const totals = { core: 0, extra: 0 };
  for (const [tier, map] of [['core', core], ['extra', extra]] as const) {
    for (const [k, rows] of map) {
      if (rows.length === 0) continue;
      const [theme, band] = k.split('|');
      const dir = join(OUT, tier, theme);
      mkdirSync(dir, { recursive: true });
      rows.sort((a, b) => a[3] - b[3]);
      writeFileSync(join(dir, `${band}.json`), JSON.stringify(rows));
      (index.tiers[tier][theme] ??= {})[band] = rows.length;
      totals[tier] += rows.length;
    }
  }
  writeFileSync(join(OUT, 'index.json'), JSON.stringify(index));
  console.log(`Wrote ${totals.core.toLocaleString()} core and ${totals.extra.toLocaleString()} extra puzzles to ${OUT}`);
  const thin = [...core.entries()].filter(([, r]) => r.length < CORE_PER_SHARD).map(([k, r]) => `${k}=${r.length}`);
  if (thin.length) console.log(`Shards below target: ${thin.join(', ')}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
