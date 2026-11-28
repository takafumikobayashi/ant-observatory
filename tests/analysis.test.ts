import { describe, expect, it } from 'vitest';
import { rebase, dailyReturns, drawdown, pearson, correlationMatrix, excessReturn, eventReturn, summarize, volumeAnomalies, returnFrom } from '../src/lib/analysis';
import type { PriceBar } from '../src/lib/types';

// Synthetic fixtures for unit tests only (not real market data).
const bar = (date: string, close: number, volume = 1000): PriceBar => ({ date, open: close, high: close, low: close, close, volume });
const A = [bar('2001-01-02', 10), bar('2001-01-03', 11), bar('2001-01-04', 12.1), bar('2001-01-05', 9.68), bar('2001-01-08', 10.648)];
const B = [bar('2001-01-02', 100), bar('2001-01-03', 101), bar('2001-01-04', 102.01), bar('2001-01-05', 101), bar('2001-01-08', 103)];

describe('returnFrom', () => {
  it('computes simple return', () => expect(returnFrom(83, 99.6)).toBeCloseTo(0.2));
  it('rejects non-positive reference', () => expect(() => returnFrom(0, 1)).toThrow());
});

describe('rebase', () => {
  it('sets base date to 100', () => {
    const r = rebase(A, '2001-01-03');
    expect(r[0]).toEqual({ date: '2001-01-03', value: 100 });
    expect(r[1].value).toBeCloseTo(110);
  });
  it('uses next trading day if base date is a holiday', () => expect(rebase(A, '2001-01-06')[0].date).toBe('2001-01-08'));
  it('returns [] when base is after last bar', () => expect(rebase(A, '2002-01-01')).toEqual([]));
  it('sorts unsorted input and prefers adjClose', () => {
    const r = rebase([{ ...bar('2001-01-03', 20), adjClose: 10 }, bar('2001-01-02', 5)]);
    expect(r.map((p) => p.value)).toEqual([100, 200]);
  });
});

describe('dailyReturns / drawdown', () => {
  it('daily returns', () => {
    const r = dailyReturns(A);
    expect(r).toHaveLength(4);
    expect(r[0].value).toBeCloseTo(0.1);
    expect(r[2].value).toBeCloseTo(-0.2);
  });
  it('drawdown from closing high', () => {
    const d = drawdown(A)!;
    expect(d.peak).toBeCloseTo(12.1);
    expect(d.peakDate).toBe('2001-01-04');
    expect(d.maxDrawdown).toBeCloseTo(-0.2);
    expect(d.drawdown).toBeCloseTo(10.648 / 12.1 - 1);
  });
  it('null on empty', () => expect(drawdown([])).toBeNull());
});

describe('correlation', () => {
  it('pearson of perfectly correlated series = 1', () => expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1));
  it('pearson of inverse = -1', () => expect(pearson([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1));
  it('null when too few samples or zero variance', () => {
    expect(pearson([1, 2], [1, 2])).toBeNull();
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull();
  });
  it('matrix respects minSamples', () => {
    const m = correlationMatrix({ A, B }, 3);
    expect(m.ids).toEqual(['A', 'B']);
    expect(m.matrix[0][0]).toBe(1);
    expect(m.matrix[0][1]).not.toBeNull();
    expect(m.samples[0][1]).toBe(4);
    expect(correlationMatrix({ A, B }, 20).matrix[0][1]).toBeNull();
  });
});

describe('excessReturn', () => {
  it('asset minus benchmark over the window', () => {
    expect(excessReturn(A, B, '2001-01-02', '2001-01-04')).toBeCloseTo(0.21 - 0.0201);
  });
  it('null when window has no data', () => expect(excessReturn(A, B, '2002-01-01')).toBeNull());
});

describe('eventReturn', () => {
  it('post-close event uses same-day close as base', () => {
    const r = eventReturn(A, '2001-01-02', 1, 'post')!;
    expect(r.baseDate).toBe('2001-01-02');
    expect(r.value).toBeCloseTo(0.1);
  });
  it('pre-market event uses previous close as base', () => {
    const r = eventReturn(A, '2001-01-03', 1, 'pre')!;
    expect(r.baseDate).toBe('2001-01-02');
    expect(r.value).toBeCloseTo(0.1);
  });
  it('weekend event uses last close before it', () => expect(eventReturn(A, '2001-01-06', 1, 'non-trading')!.baseDate).toBe('2001-01-05'));
  it('null value when horizon not reached yet', () => expect(eventReturn(A, '2001-01-05', 20, 'post')!.value).toBeNull());
  it('null when event is before first bar', () => expect(eventReturn(A, '2000-12-01', 1, 'pre')).toBeNull());
});

describe('summarize', () => {
  it('ignores null and computes stats', () => {
    const s = summarize([0.1, null, -0.1, 0.3, undefined]);
    expect(s.n).toBe(3);
    expect(s.mean).toBeCloseTo(0.1);
    expect(s.median).toBeCloseTo(0.1);
    expect(s.stdev).toBeCloseTo(0.2);
  });
  it('empty → nulls', () => expect(summarize([])).toMatchObject({ n: 0, mean: null }));
  it('even-length median', () => expect(summarize([1, 2, 3, 4]).median).toBe(2.5));
});

describe('volumeAnomalies', () => {
  it('flags a volume spike after a warm-up window', () => {
    const bars = Array.from({ length: 25 }, (_, i) => bar(`2001-02-${String(i + 1).padStart(2, '0')}`, 10, 1000 + (i % 3) * 50));
    bars[24] = bar('2001-02-25', 10, 20000);
    const a = volumeAnomalies(bars, 20, 2.5);
    expect(a.map((x) => x.date)).toEqual(['2001-02-25']);
  });
  it('no output when history shorter than window', () => expect(volumeAnomalies(A)).toEqual([]));
});

describe('common rebase for comparisons', () => {
  const bar = (date: string, close: number) => ({ date, open: close, high: close, low: close, close });
  it('finds the first date on/after `from` shared by all series', async () => {
    const { commonBaseDate } = await import('../src/lib/analysis');
    expect(commonBaseDate([['2001-01-02', '2001-01-03', '2001-01-04'], ['2001-01-03', '2001-01-04']], '2001-01-02')).toBe('2001-01-03');
    expect(commonBaseDate([['2001-01-02'], ['2001-01-03']])).toBeNull();
    expect(commonBaseDate([['2001-01-02'], []])).toBeNull();
  });
  it('rebases every series on the same date when one exists', async () => {
    const { rebaseComparable } = await import('../src/lib/analysis');
    // B has no bar on the selected base date (01-02): both must start at 01-03, not A at 01-02.
    const r = rebaseComparable(
      [
        { id: 'A', bars: [bar('2001-01-02', 10), bar('2001-01-03', 20), bar('2001-01-04', 30)] },
        { id: 'B', bars: [bar('2001-01-03', 5), bar('2001-01-04', 10)] },
      ],
      '2001-01-02',
    );
    expect(r.commonBase).toBe('2001-01-03');
    expect(r.series.get('A')!.map((p) => [p.date, p.value])).toEqual([['2001-01-03', 100], ['2001-01-04', 150]]);
    expect(r.series.get('B')!.map((p) => [p.date, p.value])).toEqual([['2001-01-03', 100], ['2001-01-04', 200]]);
  });
  it('falls back to per-series bases when there is no common date', async () => {
    const { rebaseComparable } = await import('../src/lib/analysis');
    const r = rebaseComparable([{ id: 'A', bars: [bar('2001-01-02', 10)] }, { id: 'B', bars: [bar('2001-01-05', 4), bar('2001-01-06', 8)] }], '2001-01-01');
    expect(r.commonBase).toBeNull();
    expect(r.series.get('A')![0].date).toBe('2001-01-02');
    expect(r.series.get('B')!.map((p) => p.value)).toEqual([100, 200]);
  });
});
