import { concealedTypes, getTurnOptions, getVisibleTiles, ROUND_WIND, seatWindOf } from './rules';
import { analyzeDiscards, calculateShanten } from './shanten';
import { HAKU, isHonor, isSimple, isTerminal, parseTiles } from './tiles';
import type { CallOption, DiscardAnalysis, GameAction, GameState, PlayerState, Seat, TileType } from './types';

/** 乱数を使わない決定論的なCPU（docs/SPEC.md §3.2） */

/** 不要牌の優先度。大きいほど先に切る */
const discardPriority = (type: TileType): number => (isHonor(type) ? 2 : isTerminal(type) ? 1 : 0);

const isYakuhai = (state: GameState, seat: Seat, type: TileType): boolean =>
  type >= HAKU || type === ROUND_WIND || type === seatWindOf(state, seat);

function discardOf(state: GameState, seat: Seat, type: TileType, riichi = false): GameAction {
  const { hand, drawnTile } = state.players[seat];
  // 同じ牌ならツモ切りを優先する
  const tile = drawnTile?.type === type ? drawnTile : hand.find((t) => t.type === type)!;
  return { type: 'DISCARD', tileId: tile.id, riichi };
}

function passiveDiscard(state: GameState, seat: Seat, legal: readonly TileType[]): TileType {
  const script = parseTiles(state.config.scriptedDiscards?.[seat] ?? '');
  const planned = script[state.players[seat].discards.length];
  if (planned !== undefined && legal.includes(planned)) return planned;
  return [...legal].sort((a, b) => discardPriority(b) - discardPriority(a) || b - a)[0];
}

/** 役牌の副露がなく鳴いている手は、タンヤオを維持しないと役がなくなる */
const mustKeepTanyao = (state: GameState, player: PlayerState): boolean =>
  player.melds.length > 0 && !player.melds.some((m) => isYakuhai(state, player.seat, m.calledTile.type));

/** 他家リーチに対して全員分の現物になっている牌 */
function safeTypes(state: GameState, seat: Seat, legal: readonly TileType[]): TileType[] {
  const threats = state.players.filter((p) => p.seat !== seat && p.isRiichi);
  if (threats.length === 0) return [];
  return legal.filter((type) => threats.every((p) => p.discards.some((d) => d.tile.type === type)));
}

function bestDiscard(state: GameState, seat: Seat, legal: readonly TileType[]): TileType {
  const player = state.players[seat];
  let candidates = analyzeDiscards(concealedTypes(player), player.melds, getVisibleTiles(state, seat)).filter((a) =>
    legal.includes(a.discard),
  );
  if (state.config.cpuDifficulty === 'normal') {
    const safe = safeTypes(state, seat, legal);
    if (safe.length > 0 && candidates[0].shanten >= 2) candidates = candidates.filter((a) => safe.includes(a.discard));
    if (mustKeepTanyao(state, player)) {
      const nonSimple = candidates.filter((a) => !isSimple(a.discard));
      if (nonSimple.length > 0) candidates = nonSimple;
    }
  }
  // 残り0枚を待つ形は、受け入れのある形より後回しにする
  const isDead = (a: DiscardAnalysis) => (a.acceptingCount === 0 ? 1 : 0);
  return [...candidates].sort(
    (a, b) =>
      isDead(a) - isDead(b) ||
      a.shanten - b.shanten ||
      b.acceptingCount - a.acceptingCount ||
      discardPriority(b.discard) - discardPriority(a.discard) ||
      a.discard - b.discard,
  )[0].discard;
}

/** 自分の手番の行動（ツモ和了または打牌） */
export function decideCpuTurn(state: GameState, seat: Seat): GameAction {
  const options = getTurnOptions(state, seat);
  const player = state.players[seat];
  if (options.legalDiscardIds.length === 0) throw new Error(`席${seat}は打牌できる状態ではありません`);
  const legalIds = new Set(options.legalDiscardIds);
  const tiles = player.drawnTile ? [...player.hand, player.drawnTile] : player.hand;
  const legal = [...new Set(tiles.filter((t) => legalIds.has(t.id)).map((t) => t.type))];

  if (state.config.cpuDifficulty === 'tutorial_passive') {
    return discardOf(state, seat, passiveDiscard(state, seat, legal));
  }
  if (options.canTsumo) return { type: 'TSUMO' };
  if (player.isRiichi) return { type: 'DISCARD', tileId: options.legalDiscardIds[0] };

  const type = bestDiscard(state, seat, legal);
  const riichi = tiles.some((t) => t.type === type && options.riichiDiscardIds.includes(t.id));
  return discardOf(state, seat, type, riichi);
}

/** 他家の打牌への応答。null は見送り */
export function decideCpuCall(state: GameState, seat: Seat, options: readonly CallOption[]): CallOption | null {
  const { cpuDifficulty } = state.config;
  if (cpuDifficulty === 'tutorial_passive' || !state.pendingCall) return null;
  const ron = options.find((o) => o.kind === 'ron');
  if (ron) return ron;

  const player = state.players[seat];
  const called = state.pendingCall.tile;
  const current = calculateShanten(player.hand.map((t) => t.type), player.melds);

  const evaluated = options.map((option) => {
    const own = player.hand.filter((t) => option.tileIds.includes(t.id));
    const rest = player.hand.filter((t) => !option.tileIds.includes(t.id)).map((t) => t.type);
    const meld = {
      type: option.kind === 'pon' ? ('pon' as const) : ('chi' as const),
      tiles: [...own, called],
      calledTile: called,
      fromSeat: state.pendingCall!.fromSeat,
    };
    const melds = [...player.melds, meld];
    return { option, own, rest, melds, shanten: calculateShanten(rest, melds) };
  });

  const yakuhaiPon = evaluated.find(
    (e) => e.option.kind === 'pon' && isYakuhai(state, seat, called.type) && e.shanten <= current,
  );
  if (yakuhaiPon) return yakuhaiPon.option;
  if (cpuDifficulty === 'easy') return null;

  const progressing = evaluated.filter((e) => {
    if (e.shanten >= current) return false;
    const hasYakuhaiMeld = player.melds.some((m) => isYakuhai(state, seat, m.calledTile.type));
    const isTanyao =
      e.melds.every((m) => m.tiles.every((t) => isSimple(t.type))) && e.rest.filter((t) => !isSimple(t)).length <= 1;
    return hasYakuhaiMeld || isTanyao;
  });
  return progressing.sort((a, b) => a.shanten - b.shanten)[0]?.option ?? null;
}
