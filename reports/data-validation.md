# データ検証レポート（実装側で再実行）

- 実行日時: 2026-12-20T07:12:25.417Z
- 結果: **PASS**（エラー 0 / 警告 6 / 参考 2）
- JSON Schema 検証: 合格
- 項目数: 499 {"theory":83,"instrument":96,"genre":72,"technique":48,"ensemble":36,"non_western_theory":30,"emotion":30,"scene":32,"character":20,"world":28,"preset":24}
- ID重複: 知識 0 / ルール 0 / プリセット 0 / 出典 0
- 参照整合性: 関係 1292 件、不正参照 0 件、taxonomy未掲載 0 件
- 出典: 94 件 {"search_index_only":48,"page_body_opened":12,"unconfirmed_method":30,"official_page_live_verified":4}、出典なし項目 63 件
- 欠損: {"definition":282,"uses":247,"source_ids":63,"plain":0}
- plain_source: {"existing":418,"newly_written_paraphrase_from_existing_definition_or_features":81}
- ai_verified:false 項目: 499
- 試聴区分（96楽器）: {"real":21,"approx":4,"synth":4,"none":67}

## エラー
- なし

## 警告（元データの不備。削除・改変せず表示側で扱う）
- [SERVICE_COMPARISON_COPY] Stable Audio の comparison 欄が Udio と完全に同一（転記ミスの可能性）。アプリでは Stable Audio の比較表を表示せず spec_items のみ使用
- [EVIDENCE_LABEL] Suno（最優先）「文字数」は evidence_type=公式 だが本文に第三者情報を含む。アプリでは項目ラベルより本文中の【公式】【第三者】区分を優先して表示
- [EVIDENCE_LABEL] Suno（最優先）「言語」は evidence_type=公式 だが本文に第三者情報を含む。アプリでは項目ラベルより本文中の【公式】【第三者】区分を優先して表示
- [EVIDENCE_LABEL] Eleven Music「見出しなし」は evidence_type=公式 だが本文に第三者情報を含む。アプリでは項目ラベルより本文中の【公式】【第三者】区分を優先して表示
- [TECHNIQUE_DOUJOU] techniques に「同上」表記 3 件（原文のまま保持し、表示時に注記）
- [AUDITION_TABLE] audition_data.md の楽器別表は全96楽器の試聴方法を「VSCO2 CE切り出し」としているが、VSCO 2 CE に収録のない楽器（箏・尺八など）が多い。実装ではリポジトリ実在ファイルで確認した楽器のみ実音源とし、他は近似・合成・未対応と区別

## 参考情報
- [SOURCE_PREFIX] 接頭辞なし出典ID 91 件（初心者ルールはDR-03、サービス仕様はDR-04として解決）
- [PROMPT_EN_TYPE] prompt_en の型が種別により文字列/配列で混在。アプリは prompt_en_list を正とする
