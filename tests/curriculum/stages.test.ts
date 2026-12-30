import { describe, expect, it } from 'vitest';
import { currentGuide, evaluateScenario, solutionOf, toAction } from '../../src/curriculum/evaluator';
import { FREE_PLAY_STAGE_ID, STAGES, type Scenario, type ScriptedMove } from '../../src/curriculum/stages';
import { adviseCall, adviseDiscard } from '../../src/engine/advisor';
import {
  countAllTiles, createIdleState, getHumanCallOptions, getTurnOptions, stepGame, totalPoints,
} from '../../src/engine/reducer';
import { parseTiles } from '../../src/engine/tiles';
import type { GameState } from '../../src/engine/types';

const start = (s: Scenario): GameState => stepGame(createIdleState(), { type: 'START_GAME', config: s.config });
/** 人間の判断が必要になるまで進める。リーチ後のツモ切りはストアと同じく自動 */
const advance = (s: GameState): GameState => {
  for (let i = 0; i < 300; i++) {
    const { isRiichi, drawnTile } = s.players[0];
    const isAutoDiscard = s.phase === 'PLAYER_TURN' && isRiichi && drawnTile && !getTurnOptions(s, 0).canTsumo;
    const n = stepGame(s, isAutoDiscard ? { type: 'DISCARD', tileId: drawnTile.id } : { type: 'STEP_CPU' });
    if (n === s) return s;
    s = n;
  }
  throw new Error('CPUが止まらない');
};
/** 想定操作を順に適用する。想定外の局面で人間に判断を求められたら失敗する */
function play(scenario: Scenario, moves: readonly ScriptedMove[], onDecision?: (g: GameState, m: ScriptedMove) => void): GameState {
  let g = advance(start(scenario));
  for (const move of moves) {
    onDecision?.(g, move);
    const action = toAction(g, move);
    expect(action, `${scenario.id}: ${JSON.stringify(move)} を実行できない (${g.phase})`).not.toBeNull();
    const n = stepGame(g, action!);
    expect(n, `${scenario.id}: ${JSON.stringify(move)} が不正`).not.toBe(g);
    g = advance(n);
    expect(countAllTiles(g)).toBe(136);
    expect(totalPoints(g)).toBe(100000);
  }
  return g;
}
const byId = (id: string) => STAGES.flatMap((s) => s.scenarios).find((s) => s.id === id)!;

describe('ステージ定義', () => {
  it('Stage 1〜5 が揃い、6 はフリー対局', () => {
    expect(STAGES.map((s) => s.id)).toEqual([1, 2, 3, 4, 5]);
    expect(FREE_PLAY_STAGE_ID).toBe(6);
  });
  const scenarios = STAGES.flatMap((s) => s.scenarios);
  it('シナリオIDは重複しない', () => expect(new Set(scenarios.map((s) => s.id)).size).toBe(scenarios.length));

  it.each(scenarios.map((s) => [s.id, s] as const))('%s: 想定操作でクリアでき、途中は判定が確定しない', (_, scenario) => {
    let index = 0;
    const end = play(scenario, solutionOf(scenario), (g) => {
      expect(evaluateScenario(scenario, g).status).toBe('in_progress');
      const guide = currentGuide(scenario, g);
      expect(guide?.text).toBe(scenario.steps[index++].text);
    });
    expect(end.phase).toBe('ROUND_END');
    expect(evaluateScenario(scenario, end)).toMatchObject({ status: 'cleared' });
  });
  it.each(scenarios.map((s) => [s.id, s] as const))('%s: どんな打ち方をしても行き詰まらず結果が出る', (_, scenario) => {
    for (let variant = 0; variant < 14; variant++) {
      let g = advance(start(scenario));
      for (let i = 0; i < 100 && g.phase !== 'ROUND_END'; i++) {
        const calls = getHumanCallOptions(g);
        if (calls.length > 0) g = stepGame(g, { type: 'PASS' });
        else {
          const ids = getTurnOptions(g, 0).legalDiscardIds;
          g = stepGame(g, { type: 'DISCARD', tileId: ids[variant % ids.length] });
        }
        g = advance(g);
      }
      expect(g.phase).toBe('ROUND_END');
      const outcome = evaluateScenario(scenario, g);
      expect(outcome.status).toBe('failed');
      expect(outcome.message.length).toBeGreaterThan(0);
    }
  });
});

describe('想定外の打ち方をしたとき', () => {
  const D = (tile: string, riichi = false): ScriptedMove => ({ type: 'discard', tile, riichi });
  const after = (id: string, moves: ScriptedMove[]) => {
    const scenario = byId(id);
    const game = play(scenario, moves);
    return { scenario, game, guide: currentGuide(scenario, game), outcome: evaluateScenario(scenario, game) };
  };
  it.each([
    ['1-2', '5p'], ['2-2', '6m'], ['2-3', '7p'], ['4-1', '6p'],
  ])('%s: %s を切ると、局面と合わない手順解説を出さず一般的な案内に切り替わる', (id, tile) => {
    const { scenario, game, guide } = after(id, [D(tile)]);
    if (game.phase === 'PLAYER_TURN') expect(guide!.text).toBe(scenario.fallback);
    expect(scenario.steps.map((s) => s.text)).not.toContain(guide!.text);
  });
  it('2-1: 役のない手なので、リーチしなければロンできない', () => {
    const { game, guide, scenario } = after('2-1', [D('1z')]);
    expect(game.phase).toBe('PLAYER_TURN'); // 5索は通過済み
    expect(game.players[0].sameTurnMissedTypes.length + game.players[2].discards.length).toBeGreaterThan(0);
    expect(guide!.text).toBe(scenario.fallback);
  });
  it('2-2: 目標の役にならないロンは、そうと分かる案内になる', () => {
    const { game, guide } = after('2-2', [D('6m'), D('1z', true)]);
    expect(getHumanCallOptions(game).some((o) => o.kind === 'ron')).toBe(true);
    expect(guide!.text).toContain('目標');
    expect(guide!.text).not.toContain('タンヤオです');
  });
  it('3-2: 白を見送ったら、その場でやり直しを案内する', () => {
    const { outcome } = after('3-2', [D('2z'), { type: 'pass' }]);
    expect(outcome.status).toBe('failed');
  });
  it('4-1: 先に8筒を切ってもフリテンでなければ、ツモ和了でクリアになる', () => {
    expect(after('4-1', [D('8p'), { type: 'tsumo' }]).outcome.status).toBe('cleared');
  });
  it('4-1: フリテンのままツモっても、フリテンを避ける目標は達成にならない', () => {
    const { game, outcome } = after('4-1', [D('4p'), D('8p')]);
    expect(game.players[0].drawnTile).not.toBeNull();
    expect(outcome.status).toBe('failed');
  });
  it('目標と違う形で上がったときは「完成していない」とは言わない', () => {
    const s = byId('1-1');
    const won = play(s, solutionOf(s));
    const asRon: GameState = { ...won, result: { ...won.result!, win: { ...won.result!.win!, isTsumo: false, loserSeat: 1 } } };
    const outcome = evaluateScenario(s, asRon);
    expect(outcome.status).toBe('failed');
    expect(outcome.message).toContain('上がれました');
    expect(outcome.message).toContain(s.goal);
  });
});

describe('ステージ固有の学習ポイント', () => {
  it('Stage 2-1 はリーチ以外の役がない', () => {
    expect(yakuOf('2-1').filter((id) => id !== 'dora')).toEqual(['riichi']);
  });
  const yakuOf = (id: string) => play(byId(id), solutionOf(byId(id))).result!.win!.evaluation.yaku.map((y) => y.id);
  it('Stage 2 は3役をそれぞれ体験する', () => {
    expect(yakuOf('2-1')).toContain('riichi');
    expect(yakuOf('2-2')).toContain('tanyao');
    expect(yakuOf('2-2')).not.toContain('riichi');
    expect(yakuOf('2-3')).toContain('yakuhai_haku');
  });
  it('Stage 3-1: 罠のチーで警告が出て、鳴くとその場で失敗になる', () => {
    const s = byId('3-1');
    const passIndex = solutionOf(s).findIndex((m) => m.type === 'pass');
    const g = play(s, solutionOf(s).slice(0, passIndex));
    const chi = getHumanCallOptions(g).find((o) => o.kind === 'chi')!;
    expect(adviseCall(g, 0, chi).map((w) => w.kind)).toEqual(['CALL_BREAKS_YAKU']);
    const called = stepGame(g, { type: 'CHI', tileIds: chi.tileIds });
    expect(evaluateScenario(s, called).status).toBe('failed');
  });
  it('Stage 3-2: 白のポンでは警告が出ない。見送って別の形で上がってもクリアにならない', () => {
    const s = byId('3-2');
    const ponIndex = solutionOf(s).findIndex((m) => m.type === 'pon');
    const g = play(s, solutionOf(s).slice(0, ponIndex));
    const pon = getHumanCallOptions(g).find((o) => o.kind === 'pon')!;
    expect(adviseCall(g, 0, pon)).toEqual([]);
  });
  it('Stage 4: 広く見える待ちを選ぶとフリテン警告が出て失敗になる', () => {
    const s = byId('4-1');
    const g = play(s, solutionOf(s).slice(0, 1));
    const trap = parseTiles('8p')[0];
    expect(adviseDiscard(g, 0, trap).map((w) => w.kind)).toContain('FURITEN_IF_DISCARD');
    const safe = parseTiles('5p')[0];
    expect(adviseDiscard(g, 0, safe).map((w) => w.kind)).not.toContain('FURITEN_IF_DISCARD');
    const wrong = stepGame(g, toAction(g, { type: 'discard', tile: '8p' })!);
    expect(evaluateScenario(s, wrong).status).toBe('failed');
  });
});
