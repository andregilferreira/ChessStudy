import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { useEffect, useRef, useState } from 'react';
import type { Color, GameRules } from '../core/game/types';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';

export interface Arrow {
  from: string;
  to: string;
  color?: 'green' | 'red' | 'blue' | 'yellow';
}

export interface BoardProps {
  fen: string;
  rules: GameRules;
  orientation?: Color;
  /** Which side the user may move; undefined = view only. */
  movable?: Color | 'both';
  /** Last move in UCI, highlighted. */
  lastMove?: string;
  arrows?: Arrow[];
  /** Called with a full UCI move (including promotion piece). */
  onMove?: (uci: string) => void;
}

const PROMO: { p: string; glyph: [string, string] }[] = [
  { p: 'q', glyph: ['♕', '♛'] },
  { p: 'r', glyph: ['♖', '♜'] },
  { p: 'b', glyph: ['♗', '♝'] },
  { p: 'n', glyph: ['♘', '♞'] },
];

function uciKeys(uci?: string): Key[] | undefined {
  return uci && uci.length >= 4 ? [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key] : undefined;
}

/**
 * Thin React wrapper around chessground. The board is controlled: it always
 * shows `fen`, so a move the parent rejects snaps back on the next render.
 */
export function Board({ fen, rules, orientation = 'white', movable, lastMove, arrows, onMove }: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const [pending, setPending] = useState<{ from: string; to: string } | null>(null);
  const [tick, setTick] = useState(0);

  const config = (): Config => {
    const turn = rules.turn(fen);
    const canMove = movable && (movable === 'both' || movable === turn) && !rules.isGameOver(fen);
    return {
      fen: fen.split(' ')[0],
      orientation,
      turnColor: turn,
      lastMove: uciKeys(lastMove),
      check: rules.isCheck(fen) ? turn : false,
      viewOnly: false,
      movable: {
        free: false,
        color: canMove ? turn : undefined,
        dests: canMove ? (rules.dests(fen) as Map<Key, Key[]>) : new Map(),
        showDests: true,
      },
      premovable: { enabled: false },
      drawable: {
        enabled: true,
        autoShapes: (arrows ?? []).map<DrawShape>((a) => ({ orig: a.from as Key, dest: a.to as Key, brush: a.color ?? 'green' })),
      },
    };
  };

  useEffect(() => {
    if (!el.current) return;
    const cg = Chessground(el.current, {
      ...config(),
      animation: { enabled: true, duration: 180 },
      movable: {
        ...config().movable,
        events: {
          after: (orig, dest) => {
            const from = orig as string;
            const to = dest as string;
            const fenNow = fenRef.current;
            if (rules.isPromotion(fenNow, from, to)) {
              setPending({ from, to });
            } else {
              onMoveRef.current?.(from + to);
              setTick((t) => t + 1);
            }
          },
        },
      },
    });
    api.current = cg;
    const ro = new ResizeObserver(() => cg.redrawAll());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      cg.destroy();
      api.current = null;
    };
    // The board is created once; later prop changes go through api.set below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fenRef = useRef(fen);
  fenRef.current = fen;

  useEffect(() => {
    api.current?.set(config());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, orientation, movable, lastMove, arrows, tick]);

  const choose = (p: string | null) => {
    const move = pending;
    setPending(null);
    if (move && p) onMoveRef.current?.(move.from + move.to + p);
    setTick((t) => t + 1);
  };
  const turn = rules.turn(fen);

  return (
    <div className="board-wrap">
      <div ref={el} className="cg-wrap" />
      {pending && (
        <div className="promo" onClick={() => choose(null)} role="dialog" aria-label="Choose promotion piece">
          {PROMO.map(({ p, glyph }) => (
            <button
              key={p}
              style={{ fontSize: 'clamp(28px, 8vw, 64px)' }}
              onClick={(e) => {
                e.stopPropagation();
                choose(p);
              }}
              aria-label={`Promote to ${p}`}
            >
              {turn === 'white' ? glyph[0] : glyph[1]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
