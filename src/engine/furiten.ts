import type { FuritenReason, FuritenStatus, PlayerState, TileType } from './types';

export type FuritenInput = Pick<PlayerState, 'discards' | 'sameTurnMissedTypes' | 'riichiMissedTypes'>;

/**
 * フリテン3条件を判定する（AGENTS.md §4.3）。
 * 待ちが1種でも該当すれば全ての待ちでロンできない。
 * この結果が制限するのはロンだけで、ツモ和了の可否判定に使ってはならない。
 */
export function checkFuriten(player: FuritenInput, waitingTiles: readonly TileType[]): FuritenStatus {
  const sources: readonly (readonly [FuritenReason, readonly TileType[]])[] = [
    // 鳴かれた牌（wasCalled）も自分が捨てた牌なので区別しない
    ['OWN_DISCARD', player.discards.map((d) => d.tile.type)],
    ['SAME_TURN_PASS', player.sameTurnMissedTypes],
    ['RIICHI_PASS', player.riichiMissedTypes],
  ];
  const reasons = sources
    .filter(([, types]) => types.some((t) => waitingTiles.includes(t)))
    .map(([reason]) => reason);
  const touched = new Set(sources.flatMap(([, types]) => types));
  const culpritTileTypes = [...new Set(waitingTiles)].filter((t) => touched.has(t)).sort((a, b) => a - b);
  return { isFuriten: reasons.length > 0, reasons, culpritTileTypes };
}
