# PROGRESS — 実装状況・残課題

最終更新: 2026-11-28（日次ワークフロー調整）

## 実装済み
- Astro 7 静的サイト 8ページ（Overview, Market, Events, Technology, Fundamentals, Share Structure, Daily Brief, About）
- TradingView Advanced Chart（NASDAQ:ANT）・Market Quotes（分類別）。テーマ切替に追従
- 比較ユニバース 16銘柄・分類・公式に確認できた関係（同時私募の引受先）
- 相対パフォーマンス（Lightweight Charts）：基準日変更・分類フィルタ・イベントマーカー。データ未取得時は空状態＋「SAMPLE · 架空データ」明示のUIプレビュー
- イベントタイムライン：公式発表6件（S-1非公開提出〜IPOクロージング）、分類フィルタ、イベント後リターン表（ビルド時算出）、分類別集計表
- 分析関数：指数化、騰落率、ドローダウン、超過リターン、相関マトリクス、イベント後リターン、要約統計、出来高異常
- JSON Schema 8種 + 整合性検証（出典ID、銘柄ID、サンプル混入拒否、測定値の出典必須）
- 収集インターフェース：`PriceProvider`、`none`（既定）、Alpha Vantage アダプタ、マージ保存
- npm ダウンロード数コレクタ（`@anthropic-ai/claude-code`・`@anthropic-ai/sdk`、2025-01-01〜、差分取得・欠測を null で保存）と Technology ページの表示（最新日・7日/28日合計・前期比・7日移動平均チャート）
- GitHub Actions：`daily.yml`（平日 22:47 UTC に collect → validate → test → check → build → `data/metrics` に変更があればコミット）、`ci.yml`（push/PR で検証）
- 株価ファイルは Git 管理外（`.gitignore`）、CI では Actions キャッシュで保持
- テスト 54件（Vitest）、`astro check` 0 エラー、ビルド成功
- ライト/ダーク、390px 幅で横スクロールなし

## 未実装・データ待ち
- 分析用株価データ（プロバイダ未確定・APIキー未設定）→ Market の分析値はすべて「未取得」表示
- Technology の npm 以外の指標、Fundamentals / Share Structure の時系列指標（`planned` のみ）
- Daily Brief 生成（Claude Haiku 5.5 で開始する方針を決定。ROADMAP Phase 3 参照）
- ニュース自動収集
- デプロイ（Cloudflare Pages 等）。公開方針の確定後に追加
- 収集ログ（`data/collection-log.json`）

## 既知の制約・注意
- npm API は一部の日に0を返す（2026-10-14、10-19、10-20）。集計欠損とみなし null で保存している
- 2026-11-27 22:30 UTC の初回定期実行は開始されなかった（混雑による遅延・取りこぼしと推定。原因は未確定）。毎時0分・30分の集中を避けて 22:47 UTC に変更。収集データに変化がない日は `retrievedAt` も更新せず、コミットしない
- 定期実行は main（デフォルトブランチ）上のワークフローだけが対象。develop での変更は main にマージされるまで定期実行に反映されない
- GitHub Actions の定期実行は混雑時に遅れることがある。公開リポジトリでは60日間活動がないと定期実行が自動停止する（日次コミットがあれば継続）
- `daily.yml` は main へ直接 push する。ブランチ保護を設定する場合は調整が必要
- ロックアップ解除日は未確認（`null`）。424B4 本文を確認して登録すること
- Alpha Vantage 無料枠はリクエスト上限が小さく、16銘柄を毎日更新すると上限に近い。再配布条件も要確認
- TradingView ウィジェットは外部スクリプト。オフラインでは表示されない（フォールバックリンクあり）
- Astro 7 の `astro preview` はデーモンとして起動する（停止: `npx astro preview stop`）
- npm 12 は依存パッケージの install script を既定でブロックする。現状ビルドに支障なし

## 次の作業候補（優先順）
1. 株価プロバイダの規約確認・確定 → `npm run collect` で初回収集
2. 424B4 からロックアップ・株式数・財務データの登録
3. SEC EDGAR 財務データ（XBRL companyfacts）コレクタ
4. イベント候補の半自動収集（Anthropic公式ニュース・EDGAR新着 → 確認待ちリスト）
5. Daily Brief（Claude Haiku 5.5）
