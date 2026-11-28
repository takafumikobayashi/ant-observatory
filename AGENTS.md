# AGENTS.md — 開発エージェント向けルール

このリポジトリで作業するAIエージェント（Claude Code / Codex 等）と人間の開発者向けのルール。

## 最初に読む
1. `docs/CONCEPT.md`（目的と「しないこと」）
2. `docs/PROGRESS.md`（現状と次の作業）
3. `docs/ARCHITECTURE.md`（構成・データフロー）

## 絶対に守ること
- **架空の事実を作らない。** 未確認の値は `null` にし、UIは「未取得/未確認」と表示する。推測で日付・数値を埋めない。
- **サンプルデータを実データとして扱わない。** `valueKind: "sample"` を `data/prices/` や `data/events.json` に保存しない（検証で失敗する）。画面確認用の架空データは実在銘柄名を使わない。
- **出典を付ける。** 事実・数値には `data/sources.json` に登録した出典IDを付ける。公式IR・SEC EDGAR を優先する。
- **投資助言をしない。** 予測・推奨・売買シグナルを表示しない。因果関係を断定しない。
- **リモートへの push・デプロイ・外部公開は、明示的な指示があるまで行わない。**
- APIキーをコミットしない（`.env` は gitignore 済み、`.env.example` を更新する）。
- **公開用ビルドに株価データ・株価からの計算値を含めない。** 新しい分析表示は `isPublicBuild` で分岐し `data-price-derived` を付ける。デプロイは `npm run build:public` の成果物のみ。

## 作業手順
```bash
npm install
npm run validate   # data/ のスキーマ・整合性検証
npm test           # Vitest
npm run check      # astro check（型）
npm run build      # 静的ビルド（自分用）
npm run build:public  # 公開用ビルド＋dist検査
npm run dev        # http://localhost:4321
```
変更後は `validate`・`test`・`check`・`build`・`build:public` がすべて通ることを確認する。

## 設計ルール
- 収集（`collectors/`）と表示（`src/`）を分離する。ページは `src/lib/data.ts` 経由でのみデータを読む。
- 分析ロジックは `src/lib/analysis.ts` に純粋関数として書き、テストを付ける。
- 派生値（リターン等）は手入力せず、ビルド時に算出する。
- データ形式を変えたら `schemas/`・`src/lib/types.ts`・`scripts/validation.ts` を同時に更新する。
- UI文言は `src/i18n/ja.ts` に置く（将来の英語化のため）。
- 色はCSS変数（`src/styles/global.css`）を使い、ライト/ダーク両方で確認する。

## ドキュメント更新
設計変更・実装の進捗に応じて `docs/PROGRESS.md` を必ず更新する。データソースを追加したら `docs/DATA_SOURCES.md`、計算方法を変えたら `docs/ANALYSIS_METHODS.md` を更新する。
