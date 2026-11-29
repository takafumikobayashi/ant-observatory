# ROADMAP — 開発計画

## Phase 1：観測基盤（現在）
- [x] プロジェクト基本構成（Astro + TS + JSON Schema + Vitest）
- [x] Overview / 各分析ページの基本レイアウト / About
- [x] TradingView による株価表示・相場一覧
- [x] 関連銘柄（ユニバース）と分類
- [x] 相対パフォーマンス比較チャート（データ待ち・架空プレビュー付き）
- [x] イベントタイムライン（公式IPOイベント6件）
- [x] データ管理用 JSON スキーマと検証
- [x] データ収集の基本インターフェース（Alpha Vantage アダプタ）
- [x] レスポンシブ・ダークモード
- [ ] 株価プロバイダの確定（規約確認）と初回収集
- [x] GitHub Actions による日次収集・検証・ビルド（`daily.yml`。2026-11-29 に毎日実行へ変更）
- [x] ニュース収集（Anthropic公式ニュース：RSSはないため sitemap.xml＋記事ページのメタ情報。タイトル・公開日・リンクのみ）
- [x] Cloudflare Workers へのデプロイ（2026-11-28 初回公開。https://ant-observatory.tariki-code.tokyo）

## Phase 2：成長指標
- [x] npm ダウンロード数（Claude Code・TypeScript SDK・Claude Agent SDK）
- [x] PyPI ダウンロード数（`anthropic`・`claude-agent-sdk`）
- [x] Homebrew インストール数（Claude Code・デスクトップアプリ）
- [x] GitHub Star 数（`claude-code`・`skills`・`claude-code-action`）
- [ ] GitHub の依存数・Issue/PR 活動、モデル価格・性能表
- [ ] S-1 / 424B4 の財務データ登録（売上・利益・CF）
- [ ] 発行済株式数（Class別）・ロックアップ・Form 4 監視
- [ ] 時価総額・PSR

## Phase 3：AI分析
- [ ] 公式ニュースの日本語化（2026-11-29 追加。Daily Brief の前に、Claude API 組み込みの最初の一歩として行う）
  - 第1段階：タイトルの日本語訳（AI翻訳）。Haiku に渡すのは英語タイトルのみ。原題を必ず併記し「AI翻訳」と表示する — **実装済み（2026-11-29）。GitHub Actions は Workload Identity Federation で認証。WIF 設定と初回実行待ち**
  - 第2段階：日本語の短い概要（AI要約）。訳の品質と費用を見てから着手。本文にない数値・日付を含む場合は掲載しない。「AI要約」と表示し原文へリンクする
  - 収集した事実（`data/news.json`）と AI の出力は別ファイル（例：`data/news-ja.json`、記事ID・モデル・生成日時付き）に分けて保存する。記事本文は保存しない
  - 生成は新しい記事の分だけ（過去分は初回に一度）。`ANTHROPIC_API_KEY` を GitHub Secrets に登録する必要がある。モデル切替・検証・費用管理は Daily Brief と共通化する
- [ ] Daily Brief 生成パイプライン（事実収集 → Claude API で解釈候補 → スキーマ検証 → 保存）
  - モデル：Claude Haiku 5.5 で開始（2026-11-28 決定、月数十円の見込み）。`BRIEF_PROVIDER` で差し替え可能にし、検証失敗が多ければ Sonnet に上げる
  - 生成後の機械検証：事実項目は出典ID・計算値を参照していること、本文中の数値がビルド時算出値と一致すること。失敗した日は掲載しない
- [ ] 出来高・値動きの異常検知通知

## Phase 4：独自分析
- [ ] 相関の時系列（ローリング）
- [ ] イベント分類別リターン分析の拡充
- [ ] 企業成長・普及指標と市場評価の乖離分析
- [ ] 英語版
