<p align="center"><img src="public/icons/icon-512.png" width="160" alt="音楽プロンプト工房のアイコン"></p>

# 音楽プロンプト工房 — Music Prompt Studio v1.0.0

> 専門家の知識を、素人でも。――あなたも作曲家にならないか。

感情・情景・楽器・音色・楽曲展開を選ぶだけで、専門的な音楽設計と音楽生成AI向けプロンプトを作る静的Webアプリです。音符を入力するDAWではなく、**音楽的な意図を時間軸に並べる「プロンプト版DAW」**です。

- 完全無料・アカウント登録不要・外部AI API不要・サーバー処理不要（GitHub Pages で配信できる静的サイト）
- 制作データは端末内（localStorage）にのみ保存し、外部に送信しない
- 日本語UI／日本語・英語・サービス別（Suno ほか）のプロンプト出力
- スマートフォン・タブレット・PC対応（iPhone Safari を重視した設計。実機確認は Phase 3）

**公開URL：https://nyuriwossan.github.io/music-prompt-studio/**

## 状態

v1.0.0 正式公開版。iPhone のホーム画面に追加すると、アプリアイコンで起動できます（Safari の共有メニュー →「ホーム画面に追加」）。

既知の制約（実機未確認・生成実験未実施など）は `docs/LIMITATIONS.md` を参照してください。

## 主な機能

| 画面 | 内容 |
|---|---|
| 基本設定 | 用途・感情・情景・世界観・使用場面・キャラクター・ジャンル・テンポ・歌声・構成テンプレート・時間/ループ・除外・自由設定・専門設定・おすすめ設計・ランダム生成 |
| 楽器ライブラリ | 統合DBの96楽器（チェック｜名前｜詳細）。日英名・別名・分類・役割・感覚語で検索。詳細は折りたたみ。試聴 |
| 楽器構成エディター | 縦＝楽器トラック、横＝区間の表（DAW風）。演奏/休止・役割・独奏/合奏/復元・主旋律の受け渡し・区間ごとの詳細設定。区間ごと表示・役割別編成表示 |
| 楽曲構成エディター | 区間の追加・削除・複製・改名・並べ替え・継承/上書き/解除・前区間コピー・接続方法・盛り上がりの可視化・区間ごとの歌詞 |
| 時間・ループ | 長さ（プリセット・分秒）、区間時間の概算表、ループ方式と範囲の可視化、イントロ・終わり方、矛盾警告 |
| 音楽知識辞典 | 統合DB 499項目の検索・詳細・関連項目・出典と確認状況・制作中の楽曲へ追加。試聴ラボ（楽器・テンポ・拍子・リズム・音階・コード・奏法・強弱の比較試聴） |
| プロンプト出力 | Suno／汎用英語／汎用日本語／Udio／Stable Audio／Eleven Music／Lyria 4／MusicGen／その他。7形式（サービス別・英語自然言語・英語タグ・日本語・短縮・詳細・楽曲設計書）。文字数・上限変更・省略一覧・変換ログ・矛盾チェック |
| 保存プロジェクト | 自動保存・複数プロジェクト・名前変更・複製・削除・JSON書き出し/読み込み/コピー/貼り付け・テキスト出力 |
| 使い方・設定 | 使い方・モード・テーマ（自動/ライト/ダーク）・音量・データの信頼性・ライセンス |

## 開発

```bash
npm ci
npm run dev          # 開発サーバー
npm run build        # データ生成 → データ検証 → 本番ビルド（dist/）
npm run validate     # データ検証のみ（reports/data-validation.md を出力）
npm test             # 単体・結合テスト（Vitest）
npm run test:e2e     # ブラウザテスト（Playwright。インストール済み Google Chrome を使用）
```

## ディレクトリ

```
data/source/        添付の統合データ（無改変で保持）
data/audio_catalog.json  楽器ごとの試聴区分（実音源/近似/合成/未対応）
data/vsco_manifest.json  切り出した試聴音源と元ファイルの対応
scripts/            build-data.mjs（派生データ生成）, validate-data.mjs（再検証）
public/data/        実行時に読み込むデータ（元JSONのコピー＋派生データ）
public/audio/vsco/  試聴用MP3（VSCO 2 CE、CC0）
public/LICENSES/    ライセンス全文・一覧
src/model/          共通楽曲設計データ（型・既定値・操作・時間・モード・移行・サンプル）
src/engine/         プロンプト変換・矛盾チェック・おすすめ設計・ランダム・記述解析
src/audio/          試聴エンジン（Tone.js 遅延読み込み）・オリジナル試聴フレーズ
src/store/          状態・Undo/Redo・自動保存
src/ui/             画面コンポーネント
tests/unit, tests/e2e
docs/               設計資料・ガイド・要件対応表ほか
reports/            データ検証・テスト結果・画面キャプチャ
```

## 公開（GitHub Pages）

`main` へ push すると `.github/workflows/deploy.yml` がデータ検証・テスト・ビルドを行い、通過した場合のみ `dist/` を `gh-pages` ブランチへ反映します。Pages の公開元は「Deploy from a branch / gh-pages / (root)」です。`vite.config.ts` は `base: './'` のため、サブディレクトリ（`/music-prompt-studio/`）でもそのまま動きます。

## 重要な注意

- 統合データの全プロンプト候補は **ai_verified:false**（音楽生成AIでの実証実験は未実施）。生成AIの指示追随性は保証しません。
- 感情と音楽技法の対応は傾向・慣習的連想であり、断定しません。
- サービス仕様は統合データ DR-04（確認日 2026-12-20）に依拠しています。

## 第三者ライセンス

- 試聴音源：VSCO 2 CE（CC0 1.0）。ライブラリ：React・Tone.js（MIT）。詳細は `public/LICENSES/THIRD_PARTY_LICENSES.md`。

資料：`docs/USER_GUIDE.md`（使い方）、`docs/TECHNICAL_DESIGN.md`（技術設計）、`docs/REQUIREMENTS_MATRIX.md`（要件対応表）、`docs/LIMITATIONS.md`（未実装・制限）、`docs/PHASE3_CHECKLIST.md`（実機確認項目）、`docs/PROJECT_SCHEMA.json`・`docs/PROJECT_DATA_DICTIONARY.md`（共通楽曲設計データ）、`public/LICENSES/THIRD_PARTY_LICENSES.md`（ライセンス）、`reports/TEST_RESULTS.md`、`reports/data-validation.md`、`CHANGELOG.md`。

## 利用条件

- 個人・商用を問わず無料で利用できます。
- 通常の操作で得たプロンプト・文章等の出力物は、自由に編集・加工・公開・配布・再配布・販売・商用利用できます。出力物をもとに制作した作品も公開・販売できます。
- 利用報告・許可申請・クレジット表記は不要です。
- ツールの紹介・公式URLの共有は自由です。
- ツール本体の無断改変・転載・再配布・販売・有料提供、ソースコードの無断転用、内蔵辞書やデータベースの一括抽出・無断転載・転用、内蔵画像・デザイン素材等の無断転用は禁止します。

既存の許諾や第三者の権利・ライセンスについては、それぞれの条件に従ってください。詳細は [LICENSE](./LICENSE) を参照してください。

試聴音源と第三者ライブラリには個別のライセンスが適用されます。 詳細は [第三者ライセンス](./public/LICENSES/THIRD_PARTY_LICENSES.md) を参照してください。
