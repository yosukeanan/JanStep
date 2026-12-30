import { describe, expect, it } from 'vitest';
import {
  ALL_TILE_TYPES,
  createAllTiles,
  doraFromIndicator,
  formatTile,
  formatTiles,
  isHonor,
  isSimple,
  isTerminalOrHonor,
  parseTiles,
  sortTiles,
  suitOf,
  toCounts,
} from '../../src/engine/tiles';

describe('parseTiles', () => {
  it('仕様の例を解釈する', () => {
    expect(parseTiles('123m456p789s11z')).toEqual([0, 1, 2, 12, 13, 14, 24, 25, 26, 27, 27]);
  });
  it('記述順を保持し、空白を無視する', () => {
    expect(parseTiles('5z 31m 9s')).toEqual([31, 2, 0, 26]);
  });
  it('空文字は空配列', () => expect(parseTiles('')).toEqual([]));
  it.each(['0m', '8z', '9z', '123', 'm', '12x', '1m2', '１m', 'mm'])('不正な文字列 %s は例外', (s) => {
    expect(() => parseTiles(s)).toThrow(/牌/);
  });
  it('同種5枚以上は例外', () => {
    expect(() => parseTiles('11111m')).toThrow(/牌/);
    expect(() => parseTiles('111m11m')).toThrow(/牌/);
  });
});

describe('formatTile', () => {
  it('34種すべてで短縮表記が相互変換できる', () => {
    expect(ALL_TILE_TYPES).toHaveLength(34);
    for (const t of ALL_TILE_TYPES) expect(parseTiles(formatTile(t).short)).toEqual([t]);
  });
  it('日本語名と読みを返す', () => {
    const names = ALL_TILE_TYPES.map((t) => formatTile(t).name);
    expect(new Set(names).size).toBe(34);
    expect(names[0]).toBe('一萬');
    expect(names[13]).toBe('五筒');
    expect(names[26]).toBe('九索');
    expect(names.slice(27)).toEqual(['東', '南', '西', '北', '白', '發', '中']);
    expect(formatTile(32).reading).toBe('はつ');
  });
  it.each([-1, 34, 1.5, NaN])('範囲外 %s は例外', (t) => expect(() => formatTile(t)).toThrow(/牌/));
  it('formatTiles は parseTiles の逆変換', () => {
    expect(formatTiles(parseTiles('11z789s456p123m'))).toBe('123m456p789s11z');
  });
});

describe('牌ヘルパー', () => {
  it('136枚を重複なく生成する', () => {
    const all = createAllTiles();
    expect(all).toHaveLength(136);
    expect(new Set(all.map((t) => t.id)).size).toBe(136);
    expect(toCounts(all.map((t) => t.type))).toEqual(new Array(34).fill(4));
  });
  it('分類', () => {
    expect([0, 9, 18, 27].map(suitOf)).toEqual(['m', 'p', 's', 'z']);
    expect(isHonor(27)).toBe(true);
    expect(isTerminalOrHonor(8)).toBe(true);
    expect(isSimple(1)).toBe(true);
    expect(isSimple(33)).toBe(false);
  });
  it('ドラ表示牌の次がドラになる（循環込み）', () => {
    const dora = (s: string) => formatTile(doraFromIndicator(parseTiles(s)[0])).short;
    expect(['1m', '9m', '9p', '9s', '1z', '4z', '5z', '7z'].map(dora)).toEqual([
      '2m', '1m', '1p', '1s', '2z', '1z', '6z', '5z',
    ]);
  });
  it('sortTiles は元配列を変更しない', () => {
    const src = [{ id: 135, type: 33 }, { id: 0, type: 0 }];
    expect(sortTiles(src).map((t) => t.id)).toEqual([0, 135]);
    expect(src[0].id).toBe(135);
  });
});
