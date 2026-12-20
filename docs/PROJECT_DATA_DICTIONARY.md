# 共通楽曲設計データ 辞書（Project v1）

スキーマ：`docs/PROJECT_SCHEMA.json`（JSON Schema 2020-12）。統合知識DB自体のデータ辞書は `data/source/data_dictionary.md`。

## 共通の型

| 型 | 定義 |
|---|---|
| Field<T> | `{ m, v?, off? }`。m＝`auto` おまかせ（設計エンジンの提案で埋めてよい・プロンプトに明示しない）／`unset` 指定なし（明示しない・提案でも埋めない）／`none` なし（使わない）／`set` 指定（v が値）／`inherit` 継承（区間で全体値を使う）。off＝true で値を保持したまま出力しない（下位モードでの無効化） |
| Ref | `{ id?, text, en? }`。id は統合DBの項目ID（例 INS-001、EMO-007）。id が無いものは自由入力で、翻訳せず原文のまま出力 |
| Role | lead 主旋律／counter 対旋律／harmony 和声・伴奏／bass 低音／rhythm リズム・打楽器／pad 背景・装飾 |

## Project（最上位）

| フィールド | 型 | 説明 |
|---|---|---|
| format | 固定文字列 | `music-prompt-studio/project` |
| version | 整数 | 保存形式のバージョン（現在1）。移行処理の判定に使う |
| appVersion | 文字列 | 保存したアプリのバージョン |
| id / name | 文字列 | プロジェクトID・名前 |
| createdAt / updatedAt | ISO日時 | 作成・更新日時 |
| global | GlobalSettings | 全体設定 |
| tracks | Track[] | 楽器トラック（楽器構成エディターの縦軸） |
| sections | Section[] | 区間（両エディターの横軸／楽曲構成エディターのカード） |
| cells | {"trackId\|sectionId": Cell} | 楽器×区間の演奏状態。未登録は「演奏・トラックの役割どおり」 |
| locks | {パス: true} | ランダム生成で変更しない項目（`global.emotions`、`tracks`、`structure` など） |
| acks | {矛盾キー: true} | 利用者が「意図的に採用」した警告・エラー |
| output | OutputPrefs | 出力先・形式・利用者が変更した文字数上限・Suno インスト時の Lyrics 方式 |

## GlobalSettings

| フィールド | 型 | 対応する統合DB種別 / 選択肢 |
|---|---|---|
| title | 文字列 | 楽曲タイトル（未入力ならプロジェクト名） |
| purpose | Field<Ref[]> | 用途（アプリ定型語彙＋自由入力） |
| emotions | Field<Ref[]> | emotion。先頭＝主感情、2番目以降＝副 |
| scene | Field<Ref[]> | world のうち時間・季節・天候・自然（表示上の分類） |
| world | Field<Ref[]> | world のうち世界観 |
| usage | Field<Ref[]> | scene（劇伴の使用場面） |
| character | Field<Ref[]> | character |
| genres | Field<Ref[]> | genre |
| ensembleRefs | Field<Ref[]> | ensemble |
| tempoFeel | Field | very_slow / slow / medium / fast / very_fast |
| bpm | Field<number> | 30〜260 |
| meter | Field<string> | 4/4, 3/4, 2/4, 6/8, 12/8, 9/8, 5/4, 7/8, free |
| key | Field<{tonic?, mode}> | mode：major, minor, harmonic_minor, melodic_minor, dorian, phrygian, lydian, mixolydian, aeolian, locrian, pentatonic, yonanuki, miyakobushi, ryukyu, whole_tone, blues |
| scales / harmonyRefs / melody / rhythm / articulation / dynamics / production / form | Field<Ref[]> | theory（A〜G）・non_western_theory |
| harmony | Field<string> | コード進行（ローマ数字） |
| modulation | Field<string> | final_up または自由記述（none＝転調なし） |
| techniques | Field<Ref[]> | technique |
| vocal | VocalSettings | type（instrumental, wordless_voice, wordless_choir, humming, scat, invented_language, lyrics）、voice、range、gender、ensemble、techniques、language、lyrics、useStructureTags |
| structureTemplate | 文字列 | single, two, aba, arc, pop, concerto, loop, free |
| duration | Field<number> | 秒 |
| loop | {type, start?, end?} | none, full, after_intro, range, ambient。range は開始・終了区間ID |
| intro / introSec | Field / 秒 | none, short, long, custom |
| ending | Field | no_cadence, natural, fade_out, grand, lingering, to_start |
| exclusions | Ref[] | 除外したい要素 |
| free | 文字列 | 自由設定（原文出力。固有名詞の可能性があれば確認まで保留） |

## Track

| フィールド | 説明 |
|---|---|
| id | トラックID |
| instrument | Ref（instrument の項目 or 自由入力） |
| role | 全区間の基本役割 |
| settings | technique（Ref[]）、range（low/mid/high/wide）、dynamics（pp〜ff・cresc・dim）、density（sparse/medium/dense）、rhythm、free |

## Section

| フィールド | 説明 |
|---|---|
| id / name | 区間ID・名前 |
| length | {mode: auto/sec/bars/ratio, value}（秒／小節／全体に対する%） |
| s | 区間設定。bpm, tempoFeel, emotions, energy（1〜5）, dynamics, vocal（on/off/choir）, meter, key, chords, techniques, production, ensemble（solo/small/tutti）, free。既定は inherit（energy・ensemble を除く） |
| transition | 次の区間への接続：auto, accel, rit, cresc, dim, add, remove, cut, silence, handoff, reprise, smooth |
| lyrics | 区間の歌詞（歌詞のある曲のとき） |
| tag | 構成タグ（Intro/Verse/Pre-Chorus/Chorus/Bridge/Break/Build/Drop/Instrumental/Outro）。未指定は区間名・テンプレートから推定 |
| soloBackup | 独奏・合奏を設定する前のマスの状態（復元用） |

## Cell

| フィールド | 説明 |
|---|---|
| state | play（演奏）／rest（休止） |
| role | この区間だけの役割（主旋律の受け渡しなど）。未設定ならトラックの役割 |
| settings | この区間だけの演奏設定（Track.settings と同じ項目） |

## 整合性の規則

- トラック・区間を削除すると、その ID を含む cells と soloBackup のエントリを同時に削除する。
- 区間は最低1つ。ループ範囲の区間を削除した場合は先頭・末尾に付け替える。
- 読み込み時（migrate）に、参照先のない cells を整理し、欠けている項目を既定値で補う。新しい version は拒否する。
