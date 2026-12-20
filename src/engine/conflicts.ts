// 矛盾チェック。統合データの矛盾ルール C1〜C8（DR-04、設計）に、実装上必要な検査を加える。
// 珍しい組み合わせを一律に禁止しない。エラー／警告／参考を区別し、利用者が意図的に採用（確認済み）にできる。
import type { KB } from '../data/kb';
import { jaName, norm } from '../data/kb';
import type { Project, Conflict, Ref, Field } from '../model/types';
import { isSet } from '../model/defaults';
import { TEMPO_FEELS, TECH_FAMILY, MODES } from '../data/vocab';
import { computeTime } from '../model/time';
import { PROPER_NOUN_RE } from './prompt';
import { effectiveRole, getCell, playingTracks, sectionLeads } from '../model/ops';

/** 主感情と真逆になりやすい組み合わせ（C5 用、設計判断。音楽的に不可能という意味ではない） */
const OPPOSITE: [string, string][] = [
  ['EMO-001', 'EMO-008'], ['EMO-001', 'EMO-020'], ['EMO-004', 'EMO-019'], ['EMO-004', 'EMO-018'], ['EMO-002', 'EMO-020'],
  ['EMO-006', 'EMO-012'], ['EMO-025', 'EMO-004'], ['EMO-026', 'EMO-020'], ['EMO-027', 'EMO-020'], ['EMO-003', 'EMO-021'],
];

const refsOf = (f: Field<Ref[]> | undefined) => (isSet(f) ? f.v : []);

export function checkConflicts(kb: KB, p: Project): Conflict[] {
  const out: Conflict[] = [];
  const g = p.global;
  const add = (c: Conflict) => out.push(c);
  const vocalType = isSet(g.vocal.type) ? g.vocal.type.v : null;
  const instrumental = vocalType === 'instrumental';

  // C1 歌声矛盾
  if (instrumental) {
    if (g.vocal.lyrics.trim() || p.sections.some((s) => (s.lyrics || '').trim()))
      add({ key: 'C1:lyrics', rule: 'C1', level: 'error', msg: '「完全なインストゥルメンタル」なのに歌詞が入力されています', hint: '歌声の種類を「歌詞のある曲」にするか、歌詞を消してください', target: 'basic' });
    const choir = p.tracks.filter((t) => t.instrument.id === 'INS-096');
    if (choir.length) add({ key: 'C1:choir', rule: 'C1', level: 'error', msg: '「完全なインストゥルメンタル」なのに「人の声・合唱」が楽器として編成に入っています', hint: '歌声の種類を「歌詞のない合唱」等にするか、合唱トラックを外してください', target: 'tracks' });
    for (const s of p.sections) if (isSet(s.s.vocal) && s.s.vocal.v !== 'off')
      add({ key: `C1:sec:${s.id}`, rule: 'C1', level: 'error', msg: `区間「${s.name}」で歌声・合唱がオンですが、全体は「完全なインストゥルメンタル」です`, hint: '区間設定と全体設定のどちらかを変更してください', target: 'structure' });
    if (isSet(g.vocal.voice) || isSet(g.vocal.ensemble))
      add({ key: 'C1:voice', rule: 'C1', level: 'warning', msg: 'インストゥルメンタル指定ですが、声質・歌唱人数の指定が残っています（出力には使いません）', target: 'basic' });
  }
  if (vocalType === 'lyrics' && !g.vocal.lyrics.trim() && !p.sections.some((s) => (s.lyrics || '').trim()))
    add({ key: 'X:nolyrics', rule: 'X', level: 'info', msg: '「歌詞のある曲」ですが歌詞が未入力です。歌詞欄は空のまま出力されます（歌詞の自動生成は行いません）', target: 'basic' });

  // C2 除外衝突
  const positives: { label: string; keys: string[] }[] = [];
  const pushPos = (r: Ref, label: string) => positives.push({ label: `${label}「${r.text}」`, keys: [norm(r.text), r.en ? norm(r.en) : '', r.id || ''].filter(Boolean) });
  p.tracks.forEach((t) => pushPos(t.instrument, '楽器'));
  refsOf(g.genres).forEach((r) => pushPos(r, 'ジャンル'));
  refsOf(g.techniques).forEach((r) => pushPos(r, '演奏技法'));
  for (const ex of g.exclusions) {
    const k = [norm(ex.text), ex.en ? norm(ex.en) : '', ex.id || ''].filter(Boolean);
    const hit = positives.find((ps) => ps.keys.some((x) => k.includes(x)));
    if (hit) add({ key: `C2:${ex.id || norm(ex.text)}`, rule: 'C2', level: 'error', msg: `${hit.label}が、指定と除外の両方に入っています`, hint: 'どちらか一方にしてください', target: 'basic' });
    if (!instrumental && vocalType && /vocal|歌声|ボーカル|singing|choir|合唱/i.test(ex.text + (ex.en || '')))
      add({ key: `C2:vocal:${norm(ex.text)}`, rule: 'C2', level: 'error', msg: `歌声を使う設定ですが、除外に「${ex.text}」があります`, target: 'basic' });
  }

  // C3 編成矛盾
  for (const s of p.sections) {
    const playing = playingTracks(p, s.id);
    if (isSet(s.s.ensemble) && s.s.ensemble.v === 'solo' && playing.length > 1)
      add({ key: `C3:solo:${s.id}`, rule: 'C3', level: 'warning', msg: `区間「${s.name}」は「独奏」ですが、${playing.length}つの楽器が演奏中です`, hint: '楽器構成エディターで独奏にする楽器以外を休止にするか、「独奏」を解除してください', target: 'tracks' });
    if (isSet(s.s.ensemble) && s.s.ensemble.v === 'tutti' && playing.length < p.tracks.length)
      add({ key: `C3:tutti:${s.id}`, rule: 'C3', level: 'info', msg: `区間「${s.name}」は「合奏」ですが、休止中の楽器があります`, target: 'tracks' });
  }
  const ens = refsOf(g.ensembleRefs);
  if (ens.some((e) => /ソロ|無伴奏/.test(e.text)) && p.tracks.length >= 4)
    add({ key: 'C3:global', rule: 'C3', level: 'warning', msg: '楽器編成に「ソロ」系を選んでいますが、楽器が4つ以上あります', hint: '区間ごとに編成を分けることを検討してください', target: 'basic' });

  // C4 テンポ矛盾（全体・区間）
  const tempoCheck = (bpm: Field<number>, feel: Field<string>, where: string, key: string) => {
    if (!isSet(bpm) || !isSet(feel)) return;
    const tf = TEMPO_FEELS.find((t) => t.id === feel.v);
    if (tf && (bpm.v < tf.range[0] - 5 || bpm.v > tf.range[1] + 5))
      add({ key, rule: 'C4', level: 'warning', msg: `${where}のBPM ${bpm.v} とテンポ感「${tf.ja}」（目安${tf.range[0]}〜${tf.range[1]}）が一致しません`, hint: 'どちらかに合わせてください（半分・倍のノリを狙う場合は意図的に採用できます）', target: 'basic' });
  };
  tempoCheck(g.bpm, g.tempoFeel as Field<string>, '全体', 'C4:global');
  for (const s of p.sections) {
    tempoCheck(s.s.bpm.m === 'inherit' ? g.bpm : s.s.bpm, (s.s.tempoFeel.m === 'inherit' ? g.tempoFeel : s.s.tempoFeel) as Field<string>, `区間「${s.name}」`, `C4:${s.id}`);
  }
  // 区間接続とテンポ値の衝突
  p.sections.forEach((s, i) => {
    const next = p.sections[i + 1];
    if (!next || s.transition.m !== 'set') return;
    const b1 = isSet(s.s.bpm) ? s.s.bpm.v : isSet(g.bpm) ? g.bpm.v : null;
    const b2 = isSet(next.s.bpm) ? next.s.bpm.v : isSet(g.bpm) ? g.bpm.v : null;
    if (b1 && b2 && s.transition.v === 'accel' && b2 < b1) add({ key: `C4:accel:${s.id}`, rule: 'C4', level: 'warning', msg: `「${s.name}」→「${next.name}」は「徐々にテンポを上げる」ですが、次の区間のBPM（${b2}）の方が遅くなっています`, target: 'structure' });
    if (b1 && b2 && s.transition.v === 'rit' && b2 > b1) add({ key: `C4:rit:${s.id}`, rule: 'C4', level: 'warning', msg: `「${s.name}」→「${next.name}」は「徐々にテンポを落とす」ですが、次の区間のBPM（${b2}）の方が速くなっています`, target: 'structure' });
  });

  // C5 感情矛盾
  const emo = refsOf(g.emotions);
  if (emo.length >= 2) {
    const ids = emo.map((e) => e.id);
    for (const [a, b] of OPPOSITE) {
      if (ids.includes(a) && ids.includes(b)) {
        const ia = kb.byId.get(a);
        const ib = kb.byId.get(b);
        add({ key: `C5:${a}:${b}`, rule: 'C5', level: 'warning', msg: `感情「${ia ? jaName(ia) : a}」と「${ib ? jaName(ib) : b}」は方向が逆になりやすい組み合わせです`, hint: '先頭（主感情）と2番目以降（副感情）の順で強弱が付きます。区間ごとに分けることもできます。混合感情を狙うなら意図的に採用してください', target: 'basic' });
      }
    }
  }

  // C6 調性矛盾（簡易判定：ローマ数字の主和音の大小）
  const keyCheck = (key: Field<{ mode: string }>, chords: Field<string>, where: string, k: string) => {
    if (!isSet(key) || !isSet(chords)) return;
    const first = chords.v.trim().split(/[\s\-–—→,、]+/)[0] || '';
    const minorish = ['minor', 'harmonic_minor', 'melodic_minor', 'dorian', 'phrygian', 'aeolian', 'locrian', 'miyakobushi'].includes(key.v.mode);
    if (/^I$/.test(first) && minorish) add({ key: k, rule: 'C6', level: 'warning', msg: `${where}：調性は短調系ですが、コード進行が長調の主和音「I」から始まっています`, hint: '短調の主和音は小文字「i」で表すのが一般的です', target: 'basic' });
    if (/^i$/.test(first) && key.v.mode === 'major') add({ key: k, rule: 'C6', level: 'warning', msg: `${where}：調性は長調ですが、コード進行が短調の主和音「i」から始まっています`, target: 'basic' });
  };
  keyCheck(g.key as any, g.harmony, '全体', 'C6:global');
  for (const s of p.sections) keyCheck((s.s.key.m === 'inherit' ? g.key : s.s.key) as any, s.s.chords.m === 'inherit' ? g.harmony : s.s.chords, `区間「${s.name}」`, `C6:${s.id}`);

  // C7 長さ矛盾（歌詞量の目安）
  const lyricLen = (g.vocal.lyrics + p.sections.map((s) => s.lyrics || '').join('')).replace(/\[[^\]]*\]|\s/g, '').length;
  if (vocalType === 'lyrics' && lyricLen && isSet(g.duration)) {
    const perSec = lyricLen / g.duration.v;
    if (perSec > 8) add({ key: 'C7:long', rule: 'C7', level: 'warning', msg: `歌詞量（約${lyricLen}字）に対して楽曲時間が短めです（目安のみ・保証なし）`, target: 'time' });
    if (perSec < 0.4) add({ key: 'C7:short', rule: 'C7', level: 'info', msg: `楽曲時間に対して歌詞が少なめです（間奏が長くなる可能性。目安のみ）`, target: 'time' });
  }

  // C8 固有名詞（実在アーティスト・既存曲の指定）
  const freeTexts = [g.free, ...p.sections.map((s) => (isSet(s.s.free) ? s.s.free.v : ''))].join('\n');
  if (PROPER_NOUN_RE.test(freeTexts))
    add({ key: 'C8:free', rule: 'C8', level: 'warning', msg: '自由設定に、実在のアーティストや既存曲を指す表現がある可能性があります（確認するまで出力を保留）', hint: 'ジャンル・年代・編成・唱法などの一般的な特徴に置き換えることを推奨します（一部サービスでは拒否されるとの報告【第三者 DR-04-S22】）', target: 'basic' });

  // ループと終わり方
  const loop = isSet(g.loop.type) ? g.loop.type.v : null;
  const ending = isSet(g.ending) ? g.ending.v : null;
  if (loop && loop !== 'none' && ending === 'fade_out') add({ key: 'X:loop_fade', rule: 'X', level: 'warning', msg: 'ループ設定と「フェードアウト」は両立しにくい組み合わせです', hint: 'ループ素材として使う場合は「冒頭へ自然につなぐ」や「明確な終止なし」が向いています', target: 'time' });
  if (loop && loop !== 'none' && ending === 'grand') add({ key: 'X:loop_grand', rule: 'X', level: 'warning', msg: 'ループ設定と「壮大な終止」は両立しにくい組み合わせです（継ぎ目が目立ちやすい）', target: 'time' });
  if (loop === 'none' && ending === 'to_start') add({ key: 'X:noloop_tostart', rule: 'X', level: 'info', msg: '「ループなし」ですが、終わり方が「冒頭へ自然につなぐ」です', target: 'time' });
  if (loop === 'range') {
    const si = p.sections.findIndex((s) => s.id === g.loop.start);
    const ei = p.sections.findIndex((s) => s.id === g.loop.end);
    if (si < 0 || ei < 0) add({ key: 'X:loop_range_missing', rule: 'X', level: 'error', msg: 'ループ範囲の開始・終了区間が設定されていません', target: 'time' });
    else if (si > ei) add({ key: 'X:loop_range_order', rule: 'X', level: 'error', msg: 'ループ範囲の開始区間が終了区間より後ろにあります', target: 'time' });
  }
  if (loop === 'after_intro' && p.sections.length < 2) add({ key: 'X:loop_intro', rule: 'X', level: 'warning', msg: '「イントロ後のメイン部分のみループ」には区間が2つ以上必要です', target: 'structure' });
  if (isSet(g.intro) && g.intro.v === 'none' && /イントロ|導入/.test(p.sections[0]?.name || '')) add({ key: 'X:intro_none', rule: 'X', level: 'info', msg: `イントロ「なし」ですが、最初の区間名が「${p.sections[0].name}」です`, target: 'time' });

  // 楽曲時間の整合性
  const tp = computeTime(p);
  for (const i of tp.issues) add({ key: `T:${i.code}`, rule: 'TIME', level: i.level, msg: i.msg, target: 'time' });

  // 主旋律の担当が休止
  if (p.tracks.length) {
    for (const s of p.sections) {
      const playing = playingTracks(p, s.id);
      if (!playing.length) {
        add({ key: `X:silent:${s.id}`, rule: 'X', level: 'warning', msg: `区間「${s.name}」はすべての楽器が休止しています`, hint: '静寂を意図する場合は意図的に採用できます', target: 'tracks' });
        continue;
      }
      const leadsAll = p.tracks.filter((t) => effectiveRole(p, t, s.id) === 'lead');
      const leadsPlaying = sectionLeads(p, s.id);
      if (leadsAll.length && !leadsPlaying.length)
        add({ key: `X:lead_rest:${s.id}`, rule: 'X', level: 'warning', msg: `区間「${s.name}」で主旋律の担当（${leadsAll.map((t) => t.instrument.text).join('・')}）が休止しています`, hint: '主旋律を別の楽器へ受け渡すか、意図的に旋律なしにする場合は採用してください', target: 'tracks' });
      if (leadsPlaying.length > 2) add({ key: `X:many_leads:${s.id}`, rule: 'X', level: 'info', msg: `区間「${s.name}」で主旋律の担当が${leadsPlaying.length}つあります（ユニゾン等の意図がなければ整理を推奨）`, target: 'tracks' });
    }
  }

  // 区間設定と全体設定の衝突（感情・拍子）
  for (const s of p.sections) {
    if (isSet(s.s.meter) && isSet(g.meter) && s.s.meter.v !== g.meter.v)
      add({ key: `X:meter:${s.id}`, rule: 'X', level: 'info', msg: `区間「${s.name}」は拍子を${s.s.meter.v}に変更しています（全体は${g.meter.v}）。拍子の切替は生成AIで再現されにくい可能性があります（未検証）`, target: 'structure' });
  }

  // 楽器と演奏技法の不適合（目安）
  const techCheck = (insId: string | undefined, techs: Ref[] | undefined, where: string, key: string) => {
    if (!insId || !techs?.length) return;
    const ins = kb.byId.get(insId);
    if (!ins) return;
    for (const tr of techs) {
      const tech = tr.id ? kb.byId.get(tr.id) : null;
      if (!tech || !tech.subcategory) continue;
      const fams = tech.subcategory.split('/').flatMap((f) => TECH_FAMILY[f] || TECH_FAMILY[tech.subcategory!] || []);
      if (!fams.length || /全般/.test(tech.subcategory)) continue;
      if (!fams.includes(ins.category || '')) add({ key: `X:tech:${key}:${tech.id}`, rule: 'X', level: 'warning', msg: `${where}：演奏技法「${jaName(tech)}」（${tech.subcategory}向け）は「${jaName(ins)}」（${ins.category}）では一般的でない可能性があります`, hint: '特殊奏法・比喩として意図的に使う場合は採用できます', target: 'tracks' });
    }
  };
  for (const t of p.tracks) {
    techCheck(t.instrument.id, t.settings.technique, `楽器「${t.instrument.text}」`, t.id);
    for (const s of p.sections) {
      const c = getCell(p, t.id, s.id);
      techCheck(t.instrument.id, c.settings?.technique, `「${t.instrument.text}」×「${s.name}」`, `${t.id}:${s.id}`);
    }
  }

  // 調の指定に主音がない（参考）
  if (isSet(g.key) && !g.key.v.tonic && !['pentatonic', 'yonanuki', 'miyakobushi', 'ryukyu', 'whole_tone', 'blues'].includes(g.key.v.mode)) {
    const m = MODES.find((x) => x.id === g.key.v!.mode);
    add({ key: 'X:key_tonic', rule: 'X', level: 'info', msg: `調性「${m?.ja}」の主音（C・D など）が未指定です。旋法の性格だけを伝えます`, target: 'basic' });
  }
  return out;
}

export const LEVEL_LABEL = { error: 'エラー', warning: '警告', info: '参考' } as const;
