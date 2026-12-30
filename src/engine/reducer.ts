import { decideCpuCall, decideCpuTurn } from './cpu';
import {
  concealedTypes,
  evaluateWin,
  forbiddenAfterCall,
  getCallOptions,
  getHumanCallOptions,
  getTurnOptions,
  isWaitingOn,
  nextSeat,
  RIICHI_COST,
  SEATS,
} from './rules';
import { getWaitingTiles } from './shanten';
import { sortTiles } from './tiles';
import type {
  CallKind,
  CallOption,
  GameAction,
  GameConfig,
  GameState,
  Meld,
  PlayerState,
  RoundResult,
  Seat,
  TileInstance,
} from './types';
import { createRandomWall, createScriptedWall } from './wall';
import { calculateScore } from './yaku';

export { getHumanCallOptions, getTurnOptions, getVisibleTiles, seatWindOf } from './rules';
export type { TurnOptions } from './rules';

const INITIAL_SCORE = 25000;
const NOTEN_PENALTY = 3000;
const LAST_ROUND_INDEX = 3;
/** 局ごとに独立した山を作るためのシード間隔 */
const SEED_STRIDE = 0x9e3779b1;

const CALL_PRIORITY: Record<CallKind, number> = { ron: 0, pon: 1, chi: 2 };

type Deltas = [number, number, number, number];

// ───────────────────────── 生成 ─────────────────────────

export function createIdleState(): GameState {
  return {
    phase: 'IDLE',
    config: { seed: 0, humanSeat: 0, cpuDifficulty: 'easy', length: 'single' },
    players: SEATS.map((seat) => createPlayer(seat, INITIAL_SCORE, [])),
    dealer: 0,
    roundIndex: 0,
    honba: 0,
    riichiSticks: 0,
    handNumber: 0,
    currentSeat: 0,
    liveWall: [],
    deadWall: [],
    doraIndicators: [],
    pendingCall: null,
    forbiddenDiscardTypes: [],
    result: null,
  };
}

function createPlayer(seat: Seat, score: number, hand: readonly TileInstance[]): PlayerState {
  return {
    seat,
    score,
    hand,
    drawnTile: null,
    melds: [],
    discards: [],
    isRiichi: false,
    sameTurnMissedTypes: [],
    riichiMissedTypes: [],
  };
}

type RoundSetup = Pick<GameState, 'config' | 'dealer' | 'roundIndex' | 'honba' | 'riichiSticks' | 'handNumber'>;

function startRound(setup: RoundSetup, scores: readonly number[]): GameState {
  const { config, handNumber, dealer } = setup;
  const wall =
    config.script && handNumber === 0
      ? createScriptedWall(config.script)
      : createRandomWall((config.seed + Math.imul(handNumber, SEED_STRIDE)) >>> 0);
  const dealt: GameState = {
    ...createIdleState(),
    ...setup,
    players: SEATS.map((seat) => createPlayer(seat, scores[seat], wall.hands[seat])),
    liveWall: wall.liveWall,
    deadWall: wall.deadWall,
    doraIndicators: [wall.doraIndicator],
  };
  return drawFor(dealt, dealer);
}

function startGame(config: GameConfig): GameState {
  return startRound(
    { config, dealer: 0, roundIndex: 0, honba: 0, riichiSticks: 0, handNumber: 0 },
    SEATS.map(() => INITIAL_SCORE),
  );
}

// ───────────────────────── 更新ヘルパー ─────────────────────────

function updatePlayer(state: GameState, seat: Seat, update: (player: PlayerState) => Partial<PlayerState>): GameState {
  return { ...state, players: state.players.map((p) => (p.seat === seat ? { ...p, ...update(p) } : p)) };
}

const turnPhase = (state: GameState, seat: Seat) => (seat === state.config.humanSeat ? 'PLAYER_TURN' : 'CPU_TURN');

function drawFor(state: GameState, seat: Seat): GameState {
  const [tile, ...liveWall] = state.liveWall;
  const drawn = updatePlayer(state, seat, () => ({ drawnTile: tile, sameTurnMissedTypes: [] }));
  return { ...drawn, liveWall, currentSeat: seat, phase: turnPhase(state, seat), pendingCall: null };
}

// ───────────────────────── 打牌と応答の解決 ─────────────────────────

function discard(state: GameState, seat: Seat, tileId: number, riichi: boolean): GameState {
  const options = getTurnOptions(state, seat);
  if (!(riichi ? options.riichiDiscardIds : options.legalDiscardIds).includes(tileId)) return state;

  const player = state.players[seat];
  const held = player.drawnTile ? [...player.hand, player.drawnTile] : player.hand;
  const tile = held.find((t) => t.id === tileId)!;
  const discarded: GameState = {
    ...updatePlayer(state, seat, (p) => ({
      hand: sortTiles(held.filter((t) => t.id !== tileId)),
      drawnTile: null,
      isRiichi: p.isRiichi || riichi,
      discards: [
        ...p.discards,
        { tile, wasCalled: false, isRiichiDeclaration: riichi, isTsumogiri: p.drawnTile?.id === tileId },
      ],
    })),
    forbiddenDiscardTypes: [],
  };

  const callOptions = getCallOptions(discarded, tile, seat);
  const pending: GameState = {
    ...discarded,
    phase: 'WAIT_CALL_RESPONSE',
    pendingCall: { tile, fromSeat: seat, options: callOptions },
  };
  return callOptions.length > 0 ? pending : resolveCall(pending, null);
}

/** 人間の応答（null は見送り）とCPU全員の判断を合わせ、最優先の1つを採用する */
function collectResponses(state: GameState, humanChoice: CallOption | null): GameState {
  const { options, fromSeat } = state.pendingCall!;
  const choices = SEATS.filter((seat) => seat !== state.config.humanSeat)
    .map((seat) => {
      const own = options.filter((o) => o.seat === seat);
      return own.length > 0 ? decideCpuCall(state, seat, own) : null;
    })
    .concat(humanChoice)
    .filter((choice) => choice !== null);
  // 同じ種類なら放銃者に近い席を優先する（頭ハネ）
  const distance = (seat: Seat) => (seat - fromSeat + 4) % 4;
  choices.sort((a, b) => CALL_PRIORITY[a.kind] - CALL_PRIORITY[b.kind] || distance(a.seat) - distance(b.seat));
  return resolveCall(state, choices[0] ?? null);
}

function resolveCall(state: GameState, choice: CallOption | null): GameState {
  const { tile, fromSeat } = state.pendingCall!;
  if (choice?.kind === 'ron') return finishByRon(state, choice.seat);

  let next = recordMissedWins(settleRiichi(state, fromSeat), tile, fromSeat);
  if (choice) return applyMeld(next, choice);
  next = { ...next, pendingCall: null };
  return next.liveWall.length === 0 ? finishByDraw(next) : drawFor(next, nextSeat(fromSeat));
}

/** ロンされなかった宣言牌はリーチ成立。ここで初めて1000点を供託する */
function settleRiichi(state: GameState, seat: Seat): GameState {
  if (!state.players[seat].discards.at(-1)!.isRiichiDeclaration) return state;
  return {
    ...updatePlayer(state, seat, (p) => ({ score: p.score - RIICHI_COST })),
    riichiSticks: state.riichiSticks + 1,
  };
}

/** 待ち牌が通過した席に見逃しを記録する。役の有無は問わない */
function recordMissedWins(state: GameState, tile: TileInstance, fromSeat: Seat): GameState {
  const { type } = tile;
  const add = (types: readonly number[]) => (types.includes(type) ? types : [...types, type]);
  return {
    ...state,
    players: state.players.map((p) => {
      if (p.seat === fromSeat || !isWaitingOn(p, type)) return p;
      return p.isRiichi
        ? { ...p, riichiMissedTypes: add(p.riichiMissedTypes) }
        : { ...p, sameTurnMissedTypes: add(p.sameTurnMissedTypes) };
    }),
  };
}

function applyMeld(state: GameState, choice: CallOption): GameState {
  const { tile, fromSeat } = state.pendingCall!;
  const own = state.players[choice.seat].hand.filter((t) => choice.tileIds.includes(t.id));
  const meld: Meld = {
    type: choice.kind === 'pon' ? 'pon' : 'chi',
    tiles: sortTiles([...own, tile]),
    calledTile: tile,
    fromSeat,
  };
  const marked = updatePlayer(state, fromSeat, (p) => ({
    discards: p.discards.map((d) => (d.tile.id === tile.id ? { ...d, wasCalled: true } : d)),
  }));
  const melded = updatePlayer(marked, choice.seat, (p) => ({
    hand: p.hand.filter((t) => !choice.tileIds.includes(t.id)),
    melds: [...p.melds, meld],
  }));
  return {
    ...melded,
    phase: turnPhase(state, choice.seat),
    currentSeat: choice.seat,
    pendingCall: null,
    forbiddenDiscardTypes: forbiddenAfterCall(tile.type, own.map((t) => t.type)),
  };
}

// ───────────────────────── 局の終了 ─────────────────────────

function finishRound(
  state: GameState,
  deltas: Deltas,
  result: Pick<RoundResult, 'kind' | 'win' | 'tenpaiSeats' | 'dealerContinues'>,
): GameState {
  const players = state.players.map((p) => ({ ...p, score: p.score + deltas[p.seat] }));
  const isGameOver =
    state.config.length === 'single' ||
    players.some((p) => p.score < 0) ||
    (state.roundIndex === LAST_ROUND_INDEX && !result.dealerContinues);
  return {
    ...state,
    phase: 'ROUND_END',
    players,
    pendingCall: null,
    result: { ...result, scoreDeltas: deltas, isGameOver },
  };
}

function finishByWin(state: GameState, seat: Seat, winningTile: TileInstance, loserSeat: Seat | null): GameState {
  const isTsumo = loserSeat === null;
  const player = state.players[seat];
  const evaluation = evaluateWin(state, seat, player.hand.map((t) => t.type), winningTile.type, isTsumo);
  if (!evaluation?.hasYaku) throw new Error(`席${seat}は和了できません`);
  const score = calculateScore(evaluation.totalHan, seat === state.dealer, isTsumo);

  const deltas: Deltas = [0, 0, 0, 0];
  const pay = (from: Seat, points: number) => {
    deltas[from] -= points;
    deltas[seat] += points;
  };
  if (loserSeat !== null) pay(loserSeat, score.ronPayment + state.honba * 300);
  else {
    for (const from of SEATS.filter((s) => s !== seat)) {
      const base = from === state.dealer ? score.tsumoFromDealer : score.tsumoFromNonDealer;
      pay(from, base + state.honba * 100);
    }
  }
  deltas[seat] += state.riichiSticks * RIICHI_COST;

  return finishRound({ ...state, riichiSticks: 0 }, deltas, {
    kind: 'win',
    win: { seat, isTsumo, loserSeat, hand: player.hand, melds: player.melds, winningTile, evaluation, score },
    tenpaiSeats: [],
    dealerContinues: seat === state.dealer,
  });
}

function finishByRon(state: GameState, seat: Seat): GameState {
  const { tile, fromSeat } = state.pendingCall!;
  // 宣言牌でロンされたリーチは成立しない
  const settled = state.players[fromSeat].discards.at(-1)!.isRiichiDeclaration
    ? updatePlayer(state, fromSeat, () => ({ isRiichi: false }))
    : state;
  return finishByWin(settled, seat, tile, fromSeat);
}

function tsumo(state: GameState, seat: Seat): GameState {
  if (!getTurnOptions(state, seat).canTsumo) return state;
  return finishByWin(state, seat, state.players[seat].drawnTile!, null);
}

function finishByDraw(state: GameState): GameState {
  const tenpaiSeats = SEATS.filter(
    (seat) => getWaitingTiles(concealedTypes(state.players[seat]), state.players[seat].melds).length > 0,
  );
  const count = tenpaiSeats.length;
  const deltas: Deltas = [0, 0, 0, 0];
  if (count > 0 && count < 4) {
    for (const seat of SEATS) {
      deltas[seat] = tenpaiSeats.includes(seat) ? NOTEN_PENALTY / count : -NOTEN_PENALTY / (4 - count);
    }
  }
  return finishRound(state, deltas, {
    kind: 'exhaustive_draw',
    win: null,
    tenpaiSeats,
    dealerContinues: tenpaiSeats.includes(state.dealer),
  });
}

function nextRound(state: GameState): GameState {
  const result = state.result!;
  if (result.isGameOver) {
    const top = Math.max(...state.players.map((p) => p.score));
    const first = state.players.find((p) => p.score === top)!.seat;
    const collected = updatePlayer(state, first, (p) => ({ score: p.score + state.riichiSticks * RIICHI_COST }));
    return { ...collected, phase: 'GAME_END', riichiSticks: 0 };
  }
  const { dealerContinues } = result;
  return startRound(
    {
      config: state.config,
      dealer: dealerContinues ? state.dealer : nextSeat(state.dealer),
      roundIndex: dealerContinues ? state.roundIndex : state.roundIndex + 1,
      honba: dealerContinues || result.kind === 'exhaustive_draw' ? state.honba + 1 : 0,
      riichiSticks: state.riichiSticks,
      handNumber: state.handNumber + 1,
    },
    state.players.map((p) => p.score),
  );
}

// ───────────────────────── 公開Reducer ─────────────────────────

function respondAsHuman(state: GameState, kind: CallKind | null, tileIds: readonly number[] = []): GameState {
  const options = getHumanCallOptions(state);
  if (options.length === 0) return state;
  if (kind === null) return collectResponses(state, null);
  const option = options.find(
    (o) => o.kind === kind && o.tileIds.length === tileIds.length && o.tileIds.every((id) => tileIds.includes(id)),
  );
  return option ? collectResponses(state, option) : state;
}

function stepCpu(state: GameState): GameState {
  if (state.phase === 'WAIT_CALL_RESPONSE') {
    return getHumanCallOptions(state).length > 0 ? state : collectResponses(state, null);
  }
  if (state.phase !== 'CPU_TURN') return state;
  const seat = state.currentSeat;
  const action = decideCpuTurn(state, seat);
  if (action.type === 'TSUMO') return tsumo(state, seat);
  if (action.type === 'DISCARD') return discard(state, seat, action.tileId, action.riichi ?? false);
  throw new Error(`CPUの行動が不正です: ${action.type}`);
}

/** 対局の唯一の状態遷移関数。現在のフェーズで不正なアクションは同じ参照の state を返す */
export function stepGame(state: GameState, action: GameAction): GameState {
  const isHumanTurn = state.phase === 'PLAYER_TURN';
  switch (action.type) {
    case 'START_GAME':
      return startGame(action.config);
    case 'DISCARD':
      return isHumanTurn ? discard(state, state.currentSeat, action.tileId, action.riichi ?? false) : state;
    case 'TSUMO':
      return isHumanTurn ? tsumo(state, state.currentSeat) : state;
    case 'RON':
      return respondAsHuman(state, 'ron');
    case 'PON':
      return respondAsHuman(state, 'pon', action.tileIds);
    case 'CHI':
      return respondAsHuman(state, 'chi', action.tileIds);
    case 'PASS':
      return respondAsHuman(state, null);
    case 'STEP_CPU':
      return stepCpu(state);
    case 'NEXT_ROUND':
      return state.phase === 'ROUND_END' ? nextRound(state) : state;
    case 'RETRY_STAGE':
      return state.phase === 'IDLE' ? state : startGame(state.config);
  }
}

// ───────────────────────── 検証用 ─────────────────────────

/** 鳴かれた河の牌は副露側で数える。常に136になる */
export function countAllTiles(state: GameState): number {
  const held = state.players.reduce(
    (sum, p) =>
      sum +
      p.hand.length +
      (p.drawnTile ? 1 : 0) +
      p.melds.reduce((n, m) => n + m.tiles.length, 0) +
      p.discards.filter((d) => !d.wasCalled).length,
    0,
  );
  return held + state.liveWall.length + state.deadWall.length + state.doraIndicators.length;
}

/** 供託込みの総点数。常に100,000になる */
export function totalPoints(state: GameState): number {
  return state.players.reduce((sum, p) => sum + p.score, 0) + state.riichiSticks * RIICHI_COST;
}
