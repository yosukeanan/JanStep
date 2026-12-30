import { createAllTiles, parseTiles, sortTiles } from '../../src/engine/tiles';
import type {
  CallKind, CallOption, DiscardEntry, GameState, Meld, MeldType, PlayerState, Seat, TileInstance, TileType,
} from '../../src/engine/types';

/** 牌はすべて parseTiles 形式。省略した項目は対局開始直後として無難な値になる */
export interface MeldSpec {
  readonly type: MeldType;
  readonly tiles: string;
  /** 鳴いた牌。省略時は tiles の先頭 */
  readonly called?: string;
  /** 省略時は上家。その席の河に wasCalled: true の牌が自動で加わる */
  readonly from?: Seat;
}

export interface PlayerSpec {
  /** 副露・ツモ牌を除く手牌。省略時は残り牌から 13 - 3*副露数 枚を配る */
  readonly hand?: string;
  readonly drawn?: string;
  readonly melds?: readonly MeldSpec[];
  /** 鳴かれていない捨て牌（記述順） */
  readonly discards?: string;
  readonly score?: number;
  readonly isRiichi?: boolean;
  readonly sameTurnMissed?: string;
  readonly riichiMissed?: string;
}

export interface StateSpec extends Partial<Pick<GameState,
  'phase' | 'config' | 'dealer' | 'roundIndex' | 'honba' | 'riichiSticks' | 'currentSeat'>> {
  readonly players?: Partial<Record<Seat, PlayerSpec>>;
  /** ドラ表示牌（1枚）。省略時は 9s（ドラは 1s） */
  readonly dora?: string;
  /** 捨てられて鳴き待ちの牌。from の河の末尾にも入る。選択肢は callOption で作る */
  readonly pending?: { readonly tile: string; readonly from: Seat };
  /** ツモ山をこの枚数に切り詰める（指定すると136枚の不変条件は崩れる） */
  readonly wallCount?: number;
  readonly forbidden?: string;
  /** 見えていない牌（未指定の手牌・ツモ山・王牌）の並び。変えても公開情報は同じ */
  readonly seed?: number;
}

const SEATS: readonly Seat[] = [0, 1, 2, 3];

/** 指定した牌を136枚の山から取り出して矛盾のない GameState を組み立てる。5枚目の牌を使うと例外 */
export function buildState(spec: StateSpec = {}): GameState {
  const pool = createAllTiles();
  const take = (type: TileType): TileInstance => {
    const index = pool.findIndex((t) => t.type === type);
    if (index < 0) throw new Error(`牌種 ${type} が5枚以上使われています`);
    return pool.splice(index, 1)[0];
  };
  const takeAll = (text = '') => parseTiles(text).map(take);
  const playerSpec = (seat: Seat): PlayerSpec => spec.players?.[seat] ?? {};
  const discardEntry = (tile: TileInstance, wasCalled = false): DiscardEntry =>
    ({ tile, wasCalled, isRiichiDeclaration: false, isTsumogiri: false });

  const doraIndicators = takeAll(spec.dora ?? '9s');
  const rivers: DiscardEntry[][] = SEATS.map((seat) => takeAll(playerSpec(seat).discards).map((t) => discardEntry(t)));
  const melds = SEATS.map((seat) =>
    (playerSpec(seat).melds ?? []).map((m): Meld => {
      const tiles = sortTiles(takeAll(m.tiles));
      const fromSeat = m.from ?? (((seat + 3) % 4) as Seat);
      const [calledType] = m.called ? parseTiles(m.called) : [tiles[0].type];
      const calledTile = tiles.find((t) => t.type === calledType);
      if (!calledTile || fromSeat === seat) throw new Error('副露の指定が不正です');
      rivers[fromSeat].push(discardEntry(calledTile, true));
      return { type: m.type, tiles, calledTile, fromSeat };
    }),
  );
  const drawn = SEATS.map((seat) => takeAll(playerSpec(seat).drawn)[0] ?? null);
  const pendingTile = spec.pending ? takeAll(spec.pending.tile)[0] : null;
  if (spec.pending && pendingTile) rivers[spec.pending.from].push(discardEntry(pendingTile));
  const hands: (TileInstance[] | null)[] = SEATS.map((seat) => {
    const { hand } = playerSpec(seat);
    if (hand === undefined) return null;
    const size = parseTiles(hand).length + (drawn[seat] ? 1 : 0) + melds[seat].length * 3;
    // 枚数が合わない手は判定対象外になり、「何も出ない」テストが空振りで通ってしまう
    if (size !== 13 && size !== 14) throw new Error(`席${seat}の手牌が${size}枚です（13か14枚にする）: ${hand}`);
    return sortTiles(takeAll(hand));
  });

  let random = spec.seed ?? 1;
  for (let i = pool.length - 1; i > 0; i--) {
    random = (random * 48271) % 2147483647;
    const j = random % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const players = SEATS.map((seat): PlayerState => {
    const p = playerSpec(seat);
    return {
      seat,
      score: p.score ?? 25000,
      hand: hands[seat] ?? sortTiles(pool.splice(0, 13 - 3 * melds[seat].length)),
      drawnTile: drawn[seat],
      melds: melds[seat],
      discards: rivers[seat],
      isRiichi: p.isRiichi ?? false,
      sameTurnMissedTypes: parseTiles(p.sameTurnMissed ?? ''),
      riichiMissedTypes: parseTiles(p.riichiMissed ?? ''),
    };
  });
  const deadWall = pool.splice(0, 13);

  return {
    phase: spec.phase ?? (pendingTile ? 'WAIT_CALL_RESPONSE' : 'PLAYER_TURN'),
    config: spec.config ?? { seed: 1, humanSeat: 0, cpuDifficulty: 'easy', length: 'east' },
    players,
    dealer: spec.dealer ?? 0,
    roundIndex: spec.roundIndex ?? 0,
    honba: spec.honba ?? 0,
    riichiSticks: spec.riichiSticks ?? 0,
    handNumber: 0,
    currentSeat: spec.currentSeat ?? spec.pending?.from ?? 0,
    liveWall: pool.slice(0, spec.wallCount),
    deadWall,
    doraIndicators,
    pendingCall: spec.pending && pendingTile ? { tile: pendingTile, fromSeat: spec.pending.from, options: [] } : null,
    forbiddenDiscardTypes: parseTiles(spec.forbidden ?? ''),
    result: null,
  };
}

/** seat の手牌から use（parseTiles形式）の牌を選んで CallOption を作る。ロンなら use は不要 */
export function callOption(state: GameState, seat: Seat, kind: CallKind, use = ''): CallOption {
  const rest = [...state.players[seat].hand];
  const tileIds = parseTiles(use).map((type) => {
    const index = rest.findIndex((t) => t.type === type);
    if (index < 0) throw new Error(`鳴きに使う牌が手牌にありません: ${use}`);
    return rest.splice(index, 1)[0].id;
  });
  return { seat, kind, tileIds };
}
