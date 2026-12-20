// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { loadTestKB } from './helpers';
import { refFromItem } from '../../src/data/kb';

describe('ストア：Undo/Redo・自動保存・読み込み', () => {
  let store: typeof import('../../src/store/store');
  let ops: typeof import('../../src/model/ops');
  beforeAll(async () => {
    loadTestKB();
    store = await import('../../src/store/store');
    ops = await import('../../src/model/ops');
    store.resetStore();
  });
  it('編集・元に戻す・やり直す', () => {
    const kb = loadTestKB();
    store.update((d) => ops.addTrack(d, refFromItem(kb.byId.get('INS-083')!), 'lead'));
    store.update((d) => ops.addTrack(d, refFromItem(kb.byId.get('INS-003')!), 'bass'));
    expect(store.getState().project.tracks.length).toBe(2);
    store.undo();
    expect(store.getState().project.tracks.length).toBe(1);
    store.redo();
    expect(store.getState().project.tracks.length).toBe(2);
  });
  it('連続入力はまとめて1回分の履歴にする', () => {
    const n = store.getState().past.length;
    store.update((d) => (d.global.free = 'a'), { coalesce: 'free' });
    store.update((d) => (d.global.free = 'ab'), { coalesce: 'free' });
    expect(store.getState().past.length).toBe(n + 1);
  });
  it('自動保存（端末内）と複数プロジェクト・JSON読み込み', async () => {
    vi.useFakeTimers();
    store.update((d) => (d.name = '保存テスト'));
    vi.advanceTimersByTime(600);
    vi.useRealTimers();
    const id = store.getState().project.id;
    expect(JSON.parse(localStorage.getItem(`mps:p:${id}`)!).name).toBe('保存テスト');
    expect(store.getState().projects.some((p) => p.id === id)).toBe(true);
    const json = JSON.stringify(store.getState().project);
    const r = store.importProjectJSON(json);
    expect(r.ok).toBe(true);
    expect(store.getState().project.id).not.toBe(id);
    expect(store.getState().project.tracks.length).toBe(2);
    store.duplicateProject(id);
    expect(store.getState().projects.length).toBe(3);
    store.deleteProject(id);
    expect(store.getState().projects.some((p) => p.id === id)).toBe(false);
    expect(store.importProjectJSON('{bad').ok).toBe(false);
  });
});
