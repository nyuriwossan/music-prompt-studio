import { useEffect, useState } from 'react';
import { subscribeAudio, unlockAudio, playVariants, stopAudio, instrumentAudio, STATUS_LABEL, STATUS_NOTE, setVolume } from '../audio/engine';
import { DEMOS, demosForItem, instrumentVariant, type Demo } from '../audio/demos';
import { getKB, jaName } from '../data/kb';
import { saveSettings, useStore } from '../store/store';

export function useAudioState() {
  const [s, setS] = useState<{ playing: string | null; loading: boolean; step?: number; error?: string }>({ playing: null, loading: false });
  useEffect(() => subscribeAudio(setS), []);
  return s;
}

export function StatusBadge({ insId }: { insId?: string }) {
  const a = instrumentAudio(insId);
  return (
    <span className={`badge audio-${a.status}`} title={STATUS_NOTE[a.status]}>
      {STATUS_LABEL[a.status]}
    </span>
  );
}

export function AuditionButton({ insId, name, small }: { insId: string; name: string; small?: boolean }) {
  const a = instrumentAudio(insId);
  const st = useAudioState();
  const id = `ins:${insId}`;
  const playing = st.playing === id;
  if (a.status === 'none')
    return (
      <div className="audition none">
        <StatusBadge insId={insId} />
        {!small && <span className="note">{STATUS_NOTE.none}</span>}
      </div>
    );
  return (
    <div className="audition">
      <button
        type="button"
        className={`btn ${playing ? 'stop' : 'play'} ${small ? 'small' : ''}`}
        aria-label={playing ? `${name}の試聴を停止` : `${name}を試聴`}
        onClick={() => {
          if (playing) return stopAudio();
          unlockAudio();
          const v = instrumentVariant(insId, name);
          if (v) playVariants(id, [v]);
        }}
      >
        {playing ? (st.loading ? '読み込み中…' : '■ 停止') : '▶ 試聴'}
      </button>
      <StatusBadge insId={insId} />
      {!small && <span className="note">{a.label}</span>}
      {playing && st.error && <span className="error-text">{st.error}</span>}
    </div>
  );
}

export function DemoButtons({ kbId }: { kbId: string }) {
  const demos = demosForItem(kbId);
  if (!demos.length) return null;
  return (
    <div className="demo-buttons">
      {demos.map((d) => (
        <DemoPlayer key={d.id} demo={d} compact />
      ))}
    </div>
  );
}

export function DemoPlayer({ demo, compact }: { demo: Demo; compact?: boolean }) {
  const st = useAudioState();
  const id = `demo:${demo.id}`;
  const playing = st.playing === id;
  const variants = demo.variants();
  const play = (only?: number) => {
    unlockAudio();
    playVariants(id + (only !== undefined ? `:${only}` : ''), only !== undefined ? [variants[only]] : variants);
  };
  const anyPlaying = st.playing?.startsWith(id);
  return (
    <div className={`demo ${compact ? 'compact' : ''}`}>
      <div className="demo-head">
        <button type="button" className={`btn ${anyPlaying ? 'stop' : 'play'}`} onClick={() => (anyPlaying ? stopAudio() : play())} aria-label={anyPlaying ? '停止' : `比較試聴：${demo.label}`}>
          {anyPlaying ? (st.loading ? '読み込み中…' : '■ 停止') : '▶ 比較再生'}
        </button>
        <div>
          <strong>{demo.label}</strong>
          {!compact && <p className="note">{demo.plain}</p>}
        </div>
      </div>
      <ol className="variants" aria-label="比較の順番">
        {variants.map((v, i) => (
          <li key={i} className={playing && st.step === i ? 'now' : ''}>
            <button type="button" className="chip" onClick={() => play(i)} aria-label={`${v.label}だけ再生`}>
              {i + 1}. {v.label}
              {playing && st.step === i && <span className="sr-only">（再生中）</span>}
            </button>
          </li>
        ))}
      </ol>
      <p className="note">
        <span className="badge audio-real">実音源</span> {demo.sourceNote}
      </p>
    </div>
  );
}

export function VolumeControl() {
  const v = useStore((s) => s.settings.volume);
  useEffect(() => setVolume(v), [v]);
  return (
    <label className="volume">
      <span>試聴の音量</span>
      <input type="range" min={0} max={1} step={0.05} value={v} onChange={(e) => saveSettings({ volume: +e.target.value })} aria-valuetext={`${Math.round(v * 100)}%`} />
    </label>
  );
}

export function InstrumentCompare() {
  const kb = getKB();
  const avail = kb.byType.instrument.filter((i) => instrumentAudio(i.id).status !== 'none' && !instrumentAudio(i.id).percussive);
  const [sel, setSel] = useState<string[]>(['INS-083', 'INS-005', 'INS-001']);
  const st = useAudioState();
  const playing = st.playing === 'compare';
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 3 ? [...s.slice(1), id] : [...s, id]));
  return (
    <div className="demo">
      <div className="demo-head">
        <button
          type="button"
          className={`btn ${playing ? 'stop' : 'play'}`}
          disabled={!sel.length}
          onClick={() => {
            if (playing) return stopAudio();
            unlockAudio();
            playVariants('compare', sel.map((id) => instrumentVariant(id, jaName(kb.byId.get(id)!))!).filter(Boolean));
          }}
        >
          {playing ? (st.loading ? '読み込み中…' : '■ 停止') : '▶ 同じ旋律で比較'}
        </button>
        <div>
          <strong>楽器の音色を比べる（最大3つ）</strong>
          <p className="note">同じオリジナルの短い旋律を、選んだ楽器で順番に再生します。</p>
        </div>
      </div>
      <ol className="variants">
        {sel.map((id, i) => (
          <li key={id} className={playing && st.step === i ? 'now' : ''}>
            {i + 1}. {jaName(kb.byId.get(id)!)}
          </li>
        ))}
      </ol>
      <div className="choice-row wrap">
        {avail.map((i) => (
          <button key={i.id} type="button" className={`chip ${sel.includes(i.id) ? 'on' : ''}`} aria-pressed={sel.includes(i.id)} onClick={() => toggle(i.id)}>
            {jaName(i)} <small>{STATUS_LABEL[instrumentAudio(i.id).status]}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export function AuditionLab() {
  const groups = [...new Set(DEMOS.map((d) => d.group))];
  return (
    <div className="lab">
      <VolumeControl />
      <p className="note">音が出ない場合：端末の音量、iPhoneの消音（マナー）スイッチを確認してください。試聴は自動では再生されません。</p>
      <InstrumentCompare />
      {groups.map((g) => (
        <div key={g}>
          <h3 className="sub">{g}</h3>
          {DEMOS.filter((d) => d.group === g).map((d) => (
            <DemoPlayer key={d.id} demo={d} />
          ))}
        </div>
      ))}
    </div>
  );
}
