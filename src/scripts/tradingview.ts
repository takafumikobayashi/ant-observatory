/** Mounts a TradingView embed widget into `el`, honoring the current theme. Re-mounts on theme change. */
const isDark = () => {
  const th = document.documentElement.dataset.theme;
  return th ? th === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
};

export function mountTradingView(el: HTMLElement, src: string) {
  const render = () => {
    el.querySelector('.tradingview-widget-container')?.remove();
    const cfg = JSON.parse(el.dataset.config ?? '{}');
    const theme = isDark() ? 'dark' : 'light';
    if ('theme' in cfg) cfg.theme = theme;
    if ('colorTheme' in cfg) cfg.colorTheme = theme;
    const container = document.createElement('div');
    container.className = 'tradingview-widget-container';
    const inner = document.createElement('div');
    inner.className = 'tradingview-widget-container__widget';
    inner.style.height = '100%';
    container.appendChild(inner);
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.type = 'text/javascript';
    s.textContent = JSON.stringify(cfg);
    container.appendChild(s);
    el.appendChild(container);
  };
  render();
  window.addEventListener('themechange', render);
}
