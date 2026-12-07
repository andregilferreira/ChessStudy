import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { repos, training } from '../../app/services';
import { chessRules as rules } from '../../core/game/chessRules';
import { acceptedMoves, type RepNode } from '../../core/openings/repertoire';
import { gradeAnswer } from '../../core/srs/queue';
import type { SrsCard } from '../../data/models';
import { Board, type Arrow } from '../../ui/Board';

interface Session {
  line: RepNode[];
  cards: SrsCard[];
  /** Index in `line` of the next move to be played. */
  idx: number;
  fen: string;
  lastMove?: string;
  /** After a mistake every remaining user move in the line is asked. */
  askAll: boolean;
  /** Node ids already graded in this pass of the line. */
  graded: Set<string>;
}

type Phase = 'loading' | 'auto' | 'ask' | 'lineDone' | 'finished';

export default function DrillPage() {
  const { id = '' } = useParams();
  const rep = useLiveQuery(async () => (await repos.repertoires.get(id)) ?? null, [id]);
  const allNodes = useLiveQuery(() => repos.repertoires.nodes(id), [id], [] as RepNode[]);
  const [s, setS] = useState<Session | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [note, setNote] = useState<{ kind: 'good' | 'bad' | ''; text: string } | null>(null);
  const [score, setScore] = useState({ right: 0, wrong: 0 });
  const [nextDue, setNextDue] = useState<number | null>(null);
  const askedAt = useRef(0);
  const sessionStart = useRef(Date.now());

  const loadLine = useCallback(async () => {
    setArrows([]);
    const next = await training.nextLine(id);
    if (!next) {
      const cards = await repos.srs.byGroup(id);
      setNextDue(cards.length ? Math.min(...cards.map((c) => c.srs.due)) : null);
      setPhase('finished');
      return;
    }
    const r = await repos.repertoires.get(id);
    setS({ line: next.line, cards: next.cards, idx: 0, fen: r!.rootFen, askAll: false, graded: new Set() });
    setPhase('auto');
  }, [id]);

  useEffect(() => {
    loadLine();
  }, [loadLine]);

  // Auto-play opponent moves and already-known user moves until a due user move.
  useEffect(() => {
    if (phase !== 'auto' || !s) return;
    if (s.idx >= s.line.length) {
      setPhase('lineDone');
      const t = window.setTimeout(loadLine, 900);
      return () => clearTimeout(t);
    }
    const n = s.line[s.idx];
    const card = s.cards.find((c) => c.refId === n.id);
    const ask = n.isUserMove && card && (s.askAll || card.srs.due <= Date.now());
    if (ask) {
      setPhase('ask');
      askedAt.current = Date.now();
      return;
    }
    const t = window.setTimeout(
      () => {
        const played = rules.play(s.fen, n.uci)!;
        setS({ ...s, idx: s.idx + 1, fen: played.fenAfter, lastMove: played.uci });
      },
      s.idx === 0 ? 300 : 450,
    );
    return () => clearTimeout(t);
  }, [phase, s, loadLine]);

  async function onMove(uci: string) {
    if (phase !== 'ask' || !s) return;
    const expected = s.line[s.idx];
    const card = s.cards.find((c) => c.refId === expected.id)!;
    const elapsed = Date.now() - askedAt.current;
    const played = rules.play(s.fen, uci);
    if (!played) return;

    if (played.uci === expected.uci) {
      if (!s.graded.has(expected.id)) {
        await training.reviewMove(card, gradeAnswer(true, elapsed), elapsed, s.line, s.cards);
        setScore((x) => ({ ...x, right: x.right + 1 }));
        setNote({ kind: 'good', text: `${expected.san} ✓` });
      } else {
        setNote({ kind: '', text: `${expected.san} — keep going.` });
      }
      setArrows([]);
      setS({ ...s, idx: s.idx + 1, fen: played.fenAfter, lastMove: played.uci, graded: new Set(s.graded).add(expected.id) });
      setPhase('auto');
      return;
    }

    if (acceptedMoves(allNodes, rules.normalizeFen(s.fen)).includes(played.uci)) {
      setNote({ kind: '', text: `${played.san} is in your repertoire too, but this line practises a different move. Try again.` });
      return;
    }

    // Mistake: grade Again once, re-queue the rest of the line, then ask for the right move.
    if (!s.graded.has(expected.id)) {
      await training.reviewMove(card, 'again', elapsed, s.line, s.cards);
      setScore((x) => ({ ...x, wrong: x.wrong + 1 }));
    }
    setNote({ kind: 'bad', text: `${played.san} isn’t your move here. Your repertoire plays ${expected.san} — play it to continue.` });
    setArrows([{ from: expected.uci.slice(0, 2), to: expected.uci.slice(2, 4), color: 'green' }]);
    setS({ ...s, askAll: true, graded: new Set(s.graded).add(expected.id) });
  }

  if (rep === undefined) return null;
  if (rep === null) return <div className="empty">Repertoire not found.</div>;
  const minutes = Math.round((Date.now() - sessionStart.current) / 60000);
  const pathSan = s ? s.line.slice(0, s.idx).map((n) => n.san) : [];

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link to={`/openings/${rep.id}`} className="small">
            ← {rep.name}
          </Link>
          <h1>Drill</h1>
          <p className="muted">
            {score.right} right · {score.wrong} wrong{minutes ? ` · ${minutes} min` : ''}
          </p>
        </div>
      </div>
      <div className="train">
        <div>
          {s ? (
            <Board fen={s.fen} rules={rules} orientation={rep.color} movable={phase === 'ask' ? rep.color : undefined} lastMove={s.lastMove} arrows={arrows} onMove={onMove} />
          ) : (
            <div className="board-wrap card empty">Loading…</div>
          )}
        </div>
        <div className="card stack">
          {phase === 'finished' ? (
            <>
              <h2>All caught up</h2>
              <p className="muted">
                {score.right + score.wrong ? `You reviewed ${score.right + score.wrong} moves. ` : ''}
                {nextDue ? `Next review: ${new Date(nextDue).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.` : ''}
              </p>
              <div className="row">
                <Link className="btn primary" to="/openings">
                  Back to openings
                </Link>
                <Link className="btn" to="/plan">
                  Plan
                </Link>
              </div>
            </>
          ) : (
            <>
              <h2>{phase === 'ask' ? 'Your move' : phase === 'lineDone' ? 'Line complete' : 'Playing the line…'}</h2>
              <div className="movelist">
                {pathSan.length ? pathSan.map((m, i) => <span key={i}>{i % 2 === 0 ? `${i / 2 + 1}. ` : ''}{m}</span>) : <span className="muted">Start position</span>}
              </div>
              {note && <div className={'banner ' + note.kind}>{note.text}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
