# ANT Observatory

**Beyond the stock price.** — 株価のその先にある、AI企業の成長を観測する。

Anthropic（NASDAQ:ANT）の株価を中心に、AI業界の動向・競合企業・技術革新・サービスの普及・企業の成長を多角的に観測する、独立・非公式のダッシュボードです。市場評価・技術の進化・事業の成長が一致しているのか、乖離しているのかを可視化します。

> 本サイトは Anthropic, PBC とは関係のない非公式サイトです。投資助言・推奨を目的としたものではありません。

## 起動

Node.js 20 以上。

```bash
npm install
npm run dev        # http://localhost:4321
```

APIキーなしで全ページを確認できます（分析用の株価データは「未取得」と表示されます。株価そのものは TradingView ウィジェットで表示されます）。

## コマンド

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー |
| `npm run build` | 静的ビルド（`dist/`） |
| `npm run preview` | ビルド結果のプレビュー |
| `npm test` | テスト（Vitest） |
| `npm run check` | 型チェック（astro check） |
| `npm run validate` | `data/` の JSON Schema・整合性検証 |
| `npm run collect` | データ収集。`--task=prices,npm`（既定は両方）。株価は `.env` でプロバイダ設定（既定は取得しない）、npmダウンロード数はキー不要 |

## 株価データの収集（任意）

```bash
cp .env.example .env
# PRICE_PROVIDER=alphavantage と ALPHAVANTAGE_API_KEY を設定
npm run collect -- --only=ANT,QQQ
npm run validate && npm run build
```
利用条件は `docs/DATA_SOURCES.md` を確認してください。株価ファイル（`data/prices/*.json`）は再配布条件が未確認のため、Gitにはコミットしません（`.gitignore` 済み）。

## npm ダウンロード数の収集

```bash
npm run collect -- --task=npm   # data/metrics/technology.json を差分更新（直近3日は再取得）
```

## 自動実行（GitHub Actions）

- `.github/workflows/daily.yml`：平日 22:47 UTC（米国市場の引け後、日本時間 翌7:47。cron・曜日ともUTC基準）に collect → validate → test → check → build を実行し、`data/metrics/` に実際の変更があるときだけコミットします（新しいデータがない日はファイルが変わらずコミットなし）。株価はコミットせず、Actions のキャッシュで次回に引き継ぎます。
- `.github/workflows/ci.yml`：push / pull request ごとに validate → test → check → build。
- リポジトリ設定：Variables `PRICE_PROVIDER`（既定 `none`）、Secrets `ALPHAVANTAGE_API_KEY`（使う場合のみ）。
- デプロイ手順は含めていません（公開方針の確定後に追加）。

## ドキュメント

- [AGENTS.md](AGENTS.md) — 開発エージェント向けルール
- [docs/CONCEPT.md](docs/CONCEPT.md) — コンセプト・目的
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) — 機能要件と実装状況
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 技術設計
- [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) — データ取得元・利用条件
- [docs/ANALYSIS_METHODS.md](docs/ANALYSIS_METHODS.md) — 分析手法
- [docs/ROADMAP.md](docs/ROADMAP.md) — 開発計画
- [docs/PROGRESS.md](docs/PROGRESS.md) — 実装状況・残課題
