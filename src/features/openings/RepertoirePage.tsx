import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { repertoireService, repos } from '../../app/services';
import { chessRules as rules } from '../../core/game/chessRules';
import { childrenIndex, pathTo, repertoireStats, type RepNode } from '../../core/openings/repertoire';
import { Board } from '../../ui/Board';

function moveLabel(n: RepNode, rules_ = rules) {
  const num = Number(n.fenBefore.split(' ')[5] ?? 1);
  return rules_.turn(n.fenBefore) === 'white' ? `${num}. ${n.san}` : `${num}… ${n.san}`;
}

function Tree({ parent, kids, selected, onSelect }: { parent: string | null; kids: Map<string | null, RepNode[]>; selected: string | null; onSelect: (id: string) => void }) {
  const list = kids.get(parent) ?? [];
  if (!list.length) return null;
  // A single continuation stays on one line; branches nest.
  if (list.length === 1) {
    const chain: RepNode[] = [];
    let cur: RepNode | undefined = list[0];
    while (cur) {
      chain.push(cur);
      const next: RepNode[] = kids.get(cur.id) ?? [];
      cur = next.length === 1 ? next[0] : undefined;
    }
    const last = chain[chain.length - 1];
    return (
      <>
        {chain.map((n) => (
          <span key={n.id} className={'mv' + (n.isUserMove ? ' user' : '') + (n.id === selected ? ' sel' : '')} onClick={() => onSelect(n.id)}>
            {moveLabel(n)}{' '}
          </span>
        ))}
        {(kids.get(last.id)?.length ?? 0) > 1 && <Tree parent={last.id} kids={kids} selected={selected} onSelect={onSelect} />}
      </>
    );
  }
  return (
    <ul>
      {list.map((n) => (
        <li key={n.id}>
          <span className={'mv' + (n.isUserMove ? ' user' : '') + (n.id === selected ? ' sel' : '')} onClick={() => onSelect(n.id)}>
            {moveLabel(n)}{' '}
          </span>
          <Tree parent={n.id} kids={kids} selected={selected} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}

export default function RepertoirePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const rep = useLiveQuery(async () => (await repos.repertoires.get(id)) ?? null, [id]);
  const nodes = useLiveQuery(() => repos.repertoires.nodes(id), [id], [] as RepNode[]);
  const dueCount = useLiveQuery(async () => (await repos.srs.byGroup(id)).filter((c) => c.srs.due <= Date.now()).length, [id], 0);
  const [selected, setSelected] = useState<string | null>(null);
  const [pgn, setPgn] = useState('');
  const [msg, setMsg] = useState<{ kind: 'good' | 'bad'; text: string } | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const kids = useMemo(() => childrenIndex(nodes), [nodes]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const stats = useMemo(() => repertoireStats(nodes), [nodes]);

  if (rep === undefined) return null;
  if (rep === null) return <div className="empty">Repertoire not found. <Link to="/openings">Back</Link></div>;

  const sel = selected ? byId.get(selected) : undefined;
  const fen = sel ? rules.play(sel.fenBefore, sel.uci)!.fenAfter : rep.rootFen;
  const path = selected ? pathTo(nodes, selected) : [];
  const continuations = kids.get(selected) ?? [];
  const userToMove = rules.turn(fen) === rep.color;

  async function onMove(uci: string) {
    if (!rep) return;
    const node = await repertoireService.addBoardMove(rep, selected, fen, uci);
    setSelected(node.id);
  }
  async function deleteSelected() {
    if (!sel) return;
    await repertoireService.deleteFrom(id, sel.id);
    setSelected(sel.parentId);
  }
  async function importMore() {
    if (!rep) return;
    const res = await repertoireService.importPgn(rep, pgn);
    setMsg(
      res.errors.length
        ? { kind: 'bad', text: `Added ${res.added} moves. ${res.errors.slice(0, 3).join(' ')}` }
        : { kind: 'good', text: `Added ${res.added} new moves from ${res.games} game(s).` },
    );
    if (!res.errors.length) setPgn('');
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <Link to="/openings" className="small">
            ← Openings
          </Link>
          {rename === null ? (
            <h1 onDoubleClick={() => setRename(rep.name)} title="Double-click to rename">
              {rep.color === 'white' ? '♔' : '♚'} {rep.name}
            </h1>
          ) : (
            <form
              className="row"
              onSubmit={async (e) => {
                e.preventDefault();
                if (rename.trim()) await repos.repertoires.rename(rep.id, rename.trim());
                setRename(null);
              }}
            >
              <input value={rename} onChange={(e) => setRename(e.target.value)} autoFocus style={{ maxWidth: 320 }} />
              <button type="submit">Save</button>
            </form>
          )}
          <p className="muted">
            {stats.userMoves} of your moves · {stats.lines} lines · up to {Math.ceil(stats.maxDepth / 2)} moves deep
          </p>
        </div>
        <div className="row">
          <button className="primary" disabled={!dueCount} onClick={() => navigate(`/openings/${rep.id}/drill`)}>
            {dueCount ? `Drill ${dueCount} due` : 'Nothing due'}
          </button>
        </div>
      </div>

      <div className="train">
        <div className="stack">
          <Board fen={fen} rules={rules} orientation={rep.color} movable="both" lastMove={sel?.uci} onMove={onMove} />
          <div className="row">
            <button onClick={() => setSelected(null)} disabled={!selected} aria-label="Start position">
              ⏮
            </button>
            <button onClick={() => setSelected(sel?.parentId ?? null)} disabled={!selected} aria-label="Back one move">
              ◀
            </button>
            <button onClick={() => continuations[0] && setSelected(continuations[0].id)} disabled={!continuations.length} aria-label="Forward one move">
              ▶
            </button>
          </div>
        </div>

        <div className="stack">
          <div className="card stack">
            <h2>Build on the board</h2>
            <p className="muted small">
              Play moves for both sides to add them. <strong>Bold</strong> moves are yours and become flashcards.{' '}
              {userToMove ? 'Your move here.' : 'Add the replies you expect.'}
            </p>
            <div className="movelist">{path.length ? path.map((n) => <span key={n.id}>{moveLabel(n)}</span>) : <span className="muted">Start position</span>}</div>
            {continuations.length > 0 && (
              <div className="chips">
                {continuations.map((c) => (
                  <button key={c.id} className="chip" onClick={() => setSelected(c.id)}>
                    {moveLabel(c)}
                  </button>
                ))}
              </div>
            )}
            {sel && (
              <div className="row">
                {!confirmDelete ? (
                  <button className="small danger" onClick={() => setConfirmDelete(true)}>
                    Delete {sel.san} and what follows
                  </button>
                ) : (
                  <>
                    <button
                      className="small danger"
                      onClick={async () => {
                        await deleteSelected();
                        setConfirmDelete(false);
                      }}
                    >
                      Confirm delete
                    </button>
                    <button className="small" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="card stack">
            <h2>All lines</h2>
            {nodes.length ? (
              <div className="tree">
                <Tree parent={null} kids={kids} selected={selected} onSelect={setSelected} />
              </div>
            ) : (
              <p className="muted small">Empty. Play a move on the board or import a PGN.</p>
            )}
          </div>

          <details className="card">
            <summary style={{ cursor: 'pointer' }}>
              <strong>Import more from PGN</strong>
            </summary>
            <div className="stack" style={{ marginTop: 10 }}>
              <textarea rows={5} value={pgn} onChange={(e) => setPgn(e.target.value)} placeholder="1. e4 c5 2. Nf3 (2. c3 Nf6) 2... d6 *" />
              <div className="row">
                <button onClick={importMore} disabled={!pgn.trim()}>
                  Merge into repertoire
                </button>
              </div>
              {msg && <div className={'banner ' + msg.kind}>{msg.text}</div>}
            </div>
          </details>

          <DeleteRepertoire onDelete={async () => {
            await repos.repertoires.remove(rep.id);
            navigate('/openings');
          }} />
        </div>
      </div>
    </div>
  );
}

function DeleteRepertoire({ onDelete }: { onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="row">
      {!confirm ? (
        <button className="small ghost danger" onClick={() => setConfirm(true)}>
          Delete repertoire…
        </button>
      ) : (
        <>
          <button className="small danger" onClick={onDelete}>
            Delete it and its review history
          </button>
          <button className="small" onClick={() => setConfirm(false)}>
            Cancel
          </button>
        </>
      )}
    </div>
  );
}
