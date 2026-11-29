# ARCHITECTURE — 技術設計

## 構成の選定

| 項目 | 採用 | 理由 |
|---|---|---|
| フレームワーク | **Astro 7（static output）** | 静的HTML出力・ゼロJSが基本、島単位でクライアントJS。Cloudflare Workers の静的アセットとして無料で配信できる |
| 言語 | TypeScript（strict） | `astro check` で型検査 |
| 株価表示 | TradingView Widgets | 表示専用。独自計算には使わない |
| 独自チャート | Lightweight Charts 5 | 軽量・時系列特化・マーカー対応 |
| データ | JSON + JSON Schema（draft 2020-12） | Git管理で差分レビュー可能、DB不要 |
| 検証 | Ajv + 独自の整合性チェック | `npm run validate` |
| テスト | Vitest | 分析関数・収集アダプタ・データ検証 |
| 収集 | Node（tsx）スクリプト | GitHub Actions cron（`.github/workflows/daily.yml`）で毎日 22:47 UTC（米国市場の引け後）に実行 |
| ホスティング | Cloudflare Workers（静的アセットのみ、`wrangler.jsonc`）。Custom Domain: ant-observatory.tariki-code.tokyo | GitHub Actions から `wrangler deploy`（`DEPLOY_ENABLED=true` で有効。2026-11-28 から公開中） |

Cloudflare D1 は、データ量・更新頻度が JSON の Git 管理で扱えなくなった時点で検討する（Phase 3 以降）。

## ディレクトリ

```
collectors/            データ収集（外部I/O）— src/ には依存しない（型のみ共有）
  types.ts             PriceProvider インターフェース
  providers/none.ts    既定。ネットワークアクセスなし
  providers/massive.ts      推奨。Massive 日足（レート制御・ET日付・取得元切替時は置換）
  providers/alphavantage.ts 予備
  storage.ts           data/prices/*.json への書き込み（サンプル拒否・同一取得元のみマージ）
  metrics-file.ts      data/metrics/*.json の共通処理（マージ・無変更時のバイト一致・差分の小さい整形）
  npm-downloads.ts     npm Registry Downloads API → data/metrics/technology.json（差分取得・欠測処理）
  pypi-downloads.ts    pypistats.org → data/metrics/technology.json（直近180日を取得して蓄積）
  snapshots.ts         Homebrew 直近30日インストール数・GitHub Star 数（取得日ごとに1点）
  anthropic-news.ts    Anthropic 公式ニュース（sitemap.xml＋記事メタ情報）→ data/news.json
  news-translate.ts    ニュースタイトルの日本語訳（Claude API、Haiku 5.5）→ data/news-ja.json
  translation-check.ts 訳の機械検証（数値の一致など。検証スクリプトと共用）
  run.ts               `npm run collect [--task=prices,npm,pypi,snapshots,news,news-ja]`
data/                  観測データ（唯一の受け渡し層）
  company.json         上場情報（Fact 単位で出典ID付き）
  sources.json         出典レジストリ（ID → URL/公表日/取得日）
  universe.json        比較銘柄・分類・TradingViewシンボル・分析用シンボル
  events.json          イベント（手動で確認・登録）
  news.json            Anthropic 公式ニュース一覧（自動収集。タイトル・公開日・リンクのみ）
  news-ja.json         ニュースタイトルの AI 翻訳（モデル・生成日時・元の英語タイトル付き。事実とは別ファイル）
  prices/<ID>.json     日次OHLCV（収集後に生成。Git管理外、CIではActionsキャッシュで保持）
  metrics/*.json       Technology / Fundamentals / Share Structure（planned + series）
  briefs/index.json    日次レポート
schemas/               JSON Schema
scripts/               validate-data.ts, validation.ts
src/
  lib/types.ts         共通型（スキーマと対応）
  lib/analysis.ts      純粋な分析関数（I/Oなし・テスト対象）
  lib/data.ts          ビルド時データアクセス層（ページはここだけを読む）
  lib/format.ts        表示フォーマット
  i18n/ja.ts           UI文言（en.ts を追加して英語化）
  components/          UI部品
  scripts/             クライアントJS（TradingViewマウント、相対パフォーマンス）
  pages/               8ページ
tests/                 Vitest
docs/                  設計書
```

## データフロー

```
外部API ──(collectors/*)──▶ data/*.json ──(npm run validate)──▶ astro build ──▶ dist/（静的HTML）

GitHub Actions（daily.yml, 毎日 22:47 UTC）
  checkout → npm ci → data/prices をキャッシュから復元 → collect → validate → test → check → build:public
  → data/prices をキャッシュへ保存 → data/metrics・data/news.json・data/news-ja.json の差分をコミット → dist を成果物として保存（7日）
  → データに変更があり DEPLOY_ENABLED=true なら、deploy ジョブが main の最新を build:public してデプロイ

GitHub Actions（deploy.yml, main への push・手動）
  checkout（main の最新）→ npm ci → validate → test → build:public → deploy-main（wrangler deploy）

デプロイの整合性：両ワークフローのデプロイは同時実行グループ `deploy-production` を共有し（同時に1件）、
各実行は開始時点の main の最新をビルドして公開する。開始順に1件ずつなので古い main で上書きしない。待機中の実行が新しい実行に置き換えられても、置き換えた側が最新の main を公開する（`scripts/deploy-main.sh`。main の履歴にないコミットは公開しない）。
                                              │
                                     src/lib/data.ts が読み込み、
                                     src/lib/analysis.ts で派生値を算出
```

- **収集と表示の分離**: `collectors/` は `data/` に正規化JSONを書くだけ。プロバイダを変えても `src/` は変更不要。
- **派生値はビルド時に算出**: イベント後リターン・ドローダウン・相関などは保存せず、ビルドのたびに `data/prices` から再計算する（手入力の誤りを防ぐ）。
- **出典はIDで参照**: `sourceIds` → `data/sources.json`。検証スクリプトが未登録IDを拒否する。

## データ区分（valueKind）

| 値 | 意味 | 保存可否 |
|---|---|---|
| `measured` | 実測（公式発表・一次情報・プロバイダ取得値） | ✅ |
| `estimated` | 推計（方法を `note` に記載） | ✅ |
| `sample` | 架空のサンプル | ❌ `data/prices`・`events.json` への保存は検証で拒否 |
| 値が `null` | 未取得・未確認 | ✅（UIは「未取得」） |

UIプレビュー用の架空系列は `src/scripts/relative-performance.ts` の `fictionalPreview()` でクライアント側生成のみ。実在銘柄名を使わず、2001年の日付・「SAMPLE · 架空データ」表示を付ける。

## Provenance（出典メタデータ）

時系列データには `provenance` を持たせる：`source`, `sourceName`, `sourceUrl`, `observedAt`（観測日時）, `publishedAt`（公表日時）, `retrievedAt`（取得日時）, `unit`, `frequency`, `valueKind`, `note`。

## 新しいプロバイダの追加

1. `collectors/providers/<name>.ts` に `PriceProvider` を実装（`fetchImpl` を注入可能にしてテスト可能にする）
2. `collectors/run.ts` の `selectProvider` に追加
3. `tests/` にフィクスチャベースのテストを追加（ネットワークに出ない）
4. `docs/DATA_SOURCES.md` に利用条件を記録

## 英語対応

`astro.config.mjs` に i18n（ja 既定、en）を設定済み。UI文言は `src/i18n/ja.ts` に集約。英語化時は `en.ts` を追加し、`src/pages/en/` にページを置く。イベントは `titleEn` を保持。

## ビルドモード（2026-11-28）
- 自分用 `npm run build`：`data/prices` を読み込み、すべての分析を表示。
- 公開用 `npm run build:public`（`PUBLIC_BUILD=1`）：株価データを読み込まず、株価からの計算値を `PublicNotice` と TradingView の比較チャートに置き換える。`scripts/verify-public-dist.ts` が `dist/` を検査する。
- 株価からの計算値を出す要素を新しく作るときは、`isPublicBuild` で分岐し、`data-price-derived` を付ける。
