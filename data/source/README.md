# 音楽プロンプト工房 — 統合知識データベース

DR-01〜DR-04の調査成果物を統合した、Webアプリ実装用知識データベースです。新規大規模調査ではなく、既存データの整理・補完・品質向上が目的です。Webアプリ実装は含みません。

**重要: 音楽生成AIによる実証実験は未実施です。全プロンプト候補は ai_verified:false であり、検証済みではありません。再現性を保証しません。**

## 内容
- 統合知識DB: 499項目（{'theory': 83, 'instrument': 96, 'genre': 72, 'technique': 48, 'ensemble': 36, 'non_western_theory': 30, 'emotion': 30, 'scene': 32, 'character': 20, 'world': 28, 'preset': 24}）
- 分類体系・関連関係: 1292件の個別ID参照（根拠・確信度付き）
- 初心者向け変換ルール: 34件（DR-01 + DR-03統合）
- 音楽設計プリセット: 24件
- サービス別仕様・変換ルール: 独立設定データ（確認日2026-12-20、仕様変更時はここだけ更新）
- 試聴データ・音源ライセンス、データ辞書、出典一覧、検証レポート、未解決事項、変更履歴

## 使い方
1. 初心者モード: emotion/scene/preset/world/character と beginner_design_rules から感覚的希望を選ぶ。
2. 詳細・専門モード: theory/instrument/genre/technique/ensemble/non_western_theory を mode_levels で絞る。
3. related_ids で関連項目を辿り、共通楽曲設計データを組み立てる。
4. service_specs_and_conversion.json の変換ルール・テンプレート・矛盾ルールで各AI向けプロンプトへ変換する。
5. 欠損・未確認は validation_report.md / unresolved_issues.md を参照し、捏造で埋めない。

## ファイル一覧
README.md / integrated_knowledge_database.json・csv / taxonomy_and_relations.json / beginner_design_rules.json / music_design_presets.json / service_specs_and_conversion.json / audition_data.md / knowledge_schema.json / data_dictionary.md / sources.md / validation_report.md / unresolved_issues.md / changelog.md
