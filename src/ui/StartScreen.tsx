import { useRef, useState } from 'react';
import { getKB, jaName } from '../data/kb';
import { createProject } from '../model/defaults';
import { projectFromPreset, SAMPLES } from '../model/samples';
import { openNewProject, openProject, setMode, useStore, importProjectJSON, toast, setScreen } from '../store/store';

export function StartScreen() {
  const kb = getKB();
  const [view, setView] = useState<'top' | 'preset' | 'open'>('top');
  const projects = useStore((s) => s.projects);
  const hasCurrent = useStore((s) => s.settings.lastProjectId);
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="start">
      <header className="start-hero">
        <img className="start-logo" src="./icons/icon-512.png" alt="" width={112} height={112} />
        <h1>
          音楽プロンプト工房
          <small>Music Prompt Studio v1.0.0</small>
        </h1>
        <p className="catch">
          専門家の知識を、素人でも。
          <br />
          ――あなたも作曲家にならないか。
        </p>
        <p className="lead">感情・情景・楽器・楽曲展開を選ぶだけで、音楽設計と音楽生成AI向けのプロンプトを組み立てる、プロンプト版DAW。登録不要・無料・データは端末内だけに保存されます。</p>
      </header>
      {view === 'top' && (
        <div className="start-grid">
          <button
            type="button"
            className="start-card"
            onClick={() => {
              setMode('easy');
              openNewProject(createProject());
            }}
          >
            <strong>かんたんに作る</strong>
            <span>気分や情景を選ぶだけ。専門用語は不要です</span>
          </button>
          <button
            type="button"
            className="start-card"
            onClick={() => {
              setMode('detail');
              openNewProject(createProject(), 'library');
            }}
          >
            <strong>自分で細かく設計する</strong>
            <span>楽器の役割や区間ごとの変化まで設計します</span>
          </button>
          <button type="button" className="start-card" onClick={() => setView('preset')}>
            <strong>プリセットから作る</strong>
            <span>24の音楽設計プリセットと3つのサンプルから</span>
          </button>
          <button type="button" className="start-card" onClick={() => setView('open')}>
            <strong>保存データを開く</strong>
            <span>端末に保存したプロジェクトやJSONファイル</span>
          </button>
        </div>
      )}
      {view === 'preset' && (
        <div className="start-list">
          <button type="button" className="btn ghost" onClick={() => setView('top')}>
            ← 戻る
          </button>
          <h2>機能を理解するためのサンプル</h2>
          <ul className="cards">
            {SAMPLES.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="list-card"
                  onClick={() => {
                    setMode('detail');
                    openNewProject(s.make(kb), 'tracks');
                  }}
                >
                  <strong>
                    サンプル{s.id}：{s.title}
                  </strong>
                  <span>{s.desc}</span>
                </button>
              </li>
            ))}
          </ul>
          <h2>音楽設計プリセット（統合DB 24件）</h2>
          <ul className="cards">
            {kb.presets.map((pr) => (
              <li key={pr.id}>
                <button
                  type="button"
                  className="list-card"
                  onClick={() => {
                    openNewProject(projectFromPreset(kb, pr.id));
                    toast('プリセットから作成しました（設計案・未検証）');
                  }}
                >
                  <strong>{jaName(pr)}</strong>
                  <span>{pr.plain}</span>
                  <small>{pr.definition}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {view === 'open' && (
        <div className="start-list">
          <button type="button" className="btn ghost" onClick={() => setView('top')}>
            ← 戻る
          </button>
          <h2>端末に保存したプロジェクト</h2>
          {projects.length ? (
            <ul className="cards">
              {projects.map((p) => (
                <li key={p.id}>
                  <button type="button" className="list-card" onClick={() => openProject(p.id)}>
                    <strong>{p.name}</strong>
                    <small>更新：{p.updatedAt.slice(0, 16).replace('T', ' ')}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">保存されたプロジェクトはまだありません。</p>
          )}
          <h2>JSONファイルから読み込む</h2>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const r = importProjectJSON(await f.text());
              toast(r.msg);
              e.target.value = '';
            }}
          />
        </div>
      )}
      {hasCurrent && view === 'top' && (
        <p className="start-foot">
          <button type="button" className="link" onClick={() => setScreen('basic')}>
            前回のプロジェクトに戻る
          </button>
        </p>
      )}
      <p className="start-foot note">生成AIによる指示追随性は未検証です。音楽の印象は文化・文脈・個人差により異なります。</p>
    </div>
  );
}
