import { calculateShanten, decomposeWinningHand } from './shanten';
import { EAST } from './tiles';
import type { GameState, PlayerState, Seat, TileType, YakuEvaluation } from './types';
import { evaluateYaku } from './yaku';

/**
 * advisor / cpu / reducer が共有する、対局状態に対する読み取り専用の判定。
 */

export const SEATS: readonly Seat[] = [0, 1, 2, 3];

export const nextSeat = (seat: Seat): Seat => ((seat + 1) % 4) as Seat;

export const seatWindOf = (state: Pick<GameState, 'dealer'>, seat: Seat): TileType =>
  EAST + ((seat - state.dealer + 4) % 4);

/** MVPは東風戦のみなので場風は常に東 */
export const ROUND_WIND: TileType = EAST;

/** 副露を除く手の内の牌種（ツモ牌があれば含む） */
export function concealedTypes(player: Pick<PlayerState, 'hand' | 'drawnTile'>): TileType[] {
  const types = player.hand.map((t) => t.type);
  if (player.drawnTile) types.push(player.drawnTile.type);
  return types;
}

/**
 * seat 本人から見えている、自分の手牌・副露以外の牌。
 * 鳴かれた捨て牌は副露側で数えるため河からは除き、二重計上を防ぐ。
 * 自分の河から他家に鳴かれた牌は、その他家の副露に含まれる。
 */
export function getVisibleTiles(state: GameState, seat: Seat): TileType[] {
  const rivers = state.players.flatMap((p) => p.discards.filter((d) => !d.wasCalled).map((d) => d.tile.type));
  const melds = state.players
    .filter((p) => p.seat !== seat)
    .flatMap((p) => p.melds.flatMap((m) => m.tiles.map((t) => t.type)));
  return [...rivers, ...melds, ...state.doraIndicators.map((t) => t.type)];
}

/**
 * concealed（和了牌を除く手の内）に winningTile を加えた形を評価する。和了形でなければ null。
 * 役なしの和了形は hasYaku: false で返る。
 */
export function evaluateWin(
  state: GameState,
  seat: Seat,
  concealed: readonly TileType[],
  winningTile: TileType,
  isTsumo: boolean,
): YakuEvaluation | null {
  const player = state.players[seat];
  const full = [...concealed, winningTile];
  if (calculateShanten(full, player.melds) !== -1 || decomposeWinningHand(full, player.melds).length === 0) return null;
  return evaluateYaku({
    concealed: full,
    melds: player.melds,
    winningTile,
    isTsumo,
    isRiichi: player.isRiichi,
    seatWind: seatWindOf(state, seat),
    roundWind: ROUND_WIND,
    doraIndicators: state.doraIndicators.map((t) => t.type),
  });
}
