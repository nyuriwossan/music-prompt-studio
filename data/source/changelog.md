# 変更履歴（DR-01〜04 → 統合版）

- 全項目を統合DB（499件）に集約。IDは変更せず保持（衝突なし）。
- 出典IDに DR-xx- 接頭辞を付与（例 S01→DR-01-S01、SRC-01→DR-03-SRC-01）。理由: DR間でIDが重複するため。元のIDは sources.md に保持。
- DR-01 plain欠損 81 件を、既存の定義・特徴の言い換えで補完し plain_source で区別。ジャンル欄への分離 33 件（元のfeaturesは保持、削除なし）。
- DR-02 source_ids欠損のうち 208 件を、既存出典一覧の範囲内でカテゴリ対応により補完（source_id_complemented:true）。DR-03は項目固有の根拠のため補完せず未確認保持。
- display_name_ja / term_ja / prompt_term_en を分離追加。mode_levels（beginner/detailed/expert）を新規付与（設計判断）。
- 関連関係 1292 件を個別IDで新規構築（本文言及・相性・技法・ジャンル等、basis/confidence付き）。DR-03のカテゴリ単位関連は category_refs として保持。
- 重複候補 5 グループを検出し相互参照。項目の削除・統合は行っていない（理由: 同名でも文脈が異なる可能性があり、編集判断が必要なため）。
- サービス仕様（DR-04）は仕様変更対応のため service_specs_and_conversion.json として独立分離。
- 日英名称が1欄に混在していた8件（例 INS-092、GEN-037、A-10）を name_ja/name_en へ分離。理由: 日英名称整合性のため。
- 既存データの削除: なし。変更は上記の追加・接頭辞付与・補完のみ。
- 全プロンプト ai_verified:false を維持。実証実験未実施。
