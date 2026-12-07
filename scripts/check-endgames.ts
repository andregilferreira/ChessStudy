/**
 * Checks every endgame start position with Stockfish (Node, single-threaded lite build):
 * win/promote/stopPawn/mate positions must be clearly winning for the side to move,
 * draw positions must be level. Run: node scripts/check-endgames.ts [depth] [extra FENs as id=fen...]
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { endgames } from '../src/content/chess/endgames.ts';

const require = createRequire(import.meta.url);
const enginePath = require.resolve('stockfish/bin/stockfish-19-lite-single.js');
const depth = Number(process.argv[2] ?? 20);
const WIN_MIN = 3; // pawns, side to move
const DRAW_MAX = 1;

function evaluate(fen: string): Promise<{ cp?: number; mate?: number; best?: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [enginePath]);
    let buf = '';
    let last: { cp?: number; mate?: number } = {};
    const timer = setTimeout(() => {
      p.kill();
      reject(new Error('timeout ' + fen));
    }, 120_000);
    p.on('exit', () => {
      clearTimeout(timer);
      reject(new Error('engine exited on ' + fen));
    });
    p.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        const m = /score (cp|mate) (-?\d+)(?! (lower|upper)bound)/.exec(line);
        if (line.startsWith('info') && m) last = m[1] === 'cp' ? { cp: Number(m[2]) } : { mate: Number(m[2]) };
        if (line.startsWith('bestmove')) {
          clearTimeout(timer);
          p.stdin.end('quit\n');
          resolve({ ...last, best: line.split(' ')[1] });
        }
      }
    });
    p.stdin.write(`uci\nsetoption name Hash value 32\nisready\nucinewgame\nposition fen ${fen}\ngo depth ${depth} movetime 8000\n`);
  });
}

const fmt = (e: { cp?: number; mate?: number }) => (e.mate !== undefined ? `#${e.mate}` : ((e.cp ?? 0) / 100).toFixed(2));

const extra = process.argv.slice(3).map((a) => {
  const [id, fen] = a.split('=');
  return { id, fen };
});
const jobs = extra.length ? extra.map((x) => ({ ...x, def: endgames.find((d) => d.id === x.id)! })) : endgames.flatMap((def) => def.fens.map((fen) => ({ id: def.id, fen, def })));

let bad = 0;
for (const { id, fen, def } of jobs) {
  let e: Awaited<ReturnType<typeof evaluate>>;
  try {
    e = await evaluate(fen);
  } catch (err) {
    bad++;
    console.log(`ERR  ${id.padEnd(20)} ${(err as Error).message}`);
    continue;
  }
  const pawns = e.mate !== undefined ? (e.mate > 0 ? 100 : -100) : (e.cp ?? 0) / 100;
  // A bare king stopping a pawn is a draw at best; with pieces the stopper should be winning.
  const stm = fen.split(' ')[1];
  const board = fen.split(' ')[0];
  const hasPieces = /[QRBN]/.test(stm === 'w' ? board.replace(/[a-z]/g, '') : board.replace(/[A-Z]/g, '').toUpperCase());
  const ok =
    def.goal.kind === 'draw' || (def.goal.kind === 'stopPawn' && !hasPieces)
      ? Math.abs(pawns) < DRAW_MAX
      : def.evalCheck === false
        ? pawns >= 1 // known theoretical win the lite engine underrates
        : pawns >= WIN_MIN;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${id.padEnd(20)} ${fmt(e).padStart(7)}  best ${e.best}  ${fen}`);
}
process.exit(bad ? 1 : 0);
