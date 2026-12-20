# 検証レポート（統合版）

- 総項目数: 499（{'theory': 83, 'instrument': 96, 'genre': 72, 'technique': 48, 'ensemble': 36, 'non_western_theory': 30, 'emotion': 30, 'scene': 32, 'character': 20, 'world': 28, 'preset': 24}）
- DR別: {'DR-01': 83, 'DR-02': 282, 'DR-03': 134}
- JSON Schema検証: 合格
- ID重複: なし
- 参照整合性: 関連関係 1292 件、不正参照 0 件
- 出典参照整合性: 不正 0 件 []
- 出典総数: 94、確認方法内訳: {'search_index_only': 48, 'page_body_opened': 12, 'unconfirmed_method': 30, 'official_page_live_verified': 4}
  - official_page_live_verified / page_body_opened = 公式・本文確認、search_index_only = 検索結果のみ（未開封）
- 欠損: plain欠損 0 件 [] / name_en欠損 0 件 / definition欠損 282 件 / source_ids欠損 63 件 / uses欠損 247 件 / DR-03 methods欠損 24 件 ['PRE-001', 'PRE-002', 'PRE-003', 'PRE-004', 'PRE-005', 'PRE-006', 'PRE-007', 'PRE-008', 'PRE-009', 'PRE-010', 'PRE-011', 'PRE-012', 'PRE-013', 'PRE-014', 'PRE-015', 'PRE-016', 'PRE-017', 'PRE-018', 'PRE-019', 'PRE-020']
- 分類整合性: taxonomy_and_relations.json に item_type×category で整理。カテゴリ欠損 0 件
- 日英名称整合性: name_ja欠損 0 件、name_en欠損 0 件。display_name_ja/term_ja/prompt_term_en を分離済み
- 未検証プロンプト: 全 499 項目 ai_verified:false。音楽生成AI実証実験は未実施であり、検証済みではない
- 重複候補（同名）: 5 グループ [{'field': 'name_ja', 'normalized': 'コール&レスポンス', 'ids': ['C-10', 'TEC-045']}, {'field': 'name_ja', 'normalized': '琵琶', 'ids': ['INS-018', 'INS-020']}, {'field': 'name_ja', 'normalized': 'ガムラン', 'ids': ['GEN-020', 'GEN-021']}, {'field': 'name_ja', 'normalized': '恐怖怪異', 'ids': ['EMO-018', 'SCN-025']}, {'field': 'name_en', 'normalized': 'callandresponse', 'ids': ['C-10', 'TEC-045']}]。削除せず possible_duplicate_or_same_concept として相互参照
- 補完: DR-01 plain補完 81 件（plain_sourceで区別）、DR-01ジャンル欄分離 33 件、DR-02出典ID補完 208 件（既存出典一覧の範囲内のみ）
