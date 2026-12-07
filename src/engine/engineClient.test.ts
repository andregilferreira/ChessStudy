import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEngineClient, DEPTH_DEFAULT, EngineCancelled, timeForDepth, type WorkerLike } from './engineClient';

/** A fake UCI engine: answers handshakes, and finishes a `go` when told to. */
class FakeEngine implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  sent: string[] = [];
  terminated = false;
  autoFinish = true;
  private emit(line: string) {
    queueMicrotask(() => this.onmessage?.({ data: line }));
  }
  postMessage(msg: string) {
    this.sent.push(msg);
    if (msg === 'uci') this.emit('id name Fake\nuciok');
    else if (msg === 'isready') this.emit('readyok');
    else if (msg.startsWith('go')) {
      if (this.autoFinish) this.finish();
    } else if (msg === 'stop') this.emit('bestmove a2a3');
  }
  finish(best = 'e2e4') {
    this.emit('info depth 5 score cp 10 pv e2e4\ninfo depth 6 score cp 50 lowerbound pv d2d4\ninfo depth 6 score cp 31 pv e2e4 e7e5');
    this.emit(`bestmove ${best} ponder e7e5`);
  }
  terminate() {
    this.terminated = true;
  }
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('engine client', () => {
  afterEach(() => vi.useRealTimers());

  it('starts the worker lazily and configures hash, threads and depth cap', async () => {
    const fake = new FakeEngine();
    const create = vi.fn(() => fake);
    const engine = createEngineClient({ createWorker: create, maxDepth: () => 12 });
    expect(create).not.toHaveBeenCalled();
    const r = await engine.analyse(START, { depth: 30 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(fake.sent).toContain('setoption name Hash value 32');
    expect(fake.sent).toContain('setoption name Threads value 1');
    expect(fake.sent).toContain(`position fen ${START}`);
    expect(fake.sent).toContain('go depth 12');
    expect(r.bestMove).toBe('e2e4');
    // The lower-bound line is ignored in favour of the exact one.
    expect(r.score).toEqual({ cp: 31 });
    expect(r.depth).toBe(6);
    expect(r.pv).toEqual(['e2e4', 'e7e5']);
  });

  it('clamps the depth setting and passes a movetime', async () => {
    const fake = new FakeEngine();
    const engine = createEngineClient({ createWorker: () => fake, maxDepth: () => 40 });
    await engine.analyse(START, { movetimeMs: 1500 });
    expect(fake.sent).toContain('go depth 22 movetime 1500');
  });

  it('cancels a running search when a new one starts', async () => {
    const fake = new FakeEngine();
    fake.autoFinish = false;
    const engine = createEngineClient({ createWorker: () => fake });
    const first = engine.analyse(START);
    await vi.waitFor(() => expect(fake.sent.some((m) => m.startsWith('go'))).toBe(true));
    fake.autoFinish = true;
    const second = engine.analyse('8/8/8/4k3/8/8/8/4K2Q w - - 0 1');
    await expect(first).rejects.toBeInstanceOf(EngineCancelled);
    expect(fake.sent).toContain('stop');
    const r = await second;
    expect(r.bestMove).toBe('e2e4');
    // The second position is only sent after the first search has stopped.
    expect(fake.sent.indexOf('stop')).toBeLessThan(fake.sent.lastIndexOf('position fen 8/8/8/4k3/8/8/8/4K2Q w - - 0 1'));
  });

  it('reports no move when there is none', async () => {
    const fake = new FakeEngine();
    fake.autoFinish = false;
    const engine = createEngineClient({ createWorker: () => fake });
    const p = engine.analyse('7k/8/5K2/8/8/8/8/6Q1 b - - 0 1');
    await vi.waitFor(() => expect(fake.sent.some((m) => m.startsWith('go'))).toBe(true));
    fake.onmessage?.({ data: 'info depth 0 score mate 0\nbestmove (none)' });
    const r = await p;
    expect(r.bestMove).toBeNull();
    expect(r.score).toEqual({ mate: 0 });
  });

  it('terminates the worker after being idle', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const fake = new FakeEngine();
    const engine = createEngineClient({ createWorker: () => fake, idleMs: 1000 });
    await engine.analyse(START);
    expect(engine.running).toBe(true);
    vi.advanceTimersByTime(1001);
    expect(fake.terminated).toBe(true);
    expect(engine.running).toBe(false);
  });
});

describe('timeForDepth', () => {
  it('keeps the base time at the default depth and scales it per 4 plies', () => {
    expect(timeForDepth(DEPTH_DEFAULT, 700)).toBe(700);
    expect(timeForDepth(22, 700)).toBe(1400);
    expect(timeForDepth(14, 700)).toBe(350);
    expect(timeForDepth(99, 700)).toBe(1400);
  });
});
