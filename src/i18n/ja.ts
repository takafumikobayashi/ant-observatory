import type { Category, EventCategory, ValueKind } from '../lib/types';

/** UI strings (ja). Add en.ts with the same shape for English support. */
export const ja = {
  site: {
    name: 'ANT Observatory',
    tagline: 'Beyond the stock price.',
    catch: '株価のその先にある、AI企業の成長を観測する。',
    unofficial: '本サイトはAnthropic, PBCとは関係のない独立・非公式の観測サイトです。',
    disclaimer: '投資助言・推奨を目的としたものではありません。掲載情報の正確性・完全性は保証されません。投資判断はご自身の責任で行ってください。',
    ogImageAlt: 'ANT Observatory — Beyond the stock price. 株価のその先にある、AI企業の成長を観測する。（イラストのチャートは装飾で、実際の株価ではありません）',
  },
  nav: [
    { href: '/', label: 'Overview', ja: '総合' },
    { href: '/market/', label: 'Market', ja: '市場・株価' },
    { href: '/events/', label: 'Events', ja: 'イベント' },
    { href: '/technology/', label: 'Technology', ja: '技術・普及' },
    { href: '/fundamentals/', label: 'Fundamentals', ja: '企業成長' },
    { href: '/share-structure/', label: 'Share Structure', ja: '株式需給' },
    { href: '/brief/', label: 'Daily Brief', ja: '日次レポート' },
    { href: '/about/', label: 'About', ja: 'このサイト' },
  ],
  valueKind: { measured: '実測', estimated: '推計', sample: 'サンプル' } satisfies Record<ValueKind, string>,
  category: {
    subject: '観測対象',
    competitor: '競合',
    cloud: 'クラウド',
    semiconductor: '半導体',
    'ai-infrastructure': 'AIインフラ',
    'ai-application': 'AIアプリケーション',
    index: '株価指数',
    volatility: 'ボラティリティ',
    fx: '為替',
  } satisfies Record<Category, string>,
  eventCategory: {
    'anthropic-model': 'Anthropic 新モデル',
    'claude-update': 'Claude / Claude Code 更新',
    'competitor-product': '競合の製品発表',
    'enterprise-deal': '企業導入・大型契約',
    partnership: '業務提携',
    earnings: '決算・業績見通し',
    infrastructure: 'インフラ投資',
    'regulation-legal': '規制・訴訟',
    corporate: 'コーポレート（IPO等）',
    other: 'その他',
  } satisfies Record<EventCategory, string>,
  public: {
    title: '公開版では株価からの独自計算値を掲載していません',
    short: '騰落率・ドローダウンなどは公開版では非掲載です。株価はTradingViewのチャートで確認できます。',
    body: '分析に使う株価データの提供元（Massive 無料プラン）は個人利用に限られるため、公開版ではIPO価格からの騰落率・相対パフォーマンス・相関・出来高の異常変動・イベント後リターンなど、株価から計算した値を表示していません。株価そのものはTradingViewのチャートで確認できます。',
    badge: '公開版では非掲載',
    more: '詳しく →',
    aboutTitle: '公開版と分析用の違い',
    aboutScope:
      'この公開版に掲載しているのは、公式発表・SEC EDGAR などの一次情報、npm のダウンロード数などの公開データ、TradingView のウィジェットです。下の「主な分析方法」にある計算は、運営者が個人の分析用としてのみ行っています。',
  },
  /** Data-kind badges (KindBadge) other than valueKind */
  badge: {
    missing: '未取得',
    planned: '計画中',
    blocked: '要調査',
    'in-progress': '実装中',
    private: '非公開',
  },
  /** TradingView widgets (display only) */
  tv: {
    symbolLoading: '現在値を読み込み中…',
    fallbackPrefix: '表示されない場合は',
    openOn: (symbol: string) => `TradingViewで ${symbol} を開く`,
    priceCredit: 'Price by TradingView（遅延の場合あり）',
  },
  relperf: {
    title: '相対パフォーマンス（基準日=100）',
    more: 'Marketで詳しく見る →',
    legendBase: (date: string) => `指数：${date} の終値＝100（株価ではありません）`,
    legendMixed: '指数：表示中の銘柄に共通の取引日がないため、各銘柄の基準日の終値＝100（基準日は銘柄ごとに表示。株価ではありません）',
    seriesBase: (date: string) => `基準 ${date}`,
    noData: '選んだ基準日以降の終値データがありません。基準日をもっと前にしてください。',
    footnote: (retrieved: string) =>
      `表示している値は株価ではなく、基準日の終値を100とした指数です（例：90.0 は基準日の終値から −10%、110.0 は +10%）。基準日は、選んだ日以降で表示中の全銘柄に終値がある最初の取引日です（全銘柄で同じ日）。日次終値（調整後終値がある場合はそれを使用）。最終取得 ${retrieved}。VIX・為替は水準指標のため除外。`,
  },
  overview: {
    priceSource: 'チャート・現在値：TradingView（分析計算には使用していません）',
    calcAsOf: (date: string) => `独自計算（${date}終値時点）`,
    ipoSub: (ipo: string, close: string) => `公開価格 ${ipo} → 終値 ${close}`,
    compareTitle: 'NASDAQ-100との比較',
    compareNote: 'TradingViewウィジェット（比較表示）',
    marketStatusPublic: 'TradingViewで表示（独自計算値は公開版では非掲載）',
  },
  market: {
    description: 'Anthropic（NASDAQ:ANT）の株価を、AI関連銘柄や市場指数と並べて観測します。',
    lead: 'ANTの値動きを、半導体・クラウド・競合・AIアプリケーション銘柄や市場指数と並べて観測します。チャート表示はTradingView、独自計算は別途収集した日次データで行います。',
    leadPublic: 'ANTの値動きを、半導体・クラウド・競合・AIアプリケーション銘柄や市場指数と並べて観測します。チャートと相場一覧はTradingViewのウィジェットで表示しています。',
    currentPrice: '現在値',
    currentPriceNote: 'TradingView（遅延の場合あり・分析計算には使用していません）',
    statsTitle: '主要指標（独自計算）',
    statsAsOf: (date: string) => `${date}終値時点・終値ベース`,
    statsBasis: '終値ベース・日次',
    volume: { date: '日付', volume: '出来高' },
  },
  events: {
    lead: 'AI関連のイベントを分類して時系列に記録し、発表後1・3・5・20営業日の騰落率とNASDAQ-100に対する超過リターンを算出します。リターンは株価データから自動計算し、手入力しません。',
    leadPublic: 'AI関連のイベントを分類し、公式発表への出典リンクとともに時系列で記録します。',
  },
  notFound: {
    title: 'ページが見つかりません',
    body: 'お探しのページは移動または削除されたか、URLが間違っている可能性があります。',
    home: 'トップへ戻る',
  },
  about: {
    dataSources: [
      { name: 'Anthropic 公式ニュース・IR', use: 'IPO条件、公式イベント', status: '利用中', url: 'https://www.anthropic.com/news' },
      { name: 'SEC EDGAR', use: 'S-1 / 424B4 / 10-Q / 10-K / Form 4 等', status: '利用中（手動確認）', url: 'https://www.sec.gov/edgar/search/' },
      { name: 'TradingView Widgets', use: '株価チャート・現在値・相場一覧の表示のみ', status: '利用中', url: 'https://www.tradingview.com/widget-docs/' },
      { name: 'Massive（旧 Polygon.io）', use: '個人の分析用の日次株価（公開版では不使用）', status: '個人の分析用のみ', url: 'https://massive.com/' },
      { name: 'Alpha Vantage', use: '分析用の日次株価（予備）', status: '実装済み・未稼働', url: 'https://www.alphavantage.co/' },
      { name: 'npm Registry Downloads API', use: 'Claude Code・TypeScript SDK のダウンロード数', status: '利用中（日次・自動取得）', url: 'https://github.com/npm/registry/blob/main/docs/download-counts.md' },
      { name: 'GitHub REST API', use: '関連プロジェクト動向', status: '計画中', url: 'https://docs.github.com/rest' },
    ],
  },
  lag: {
    note: (date: string) =>
      `独自計算の値は ${date} の終値時点です。分析用データの提供元（Massive 無料プラン）は終値の提供が翌日以降になるため、TradingViewの現在値より1営業日程度遅れることがあります。`,
  },
  empty: {
    prices: '株価データ未取得',
    pricesHint: '分析用の株価データはまだ収集されていません。`npm run collect` でデータプロバイダを設定すると表示されます。株価そのものは上のTradingViewチャートで確認できます。',
  },
};
export type Dict = typeof ja;
export const t = ja;
