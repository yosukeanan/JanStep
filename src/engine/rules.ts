import { checkFuriten } from './furiten';
import { analyzeDiscards, calculateShanten, decomposeWinningHand, getWaitingTiles } from './shanten';
import { EAST, HAKU, isHonor, suitOf } from './tiles';
import type {
  CallOption,
  GameState,
  PlayerState,
  Seat,
  TileInstance,
  TileType,
  YakuEvaluation,
} from './types';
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

/** 3枚そろえると役になる字牌か（白・發・中、場風、自風） */
export const isYakuhai = (state: Pick<GameState, 'dealer'>, seat: Seat, type: TileType): boolean =>
  type >= HAKU || type === ROUND_WIND || type === seatWindOf(state, seat);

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

/** リーチに必要な持ち点 */
export const RIICHI_COST = 1000;
/** リーチできるツモ山の最低残り枚数 */
export const RIICHI_MIN_WALL = 4;

export interface TurnOptions {
  readonly canTsumo: boolean;
  /** 切ればリーチ宣言できる牌の id */
  readonly riichiDiscardIds: readonly number[];
  readonly legalDiscardIds: readonly number[];
}

const NO_TURN_OPTIONS: TurnOptions = { canTsumo: false, riichiDiscardIds: [], legalDiscardIds: [] };

/** seat の手番で可能な行動。手番でなければすべて空 */
export function getTurnOptions(state: GameState, seat: Seat): TurnOptions {
  const isTurn = state.phase === 'PLAYER_TURN' || state.phase === 'CPU_TURN';
  if (!isTurn || state.currentSeat !== seat) return NO_TURN_OPTIONS;
  const player = state.players[seat];
  const { drawnTile } = player;

  const canTsumo =
    drawnTile !== null &&
    (evaluateWin(state, seat, player.hand.map((t) => t.type), drawnTile.type, true)?.hasYaku ?? false);

  if (player.isRiichi) {
    return { canTsumo, riichiDiscardIds: [], legalDiscardIds: drawnTile ? [drawnTile.id] : [] };
  }

  const tiles = drawnTile ? [...player.hand, drawnTile] : player.hand;
  const legal = tiles.filter((t) => !state.forbiddenDiscardTypes.includes(t.type));

  const canRiichi =
    drawnTile !== null &&
    player.melds.length === 0 &&
    player.score >= RIICHI_COST &&
    state.liveWall.length >= RIICHI_MIN_WALL;
  const riichiTypes = canRiichi
    ? analyzeDiscards(concealedTypes(player), player.melds, []).filter((a) => a.shanten === 0).map((a) => a.discard)
    : [];

  return {
    canTsumo,
    riichiDiscardIds: legal.filter((t) => riichiTypes.includes(t.type)).map((t) => t.id),
    legalDiscardIds: legal.map((t) => t.id),
  };
}

/** 喰い替え防止: 鳴いた直後に切れない牌種。own は手牌から出した2枚 */
export function forbiddenAfterCall(called: TileType, own: readonly TileType[]): TileType[] {
  const [low, high] = [...own].sort((a, b) => a - b);
  const forbidden = [called];
  if (high === low + 1) {
    // 両面の形で鳴いたときは反対側の筋も禁止（同じ色に収まる場合のみ）
    const opposite = called < low ? high + 1 : low - 1;
    if (opposite >= 0 && suitOf(opposite) === suitOf(called)) forbidden.push(opposite);
  }
  return forbidden.sort((a, b) => a - b);
}

/** 牌 tile が河に出た時点で、各席の待ちに当たるか（役・フリテンは問わない） */
export function isWaitingOn(player: PlayerState, type: TileType): boolean {
  return getWaitingTiles(player.hand.map((t) => t.type), player.melds).includes(type);
}

function callOptionsFor(state: GameState, seat: Seat, tile: TileInstance, fromSeat: Seat): CallOption[] {
  const player = state.players[seat];
  const { hand, melds } = player;
  const types = hand.map((t) => t.type);
  const options: CallOption[] = [];

  const waits = getWaitingTiles(types, melds);
  if (
    waits.includes(tile.type) &&
    !checkFuriten(player, waits).isFuriten &&
    evaluateWin(state, seat, types, tile.type, false)?.hasYaku
  ) {
    options.push({ seat, kind: 'ron', tileIds: [] });
  }

  if (player.isRiichi || state.liveWall.length === 0) return options;

  const addMeld = (kind: 'pon' | 'chi', own: readonly TileInstance[]) => {
    const forbidden = forbiddenAfterCall(tile.type, own.map((t) => t.type));
    const hasLegalDiscard = hand.some((t) => !own.includes(t) && !forbidden.includes(t.type));
    if (hasLegalDiscard) options.push({ seat, kind, tileIds: own.map((t) => t.id) });
  };

  const same = hand.filter((t) => t.type === tile.type);
  if (same.length >= 2) addMeld('pon', same.slice(0, 2));

  if (seat === nextSeat(fromSeat) && !isHonor(tile.type)) {
    for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]]) {
      const own = [a, b].map((offset) => {
        const type = tile.type + offset;
        return type >= 0 && suitOf(type) === suitOf(tile.type) ? hand.find((t) => t.type === type) : undefined;
      });
      if (own[0] && own[1]) addMeld('chi', [own[0], own[1]]);
    }
  }
  return options;
}

/** fromSeat が tile を捨てた直後の、他3席の合法なロン・ポン・チー */
export function getCallOptions(state: GameState, tile: TileInstance, fromSeat: Seat): CallOption[] {
  return SEATS.filter((seat) => seat !== fromSeat).flatMap((seat) => callOptionsFor(state, seat, tile, fromSeat));
}

/** 鳴き待ちで人間が選べる選択肢（なければ空） */
export function getHumanCallOptions(state: GameState): CallOption[] {
  if (state.phase !== 'WAIT_CALL_RESPONSE' || !state.pendingCall) return [];
  return state.pendingCall.options.filter((o) => o.seat === state.config.humanSeat);
}
