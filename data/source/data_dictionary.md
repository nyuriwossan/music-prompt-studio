# データ辞書

|フィールド|型|定義|
|---|---|---|
|id| string | 一意ID（DR-01: A-01等、DR-02: INS-/GEN-/TEC-/ENS-/NWT-、DR-03: EMO-/SCN-/CHR-/WLD-/PRE-）|
|item_type| string | theory/instrument/genre/technique/ensemble/non_western_theory/emotion/scene/character/world/preset|
|source_dr| string | 由来調査 DR-01〜DR-03（DR-04はサービス仕様側）|
|name_ja / name_en| string/null | 日本語名 / 英語名|
|display_name_ja| string | 初心者向け表示名|
|term_ja| string | 専門用語（日本語）|
|prompt_term_en| string/null | 英語出力用語|
|aliases| string[] | 別名・関連用語|
|category / subcategory| string/null | 分類・下位分類|
|plain| string/null | 初心者向け平易な説明|
|plain_source| string/null | existing=既存 / newly_written_paraphrase_from_existing_definition_or_features=既存内容の言い換えで新規作成 / unconfirmed_missing=欠損・未確認|
|definition| string/null | 専門的定義・説明|
|features/effects/uses/genres| string[] | 特徴 / 印象 / 用途 / 関連ジャンル（独立フィールド）|
|compatible/cautions| string[] | 相性 / 組み合わせ注意点（傾向であり絶対的法則ではない）|
|methods| string[] | 複数の実現方法|
|techniques/roles| string[] | 適した演奏技法 / 楽曲内役割|
|prompt_ja_list/prompt_en_list| string[] | 日本語・英語プロンプト候補（全て未検証）|
|related_ids| string[] | 個別IDでの関連項目（根拠はtaxonomy_and_relations.json）|
|category_refs| string[] | DR-03由来のカテゴリ単位関連（個別ID化できなかったもの）|
|source_ids| string[] | 出典ID（DR-xx-接頭辞付き、sources.md参照）|
|source_id_complemented| bool | 統合時に既存出典一覧範囲内で補完したか|
|evidence_type| string[] | 事実/理論/実証/慣習/文化的連想/経験則/設計提案/未検証仮説等の根拠種別|
|certainty| string/null | 確実性（高/中/低等）|
|mode_levels| string[] | beginner/detailed/expert の利用可能モード|
|ai_verified| false固定 | 音楽生成AI実証実験は未実施。検証済みと誤認しないこと|
