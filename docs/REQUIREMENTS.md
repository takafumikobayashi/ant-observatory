# REQUIREMENTS — 機能要件

状態: ✅ 実装済み / 🟡 基盤のみ（データ待ち） / ⬜ 未実装

## サイト構成

| ページ | パス | 状態 |
|---|---|---|
| Overview | `/` | ✅ |
| Market | `/market/` | ✅（分析値はデータ待ち） |
| Events | `/events/` | ✅ |
| Technology | `/technology/` | 🟡 |
| Fundamentals | `/fundamentals/` | 🟡 |
| Share Structure | `/share-structure/` | ✅ IPO条件 / 🟡 その他 |
| Daily Brief | `/brief/` | 🟡 |
| About | `/about/` | ✅ |

## ① Market

| 要件 | 状態 | 備考 |
|---|---|---|
| TradingViewによるANT株価チャート | ✅ | Advanced Chart widget |
| IPO価格からの騰落率 | 🟡 | `analysis.returnFrom`。株価データ収集後に表示 |
| 上場来高値からのドローダウン | 🟡 | `analysis.drawdown`（終値ベース） |
| AI関連企業との相対パフォーマンス（基準日=100） | 🟡 | Lightweight Charts。基準日・分類フィルタ付き |
| NASDAQ-100等に対する超過リターン | 🟡 | QQQを代理指標 |
| 日次騰落率の相関マトリクス | 🟡 | 共通営業日20日以上 |
| 出来高の異常変動検知 | 🟡 | 対数出来高zスコア |
| 比較対象の分類（競合/クラウド/半導体/AIインフラ/AIアプリ等） | ✅ | `data/universe.json` |
| 相場一覧 | ✅ | TradingView Market Quotes |

比較対象: NVDA, AMD, AVGO, MSFT, GOOGL, AMZN, META, ORCL, CRWV, PLTR, CRM, S&P 500, NASDAQ-100, VIX, USD/JPY

## ② Events

| 要件 | 状態 |
|---|---|
| イベント分類（9分類 + コーポレート） | ✅ |
| 時系列タイムライン・分類フィルタ | ✅ |
| 相対パフォーマンスチャート上へのイベントマーカー | ✅（データ収集後に表示） |
| 発表後1/3/5/20営業日の騰落率・超過リターン | 🟡 ビルド時に自動算出 |
| 分類別の平均・中央値・ばらつき・サンプル数 | 🟡 |
| Anthropic 公式ニュースの自動収集・一覧表示（タイトル・公開日・リンク） | ✅ |
| ニュースタイトルの日本語訳（AI翻訳・原題併記） | 🟡 実装済み・WIF 設定待ち |

## ③ Daily Brief — ⬜（Phase 3）
表示枠と JSON スキーマ（`schemas/briefs.schema.json`）のみ。事実（出典必須）と解釈（確度・根拠番号）を分離した構造。

## ④ Technology — 🟡（Phase 2）
収集中の指標（npm・PyPI・Homebrew・GitHub Star）を「配布・インストール」「開発者の関心」に分けて表示。観測予定指標は `data/metrics/technology.json` の `planned` で管理し、画面に「計画中」「保留」として表示。

## ⑤ Fundamentals — 🟡（Phase 2）
SEC EDGAR を一次情報源とする。登録前は「未登録」と表示。

## ⑥ Share Structure — ✅ IPO条件 / 🟡 その他
IPO条件は公式発表と424B4で確認した値のみを掲載。ロックアップ解除日は未確認のため `null`。

## 非機能要件

- APIキーなしで全画面を確認できる（✅）
- サンプルデータを実データとして表示しない（✅ 検証スクリプトで `data/` へのサンプル保存を拒否）
- レスポンシブ（✅ 390px幅で横スクロールなし）
- ライト/ダークモード（✅）
- データ収集と表示の分離（✅ `collectors/` → `data/` → `src/`）
