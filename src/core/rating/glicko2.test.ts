import { describe, expect, it } from 'vitest';
import { newRating, updateRating, winProbability } from './glicko2';

describe('glicko2', () => {
  it('rises a little and narrows RD after beating a weaker opponent', () => {
    const r = updateRating({ rating: 1500, rd: 200, vol: 0.06 }, { rating: 1400, rd: 30 }, 1);
    expect(r.rating).toBeGreaterThan(1500);
    expect(r.rating).toBeLessThan(1600);
    expect(r.rd).toBeLessThan(200);
  });

  it('gains more for beating a stronger opponent than a weaker one', () => {
    const p = newRating(1500);
    const vsStrong = updateRating(p, { rating: 1800, rd: 80 }, 1).rating - 1500;
    const vsWeak = updateRating(p, { rating: 1200, rd: 80 }, 1).rating - 1500;
    expect(vsStrong).toBeGreaterThan(vsWeak);
  });

  it('loses rating on a loss', () => {
    expect(updateRating(newRating(1500), { rating: 1500, rd: 80 }, 0).rating).toBeLessThan(1500);
  });

  it('moves less as RD shrinks', () => {
    let p = newRating(1500);
    const firstGain = updateRating(p, { rating: 1500, rd: 80 }, 1).rating - p.rating;
    for (let i = 0; i < 30; i++) p = updateRating(p, { rating: 1500, rd: 80 }, i % 2);
    const laterGain = updateRating(p, { rating: 1500, rd: 80 }, 1).rating - p.rating;
    expect(laterGain).toBeLessThan(firstGain);
    expect(p.rd).toBeLessThan(150);
  });

  it('gives 50% between equal ratings', () => {
    expect(winProbability({ rating: 1500 }, { rating: 1500, rd: 0 })).toBeCloseTo(0.5);
  });
});
