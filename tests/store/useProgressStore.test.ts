// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'janstep-progress';
const load = async () => {
  vi.resetModules();
  return (await import('../../src/store/useProgressStore')).useProgressStore;
};
beforeEach(() => localStorage.clear());

describe('useProgressStore', () => {
  it('初期値', async () => {
    expect((await load()).getState()).toMatchObject({
      clearedStages: [], yakuCounts: {}, assistLevel: 'full', showBadge: true,
    });
  });
  it('変更が保存され、再読み込み後も残る', async () => {
    const s = await load();
    s.getState().clearStage(2);
    s.getState().clearStage(1);
    s.getState().clearStage(2);
    s.getState().recordYaku(['riichi', 'dora', 'tanyao']);
    s.getState().recordYaku(['riichi']);
    s.getState().setAssistLevel('hint');
    s.getState().setShowBadge(false);
    const expected = {
      clearedStages: [1, 2], yakuCounts: { riichi: 2, tanyao: 1 }, assistLevel: 'hint', showBadge: false,
    };
    expect(s.getState()).toMatchObject(expected);
    expect((await load()).getState()).toMatchObject(expected);
  });
  it.each(['{壊れたJSON', 'null', '{"state":null,"version":1}',
    '{"state":{"clearedStages":"x","yakuCounts":[1],"assistLevel":"zzz","showBadge":3},"version":1}',
  ])('壊れた保存値 %s でも初期値で動く', async (raw) => {
    localStorage.setItem(KEY, raw);
    const s = await load();
    expect(s.getState()).toMatchObject({ clearedStages: [], yakuCounts: {}, assistLevel: 'full', showBadge: true });
    s.getState().clearStage(1);
    expect(s.getState().clearedStages).toEqual([1]);
  });
  it('保存に失敗しても動作は続く', async () => {
    const s = await load();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(() => s.getState().clearStage(3)).not.toThrow();
    expect(s.getState().clearedStages).toEqual([3]);
    spy.mockRestore();
  });
  it('リセットで進捗だけ消え、設定は残る', async () => {
    const s = await load();
    s.getState().clearStage(1);
    s.getState().setAssistLevel('off');
    s.getState().resetProgress();
    expect(s.getState()).toMatchObject({ clearedStages: [], yakuCounts: {}, assistLevel: 'off' });
  });
});
