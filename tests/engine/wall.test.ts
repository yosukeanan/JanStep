import { describe, expect, it } from 'vitest';
import { formatTiles, parseTiles } from '../../src/engine/tiles';
import type { WallScript, WallSetup } from '../../src/engine/types';
import { createRandomWall, createRng, createScriptedWall } from '../../src/engine/wall';

const allIds = (w: WallSetup) =>
  [...w.hands.flat(), ...w.liveWall, ...w.deadWall, w.doraIndicator].map((t) => t.id).sort((a, b) => a - b);
const FULL = Array.from({ length: 136 }, (_, i) => i);
const script = (over: Partial<WallScript> = {}): WallScript => ({ hands: ['', '', '', ''], draws: '', seed: 1, ...over });

function expectValid(w: WallSetup) {
  expect(allIds(w)).toEqual(FULL);
  expect(w.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
  expect(w.liveWall).toHaveLength(70);
  expect(w.deadWall).toHaveLength(13);
}

describe('createRng', () => {
  it('同じシードは同じ列、異なるシードは異なる列。値は[0,1)', () => {
    const take = (seed: number) => { const r = createRng(seed); return Array.from({ length: 50 }, r); };
    expect(take(7)).toEqual(take(7));
    expect(take(7)).not.toEqual(take(8));
    expect(take(7).every((v) => v >= 0 && v < 1)).toBe(true);
  });
});

describe('createRandomWall', () => {
  it('100シードで常に重複なし136枚', () => { for (let s = 0; s < 100; s++) expectValid(createRandomWall(s)); });
  it('同一シードで同一、別シードで別の山', () => {
    expect(createRandomWall(42)).toEqual(createRandomWall(42));
    expect(createRandomWall(42)).not.toEqual(createRandomWall(43));
  });
  it('配牌はソート済み', () => {
    for (const h of createRandomWall(3).hands) expect(h.map((t) => t.id)).toEqual(h.map((t) => t.id).sort((a, b) => a - b));
  });
});

describe('createScriptedWall', () => {
  it('配牌・ツモ順・ドラ表示牌を指定どおりに置き、残りを埋める', () => {
    const w = createScriptedWall(script({
      hands: ['123456789m1123z', '', '19m19p19s1234567z', ''], draws: '5z3p5z1s', doraIndicator: '4p',
    }));
    expectValid(w);
    expect(formatTiles(w.hands[0].map((t) => t.type))).toBe('123456789m1123z');
    expect(formatTiles(w.hands[2].map((t) => t.type))).toBe('19m19p19s1234567z');
    expect(w.liveWall.slice(0, 4).map((t) => t.type)).toEqual(parseTiles('5z3p5z1s'));
    expect(w.doraIndicator.type).toBe(parseTiles('4p')[0]);
  });
  it('同じ台本は同じ山、シードを変えると未指定部分だけ変わる', () => {
    const base = script({ draws: '123m' });
    expect(createScriptedWall(base)).toEqual(createScriptedWall(base));
    const other = createScriptedWall({ ...base, seed: 2 });
    expect(other).not.toEqual(createScriptedWall(base));
    expect(other.liveWall.slice(0, 3).map((t) => t.type)).toEqual(parseTiles('123m'));
  });
  it('配牌が13枚でなければ例外', () => {
    expect(() => createScriptedWall(script({ hands: ['123m', '', '', ''] }))).toThrow(/13枚/);
  });
  it('全体で同じ牌を5枚以上使うと例外', () => {
    expect(() => createScriptedWall(script({ hands: ['111123456789m1z', '', '', ''], draws: '1m' }))).toThrow(/1m/);
  });
  it('ツモ順が70枚を超える・ドラ表示牌が1枚でないと例外', () => {
    const long = '1111222233334444555566667777888899m1111222233334444555566667777888899p111z';
    expect(() => createScriptedWall(script({ draws: long }))).toThrow(/70枚/);
    expect(() => createScriptedWall(script({ doraIndicator: '12m' }))).toThrow(/ドラ/);
  });
});
