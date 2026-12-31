import { useStore, saveSettings, setScreen } from '../store/store';
import { getKB } from '../data/kb';
import { Section, Disclosure } from './common';
import { VolumeControl } from './Audio';
import { MODE_LABEL } from '../model/modes';
import type { UiMode } from '../model/types';

export function HelpScreen() {
  const settings = useStore((s) => s.settings);
  const kb = getKB();
  const v = kb.validation;
  const audio = kb.audio;
  const counts = { real: 0, approx: 0, synth: 0, none: 0 } as Record<string, number>;
  for (const it of kb.byType.instrument) counts[audio.instruments[it.id]?.status || 'none']++;
  return (
    <div className="screen help-screen">
      <Section title="使い方" id="howto">
        <ol className="steps">
          <li>
            <strong>基本設定</strong>：用途・感情・情景・ジャンル・テンポ・歌声を選びます。迷ったら「おすすめ音楽設計」で方向性の違う案を見られます。
          </li>
          <li>
            <strong>楽器ライブラリ</strong>：96種類の楽器から選びます。「詳細」で説明と試聴（対応楽器のみ）。
          </li>
          <li>
            <strong>楽器構成エディター</strong>（こだわり以上）：縦が楽器、横が区間の表で、どこで誰が演奏し、誰が主旋律かを決めます。
          </li>
          <li>
            <strong>楽曲構成エディター</strong>（こだわり以上）：区間ごとのテンポ・感情・盛り上がり・接続方法を設計します。2つのエディターは同じデータなので常に同期しています。
          </li>
          <li>
            <strong>時間・ループ</strong>：長さ・ループ・イントロ・終わり方。
          </li>
          <li>
            <strong>プロンプト出力</strong>：Suno・汎用英語・汎用日本語などへ変換し、コピーして音楽生成AIに貼り付けます。
          </li>
        </ol>
        <p className="note">このアプリは音符を入力して作曲するソフトではなく、音楽的な意図を時間軸に並べてプロンプトにする「プロンプト版DAW」です。楽曲の生成は各音楽生成AIで行います。</p>
      </Section>
      <Section title="設定" id="settings">
        <div className="field">
          <span className="field-label">操作モード</span>
          <div className="choice-row">
            {(['easy', 'detail', 'expert'] as UiMode[]).map((m) => (
              <button key={m} type="button" className={`chip ${settings.mode === m ? 'on' : ''}`} aria-pressed={settings.mode === m} onClick={() => saveSettings({ mode: m })}>
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
          <p className="note">かんたん：専門用語なしで選ぶ／こだわり：役割・区間・BPM・接続／専門：拍子・調性・和声・技法・音響・区間の秒数や小節数。モードを変えても設定は消えません。</p>
        </div>
        <div className="field">
          <span className="field-label">表示テーマ</span>
          <div className="choice-row">
            {(
              [
                ['auto', '端末に合わせる'],
                ['light', 'ライト'],
                ['dark', 'ダーク'],
              ] as const
            ).map(([t, l]) => (
              <button key={t} type="button" className={`chip ${settings.theme === t ? 'on' : ''}`} aria-pressed={settings.theme === t} onClick={() => saveSettings({ theme: t })}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <VolumeControl />
        <button type="button" className="btn" onClick={() => setScreen('start')}>
          開始画面を表示
        </button>
      </Section>
      <Section title="データと信頼性について" id="data">
        <ul className="plain-list">
          <li>統合知識DB：{kb.items.length}項目、関連関係 {kb.relations.length}件、初心者向け変換ルール {kb.rules.length}件、プリセット {kb.presets.length}件、出典 {kb.sources.size}件。</li>
          <li>データ検証（実装側で再実行）：{v ? `${v.result}（${v.checked_at?.slice(0, 10)}）` : '—'}。Schema・ID重複・参照整合性を確認。</li>
          <li>音楽生成AIによる実証実験は未実施です。すべてのプロンプト候補は「未検証（ai_verified:false）」で、再現性を保証しません。</li>
          <li>出典は「本文確認済み」「検索結果のみ（本文未確認）」などの確認状況を辞典の各項目に表示します。出典IDのない項目は未確認として扱います。</li>
          <li>感情と音楽技法の対応は傾向・慣習的連想であり、一対一で断定するものではありません。</li>
          <li>サービス仕様は統合データ（DR-04、確認日2026-12-20）に基づきます。各サービスの仕様は変わる可能性があります。</li>
        </ul>
        {v?.warnings?.length > 0 && (
          <Disclosure summary={`元データで検出した注意点（${v.warnings.length}件）`}>
            <ul className="plain-list">
              {v.warnings.map((w: any, i: number) => (
                <li key={i}>
                  <span className="badge mono">{w.code}</span> {w.msg}
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
      </Section>
      <Section title="試聴について" id="audio">
        <ul className="plain-list">
          <li>
            実音源 {counts.real}・近似音源 {counts.approx}・合成音源 {counts.synth}・試聴未対応 {counts.none}（96楽器中）。適切な音源がない楽器は、別の楽器の音で代用しません。
          </li>
          <li>実音源は VS Chamber Orchestra: Community Edition（VSCO 2 CE、CC0 1.0）から短く切り出したものです。</li>
          <li>試聴フレーズはこのアプリのためのオリジナルの短い音型です。既存の楽曲は使っていません。</li>
          <li>音源は試聴ボタンを押したときに読み込みます。自動再生はしません。iPhoneでは消音（マナー）スイッチがオンだと音が出ない場合があります。</li>
        </ul>
      </Section>
      <Section title="プライバシー" id="privacy">
        <p>アカウント登録は不要です。制作データは端末のブラウザ内（localStorage）にのみ保存され、外部に送信しません。外部のAI APIも使用しません。</p>
      </Section>
      <Section title="ライセンス・クレジット" id="license">
        <p data-tool-terms="1.0">個人・商用利用OK／出力物の配布・販売OK／クレジット不要<br />ツール本体の無断改変・再配布・販売・転用は禁止。試聴音源と第三者ライブラリには個別のライセンスが適用されます。<br /><a href="./terms.html">詳しい利用条件</a></p>
        <ul className="plain-list">
          <li>
            試聴音源：{audio.source.name}（{audio.source.license}）— {audio.source.credit}{' '}
            <a href={audio.source.repository} target="_blank" rel="noopener noreferrer">
              リポジトリ
            </a>
          </li>
          <li>Tone.js（MIT License, © Yotam Mann）— 試聴の再生に使用</li>
          <li>React（MIT License, © Meta Platforms, Inc. and affiliates）</li>
          <li>統合知識データ：開発者による調査成果物（DR-01〜DR-04）を統合したもの。外部資料は要約と出典URLのみを収録（出典は辞典の各項目に表示）</li>
          <li>アプリアイコン：開発者提供の画像</li>
        </ul>
        <p className="note">ライセンス全文は配布物の LICENSES ディレクトリ（THIRD_PARTY_LICENSES.md）に同梱しています。ライセンスの解釈は法的助言ではありません。</p>
      </Section>
      <p className="note center">音楽プロンプト工房 — Music Prompt Studio v1.0.0</p>
    </div>
  );
}
