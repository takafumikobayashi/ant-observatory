import type { Category, EventCategory, ValueKind } from '../lib/types';

/** UI strings (ja). Add en.ts with the same shape for English support. */
export const ja = {
  site: {
    name: 'ANT Observatory',
    tagline: 'Beyond the stock price.',
    catch: '株価のその先にある、AI企業の成長を観測する。',
    unofficial: '本サイトはAnthropic, PBCとは関係のない独立・非公式の観測サイトです。',
    disclaimer: '投資助言・推奨を目的としたものではありません。掲載情報の正確性・完全性は保証されません。投資判断はご自身の責任で行ってください。',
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
  empty: {
    prices: '株価データ未取得',
    pricesHint: '分析用の株価データはまだ収集されていません。`npm run collect` でデータプロバイダを設定すると表示されます。株価そのものは上のTradingViewチャートで確認できます。',
  },
};
export type Dict = typeof ja;
export const t = ja;
