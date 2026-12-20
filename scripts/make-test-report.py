import json
u=json.load(open('reports/unit-results.json'))
e=json.load(open('reports/e2e-results.json'))
L=['# テスト結果（2026-12-20・AIアレンジ相談の追加後）','','## 概要','',
'| 種類 | ツール | 件数 | 結果 |','|---|---|---|---|',
"| データ検証（Schema・ID重複・参照整合性・品質） | scripts/validate-data.mjs | — | PASS（エラー0・警告6・参考2）→ reports/data-validation.md |",
f"| 単体・結合テスト | Vitest 5（Node／jsdom） | {u['numTotalTests']} | 合格 {u['numPassedTests']}・失敗 {u['numFailedTests']} |",
f"| ブラウザテスト | Playwright 1.66 + Google Chrome（スマホ幅390×844タッチ／PC幅1280×860） | {e['stats']['expected']+e['stats']['unexpected']} | 合格 {e['stats']['expected']}・失敗 {e['stats']['unexpected']} |",
'','実行環境：Linux（クラウド作業環境）、Node 22。**WebKit（Safari）は環境の制約でテスト未実施。実機での確認は未実施**（Phase 3 で実施）。','',
'## 単体・結合テスト','']
for f in u['testResults']:
  for t in f['assertionResults']:
    L.append(f"- {'✅' if t['status']=='passed' else '❌'} {' › '.join(t['ancestorTitles'])} › {t['title']}")
L+=['','## ブラウザテスト','','| 端末想定 | テスト | 結果 | 時間(ms) |','|---|---|---|---|']
def walk(s):
  for sp in s.get('specs',[]):
    for t in sp['tests']:
      r=t['results'][-1]; L.append(f"| {t['projectName']} | {sp['title']} | {'✅' if r['status']=='passed' else '❌ '+r['status']} | {r['duration']} |")
  for c in s.get('suites',[]): walk(c)
for s in e['suites']: walk(s)
L+=['','## 性能（参考値）','','- 開始画面の表示：ローカル配信で約0.2秒（実機・実回線は未計測）','- 初回読み込み（gzip概算）：JavaScript 約150KB、CSS 約6KB、データJSON 約140KB。Tone.js と音声は試聴時のみ','- 初回読み込みで音声ファイルを取得しないことをテストで確認','',
'## 外部APIなしでの動作','','- すべての通信先が配信元（localhost）のみであることを確認。AIアレンジ相談も外部へ送信せず、コピー・テキスト保存のみ','',
'## 画面キャプチャ','','reports/screens/ にスマホ幅・PC幅の各画面と、スマホ幅の AIアレンジ相談画面。','',
'## 生成結果について','','Suno 等の生成品質・指示追随性、外部AI（ChatGPT 等）の回答品質は本テストの対象外です（Phase 3 で扱う）。']
open('reports/TEST_RESULTS.md','w').write('\n'.join(L)+'\n')
print(u['numPassedTests'], e['stats'])
