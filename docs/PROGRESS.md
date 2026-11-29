# PROGRESS — 実装状況・残課題

最終更新: 2026-11-29（毎日実行・普及指標の追加・公式ニュース収集）

## 実装済み
- Astro 7 静的サイト 8ページ（Overview, Market, Events, Technology, Fundamentals, Share Structure, Daily Brief, About）
- TradingView Advanced Chart（NASDAQ:ANT）・Market Quotes（分類別）。テーマ切替に追従
- 比較ユニバース 16銘柄・分類・公式に確認できた関係（同時私募の引受先）
- 相対パフォーマンス（Lightweight Charts）：基準日変更・分類フィルタ・イベントマーカー。データ未取得時は空状態＋「SAMPLE · 架空データ」明示のUIプレビュー
- イベントタイムライン：公式発表6件（S-1非公開提出〜IPOクロージング）、分類フィルタ、イベント後リターン表（ビルド時算出）、分類別集計表
- 分析関数：指数化、騰落率、ドローダウン、超過リターン、相関マトリクス、イベント後リターン、要約統計、出来高異常
- JSON Schema 8種 + 整合性検証（出典ID、銘柄ID、サンプル混入拒否、測定値の出典必須）
- 収集インターフェース：`PriceProvider`、`none`（既定）、**Massive アダプタ（推奨）**、Alpha Vantage アダプタ（予備、`ALPHAVANTAGE_OUTPUTSIZE` 既定 compact）。同一取得元のみマージし、取得元が変わったらファイルを置換
- npm ダウンロード数コレクタ（`@anthropic-ai/claude-code`・`@anthropic-ai/sdk`、2025-01-01〜、差分取得・欠測を null で保存）と Technology ページの表示（最新日・7日/28日合計・前期比・7日移動平均チャート）
- 普及指標の追加（2026-11-29）：npm に Claude Agent SDK、PyPI（`anthropic`・`claude-agent-sdk`、pypistats）、Homebrew の直近30日インストール数（`claude-code`・デスクトップアプリ `claude`）、GitHub Star 数（`claude-code`・`skills`・`claude-code-action`）。Homebrew・GitHub は取得日ごとの値（`measure: "snapshot"`）で、7日・28日前との差を表示する。Technology ページを「配布・インストール」「開発者の関心（GitHub）」に分けた。ネイティブインストーラ・デスクトップアプリ公式配布・Skill 利用度は公開データがないため `planned` に blocked として記録
- Anthropic 公式ニュースの自動収集（2026-11-29）：RSS がないため sitemap.xml から新しい `/news/` 記事を見つけ、記事ページのメタ情報からタイトル・公開日を取得して `data/news.json` に保存（本文は保存しない）。Events ページに「Anthropic 公式ニュース（自動収集）」として新しい順に30件表示。初回 267 件
- ニュースタイトルの日本語化（2026-11-29、ROADMAP Phase 3 第1段階）：`news-ja` タスクが Claude API（Haiku 5.5）で英語タイトルを翻訳し、数値の一致などを機械検証してから `data/news-ja.json` に保存。Events ページで日本語タイトル＋「AI翻訳」表示＋原題を併記。GitHub Actions では Workload Identity Federation で認証する（`id-token: write`、翻訳の直前に OIDC トークンを取得）。**Claude Console での WIF 設定と、GitHub Variables（`ANTHROPIC_FEDERATION_RULE_ID` 等）の登録待ちで、未実行**
- GitHub Actions：`daily.yml`（毎日 22:47 UTC に collect → validate → test → check → build → `data/metrics` に変更があればコミット）、`ci.yml`（push/PR で検証）
- 公開（Cloudflare Workers）：設定ファイル・ワークフロー（`wrangler.jsonc`、`deploy.yml`、`daily.yml` の `deploy` ジョブ。デプロイは同時実行グループを共有し、各実行は開始時点の main の最新を公開する。古い内容での上書きも、待機中の実行の置き換えによる取りこぼしも起きない）。公開URLは https://ant-observatory.tariki-code.tokyo（Workers Custom Domain）。Secrets（`CLOUDFLARE_API_TOKEN`・`CLOUDFLARE_ACCOUNT_ID`）と `DEPLOY_ENABLED=true` は 2026-11-28 に設定済みで、同日の手動実行で初回デプロイ済み（公開中）
- 株価ファイルは Git 管理外（`.gitignore`）、CI では Actions キャッシュで保持
- 公開用ビルド（`npm run build:public`）：株価データと計算値を除外し、TradingView の比較チャートと説明に置き換える。`dist/` を自動検査。CI・日次ワークフローは公開用ビルドを使う
- 現在値は両ビルドとも TradingView Symbol Info ウィジェットで表示（Overview・Market）。独自計算値は「○月○日終値時点」と明記して併記
- OGP / Twitter カード：全ページ共通で `public/og-image.jpg`（1200×630）。og:url・og:image は `astro.config.mjs` の `site` から絶対URLを生成（現在は仮のドメイン）
- テスト 101件（Vitest）、`astro check` 0 エラー、ビルド成功
- ライト/ダーク、390px 幅で横スクロールなし

## 未実装・データ待ち
- 分析用株価データ（プロバイダ未確定・APIキー未設定）→ Market の分析値はすべて「未取得」表示
- Technology の残りの指標（OpenRouter・Google Trends・GitHub の依存数・モデル価格/性能・企業導入事例）、Fundamentals / Share Structure の時系列指標（`planned` のみ）
- 公式ニュースの日本語化：第1段階（タイトルの AI 翻訳）は実装済みで WIF 設定待ち。第2段階（短い概要）は訳の品質と費用を見てから
- Daily Brief 生成（Claude Haiku 5.5 で開始する方針を決定。ROADMAP Phase 3 参照）
- ニュースの次の段階：自動収集したニュースからタイムライン（`events.json`）への登録は手動。SEC EDGAR の新規提出書類の監視は Phase 2（Form 4 監視）で扱う
- 収集ログ（`data/collection-log.json`）

## 既知の制約・注意
- `site` の既定値は https://ant-observatory.tariki-code.tokyo。環境変数 `SITE_URL` で上書きできる
- Massive 無料プランの終値は翌日以降に提供される（2026-11-27 分は同日 ET 20:00 時点で未提供）。現在値は TradingView で表示し、独自計算値（騰落率等）だけが1営業日程度遅れることがある。Overview・Market に注記している。提供時刻を確認したら README の取得タイミングを更新する
- npm API は一部の日に0を返す（2026-10-14、10-19、10-20）。集計欠損とみなし null で保存している
- 2026-11-27 22:30 UTC の初回定期実行は開始されなかった（混雑による遅延・取りこぼしと推定。原因は未確定）。毎時0分・30分の集中を避けて 22:47 UTC に変更。収集データに変化がない日は `retrievedAt` も更新せず、コミットしない
- 2026-11-29 に定期実行を平日のみから毎日に変更した。npm の値は土日分もあるため、週末分も翌朝に反映される。株価は土日に新しい値がなく、変化がなければコミット・デプロイは起きない。株価取得を有効にする際は、土日に API を呼ばないか検討する
- 定期実行は main（デフォルトブランチ）上のワークフローだけが対象。develop での変更は main にマージされるまで定期実行に反映されない
- GitHub Actions の定期実行は混雑時に遅れることがある。公開リポジトリでは60日間活動がないと定期実行が自動停止する（日次コミットがあれば継続）
- Homebrew・GitHub の値は毎日1点増えるため、`daily.yml` は通常毎日コミット・デプロイする
- pypistats は IP 単位のレート制限があり、短時間に繰り返すと 429 になる（2026-11-29 に確認）。失敗しても他の指標の収集は続く
- ニュース収集は anthropic.com のページ構造（og:title・article:published_time）に依存する。取得に失敗した記事は保存せず、次回に再試行する
- 2026-11-29 の初回手動実行で WIF のトークン交換が 401 になった。原因はルールの subject の形式：このリポジトリは GitHub の immutable subject（`repo:takafumikobayashi@41223057/ant-observatory@1471618978:ref:refs/heads/main`）を使っており、ID なしの `repo:takafumikobayashi/ant-observatory:...` と一致しなかった。Console のルール修正後に再実行して確認する。ルール修正後も 401 が続き、Console の認証イベントで原因が `workspace_id_required` と判明（ルールが特定のワークスペースに絞られていない場合は `ANTHROPIC_WORKSPACE_ID` が必須）。Variables に Default ワークスペースの ID を登録して認証は成功した（2026-11-29 02:50 UTC）。続いて API が `credit balance is too low`（400）を返したため、API クレジットの購入待ち。`daily.yml` では OIDC トークンの照合用の項目（sub・aud・repository など、署名なしのペイロードのみ）もログに出す
- GitHub の「Re-run jobs」は元のコミットで再実行するため、間に main が進んでいるとデータの push が拒否される（2026-11-29 に発生）。commit ステップで、push が拒否されたら main に rebase して再 push するようにした。データは `HEAD:main` に push するため、collect ジョブは main でのみ実行する（他のブランチから手動実行すると、そのブランチの未マージのコミットが main に入ってしまうため。レビュー指摘）
- `daily.yml` の collect ジョブは `id-token: write` を持つ（WIF 用）。同じジョブで依存パッケージのコードも動くため、Anthropic 側のサービスアカウントは専用ワークスペース・利用上限付きにしておく
- `daily.yml` は main へ直接 push する。ブランチ保護を設定する場合は調整が必要
- ロックアップ解除日は未確認（`null`）。424B4 本文を確認して登録すること
- Alpha Vantage 無料枠は1日25回で、16銘柄の毎日更新では上限に近い（予備扱い）。Massive 無料枠は1分5回で、全銘柄の取得に約3分かかる
- TradingView ウィジェットは外部スクリプト。オフラインでは表示されない（フォールバックリンクあり）
- Astro 7 の `astro preview` はデーモンとして起動する（停止: `npx astro preview stop`）
- npm 12 は依存パッケージの install script を既定でブロックする。現状ビルドに支障なし

## 次の作業候補（優先順）
1. Massive の APIキー取得 → `PRICE_PROVIDER=massive` で初回収集（ANT の取得可否を確認）。公開サイトでの利用は規約上不可（個人利用のみ）
2. 424B4 からロックアップ・株式数・財務データの登録
3. SEC EDGAR 財務データ（XBRL companyfacts）コレクタ
4. イベント候補の半自動収集（Anthropic公式ニュース・EDGAR新着 → 確認待ちリスト）
5. Daily Brief（Claude Haiku 5.5）
