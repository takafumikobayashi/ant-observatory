import { createChart, LineSeries, type IChartApi, type Time } from 'lightweight-charts';

interface Payload {
  daily: { date: string; value: number | null }[];
  ma: { date: string; value: number }[];
  unitLabel: string;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const compact = new Intl.NumberFormat('ja-JP', { notation: 'compact', maximumFractionDigits: 1 });

export function mountMetricChart(root: HTMLElement) {
  const payload: Payload = JSON.parse(root.querySelector('[data-mc-payload]')!.textContent!);
  const el = root.querySelector<HTMLElement>('[data-mc-chart]')!;
  let chart: IChartApi | null = null;

  const draw = () => {
    chart?.remove();
    chart = createChart(el, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: css('--muted'), fontFamily: css('--font-mono'), attributionLogo: true },
      grid: { vertLines: { color: css('--chart-grid') }, horzLines: { color: css('--chart-grid') } },
      rightPriceScale: { borderColor: css('--rule') },
      timeScale: { borderColor: css('--rule') },
      localization: { locale: 'ja-JP', priceFormatter: (v: number) => compact.format(v) },
    });
    const daily = chart.addSeries(LineSeries, { color: css('--muted'), lineWidth: 1, priceLineVisible: false, lastValueVisible: false, title: '' });
    // Missing days become whitespace (a visible break), never 0.
    daily.setData(payload.daily.map((p) => (p.value === null ? { time: p.date as Time } : { time: p.date as Time, value: p.value })));
    const ma = chart.addSeries(LineSeries, { color: css('--series-1'), lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: '7日平均' });
    ma.setData(payload.ma.map((p) => ({ time: p.date as Time, value: p.value })));
    chart.timeScale().fitContent();
  };

  draw();
  window.addEventListener('themechange', draw);
}
