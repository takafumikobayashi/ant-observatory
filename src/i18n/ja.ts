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
