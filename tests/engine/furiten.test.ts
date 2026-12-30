import { describe, expect, it } from 'vitest';
import { checkFuriten, type FuritenInput } from '../../src/engine/furiten';
import { parseTiles } from '../../src/engine/tiles';
import type { DiscardEntry } from '../../src/engine/types';

const river = (text: string, calledIndexes: number[] = []): DiscardEntry[] =>
  parseTiles(text).map((type, i) => ({
    tile: { id: type * 4, type },
    wasCalled: calledIndexes.includes(i),
    isRiichiDeclaration: false,
    isTsumogiri: false,
  }));

const input = (over: Partial<FuritenInput> = {}): FuritenInput => ({
  discards: [],
  sameTurnMissedTypes: [],
  riichiMissedTypes: [],
  ...over,
});

const NOT_FURITEN = { isFuriten: false, reasons: [], culpritTileTypes: [] };

describe('checkFuriten', () => {
  it('待ち牌を捨てていなければフリテンではない', () => {
    expect(checkFuriten(input({ discards: river('19m1z') }), parseTiles('36p'))).toEqual(NOT_FURITEN);
  });
  it('河が空ならフリテンではない', () => {
    expect(checkFuriten(input(), parseTiles('36p'))).toEqual(NOT_FURITEN);
  });
  it('条件1: 自分の捨て牌に待ち牌がある', () => {
    expect(checkFuriten(input({ discards: river('9m3p1z') }), parseTiles('3p'))).toEqual({
      isFuriten: true, reasons: ['OWN_DISCARD'], culpritTileTypes: parseTiles('3p'),
    });
  });
  it('条件1: 複数待ちは1種でも捨てていれば全体がフリテン（原因は捨てた牌だけ）', () => {
    const r = checkFuriten(input({ discards: river('9p') }), parseTiles('369p'));
    expect(r.isFuriten).toBe(true);
    expect(r.culpritTileTypes).toEqual(parseTiles('9p'));
  });
  it('条件1: 他家に鳴かれた捨て牌も対象', () => {
    expect(checkFuriten(input({ discards: river('3p1z', [0]) }), parseTiles('36p')).reasons).toEqual(['OWN_DISCARD']);
  });
  it('条件2: 同巡内の見逃し', () => {
    expect(checkFuriten(input({ sameTurnMissedTypes: parseTiles('6p') }), parseTiles('36p'))).toEqual({
      isFuriten: true, reasons: ['SAME_TURN_PASS'], culpritTileTypes: parseTiles('6p'),
    });
  });
  it('条件2: 記録が消えれば（自分の次ツモ）解消する', () => {
    expect(checkFuriten(input({ sameTurnMissedTypes: [] }), parseTiles('36p'))).toEqual(NOT_FURITEN);
  });
  it('条件3: リーチ後の見逃しは同巡記録が消えても残る', () => {
    expect(checkFuriten(input({ riichiMissedTypes: parseTiles('3p') }), parseTiles('36p')).reasons).toEqual(['RIICHI_PASS']);
  });
  it('複数の原因を重複なく昇順でまとめる', () => {
    const r = checkFuriten(
      input({ discards: river('6p6p'), sameTurnMissedTypes: parseTiles('3p'), riichiMissedTypes: parseTiles('3p') }),
      parseTiles('36p'),
    );
    expect(r.reasons).toEqual(['OWN_DISCARD', 'SAME_TURN_PASS', 'RIICHI_PASS']);
    expect(r.culpritTileTypes).toEqual(parseTiles('36p'));
  });
  it('テンパイしていない（待ちなし）ならフリテンではない', () => {
    expect(checkFuriten(input({ discards: river('3p'), sameTurnMissedTypes: parseTiles('3p') }), [])).toEqual(NOT_FURITEN);
  });
  it('待ちが変わって見逃した牌が待ちでなくなれば該当しない', () => {
    expect(checkFuriten(input({ sameTurnMissedTypes: parseTiles('3p') }), parseTiles('5s'))).toEqual(NOT_FURITEN);
  });
});
