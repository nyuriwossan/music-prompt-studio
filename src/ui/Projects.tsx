import { useRef, useState } from 'react';
import { useStore, openProject, renameProject, duplicateProject, deleteProject, importProjectJSON, toast, openNewProject, setScreen, loadProjectById } from '../store/store';
import { ask } from '../store/store';
import { exportProject } from '../model/migrate';
import { createProject } from '../model/defaults';
import { generate, designDoc, buildDesign } from '../engine/prompt';
import { getKB } from '../data/kb';
import { download, safeName, Section, copyText } from './common';

export function Projects() {
  const projects = useStore((s) => s.projects);
  const current = useStore((s) => s.project);
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const list = projects.some((p) => p.id === current.id) ? projects : [{ id: current.id, name: current.name, updatedAt: current.updatedAt }, ...projects];
  return (
    <div className="screen projects">
      <Section title="保存プロジェクト" id="list" right={<button type="button" className="btn small" onClick={() => setScreen('start')}>新しく作る</button>}>
        <p className="note">編集内容は自動で端末内に保存されます（外部へは送信しません）。ブラウザのデータを消去すると失われるため、大切なものはJSONで書き出してください。</p>
        <ul className="project-list">
          {list.map((m) => (
            <li key={m.id} className={m.id === current.id ? 'current' : ''}>
              {editing === m.id ? (
                <form
                  className="rename"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (name.trim()) renameProject(m.id, name.trim());
                    setEditing(null);
                  }}
                >
                  <label>
                    <span className="sr-only">新しい名前</span>
                    <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
                  </label>
                  <button className="btn small" type="submit">
                    決定
                  </button>
                </form>
              ) : (
                <div className="pj-info">
                  <strong>{m.name}</strong>
                  {m.id === current.id && <span className="badge gold">編集中</span>}
                  <small>更新：{m.updatedAt.slice(0, 16).replace('T', ' ')}</small>
                </div>
              )}
              <div className="row-actions">
                {m.id !== current.id && (
                  <button type="button" className="btn small primary" onClick={() => openProject(m.id)}>
                    開く
                  </button>
                )}
                <button type="button" className="btn small" onClick={() => (setEditing(m.id), setName(m.name))}>
                  名前変更
                </button>
                <button type="button" className="btn small" onClick={() => duplicateProject(m.id)}>
                  複製
                </button>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    const p = m.id === current.id ? current : loadProjectById(m.id);
                    if (p) download(`${safeName(p.name)}.json`, exportProject(p));
                  }}
                >
                  JSON書き出し
                </button>
                <button
                  type="button"
                  className="btn small danger"
                  onClick={async () => {
                    if (await ask(`「${m.name}」を削除しますか？この操作は元に戻せません。`)) {
                      deleteProject(m.id);
                      toast('削除しました');
                    }
                  }}
                >
                  削除
                </button>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="読み込み・書き出し" id="io">
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            JSONを読み込む
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const r = importProjectJSON(await f.text());
              toast(r.msg);
              e.target.value = '';
            }}
          />
          <button type="button" className="btn" onClick={() => download(`${safeName(current.name)}.json`, exportProject(current))}>
            編集中をJSONで書き出す
          </button>
          <button type="button" className="btn" onClick={() => copyText(exportProject(current)).then((ok) => toast(ok ? 'JSONをコピーしました' : 'コピーできませんでした'))}>
            JSONをコピー
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const kb = getKB();
              download(`${safeName(current.name)}_楽曲設計書.md`, designDoc(kb, current, buildDesign(kb, current)), 'text/markdown');
            }}
          >
            楽曲設計書を保存（テキスト）
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const o = generate(getKB(), current)(current.output.service, current.output.format === 'doc' ? 'service' : current.output.format);
              const t = o.fields.map((f) => `【${f.label}】\n${f.text}`).join('\n\n');
              download(`${safeName(current.name)}_prompt.txt`, t, 'text/plain');
            }}
          >
            プロンプトを保存（テキスト）
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const kb = getKB();
              copyText(designDoc(kb, current, buildDesign(kb, current))).then((ok) => toast(ok ? '楽曲設計書をコピーしました' : 'コピーできませんでした'));
            }}
          >
            楽曲設計書をコピー
          </button>
        </div>
        <PasteImport />
        <p className="note">ファイルのダウンロードができない表示環境（埋め込み表示など）では、「JSONをコピー」と「貼り付けて読み込む」を使ってください。</p>
        <p className="note">JSONには楽器トラック・区間・役割・演奏状態・区間ごとの設定・固定・確認済みの警告などの制作設定をすべて含み、形式のバージョン（version: {current.version}）を記録します。</p>
      </Section>
      <Section title="空のプロジェクト" id="new">
        <button type="button" className="btn" onClick={() => openNewProject(createProject())}>
          空のプロジェクトを作る
        </button>
      </Section>
    </div>
  );
}

function PasteImport() {
  const [text, setText] = useState('');
  return (
    <form
      className="free-input"
      onSubmit={(e) => {
        e.preventDefault();
        const r = importProjectJSON(text);
        toast(r.msg);
        if (r.ok) setText('');
      }}
    >
      <label>
        <span>JSONを貼り付けて読み込む</span>
        <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder='{"format":"music-prompt-studio/project", ...}' />
      </label>
      <button type="submit" className="btn" disabled={!text.trim()}>
        読み込む
      </button>
    </form>
  );
}
