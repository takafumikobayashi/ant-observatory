import { createChart, LineSeries, createSeriesMarkers, type IChartApi, type ISeriesApi, type Time } from 'lightweight-charts';
import { rebaseComparable } from '../lib/analysis';
import { t } from '../i18n/ja';

interface Payload {
  series: { id: string; name: string; category: string; bars: { date: string; close: number }[] }[];
  markers: { date: string; label: string; importance: number }[];
  defaultBase: string;
  subjectId: string;
  benchmark: string;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const PALETTE = ['--series-2', '--series-3', '--series-4', '--series-5', '--series-6'];

/** Deterministic, clearly fictional random walks for UI preview only. */
export function fictionalPreview(): Payload['series'] {
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const names = ['架空シリーズA', '架空シリーズB', '架空シリーズC', '架空シリーズD'];
  const start = Date.UTC(2001, 0, 1);
  return names.map((name, k) => {
    let v = 100;
    const bars: { date: string; close: number }[] = [];
    for (let i = 0; i < 120; i++) {
      const d = new Date(start + i * 86400000);
      if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
      v *= 1 + (rnd() - 0.5) * 0.04 + (k === 0 ? 0.001 : 0);
      bars.push({ date: d.toISOString().slice(0, 10), close: v });
    }
    return { id: `SAMPLE${k}`, name, category: 'sample', bars };
  });
}

export function mountRelativePerformance(root: HTMLElement) {
  const payload: Payload = JSON.parse(root.querySelector('[data-rp-payload]')!.textContent!);
  const chartEl = root.querySelector<HTMLElement>('[data-rp-chart]')!;
  const legend = root.querySelector<HTMLElement>('[data-rp-legend]')!;
  const baseInput = root.querySelector<HTMLInputElement>('[data-rp-base]');
  let chart: IChartApi | null = null;
  let active = payload.series;
  let isPreview = false;
  const hidden = new Set<string>();

  const draw = () => {
    chart?.remove();
    legend.innerHTML = '';
    chart = createChart(chartEl, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: css('--muted'), fontFamily: css('--font-mono'), attributionLogo: true },
      grid: { vertLines: { color: css('--chart-grid') }, horzLines: { color: css('--chart-grid') } },
      rightPriceScale: { borderColor: css('--rule') },
      timeScale: { borderColor: css('--rule') },
      crosshair: { mode: 1 },
      localization: { locale: 'ja-JP' },
    });
    const base = isPreview ? undefined : baseInput?.value || payload.defaultBase;
    const visible = active.filter((s) => !hidden.has(s.category));
    // Rebase every visible series on one common trading date (see rebaseComparable).
    const { commonBase, series: rebased } = rebaseComparable(
      visible.map((s) => ({ id: s.id, bars: s.bars.map((b) => ({ date: b.date, open: b.close, high: b.close, low: b.close, close: b.close })) })),
      base,
    );
    const fmtD = (d: string) => d.replaceAll('-', '/');
    let pal = 0;
    for (const s of visible) {
      const isSubject = s.id === payload.subjectId || (isPreview && s.id === 'SAMPLE0');
      const isBench = s.id === payload.benchmark;
      const color = isSubject ? css('--series-1') : isBench ? css('--ink-2') : css(PALETTE[pal++ % PALETTE.length]);
      const pts = rebased.get(s.id);
      if (!pts?.length) continue;
      const line: ISeriesApi<'Line'> = chart.addSeries(LineSeries, {
        color,
        lineWidth: isSubject ? 3 : isBench ? 2 : 1,
        lineStyle: isBench ? 2 : 0,
        priceLineVisible: false,
        lastValueVisible: isSubject,
        title: isSubject ? s.id.replace(/^SAMPLE0$/, 'A') : '',
      });
      line.setData(pts.map((p) => ({ time: p.date as Time, value: p.value })));
      if (isSubject && !isPreview) {
        const first = pts[0].date;
        createSeriesMarkers(
          line,
          payload.markers
            .filter((m) => m.date >= first && m.date <= pts.at(-1)!.date)
            .map((m) => ({ time: m.date as Time, position: 'aboveBar' as const, color: css('--accent'), shape: 'circle' as const, size: m.importance >= 3 ? 1 : 0.6, text: '' })),
        );
      }
      const last = pts.at(-1)!.value;
      const chg = last / 100 - 1;
      const item = document.createElement('span');
      item.className = 'item';
      item.innerHTML =
        `<span class="sw" style="background:${color}"></span>${s.name}` +
        `<span class="val">${last.toFixed(1)}</span>` +
        `<span class="chg ${chg > 0 ? 'pos' : chg < 0 ? 'neg' : ''}">（${chg > 0 ? '+' : ''}${(chg * 100).toFixed(1)}%）</span>` +
        // Without a common base, every item states its own base date.
        (commonBase ? '' : `<span class="own-base">${t.relperf.seriesBase(fmtD(pts[0].date))}</span>`);
      legend.appendChild(item);
    }
    const head = document.createElement('span');
    head.className = 'base';
    head.textContent = !rebased.size ? t.relperf.noData : commonBase ? t.relperf.legendBase(fmtD(commonBase)) : t.relperf.legendMixed;
    legend.prepend(head);
    chart.timeScale().fitContent();
  };

  if (root.dataset.hasData === '1') draw();

  baseInput?.addEventListener('change', draw);
  root.querySelectorAll<HTMLButtonElement>('[data-rp-cat]').forEach((b) =>
    b.addEventListener('click', () => {
      const c = b.dataset.rpCat!;
      const on = b.getAttribute('aria-pressed') === 'true';
      b.setAttribute('aria-pressed', String(!on));
      on ? hidden.add(c) : hidden.delete(c);
      draw();
    }),
  );

  const previewBtn = root.querySelector<HTMLButtonElement>('[data-rp-preview]');
  previewBtn?.addEventListener('click', () => {
    isPreview = previewBtn.getAttribute('aria-pressed') !== 'true';
    previewBtn.setAttribute('aria-pressed', String(isPreview));
    previewBtn.textContent = isPreview ? 'プレビューを閉じる' : 'UIプレビューを表示（架空データ）';
    const wm = root.querySelector<HTMLElement>('[data-rp-watermark]')!;
    const empty = root.querySelector<HTMLElement>('[data-rp-empty]')!;
    if (isPreview) {
      active = fictionalPreview();
      chartEl.hidden = false;
      wm.hidden = false;
      draw();
    } else {
      chart?.remove();
      chart = null;
      legend.innerHTML = '';
      chartEl.hidden = true;
      wm.hidden = true;
    }
  });

  window.addEventListener('themechange', () => chart && draw());
}
