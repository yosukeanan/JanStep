import { checkFuriten } from './furiten';
import {
  concealedTypes, evaluateWin, getVisibleTiles, isYakuhai, RIICHI_COST, RIICHI_MIN_WALL, ROUND_WIND, seatWindOf,
} from './rules';
import { analyzeDiscards, calculateShanten, getWaitingTiles } from './shanten';
import {
  CHUN, formatTile, HAKU, HATSU, isHonor, isSimple, isTerminalOrHonor, sortTiles, suitOf, toCounts,
} from './tiles';
import type {
  AdvisorWarning, CallOption, DiscardAnalysis, GameState, Meld, PlayerState, Seat, TileInstance, TileType, YakuId,
} from './types';
import { YAKU_NAMES } from './yaku';

/**
 * 決定論的な初心者アドバイザー（docs/SPEC.md §4）。
 * 本人から見える情報だけを使う。他家の手牌・ツモ山の中身・王牌は参照しない（ツモ山の残り枚数は公開情報）。
 */

export interface YakuHint {
  readonly id: YakuId;
  readonly name: string;
  /** ready: 今の手のまま上がれば付く（リーチは宣言できる） / possible: 狙える */
  readonly status: 'ready' | 'possible';
  readonly comment: string;
}

const nameOf = (type: TileType): string => formatTile(type).name;
const namesOf = (types: readonly TileType[]): string => types.map(nameOf).join('・');
const uniqueSorted = (types: readonly TileType[]): TileType[] => [...new Set(types)].sort((a, b) => a - b);

// ───────────────────────── 本人視点の手牌 ─────────────────────────

/** 手の内が13枚系なら 13、14枚系（打牌番）なら 14、それ以外（IDLE など）は null */
function handSize(player: PlayerState | undefined): 13 | 14 | null {
  if (!player) return null;
  const size = player.hand.length + (player.drawnTile ? 1 : 0) + player.melds.length * 3;
  return size === 13 || size === 14 ? size : null;
}

/** 次に（打牌番なら今）リーチを宣言できる条件のうち、テンパイ以外を満たすか */
function canStillRiichi(state: GameState, player: PlayerState): boolean {
  // 打牌番でなければ、宣言までに少なくとも自分のツモで1枚減る
  const wallAtDeclaration = state.liveWall.length - (handSize(player) === 14 ? 0 : 1);
  return (
    player.melds.length === 0 && !player.isRiichi && player.score >= RIICHI_COST && wallAtDeclaration >= RIICHI_MIN_WALL
  );
}

const winsWithYaku = (state: GameState, seat: Seat, hand: readonly TileType[], tile: TileType, isTsumo: boolean) =>
  evaluateWin(state, seat, hand, tile, isTsumo)?.hasYaku === true;

function canTsumoNow(state: GameState, seat: Seat): boolean {
  const { hand, drawnTile } = state.players[seat];
  return drawnTile !== null && winsWithYaku(state, seat, hand.map((t) => t.type), drawnTile.type, true);
}

// ───────────────────────── 役の見込み ─────────────────────────

type YakuProspect = Pick<YakuHint, 'id' | 'status'>;

/** 牌を1枚ずつ捨てて処分する手間。対子・刻子として固まっているほど手放しにくいので 1 を足す */
function removalCost(counts: readonly number[], isUnwanted: (type: TileType) => boolean): number {
  return counts.reduce((sum, count, type) => (isUnwanted(type) ? sum + count + (count >= 2 ? 1 : 0) : sum), 0);
}

const hasRun = (counts: readonly number[], first: TileType): boolean =>
  [first, first + 1, first + 2].every((t) => counts[t] > 0);

/** タンヤオにするために手放す么九牌の手間。4・6 で置き換えられない 123・789 は崩しにくい */
function tanyaoCost(counts: readonly number[]): number {
  const stuckRuns = [0, 9, 18].flatMap((base) => [
    hasRun(counts, base) && counts[base + 3] === 0,
    hasRun(counts, base + 6) && counts[base + 5] === 0,
  ]).filter(Boolean).length;
  return removalCost(counts, isTerminalOrHonor) + stuckRuns;
}

/** 1色（と字牌）に寄せるために手放す牌の手間。他の色に完成した順子があれば崩しにくい */
function flushCost(counts: readonly number[], base: TileType, keepHonors: boolean): number {
  const isOff = (type: TileType) => (isHonor(type) ? !keepHonors : type < base || type >= base + 9);
  const offRuns = [0, 9, 18].filter(
    (other) => other !== base && [0, 1, 2, 3, 4, 5, 6].some((n) => hasRun(counts, other + n)),
  ).length;
  return removalCost(counts, isOff) + offRuns;
}

/**
 * リーチ・門前限定役を除き、現実的に狙える役を挙げる。
 * 打牌番なら、これから切る牌も手の内に含めて数える。
 */
function findProspects(state: GameState, seat: Seat): YakuProspect[] {
  const { melds } = state.players[seat];
  const concealed = concealedTypes(state.players[seat]);
  const counts = toCounts(concealed);
  const meldTypes = melds.flatMap((m) => m.tiles.map((t) => t.type));
  const seen = toCounts([...concealed, ...meldTypes, ...getVisibleTiles(state, seat)]);
  const isLive = (type: TileType) => seen[type] < 4;
  const ponTypes = melds.filter((m) => m.type === 'pon').map((m) => m.tiles[0].type);
  const chiStarts = melds.filter((m) => m.type === 'chi').map((m) => m.tiles[0].type);
  const prospects: YakuProspect[] = [];
  const add = (id: YakuId, isReady: boolean) => prospects.push({ id, status: isReady ? 'ready' : 'possible' });

  // 役牌: 刻子があれば確定、対子なら残りが場に見えきっていない限り候補
  const yakuhai: readonly (readonly [YakuId, TileType])[] = [
    ['yakuhai_seat_wind', seatWindOf(state, seat)],
    ['yakuhai_round_wind', ROUND_WIND],
    ['yakuhai_haku', HAKU],
    ['yakuhai_hatsu', HATSU],
    ['yakuhai_chun', CHUN],
  ];
  for (const [id, type] of yakuhai) {
    if (ponTypes.includes(type) || counts[type] >= 3) add(id, true);
    else if (counts[type] === 2 && isLive(type)) add(id, false);
  }

  // タンヤオ: 副露がすべて2〜8で、手に残る么九牌が少ない
  if (meldTypes.every(isSimple)) {
    const cost = tanyaoCost(counts);
    const limit = concealed.length >= 5 ? 2 : concealed.length >= 2 ? 1 : 0;
    if (cost <= limit) add('tanyao', cost === 0);
  }

  // 対々和: 刻子・対子だけで数えた向聴数が2以下。残りが見えている対子は雀頭1つ分にしかならない
  if (chiStarts.length === 0) {
    const triplets = ponTypes.length + counts.filter((n) => n >= 3).length;
    const pairs = counts.flatMap((count, type) => (count === 2 ? [type] : []));
    const livePairs = pairs.filter(isLive).length;
    const usablePairs = livePairs + (pairs.length > livePairs ? 1 : 0);
    const shanten = 8 - triplets * 2 - Math.min(usablePairs, 5 - triplets);
    if (shanten <= 2) add('toitoi', shanten <= 0);
  }

  // 一色手: 副露が1色（と字牌）で、他の色の牌が少ない
  const offLimit = concealed.length === 1 ? 0 : Math.max(1, Math.min(3, Math.floor(concealed.length / 3)));
  const hasHonor = [...concealed, ...meldTypes].some(isHonor);
  const flushCosts = (keepHonors: boolean) =>
    [0, 9, 18]
      .filter((base) => meldTypes.every((t) => (isHonor(t) ? keepHonors : suitOf(t) === suitOf(base))))
      .map((base) => flushCost(counts, base, keepHonors));
  const honitsu = hasHonor ? Math.min(...flushCosts(true)) : Infinity;
  const chinitsu = Math.min(...flushCosts(false));
  if (honitsu <= offLimit) add('honitsu', honitsu === 0);
  if (chinitsu <= offLimit) add('chinitsu', chinitsu === 0);

  // 三色同順・一気通貫: 決まった順子3つが、鳴いた面子を含めてあと1枚以内までそろっている
  const runSetLevel = (starts: readonly TileType[]): 'ready' | 'possible' | null => {
    const openRuns = starts.filter((s) => chiStarts.includes(s));
    if (melds.length - openRuns.length > 1) return null;
    const missing = starts
      .filter((s) => !openRuns.includes(s))
      .flatMap((s) => [s, s + 1, s + 2])
      .filter((t) => counts[t] === 0);
    if (missing.length === 0) return 'ready';
    return missing.length === 1 && isLive(missing[0]) ? 'possible' : null;
  };
  const addRunSet = (id: YakuId, candidates: readonly (readonly TileType[])[]) => {
    const levels = candidates.map(runSetLevel);
    if (levels.some((level) => level !== null)) add(id, levels.includes('ready'));
  };
  addRunSet('sanshoku_doujun', [0, 1, 2, 3, 4, 5, 6].map((n) => [n, n + 9, n + 18]));
  addRunSet('ittsuu', [0, 9, 18].map((base) => [base, base + 3, base + 6]));

  return prospects;
}

/** 1枚切れば「役のある待ち」でテンパイする形か。見込みの目安からこぼれた手を拾う */
function reachesYakuTenpai(state: GameState, seat: Seat): boolean {
  const { melds } = state.players[seat];
  const concealed = concealedTypes(state.players[seat]);
  const visible = getVisibleTiles(state, seat);
  const seen = toCounts([...concealed, ...melds.flatMap((m) => m.tiles.map((t) => t.type)), ...visible]);
  return analyzeDiscards(concealed, melds, visible).some(
    (a) =>
      a.shanten === 0 &&
      a.acceptingTypes.some(
        (t) => seen[t] < 4 && winsWithYaku(state, seat, without(concealed, a.discard), t, false),
      ),
  );
}

function without(types: readonly TileType[], removed: TileType): TileType[] {
  const index = types.indexOf(removed);
  return types.filter((_, i) => i !== index);
}

// ───────────────────────── 鳴き ─────────────────────────

/** 鳴いた直後（打牌前）の状態を作る。選択肢が現在の手牌と合わなければ null */
function applyCall(state: GameState, seat: Seat, option: CallOption): GameState | null {
  const pending = state.pendingCall;
  if (!pending || option.seat !== seat || option.kind === 'ron' || handSize(state.players[seat]) !== 13) return null;
  const used = state.players[seat].hand.filter((t) => option.tileIds.includes(t.id));
  if (used.length !== 2) return null;

  const meld: Meld = {
    type: option.kind,
    tiles: sortTiles([...used, pending.tile]),
    calledTile: pending.tile,
    fromSeat: pending.fromSeat,
  };
  const players = state.players.map((p): PlayerState => {
    if (p.seat === seat) return { ...p, hand: p.hand.filter((t) => !used.includes(t)), melds: [...p.melds, meld] };
    // 鳴いた牌を河と副露で二重に数えない
    const isCalled = (tile: TileInstance) => p.seat === pending.fromSeat && tile.id === pending.tile.id;
    return { ...p, discards: p.discards.map((d) => (isCalled(d.tile) ? { ...d, wasCalled: true } : d)) };
  });
  return { ...state, players, pendingCall: null };
}

/** 鳴くと役の見込みがなくなる場合に警告する */
export function adviseCall(state: GameState, seat: Seat, option: CallOption): AdvisorWarning[] {
  const after = applyCall(state, seat, option);
  if (!after || findProspects(after, seat).length > 0 || reachesYakuTenpai(after, seat)) return [];

  const before = state.players[seat];
  const meld = after.players[seat].melds[before.melds.length];
  const called = nameOf(meld.calledTile.type);
  const message =
    before.melds.length === 0
      ? `${called}を鳴く（相手の捨て牌をもらう）と、リーチが使えなくなり、上がりに必要な「役」がほとんど見込めません。迷ったら鳴かずに見送り、自分で引いて進めましょう。`
      : findProspects(state, seat).length > 0
        ? `${called}を鳴くと、今ねらえている「役」（上がるために必要な組み合わせ）の見込みがほとんどなくなります。役を残すため、見送るのがおすすめです。`
        : `今の手は上がりに必要な「役」の見込みが薄く、${called}を鳴いても役は増えません。見送って、役になる牌を待ちましょう。`;
  return [
    {
      kind: 'CALL_BREAKS_YAKU',
      severity: 'danger',
      title: '役がなくなる鳴きです',
      message,
      tileTypes: uniqueSorted(meld.tiles.map((t) => t.type)),
    },
  ];
}

// ───────────────────────── 役なしテンパイ ─────────────────────────

/** 13枚系の hand が、どの待ちでもロンの役がない形なら警告を返す */
function noYakuWarnings(
  state: GameState,
  seat: Seat,
  hand: readonly TileType[],
  waits: readonly TileType[],
  discard: TileType | null,
): AdvisorWarning[] {
  const player = state.players[seat];
  if (player.isRiichi || waits.length === 0) return [];
  if (waits.some((t) => winsWithYaku(state, seat, hand, t, false))) return [];

  const lead =
    discard === null
      ? `あと1枚（${namesOf(waits)}）で形は完成しますが、`
      : `${nameOf(discard)}を切るとあと1枚（${namesOf(waits)}）で形は完成しますが、`;
  const canRiichi = canStillRiichi(state, player);
  // 打牌番なら、先に他家3人が1枚ずつ引く
  const canDrawAgain = state.liveWall.length >= (handSize(player) === 14 ? 4 : 1);
  const advice = canRiichi
    ? '上がりに必要な「役」がなく、このままでは相手の捨て牌で上がれません。リーチをかければ役がつき、上がれるようになります。'
    : player.melds.length === 0 && !canDrawAgain
      ? '「役」がないため相手の捨て牌では上がれません。残りの牌が少なく、もう自分で引く番も回ってこない見込みです。'
      : player.melds.length === 0
        ? '「役」がないため相手の捨て牌では上がれません。自分で引けば「ツモ」の役がついて上がれます。'
        : '「役」がないため、その牌が出ても引いても上がれません。役がつく形になるよう、手を作り直しましょう。';
  return [
    {
      kind: 'NO_YAKU_TENPAI',
      severity: canRiichi ? 'info' : 'warning',
      title: 'まだ役がありません',
      message: lead + advice,
      tileTypes: waits,
    },
  ];
}

// ───────────────────────── 打牌 ─────────────────────────

/** その牌を切ってテンパイになるとき、フリテン・役なしになるなら警告する */
export function adviseDiscard(state: GameState, seat: Seat, tileType: TileType): AdvisorWarning[] {
  const player = state.players[seat];
  if (handSize(player) !== 14) return [];
  const concealed = concealedTypes(player);
  if (!concealed.includes(tileType)) return [];
  const hand = without(concealed, tileType);
  const waits = getWaitingTiles(hand, player.melds);
  return [
    ...furitenIfDiscard(state, seat, tileType, waits),
    ...noYakuWarnings(state, seat, hand, waits, tileType),
  ];
}

function furitenIfDiscard(
  state: GameState,
  seat: Seat,
  tileType: TileType,
  waits: readonly TileType[],
): AdvisorWarning[] {
  const river = state.players[seat].discards;
  const past = checkFuriten({ discards: river, sameTurnMissedTypes: [], riichiMissedTypes: [] }, waits);
  const cutsWait = waits.includes(tileType);
  // リーチ中はツモ切りしかできず、既存のフリテンは adviseState が伝える
  if (!cutsWait && (!past.isFuriten || state.players[seat].isRiichi)) return [];

  const cut = nameOf(tileType);
  const canWin = canTsumoNow(state, seat);
  const message = canWin
    ? `いま「ツモ」を選べば上がれます。${cut}を切ると、相手の捨て牌では上がれない「フリテン」になってしまいます。`
    : cutsWait
      ? `${cut}を切ると、その${cut}が上がりに必要な牌になるため、相手の捨て牌では上がれない「フリテン」になります。ほかに切れる牌がないか確認しましょう。`
      : `${cut}を切ると${namesOf(waits)}で上がれる形ですが、${namesOf(past.culpritTileTypes)}を前に捨てているので「フリテン」になり、相手の捨て牌では上がれません。ほかに切れる牌がないか確認しましょう。`;
  return [
    {
      kind: 'FURITEN_IF_DISCARD',
      severity: canWin ? 'danger' : 'warning',
      title: '切るとフリテンです',
      message,
      tileTypes: uniqueSorted([...past.culpritTileTypes, ...(cutsWait ? [tileType] : [])]),
    },
  ];
}

// ───────────────────────── 現在の状態 ─────────────────────────

/** 現在テンパイしている手のフリテン・役なしを知らせる。ツモ牌があれば引く前の手で判定する */
export function adviseState(state: GameState, seat: Seat): AdvisorWarning[] {
  const player = state.players[seat];
  if (handSize(player) === null || player.hand.length % 3 !== 1) return [];
  const hand = player.hand.map((t) => t.type);
  const waits = getWaitingTiles(hand, player.melds);
  return [
    ...furitenActive(state, seat, hand, waits),
    ...(canTsumoNow(state, seat) ? [] : noYakuWarnings(state, seat, hand, waits, null)),
  ];
}

function furitenActive(
  state: GameState,
  seat: Seat,
  hand: readonly TileType[],
  waits: readonly TileType[],
): AdvisorWarning[] {
  const player = state.players[seat];
  const furiten = checkFuriten(player, waits);
  if (!furiten.isFuriten) return [];

  const touched = (types: readonly TileType[]) => namesOf(waits.filter((t) => types.includes(t)));
  const causes = furiten.reasons.map((reason) => {
    if (reason === 'OWN_DISCARD') return `${touched(player.discards.map((d) => d.tile.type))}を自分で捨てている`;
    if (reason === 'SAME_TURN_PASS') return `さっき${touched(player.sameTurnMissedTypes)}を見逃した`;
    return `リーチ後に${touched(player.riichiMissedTypes)}を見逃した`;
  });
  const isTemporary = furiten.reasons.every((reason) => reason === 'SAME_TURN_PASS');
  const period = isTemporary ? '次に自分が牌を引くまで、' : '';
  const winnable = waits.filter((t) => winsWithYaku(state, seat, hand, t, true));
  const tsumo =
    winnable.length > 0
      ? `自分で引く「ツモ」なら${namesOf(winnable)}で上がれます。`
      : '自分で引く「ツモ」なら、「役」（上がりに必要な条件）を作れば上がれます。';
  return [
    {
      kind: 'FURITEN_ACTIVE',
      severity: 'warning',
      title: 'いまフリテンです',
      message: `${causes.join('うえ、')}ため、${period}相手の捨て牌では上がれません（フリテン）。${tsumo}`,
      tileTypes: furiten.culpritTileTypes,
    },
  ];
}

// ───────────────────────── 補助輪 ─────────────────────────

/** 名前は yaku.ts の役名と同じ */
const HINT_TEXT: Partial<Record<YakuId, { ready: string; possible: string }>> = {
  riichi: {
    ready: 'あと1枚で上がれる形です。自分の番に1000点を出して「リーチ」を宣言できます。',
    possible: '鳴かずに進め、あと1枚で上がれる形（テンパイ）になれば宣言できます。',
  },
  yakuhai_seat_wind: {
    ready: '自分の風の牌が3枚そろっています。上がれば役がつきます。',
    possible: '自分の風の牌が2枚あります。もう1枚そろえば役になり、鳴いても大丈夫です。',
  },
  yakuhai_round_wind: {
    ready: 'この場の風の牌（東）が3枚そろっています。上がれば役がつきます。',
    possible: 'この場の風の牌（東）が2枚あります。もう1枚そろえば役になり、鳴いても大丈夫です。',
  },
  yakuhai_haku: {
    ready: '白が3枚そろっています。上がれば役がつきます。',
    possible: '白が2枚あります。もう1枚そろえば役になり、鳴いても大丈夫です。',
  },
  yakuhai_hatsu: {
    ready: '發が3枚そろっています。上がれば役がつきます。',
    possible: '發が2枚あります。もう1枚そろえば役になり、鳴いても大丈夫です。',
  },
  yakuhai_chun: {
    ready: '中が3枚そろっています。上がれば役がつきます。',
    possible: '中が2枚あります。もう1枚そろえば役になり、鳴いても大丈夫です。',
  },
  tanyao: {
    ready: '全部が2〜8の数字の牌です。このまま上がれば役がつきます。',
    possible: '1・9・字の牌を手放し、2〜8の数字だけでそろえると役になります。',
  },
  chiitoitsu: {
    ready: '同じ牌2枚の組（対子）がほぼそろっています。7組そろえば上がりです。',
    possible: '同じ牌2枚の組（対子）が多い手です。鳴かずに7組そろえると役になります。',
  },
  toitoi: {
    ready: 'このまま同じ牌3枚の組だけでそろえて上がれば、役がつきます。',
    possible: '同じ牌3枚の組を4つ作ると役になります。ポンしても大丈夫です。',
  },
  honitsu: {
    ready: '1種類の数牌と字の牌だけの手です。このまま上がれば役がつきます。',
    possible: '1種類の数牌と字の牌だけでそろえると役になります。',
  },
  chinitsu: {
    ready: '1種類の数牌だけの手です。このまま上がれば大きな役がつきます。',
    possible: '1種類の数牌だけでそろえると大きな役になります。',
  },
  sanshoku_doujun: {
    ready: '萬子・筒子・索子で同じ数字の並びがそろっています。残せば役になります。',
    possible: '萬子・筒子・索子で同じ数字の並びをそろえると役になります。あと1枚です。',
  },
  ittsuu: {
    ready: '同じ種類で123・456・789がそろっています。残せば役になります。',
    possible: '同じ種類で123・456・789をそろえると役になります。あと1枚です。',
  },
};

/** 補助輪に表示する役候補。学習の中心になるリーチ・役牌・タンヤオから順に並ぶ */
export function getYakuHints(state: GameState, seat: Seat): YakuHint[] {
  const player = state.players[seat];
  if (handSize(player) === null) return [];
  const prospects = findProspects(state, seat);
  if (player.melds.length === 0) {
    const concealed = concealedTypes(player);
    if (player.isRiichi || canStillRiichi(state, player)) {
      const isTenpai = calculateShanten(concealed, []) <= 0;
      prospects.unshift({ id: 'riichi', status: isTenpai ? 'ready' : 'possible' });
    }
    const counts = toCounts(concealed);
    const pairs = counts.filter((n) => n >= 2).length;
    // 7種類の対子が必要なので、6組あっても残りが同じ牌ばかりなら、まだあと1組にならない
    const isReady = pairs >= 6 && counts.filter((n) => n > 0).length >= 7;
    if (pairs >= 4) prospects.push({ id: 'chiitoitsu', status: isReady ? 'ready' : 'possible' });
  }
  // リーチ後は手を変えられないので、これから狙う役は出さない
  const shown = player.isRiichi ? prospects.filter((p) => p.status === 'ready') : prospects;
  return shown.flatMap(({ id, status }) => {
    const text = HINT_TEXT[id];
    if (!text) return [];
    const comment = id === 'riichi' && player.isRiichi ? 'リーチ中です。上がれば役がつきます。' : text[status];
    return [{ id, name: YAKU_NAMES[id], status, comment }];
  });
}

/**
 * 最善の打牌候補。同評価なら 客風 → 役牌 → 1・9 → 2〜8 の順に手放しやすいものを残す。打牌を選べる番でなければ空。
 * 残り0枚の牌しか待てない形は、受け入れのある形がほかにある限り勧めない。
 */
export function recommendDiscards(state: GameState, seat: Seat): DiscardAnalysis[] {
  const player = state.players[seat];
  // 鳴いた直後はツモ牌がなくても打牌番なので、手牌の枚数で判断する
  if (handSize(player) !== 14 || player.isRiichi) return [];
  const legal = analyzeDiscards(concealedTypes(player), player.melds, getVisibleTiles(state, seat)).filter(
    (a) => !state.forbiddenDiscardTypes.includes(a.discard),
  );
  const alive = legal.filter((a) => a.acceptingCount > 0);
  const candidates = alive.length > 0 ? alive : legal;
  // analyzeDiscards は向聴数昇順→受け入れ枚数降順に並んでいる
  const best = candidates.filter(
    (a) => a.shanten === candidates[0].shanten && a.acceptingCount === candidates[0].acceptingCount,
  );
  // 序盤は同評価の牌が多く並ぶため、手放しやすい牌だけに絞って迷わせない
  const ease = (type: TileType) =>
    isHonor(type) ? (isYakuhai(state, seat, type) ? 2 : 3) : isTerminalOrHonor(type) ? 1 : 0;
  const easiest = Math.max(...best.map((a) => ease(a.discard)));
  return best.filter((a) => ease(a.discard) === easiest);
}
