import { checkFuriten } from '../engine/furiten';
import { getHumanCallOptions, getTurnOptions } from '../engine/reducer';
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
  /** 勧める打牌 */
  readonly recommend: TileType | null;
}

/**
 * クリア判定。鳴いてはいけない場面で鳴いたなど、もう達成できないことが確定した時点で
 * 局の途中でも failed を返す（終局まで待たせずにやり直しを案内するため）。
 */
export function evaluateScenario(scenario: Scenario, game: GameState): ScenarioOutcome {
  const { clear, clearMessage, failMessage } = scenario;
  const player = game.players[HUMAN];
  const failed: ScenarioOutcome = { status: 'failed', message: failMessage };

  if (clear.mustStayClosed && player.melds.length > 0) return failed;
  if (clear.mustAvoidFuriten && isFuritenTenpai(player)) return failed;
  if (!game.result) return { status: 'in_progress', message: scenario.goal };

  const { win } = game.result;
  if (win?.seat !== HUMAN) return failed;
  const yakuIds = win.evaluation.yaku.map((y) => y.id);
  const isCleared =
    (!clear.winBy || win.isTsumo === (clear.winBy === 'tsumo')) &&
    (clear.yaku ?? []).every((id) => yakuIds.includes(id)) &&
    (!clear.mustPon || win.melds.some((m) => m.type === 'pon' && m.calledTile.type === parseTiles(clear.mustPon!)[0]));
  return isCleared ? { status: 'cleared', message: clearMessage } : failed;
}

/** 打牌を終えた13枚の状態でフリテンか。打牌番の途中では判定しない */
function isFuritenTenpai(player: PlayerState): boolean {
  if (player.hand.length + player.melds.length * 3 !== 13 || player.drawnTile) return false;
  const waits = getWaitingTiles(player.hand.map((t) => t.type), player.melds);
  return checkFuriten(player, waits).isFuriten;
}

/** 現在の局面に合う手順解説。人間の判断待ちでなければ null */
export function currentGuide(scenario: Scenario, game: GameState): GuideMessage | null {
  const step = findStep(scenario, game);
  if (step === null) return null;
  return {
    text: step?.text ?? scenario.fallback,
    highlightTypes: parseTiles(step?.highlight ?? ''),
    recommend: step?.discard ? parseTiles(step.discard)[0] : null,
  };
}

/** null: 判断待ちではない / undefined: 該当ステップなし */
function findStep(scenario: Scenario, game: GameState): GuideStep | null | undefined {
  const { steps } = scenario;
  const calls = getHumanCallOptions(game);
  if (calls.length > 0) {
    // ロンできるなら必ずロンの案内を優先する
    return (['ron', 'pon', 'chi'] as const)
      .filter((kind) => calls.some((o) => o.kind === kind))
      .map((kind) => steps.find((s) => s.at === kind))
      .find((s) => s !== undefined);
  }
  if (game.phase !== 'PLAYER_TURN') return null;
  if (getTurnOptions(game, HUMAN).canTsumo) return steps.find((s) => s.at === 'tsumo');

  const player = game.players[HUMAN];
  const held = [...player.hand, ...(player.drawnTile ? [player.drawnTile] : [])].map((t) => t.type);
  return steps.find(
    (s) =>
      typeof s.at === 'object' &&
      s.at.turn === player.discards.length &&
      (!s.discard || held.includes(parseTiles(s.discard)[0])),
  );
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
