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
| `npm run build` | 静的ビルド（`dist/`）。自分用：株価からの計算値をすべて表示 |
| `npm run build:public` | 公開用ビルド。株価データとその計算値を含めず、TradingViewの表示に置き換える。最後に `dist/` を検査 |
| `npm run preview` | ビルド結果のプレビュー |
| `npm test` | テスト（Vitest） |
| `npm run check` | 型チェック（astro check） |
| `npm run validate` | `data/` の JSON Schema・整合性検証 |
| `npm run collect` | データ収集。`--task=prices,npm,pypi,snapshots,news,news-ja`（既定はすべて）。株価は `.env` でプロバイダ設定（既定は取得しない）。普及指標（npm・PyPI・Homebrew・GitHub）と公式ニュースはキー不要。ニュースの日本語訳（`news-ja`）は Anthropic の認証情報が必要（なければスキップ） |

## 株価データの収集（任意・自分のPCでの分析用）

取得元は1つだけ使います。推奨は Massive（無料プラン：1分5回・過去2年・終値確定後のデータ・個人利用のみ）。

```bash
cp .env.example .env
# .env: PRICE_PROVIDER=massive と MASSIVE_API_KEY を設定
npm run collect -- --task=prices --only=ANT,NDX   # まず2銘柄で確認（--only は銘柄ID。NDX の取得シンボルは QQQ）
npm run collect -- --task=prices                  # 全銘柄（1分5回の制限に合わせて自動で待つため約3分）
npm run validate && npm run build && npm run preview
```
- **取得のタイミング**：Massive 無料プランは、終値の提供が翌日以降になります（2026-11-27 は米国東部時間 20:00 の時点でも当日分が未提供でした。正確な提供時刻は未確認）。前営業日の終値まで確実に取るには、**米国東部時間の翌朝以降（日本時間ではその日の夜以降）** に実行してください。それより早く実行しても失敗はせず、取れた日付までが保存されます。
- そのため、画面上の株価からの計算値は TradingView のチャートより1営業日程度遅れることがあります（画面に注記あり）。最新の株価は TradingView で確認してください。
- VIX・USD/JPY は株式プランの対象外のため自動でスキップします。
- 取得元を切り替えたときは `data/prices/*.json` を削除してから取り直してください（別の取得元のファイルは混ぜずに置き換えます）。
- 株価ファイルは再配布条件の都合で Git にコミットしません（`.gitignore` 済み）。利用条件は `docs/DATA_SOURCES.md` を参照。

## 普及指標の収集（キー不要）

```bash
npm run collect -- --task=npm        # npm ダウンロード数（差分更新、直近3日は再取得）
npm run collect -- --task=pypi       # PyPI ダウンロード数（pypistats.org、直近180日分を取得して蓄積）
npm run collect -- --task=snapshots  # Homebrew 直近30日インストール数・GitHub Star 数（取得日の値を1点追加）
```

いずれも `data/metrics/technology.json` に書き込みます。

## 公式ニュースの収集（キー不要）

```bash
npm run collect -- --task=news   # anthropic.com/news の新しい記事のタイトル・公開日・リンクを data/news.json に追加
```

RSS がないため sitemap.xml から記事を見つけ、新しい記事のページだけを1秒間隔で取得します。本文は保存しません。

```bash
npm run collect -- --task=news-ja   # 未翻訳のタイトルを Claude API（Haiku 5.5）で日本語に翻訳し data/news-ja.json に保存
```

Anthropic の認証情報が必要です（なければスキップ）。手元では `.env` の `ANTHROPIC_API_KEY` か `ant auth login`、GitHub Actions では **Workload Identity Federation**（API キーを保存しない方式、次節）を使います。英語タイトルだけを送り、訳は数値の一致などを機械検証してから保存します。画面では「AI翻訳」と表示し、原題を併記します。

### GitHub Actions での認証（Workload Identity Federation）

1. Claude Console の **Workload identity** → **Connect workload** → **GitHub Actions** で、発行元・サービスアカウント・ルールを作成する（組織の管理者権限が必要）。
   - 発行元（Issuer）：`https://token.actions.githubusercontent.com`
   - ルールの対象は **このリポジトリの main ブランチだけ**にする。リポジトリ名だけだとフォークからの PR も通る
   - subject の形式はリポジトリ設定で異なる。このリポジトリは GitHub の **immutable subject**（所有者・リポジトリの ID 入り）を使っているため、`repo:takafumikobayashi@41223057/ant-observatory@1471618978:ref:refs/heads/main`。確認方法：`gh api repos/<owner>/<repo>/actions/oidc/customization/sub` の `sub_claim_prefix` に `:ref:refs/heads/main` を付けたもの
   - audience：`https://api.anthropic.com`
   - 専用のワークスペースを使い、利用上限を設定しておくと安全
2. GitHub の **Settings → Secrets and variables → Actions → Variables** に登録する（ID なので Variables。Secrets に `ANTHROPIC_API_KEY` は置かない。置くと API キーが優先される）
   - `ANTHROPIC_FEDERATION_RULE_ID`（`fdrl_...`、必須）
   - `ANTHROPIC_ORGANIZATION_ID`（必須）
   - `ANTHROPIC_SERVICE_ACCOUNT_ID`（`svac_...`、任意）
   - `ANTHROPIC_WORKSPACE_ID`（`wrkspc_...`）。ルールが特定のワークスペースに絞られていない場合は必須（未設定だと認証イベントに `workspace_id_required` が出て 401 になる）
3. `daily.yml` は `ANTHROPIC_FEDERATION_RULE_ID` があるときだけ、GitHub の OIDC トークンを取得して翻訳ステップを実行する（トークンは約5分で失効するため、翻訳の直前に取得）。取得や翻訳に失敗しても、他のデータのコミットは続く。Homebrew と GitHub は過去の値を取得できないため、履歴は収集を始めた日（2026-11-29）から積み上がります。`GITHUB_TOKEN` があれば GitHub API のレート制限が緩和されます（なくても動きます）。

## 公開用ビルドと自分用ビルド

分析用の株価（Massive 無料プラン）は個人利用に限られるため、ビルドを2種類に分けています。

| | `npm run build`（自分用） | `npm run build:public`（公開用） |
|---|---|---|
| TradingView のチャート・相場一覧 | 表示 | 表示 |
| IPO情報・イベント・普及指標（npm・PyPI・Homebrew・GitHub） | 表示 | 表示 |
| 騰落率・ドローダウン・相対パフォーマンス・相関・出来高異常・イベント後リターン | 表示 | **非掲載**（説明と TradingView の比較チャートに置き換え） |

公開用ビルドは `PUBLIC_BUILD=1` で株価データを一切読み込まず、最後に `scripts/verify-public-dist.ts` で `dist/` に株価データや計算値が含まれていないことを検査します（含まれていればビルド失敗）。デプロイには必ず公開用ビルドを使います。

## 自動実行（GitHub Actions）

- `.github/workflows/daily.yml`：毎日 22:47 UTC（米国市場の引け後、日本時間 翌7:47。cron・曜日ともUTC基準）に collect → validate → test → check → build:public を実行し、`data/metrics/`・`data/news.json`・`data/news-ja.json` に実際の変更があるときだけコミットします（新しいデータがない日はファイルが変わらずコミットなし。ただし Homebrew・GitHub の値は毎日1点ずつ増えるため、通常は毎日コミットされます）。株価はコミットせず、Actions のキャッシュで次回に引き継ぎます。
- `.github/workflows/ci.yml`：push / pull request ごとに validate → test → check → build → build:public。
- リポジトリ設定：Variables `PRICE_PROVIDER`（既定 `none`）、Secrets `ALPHAVANTAGE_API_KEY`（使う場合のみ）。ニュースの日本語訳は Variables の `ANTHROPIC_FEDERATION_RULE_ID` 等（Workload Identity Federation、上記）。未設定ならスキップ。デプロイ関連の設定は次節を参照。

## 公開（Cloudflare Workers）

公開用ビルド（`npm run build:public`）の `dist/` を、Cloudflare Workers の静的アセットとして配信します。サーバー側のプログラムは動かしません。設定は `wrangler.jsonc`。

**デプロイは GitHub Actions からだけ行います**（公開用ビルドの検査を通ったものだけが公開される）。

| ワークフロー | タイミング | 内容 |
|---|---|---|
| `deploy.yml` | main への push、手動実行 | validate → test → build:public → `wrangler deploy` |
| `daily.yml` | 毎日 22:47 UTC | データに変更があったときだけ、そのデータのコミットを build:public してデプロイ（`deploy` ジョブ） |

どちらのデプロイも同じ同時実行グループ（`deploy-production`）で1件ずつ実行し、**実行開始時点の main の最新**をビルドして公開します（きっかけになったコミットではなく）。実行は開始順に1件ずつなので、後の実行が前の実行より古い main を公開することはありません。GitHub は待機中の実行を1件しか保持せず、新しく待機した実行が前の待機を置き換えますが、置き換えた側が最新の main を公開するので取りこぼしません（`scripts/deploy-main.sh`）。

公開URL：**https://ant-observatory.tariki-code.tokyo**（`wrangler.jsonc` の Custom Domain。`astro.config.mjs` の `site` の既定値）

### 初回の設定（リポジトリの管理者が行う）
1. `tariki-code.tokyo` のゾーン（DNS）が Cloudflare の同じアカウントで有効になっていることを確認する。初回デプロイ時に、wrangler が `ant-observatory` サブドメインの DNS レコードと証明書を自動で作る（同名の既存レコードがあると失敗するので、事前に削除しておく）。
2. Cloudflare で API トークンを発行する（テンプレート「Edit Cloudflare Workers」。アカウントと `tariki-code.tokyo` ゾーンに限定する）。アカウント ID も控える。
3. GitHub リポジトリの Settings → Secrets and variables → Actions で登録する。
   - Secrets：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`
   - Variables：`DEPLOY_ENABLED` = `true`（`SITE_URL` は任意。別のURLで公開するときだけ設定）
4. Actions の「Deploy」を手動実行（Run workflow）する。

`DEPLOY_ENABLED` が `true` でない間は、どのワークフローもデプロイしません。

### ローカルでの確認（任意・アップロードしない）
```bash
npm run build:public
npx wrangler@4.161.0 deploy --dry-run
```

## ドキュメント

- [AGENTS.md](AGENTS.md) — 開発エージェント向けルール
- [docs/CONCEPT.md](docs/CONCEPT.md) — コンセプト・目的
- [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) — 機能要件と実装状況
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 技術設計
- [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) — データ取得元・利用条件
- [docs/ANALYSIS_METHODS.md](docs/ANALYSIS_METHODS.md) — 分析手法
- [docs/ROADMAP.md](docs/ROADMAP.md) — 開発計画
- [docs/PROGRESS.md](docs/PROGRESS.md) — 実装状況・残課題
