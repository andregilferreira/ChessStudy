import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Eval } from './gameReview';

/**
 * Plain-language reasons for a reviewed move: why the move played was bad and
 * why the engine's move is better. Rule-based on chess.js, backed by the
 * engine's lines (principal variations), so every claim comes from a real line.
 */

export interface Explanation {
  /** Why the move played was bad (at most 3 sentences). */
  whyBad: string[];
  /** Why the best move is better (at most 3 sentences). */
  whyBest: string[];
  /** The opponent's best line after the move played, with move numbers. */
  refutationLine: string;
  /** The engine's line starting with the best move, with move numbers. */
  bestLine: string;
  /** The opponent's best reply to the move played (UCI), for an arrow. */
  refutationUci?: string;
}

export interface ExplainInput {
  fenBefore: string;
  /** The move played (UCI). */
  played: string;
  /** Engine line starting with the best move (UCI). */
  bestPv: string[];
  /** Opponent's best line after the move played (UCI). */
  refutationPv: string[];
  /** The user's winning chances (0–100) before and after the move. */
  before: number;
  after: number;
  /** Engine score before the move, user's view (for "mates in N"). */
  bestEval?: Eval;
  /** Engine score after the move played, opponent's view (for "allows mate in N"). */
  afterEval?: Eval;
}

type Side = 'w' | 'b';
type Ch = Chess;

const VAL: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const PLURAL: Record<PieceSymbol, string> = { p: 'pawns', n: 'knights', b: 'bishops', r: 'rooks', q: 'queens', k: 'kings' };
const NUM = ['', 'a', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const LINE_PLIES = 8;
const SHOW_PLIES = 6;

const SQUARES: Square[] = [];
for (const f of 'abcdefgh') for (const r of '12345678') SQUARES.push((f + r) as Square);

const other = (c: Side): Side => (c === 'w' ? 'b' : 'w');
const sqOf = (uci: string) => uci.slice(0, 2) as Square;
const toOf = (uci: string) => uci.slice(2, 4) as Square;

function tryMove(ch: Ch, uci: string): Move | null {
  try {
    return ch.move({ from: sqOf(uci), to: toOf(uci), promotion: uci[4] as PieceSymbol | undefined });
  } catch {
    return null;
  }
}

function piecesOf(ch: Ch, color: Side) {
  const out: { sq: Square; type: PieceSymbol }[] = [];
  for (const sq of SQUARES) {
    const p = ch.get(sq);
    if (p && p.color === color) out.push({ sq, type: p.type });
  }
  return out;
}

function counts(ch: Ch): Record<Side, Record<PieceSymbol, number>> {
  const z = () => ({ p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 });
  const out = { w: z(), b: z() };
  for (const sq of SQUARES) {
    const p = ch.get(sq);
    if (p) out[p.color][p.type]++;
  }
  return out;
}

/** Attacked by something cheaper, or attacked and not defended. Kings are never "hanging". */
export function isHanging(ch: Ch, sq: Square): boolean {
  const p = ch.get(sq);
  if (!p || p.type === 'k') return false;
  const att = ch.attackers(sq, other(p.color));
  if (!att.length) return false;
  const cheapest = Math.min(...att.map((s) => VAL[ch.get(s)!.type]));
  if (cheapest < VAL[p.type]) return true;
  // The king can only take an undefended piece.
  return ch.attackers(sq, p.color).length === 0;
}

/** Pieces of `target` colour attacked by the piece on `from`. */
function attackedBy(ch: Ch, from: Square, target: Side) {
  const by = other(target);
  return piecesOf(ch, target).filter((p) => ch.attackers(p.sq, by).includes(from));
}

// ---------- wording ----------

function listPieces(types: PieceSymbol[]): string {
  const by = new Map<PieceSymbol, number>();
  for (const t of types) by.set(t, (by.get(t) ?? 0) + 1);
  const parts = [...by.entries()]
    .sort((a, b) => VAL[b[0]] - VAL[a[0]])
    .map(([t, n]) => (n === 1 ? `a ${NAME[t]}` : `${NUM[n] ?? n} ${PLURAL[t]}`));
  return parts.length <= 1 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** "a knight", "a knight for a pawn", "the exchange". `lost` are the side's losses, `won` what it took back. */
function tradeText(lost: PieceSymbol[], won: PieceSymbol[]): string {
  const l = [...lost];
  const w = [...won];
  for (let i = l.length - 1; i >= 0; i--) {
    const j = w.indexOf(l[i]);
    if (j >= 0) {
      l.splice(i, 1);
      w.splice(j, 1);
    }
  }
  if (l.length === 1 && l[0] === 'r' && w.length === 1 && (w[0] === 'n' || w[0] === 'b')) return 'the exchange';
  if (!l.length) return '';
  return w.length ? `${listPieces(l)} for ${listPieces(w)}` : listPieces(l);
}

export function positionWords(win: number): string {
  if (win >= 85) return 'winning';
  if (win >= 70) return 'clearly better';
  if (win >= 55) return 'slightly better';
  if (win > 45) return 'about equal';
  if (win > 30) return 'slightly worse';
  if (win > 15) return 'clearly worse';
  return 'losing';
}

function joinPhrases(ps: string[]): string {
  if (ps.length <= 1) return ps[0] ?? '';
  return `${ps.slice(0, -1).join(', ')} and ${ps[ps.length - 1]}`;
}

const pieceOn = (t: PieceSymbol, sq: Square) => (t === 'p' ? `the ${sq} pawn` : `the ${NAME[t]} on ${sq}`);
const yourPiece = (t: PieceSymbol, sq: Square) => (t === 'p' ? `your ${sq} pawn` : `your ${NAME[t]} on ${sq}`);

/** SAN line with move numbers: "15… Qe5 16. Kh1 Qxb2". */
export function formatLine(fen: string, sans: string[]): string {
  const ch = new Chess(fen);
  let n = ch.moveNumber();
  let white = ch.turn() === 'w';
  const out: string[] = [];
  sans.forEach((s, i) => {
    if (white) out.push(`${n}. ${s}`);
    else out.push(i === 0 ? `${n}… ${s}` : s);
    if (!white) n++;
    white = !white;
  });
  return out.join(' ');
}

// ---------- lines ----------

interface LineResult {
  moves: Move[];
  sans: string[];
  /** Pieces each side lost along the line (with a pending recapture of a hanging last capturer). */
  lost: Record<Side, PieceSymbol[]>;
  /** Plies of the line until the material stops changing: the part worth quoting. */
  settled: number;
  mate: boolean;
}

function playLine(fen: string, pv: string[], max = LINE_PLIES): LineResult {
  const ch = new Chess(fen);
  const start = counts(ch);
  const moves: Move[] = [];
  const balance = (c: ReturnType<typeof counts>) =>
    `${(['q', 'r', 'b', 'n', 'p'] as PieceSymbol[]).map((t) => `${c.w[t]},${c.b[t]}`).join(';')}`;
  const seen: string[] = [balance(start)];
  for (const u of pv.slice(0, max)) {
    const m = tryMove(ch, u);
    if (!m) break;
    moves.push(m);
    seen.push(balance(counts(ch)));
  }
  let settled = moves.length;
  while (settled > 1 && seen[settled - 1] === seen[moves.length]) settled--;
  const end = counts(ch);
  const lost: Record<Side, PieceSymbol[]> = { w: [], b: [] };
  for (const c of ['w', 'b'] as Side[])
    for (const t of ['q', 'r', 'b', 'n', 'p'] as PieceSymbol[]) for (let i = end[c][t]; i < start[c][t]; i++) lost[c].push(t);
  // A line cut off mid-exchange: if the last capturer is hanging, count it as lost.
  const last = moves[moves.length - 1];
  if (last?.captured && !ch.isGameOver() && isHanging(ch, last.to)) {
    lost[last.color].push(last.piece);
    settled = moves.length;
  }
  return { moves, sans: moves.map((m) => m.san), lost, settled, mate: ch.isCheckmate() };
}

const value = (ts: PieceSymbol[]) => ts.reduce((s, t) => s + VAL[t], 0);

/** Material won (+) or lost (−) by `side` along a line, plus what changed hands. */
function swing(line: LineResult, side: Side, extra?: { lost: PieceSymbol[]; won: PieceSymbol[] }) {
  const lost = [...line.lost[side], ...(extra?.lost ?? [])];
  const won = [...line.lost[other(side)], ...(extra?.won ?? [])];
  return { net: value(won) - value(lost), lost, won };
}

function mateIn(e: Eval | undefined): number | null {
  return e && 'mate' in e && e.mate > 0 ? e.mate : null;
}

// ---------- motifs of one move ----------

/** Tactical or positional ideas of move `m` (already played on `after`; `before` is the position before it). Verb phrases. */
function motifs(before: Ch, after: Ch, m: Move, theirs: (t: PieceSymbol, sq: Square) => string): string[] {
  const out: string[] = [];
  const me = m.color;
  const them = other(me);

  // Fork: two or more worthwhile targets for the moved piece.
  const targets = attackedBy(after, m.to, them).filter((p) => p.type === 'k' || VAL[p.type] > VAL[m.piece] || isHanging(after, p.sq));
  if (targets.length >= 2) {
    const names = targets
      .sort((a, b) => VAL[b.type] - VAL[a.type])
      .slice(0, 2)
      .map((p) => NAME[p.type]);
    out.push(`forks the ${names[0]} and the ${names[1]}`);
  }

  // Pin or skewer along the moved piece's lines.
  const ray = pinOrSkewer(after, m.to, them);
  if (ray) out.push(ray);

  // Discovered attack: another piece of ours now hits something big (castling moves the rook, so it doesn't count).
  const castled = m.san.startsWith('O-O');
  for (const p of castled ? [] : piecesOf(after, me)) {
    if (p.sq === m.to) continue;
    const now = attackedBy(after, p.sq, them).filter((t) => t.type === 'k' || t.type === 'q' || (t.type === 'r' && VAL[p.type] < 5));
    const was = new Set(before.get(p.sq)?.color === me ? attackedBy(before, p.sq, them).map((t) => t.sq) : []);
    const fresh = now.filter((t) => !was.has(t.sq));
    if (fresh.length) {
      out.push(fresh[0].type === 'k' ? 'gives a discovered check' : `uncovers an attack on ${theirs(fresh[0].type, fresh[0].sq)}`);
      break;
    }
  }

  if (m.captured && !out.length) {
    const wasLoose = isHanging(before, m.to);
    out.push(wasLoose ? `takes ${theirs(m.captured, m.to).replace(/^(the|your) /, '$1 undefended ')}` : `takes ${theirs(m.captured, m.to)}`);
  }

  // A single big target: attacking with tempo.
  if (!out.length && !m.san.includes('+')) {
    const big = attackedBy(after, m.to, them).filter((p) => p.type !== 'k' && (VAL[p.type] > VAL[m.piece] || isHanging(after, p.sq)));
    const was = new Set(attackedBy(before, m.from, them).map((t) => t.sq));
    const fresh = big.filter((p) => !was.has(p.sq)).sort((a, b) => VAL[b.type] - VAL[a.type]);
    if (fresh.length) {
      const t = fresh[0];
      const loose = after.attackers(t.sq, them).length === 0;
      out.push(`attacks ${theirs(t.type, t.sq).replace(/^(the|your) /, loose ? '$1 undefended ' : '$1 ')}`);
    }
  }
  return out;
}

const DIRS: Record<'b' | 'r', [number, number][]> = {
  b: [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ],
  r: [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ],
};

function pinOrSkewer(ch: Ch, from: Square, them: Side): string | null {
  const p = ch.get(from);
  if (!p || (p.type !== 'b' && p.type !== 'r' && p.type !== 'q')) return null;
  const dirs = p.type === 'q' ? [...DIRS.b, ...DIRS.r] : DIRS[p.type];
  for (const [df, dr] of dirs) {
    const hit: { sq: Square; type: PieceSymbol; color: Side }[] = [];
    let f = from.charCodeAt(0) - 97 + df;
    let r = Number(from[1]) - 1 + dr;
    while (f >= 0 && f < 8 && r >= 0 && r < 8 && hit.length < 2) {
      const sq = (String.fromCharCode(97 + f) + (r + 1)) as Square;
      const q = ch.get(sq);
      if (q) hit.push({ sq, type: q.type, color: q.color });
      f += df;
      r += dr;
    }
    if (hit.length < 2 || hit[0].color !== them || hit[1].color !== them) continue;
    const [x, y] = hit;
    if (x.type === 'k' || (VAL[x.type] > VAL[y.type] && VAL[x.type] > VAL[p.type])) {
      if (x.type === 'k' || x.type === 'q') return `skewers the ${NAME[x.type]} and the ${NAME[y.type]} behind it`;
    } else if (y.type === 'k' || (VAL[y.type] > VAL[x.type] && VAL[y.type] > VAL[p.type])) {
      if (x.type !== 'p' || y.type === 'k') return `pins the ${NAME[x.type]} to the ${NAME[y.type]}`;
    }
  }
  return null;
}

/** Quiet ideas of a move: development, castling, open files, pressure, centre, passed pawns. */
function quietIdeas(before: Ch, after: Ch, m: Move): string[] {
  const out: string[] = [];
  const me = m.color;
  const them = other(me);
  const home = me === 'w' ? '1' : '8';

  if (m.san.startsWith('O-O')) out.push('castles, tucking the king away and bringing the rook into play');
  else if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === home) out.push(`develops the ${NAME[m.piece]}`);
  else if (m.piece === 'r') {
    const file = m.to[0];
    const pawns = SQUARES.filter((s) => s[0] === file).map((s) => after.get(s)).filter((q) => q?.type === 'p');
    const own = pawns.some((q) => q!.color === me);
    const theirs = pawns.some((q) => q!.color === them);
    if (file !== m.from[0] && !own) out.push(`puts the rook on the ${theirs ? 'half-open' : 'open'} ${file}-file`);
    else if (m.from[1] === home && m.to[1] !== home) out.push('activates the rook');
    else if (m.from[1] === home) out.push('develops the rook');
  }
  if (m.promotion) out.push(`promotes to a ${NAME[m.promotion]}`);
  else if (m.piece === 'p' && isPassed(after, m.to, me)) out.push('pushes the passed pawn');
  else if (m.piece === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(m.to)) out.push('takes the centre');
  else if ((m.piece === 'n' || m.piece === 'b') && ['d4', 'e4', 'd5', 'e5', 'c4', 'f4', 'c5', 'f5'].includes(m.to) && !isHanging(after, m.to))
    out.push(`centralises the ${NAME[m.piece]}`);

  if (!rooksConnected(before, me) && rooksConnected(after, me)) out.push('connects the rooks');

  // Pressure on a target: the moved piece adds an attacker to a piece or pawn that is now attacked at least as often as it is defended.
  const was = new Set(attackedBy(before, m.from, them).map((t) => t.sq));
  const press = attackedBy(after, m.to, them)
    .filter((t) => t.type !== 'k' && !was.has(t.sq))
    .filter((t) => after.attackers(t.sq, me).length >= after.attackers(t.sq, them).length)
    .sort((a, b) => VAL[b.type] - VAL[a.type]);
  if (press.length) {
    const t = press[0];
    const undefended = after.attackers(t.sq, them).length === 0;
    out.push(undefended ? `attacks the undefended ${t.type === 'p' ? `${t.sq} pawn` : `${NAME[t.type]} on ${t.sq}`}` : `adds pressure on ${pieceOn(t.type, t.sq)}`);
  }
  return out;
}

function isPassed(ch: Ch, sq: Square, me: Side): boolean {
  const f = sq.charCodeAt(0) - 97;
  const r = Number(sq[1]);
  for (const s of SQUARES) {
    const q = ch.get(s);
    if (!q || q.type !== 'p' || q.color === me) continue;
    const df = Math.abs(s.charCodeAt(0) - 97 - f);
    const rs = Number(s[1]);
    if (df <= 1 && (me === 'w' ? rs > r : rs < r)) return false;
  }
  return true;
}

function rooksConnected(ch: Ch, me: Side): boolean {
  const home = me === 'w' ? '1' : '8';
  const rooks = piecesOf(ch, me).filter((p) => p.type === 'r' && p.sq[1] === home).map((p) => p.sq.charCodeAt(0));
  if (rooks.length !== 2) return false;
  const [a, b] = rooks.sort((x, y) => x - y);
  for (let f = a + 1; f < b; f++) if (ch.get((String.fromCharCode(f) + home) as Square)) return false;
  return true;
}

/** What the opponent threatens if it were their move: mate in one, or a capture that wins material. */
function threatOf(fen: string, me: Side): { move: Move; mate: boolean } | null {
  const ch = new Chess(fen);
  if (ch.inCheck()) return null;
  try {
    if (!ch.setTurn(other(me))) return null;
  } catch {
    return null;
  }
  let best: { move: Move; gain: number; mate: boolean } | null = null;
  for (const m of ch.moves({ verbose: true })) {
    if (!m.captured && !m.san.includes('#')) continue;
    if (m.san.includes('#')) return { move: m, mate: true };
    const gain = isHanging(ch, m.to) ? VAL[m.captured!] : VAL[m.captured!] - VAL[m.piece];
    if (gain > 0 && (!best || gain > best.gain)) best = { move: m, gain, mate: false };
  }
  return best && { move: best.move, mate: false };
}

/** Does `threat` (found in the position before) still work after the user's move `uci`? */
function threatStands(fenBefore: string, uci: string, threat: { move: Move; mate: boolean }): boolean {
  const ch = new Chess(fenBefore);
  if (!tryMove(ch, uci)) return false;
  const t = threat.move;
  const victim = ch.get(t.to);
  const m = tryMove(ch, t.from + t.to + (t.promotion ?? ''));
  if (!m) return false;
  if (threat.mate) return ch.isCheckmate();
  if (!victim || victim.color === m.color) return false;
  ch.undo();
  return isHanging(ch, t.to) || VAL[victim.type] > VAL[m.piece];
}

// ---------- the explainer ----------

export function explainMove(input: ExplainInput): Explanation {
  const { fenBefore, played, bestPv, refutationPv, before, after } = input;
  const start = new Chess(fenBefore);
  const me = start.turn() as Side;

  const afterPlayed = new Chess(fenBefore);
  const pm = tryMove(afterPlayed, played);
  if (!pm) return { whyBad: [], whyBest: [], refutationLine: '', bestLine: '' };
  const fenAfterPlayed = afterPlayed.fen();
  const playedTook = pm.captured ? [pm.captured] : [];

  const refute = playLine(fenAfterPlayed, refutationPv);
  const best = playLine(fenBefore, bestPv);
  const bestMove = best.moves[0];
  const bestSan = bestMove?.san ?? '';
  const replySan = refute.sans[0];

  const lossPlayed = swing(refute, me, { lost: [], won: playedTook });
  const gainBest = swing(best, me);
  const threat = threatOf(fenBefore, me);

  // ----- why the move played was bad -----
  const whyBad: string[] = [];
  const oppMate = mateIn(input.afterEval) ?? (refute.mate ? Math.ceil(refute.moves.length / 2) : null);
  if (oppMate) {
    const backRank = refute.mate && isBackRankMate(refute, me);
    whyBad.push(`It allows ${backRank ? 'a back-rank mate' : 'mate'}${oppMate <= 5 ? ` in ${oppMate}` : ''}: ${refute.sans.slice(0, oppMate * 2 - 1).join(' ')}.`);
  } else if (threat && !threat.mate && threatStands(fenBefore, played, threat) && refutationPv[0] === uciOf(threat.move)) {
    const t = threat.move;
    whyBad.push(`It ignores the threat: ${t.san} wins ${yourPiece(t.captured!, t.to)}.`);
  }
  if (!oppMate && lossPlayed.net <= -1) {
    const what = tradeText(lossPlayed.lost, lossPlayed.won);
    if (what) whyBad.push(`After ${replySan}${refute.settled > 1 ? ` ${refute.sans.slice(1, refute.settled).join(' ')}` : ''} you lose ${what}.`);
  }
  // The opponent's reply as a tactic.
  if (refute.moves[0] && whyBad.length < 2) {
    const b = new Chess(fenAfterPlayed);
    const a = new Chess(fenAfterPlayed);
    a.move(refute.moves[0].san);
    const ideas = motifs(b, a, refute.moves[0], yourPiece).filter((s) => !s.startsWith('takes') || lossPlayed.net <= -1);
    const ideaTxt = ideas.filter((s) => !/^takes/.test(s) || !whyBad.length);
    if (ideaTxt.length) whyBad.push(`${replySan} ${joinPhrases(ideaTxt.slice(0, 2)).replace(/\bthe (king|queen|rook|bishop|knight|pawn)\b/g, 'your $1')}.`);
  }
  // A piece left hanging by the move.
  if (whyBad.length < 2 && lossPlayed.net <= -1) {
    const fresh = piecesOf(afterPlayed, me).find((p) => isHanging(afterPlayed, p.sq) && (p.sq === pm.to || !isHanging(start, p.sq)));
    if (fresh) whyBad.push(fresh.sq === pm.to ? `On ${pm.to} your ${NAME[fresh.type]} can be taken.` : `It leaves ${yourPiece(fresh.type, fresh.sq)} undefended.`);
  }
  // Missed a win.
  if (gainBest.net >= 1 && gainBest.net > lossPlayed.net + 1 && whyBad.length < 3) {
    const what = tradeText(gainBest.won, gainBest.lost);
    if (what) whyBad.push(`You missed ${bestSan}, which wins ${what}.`);
  }
  // Positional slips.
  if (!whyBad.length) {
    const slips = positionalSlips(start, afterPlayed, pm);
    for (const s of slips) whyBad.push(s);
  }
  // Fallback: what the engine thinks in words.
  const from = positionWords(before);
  const to = positionWords(after);
  if (!whyBad.length || from !== to) {
    const shift = from === to ? `your position stays ${to}, but with fewer chances` : `your position goes from ${from} to ${to}`;
    whyBad.push(`${replySan ? `After ${replySan}, ` : ''}${shift}.`.replace(/^./, (c) => c.toUpperCase()));
  }

  // ----- why the best move is better -----
  const whyBest: string[] = [];
  if (bestMove) {
    const b = new Chess(fenBefore);
    const a = new Chess(fenBefore);
    a.move(bestMove.san);
    const myMate = mateIn(input.bestEval) ?? (best.mate ? Math.ceil(best.moves.length / 2) : null);
    const phrases: string[] = [];
    if (myMate) phrases.push(myMate === 1 ? 'is checkmate' : `forces mate in ${myMate}`);
    else if (gainBest.net >= 1) {
      const what = tradeText(gainBest.won, gainBest.lost);
      if (what) phrases.push(`wins ${what}`);
    }
    const tactic = motifs(b, a, bestMove, pieceOn).filter((s) => !phrases.length || !s.startsWith('takes'));
    phrases.push(...tactic.slice(0, 2));
    if (threat && threatStands(fenBefore, played, threat) && !threatStands(fenBefore, uciOf(bestMove), threat)) {
      const t = threat.move;
      if (bestMove.from === t.to) phrases.push(`moves your ${NAME[bestMove.piece]} out of danger`);
      else phrases.push(`stops the threat ${t.san}`);
    }
    if (phrases.length < 3) {
      const quiet = quietIdeas(b, a, bestMove).filter((q) => !phrases.some((p) => sharesSquare(p, q)));
      phrases.push(...quiet.slice(0, 3 - phrases.length));
    }
    if (bestMove.san.includes('+') && !myMate && !phrases.some((p) => /check/.test(p))) phrases.push('comes with check');

    if (phrases.length) whyBest.push(`${bestSan} ${joinPhrases(dedupe(phrases).slice(0, 3))}.`);
    if (gainBest.net >= 1 && !myMate && best.sans.length > 1) whyBest.push(`The point: ${best.sans.slice(0, Math.max(2, best.settled)).join(' ')}.`);
    whyBest.push(
      myMate
        ? 'Your opponent has no defence.'
        : `With it your position stays ${positionWords(before)}${before - after >= 10 ? `, instead of ${positionWords(after)}` : ''}.`,
    );
  }

  return {
    whyBad: dedupe(whyBad).slice(0, 3),
    whyBest: whyBest.slice(0, 3),
    refutationLine: formatLine(fenAfterPlayed, refute.sans.slice(0, SHOW_PLIES)),
    bestLine: formatLine(fenBefore, best.sans.slice(0, SHOW_PLIES)),
    ...(refute.moves[0] ? { refutationUci: uciOf(refute.moves[0]) } : {}),
  };
}

const squaresIn = (s: string): string[] => s.match(/\b[a-h][1-8]\b/g) ?? [];
const sharesSquare = (a: string, b: string) => squaresIn(a).some((x) => squaresIn(b).includes(x));
const uciOf = (m: Move) => m.from + m.to + (m.promotion ?? '');
const dedupe = (xs: string[]) => [...new Set(xs)];

function isBackRankMate(line: LineResult, me: Side): boolean {
  const last = line.moves[line.moves.length - 1];
  const home = me === 'w' ? '1' : '8';
  return !!last && (last.piece === 'r' || last.piece === 'q') && last.to[1] === home;
}

function positionalSlips(before: Ch, after: Ch, m: Move): string[] {
  const out: string[] = [];
  const me = m.color;
  const home = me === 'w' ? '1' : '8';
  const rights = (fen: string) => {
    const c = fen.split(' ')[2];
    return me === 'w' ? /[KQ]/.test(c) : /[kq]/.test(c);
  };
  if (rights(before.fen()) && !rights(after.fen()) && !m.san.startsWith('O-O')) out.push('It gives up your right to castle, so your king stays in the centre.');
  const king = piecesOf(after, me).find((p) => p.type === 'k');
  if (m.piece === 'p' && king && king.sq[1] === home && Math.abs(king.sq.charCodeAt(0) - m.from.charCodeAt(0)) <= 1 && 'abcfgh'.includes(String(king.sq[0])))
    out.push('It loosens the pawns in front of your king.');
  if ((m.piece === 'n' || m.piece === 'b') && m.to[1] === home && m.from[1] !== home) out.push(`It puts your ${NAME[m.piece]} back on its starting rank.`);
  if (m.piece === 'q' && before.moveNumber() <= 8 && !m.captured) out.push('Bringing the queen out early lets your opponent chase it while developing.');
  return out;
}
