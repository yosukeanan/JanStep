import { describe, expect, it } from 'vitest';
import { YAKU_REFERENCES } from '../../../src/components/guide/yakuReference';
import { parseTiles } from '../../../src/engine/tiles';
import type { Meld } from '../../../src/engine/types';
import { YAKU_NAMES, evaluateYaku } from '../../../src/engine/yaku';

const evaluate = ({ example }: (typeof YAKU_REFERENCES)[number]) => {
  const concealed = example.groups.filter((g) => !g.call).flatMap((g) => parseTiles(g.tiles));
  const melds = example.groups.flatMap(({ tiles, call }): Meld[] => {
    if (!call) return [];
    const meldTiles = parseTiles(tiles).map((type, i) => ({ id: type * 4 + i, type }));
    return [{ type: call, tiles: meldTiles, calledTile: meldTiles[0], fromSeat: 3 }];
  });
  const [winningTile] = parseTiles(example.winningTile);
  return evaluateYaku({
    concealed, melds, winningTile,
    isTsumo: example.isTsumo ?? false,
    isRiichi: example.isRiichi ?? false,
    seatWind: parseTiles('2z')[0],
    roundWind: parseTiles('1z')[0],
    doraIndicators: parseTiles(example.doraIndicator ?? '1z'),
  });
};

describe('yakuReference', () => {
  it.each(YAKU_REFERENCES.map((y) => [y.name, y] as const))('%s の例は本当にその役が成立する', (_, yaku) => {
    const result = evaluate(yaku);
    const found = result.yaku.find((y) => y.id === yaku.id);
    expect(result.hasYaku).toBe(true);
    const isOpen = yaku.example.groups.some((g) => g.call);
    expect(found?.han).toBe(isOpen ? yaku.openHan : yaku.han);
    // ほかの役が混ざると、どの部分がその役なのか分からなくなる
    const others = result.yaku.filter((y) => y.id !== yaku.id).map((y) => y.id);
    expect(others).toEqual(yaku.id === 'dora' ? ['riichi'] : []);
  });

  it('エンジンのすべての役をちょうど1回ずつ説明する', () => {
    const ids = YAKU_REFERENCES.flatMap((y) => y.yakuIds);
    expect([...ids].sort()).toEqual(Object.keys(YAKU_NAMES).sort());
  });
});
