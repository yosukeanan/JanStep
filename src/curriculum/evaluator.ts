import { checkFuriten } from '../engine/furiten';
import { getHumanCallOptions, getTurnOptions, stepGame } from '../engine/reducer';
import { getWaitingTiles } from '../engine/shanten';
import { parseTiles } from '../engine/tiles';
import type { GameAction, GameState, PlayerState, TileType } from '../engine/types';
import type { GuideStep, Scenario, ScriptedMove } from './stages';

const HUMAN = 0;

export interface ScenarioOutcome {
  readonly status: 'in_progress' | 'cleared' | 'failed';
  readonly message: string;
}

export interface GuideMessage {
  readonly text: string;
  readonly highlightTypes: readonly TileType[];
}

export const solutionOf = (scenario: Scenario): ScriptedMove[] => scenario.steps.map((s) => s.move);

// ───────────────────────── クリア判定 ─────────────────────────

/**
 * 鳴いてはいけない場面で鳴いたなど、もう達成できないことが確定した時点で
 * 局の途中でも failed を返す（終局まで待たせずにやり直しを案内するため）。
 */
export function evaluateScenario(scenario: Scenario, game: GameState): ScenarioOutcome {
  const { clear, clearMessage, failMessage } = scenario;
  const player = game.players[HUMAN];
  const failed: ScenarioOutcome = { status: 'failed', message: failMessage };

  if (clear.mustStayClosed && player.melds.length > 0) return failed;
  if (clear.mustAvoidFuriten && isDiscardFuriten(player)) return failed;
  if (clear.mustPon && hasMissedPon(game, parseTiles(clear.mustPon)[0])) return failed;
  if (!game.result) return { status: 'in_progress', message: scenario.goal };

  const { win } = game.result;
  if (win?.seat !== HUMAN) return failed;
  const yakuIds = win.evaluation.yaku.map((y) => y.id);
  const isCleared =
    (!clear.winBy || win.isTsumo === (clear.winBy === 'tsumo')) &&
    (clear.yaku ?? []).every((id) => yakuIds.includes(id)) &&
    (!clear.mustPon || hasPon(player, parseTiles(clear.mustPon)[0]));
  if (isCleared) return { status: 'cleared', message: clearMessage };
  return {
    status: 'failed',
    message: `上がれました！ただ、今回の目標は「${scenario.goal}」です。もう一度挑戦してみましょう。`,
  };
}

/** 自分の捨て牌が待ちに入っているか。見逃しによる一時的なフリテンは含めない */
function isDiscardFuriten(player: PlayerState): boolean {
  if (player.hand.length % 3 !== 1) return false;
  const waits = getWaitingTiles(player.hand.map((t) => t.type), player.melds);
  return checkFuriten(player, waits).reasons.includes('OWN_DISCARD');
}

const hasPon = (player: PlayerState, type: TileType): boolean =>
  player.melds.some((m) => m.type === 'pon' && m.calledTile.type === type);

/** ポンすべき牌が誰にも鳴かれないまま河に流れた */
function hasMissedPon(game: GameState, type: TileType): boolean {
  if (hasPon(game.players[HUMAN], type)) return false;
  const canStillCall = getHumanCallOptions(game).some((o) => o.kind === 'pon') && game.pendingCall?.tile.type === type;
  return !canStillCall && game.players.some((p) => p.discards.some((d) => d.tile.type === type && !d.wasCalled));
}

// ───────────────────────── 手順解説 ─────────────────────────

/**
 * 現在の局面に合う解説。人間の判断待ちでなければ null。
 * 想定手順どおりに進んでいる間はその手の解説を、外れたら局面から導いた一般的な案内を返す。
 */
export function currentGuide(scenario: Scenario, game: GameState): GuideMessage | null {
  const calls = getHumanCallOptions(game);
  const isMyTurn = game.phase === 'PLAYER_TURN';
  if (calls.length === 0 && !isMyTurn) return null;

  const step = scriptedStep(scenario, game);
  if (step) return { text: step.text, highlightTypes: parseTiles(step.highlight ?? '') };

  const canRon = calls.some((o) => o.kind === 'ron');
  if (canRon || (isMyTurn && getTurnOptions(game, HUMAN).canTsumo)) {
    return { text: winGuide(scenario, game, canRon ? 'RON' : 'TSUMO'), highlightTypes: [] };
  }
  if (calls.length > 0) {
    return { text: `鳴くかどうかを選べます。迷ったら「パス」で大丈夫です。${scenario.fallback}`, highlightTypes: [] };
  }
  return { text: scenario.fallback, highlightTypes: [] };
}

function winGuide(scenario: Scenario, game: GameState, type: 'RON' | 'TSUMO'): string {
  const label = type === 'RON' ? 'ロン' : 'ツモ';
  const isGoal = evaluateScenario(scenario, stepGame(game, { type })).status === 'cleared';
  return isGoal
    ? `上がれます！「${label}」を押しましょう。`
    : `「${label}」で上がれますが、今回の目標「${scenario.goal}」は達成になりません。`;
}

/** これまでの自分の行動が想定手順と一致し、次の一手を今実行できるなら、そのステップを返す */
function scriptedStep(scenario: Scenario, game: GameState): GuideStep | null {
  const { discards, melds } = game.players[HUMAN];
  // リーチ後のツモ切りは自動なので、宣言牌までを比べる
  const riichiIndex = discards.findIndex((d) => d.isRiichiDeclaration);
  const own = riichiIndex < 0 ? discards : discards.slice(0, riichiIndex + 1);
  const isResponding = game.phase === 'WAIT_CALL_RESPONSE';

  let discardCount = 0;
  let meldCount = 0;
  for (const step of scenario.steps) {
    const { move } = step;
    if (move.type === 'discard' && discardCount < own.length) {
      const done = own[discardCount++];
      if (done.tile.type !== parseTiles(move.tile)[0] || done.isRiichiDeclaration !== (move.riichi ?? false)) return null;
    } else if ((move.type === 'pon' || move.type === 'chi') && meldCount < melds.length) {
      meldCount++;
    } else if (move.type === 'pass' && (!isResponding || discardCount < own.length)) {
      // 見送りは記録に残らないため、応答待ちでないか後の打牌があれば済んだものとみなす
      continue;
    } else {
      const isUpToDate = discardCount === own.length && meldCount === melds.length;
      const action = isUpToDate ? toAction(game, move) : null;
      return action && stepGame(game, action) !== game ? step : null;
    }
  }
  return null;
}

/** 想定操作を現在の局面の GameAction に変換する。実行できなければ null */
export function toAction(game: GameState, move: ScriptedMove): GameAction | null {
  const calls = getHumanCallOptions(game);
  switch (move.type) {
    case 'discard': {
      const type = parseTiles(move.tile)[0];
      const { hand, drawnTile } = game.players[HUMAN];
      const tile = drawnTile?.type === type ? drawnTile : hand.find((t) => t.type === type);
      return tile ? { type: 'DISCARD', tileId: tile.id, riichi: move.riichi ?? false } : null;
    }
    case 'tsumo':
      return { type: 'TSUMO' };
    case 'ron':
      return calls.some((o) => o.kind === 'ron') ? { type: 'RON' } : null;
    case 'pass':
      return calls.length > 0 ? { type: 'PASS' } : null;
    case 'pon': {
      const option = calls.find((o) => o.kind === 'pon');
      return option ? { type: 'PON', tileIds: option.tileIds } : null;
    }
    case 'chi': {
      const own = parseTiles(move.with);
      const option = calls.find((o) => o.kind === 'chi' && o.tileIds.every((id, i) => Math.floor(id / 4) === own[i]));
      return option ? { type: 'CHI', tileIds: option.tileIds } : null;
    }
  }
}
