import { describe, expect, it } from 'vitest';
import { currentGuide, evaluateScenario, toAction } from '../../src/curriculum/evaluator';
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
    const end = play(scenario, scenario.solution, (g) => {
      expect(evaluateScenario(scenario, g).status).toBe('in_progress');
      expect(currentGuide(scenario, g), `${scenario.id} の解説が無い`).not.toBeNull();
    });
    expect(end.phase).toBe('ROUND_END');
    expect(evaluateScenario(scenario, end)).toMatchObject({ status: 'cleared' });
  });
  it.each(scenarios.map((s) => [s.id, s] as const))('%s: 解説が勧める打牌は想定操作と一致し、その時点で手牌にある', (_, scenario) => {
    play(scenario, scenario.solution, (g, move) => {
      const guide = currentGuide(scenario, g)!;
      if (move.type !== 'discard' || guide.recommend === null) return;
      expect(guide.recommend).toBe(parseTiles(move.tile)[0]);
    });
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

describe('ステージ固有の学習ポイント', () => {
  const yakuOf = (id: string) => play(byId(id), byId(id).solution).result!.win!.evaluation.yaku.map((y) => y.id);
  it('Stage 2 は3役をそれぞれ体験する', () => {
    expect(yakuOf('2-1')).toContain('riichi');
    expect(yakuOf('2-2')).toContain('tanyao');
    expect(yakuOf('2-2')).not.toContain('riichi');
    expect(yakuOf('2-3')).toContain('yakuhai_haku');
  });
  it('Stage 3-1: 罠のチーで警告が出て、鳴くとその場で失敗になる', () => {
    const s = byId('3-1');
    const passIndex = s.solution.findIndex((m) => m.type === 'pass');
    const g = play(s, s.solution.slice(0, passIndex));
    const chi = getHumanCallOptions(g).find((o) => o.kind === 'chi')!;
    expect(adviseCall(g, 0, chi).map((w) => w.kind)).toEqual(['CALL_BREAKS_YAKU']);
    const called = stepGame(g, { type: 'CHI', tileIds: chi.tileIds });
    expect(evaluateScenario(s, called).status).toBe('failed');
  });
  it('Stage 3-2: 白のポンでは警告が出ない。見送って別の形で上がってもクリアにならない', () => {
    const s = byId('3-2');
    const ponIndex = s.solution.findIndex((m) => m.type === 'pon');
    const g = play(s, s.solution.slice(0, ponIndex));
    const pon = getHumanCallOptions(g).find((o) => o.kind === 'pon')!;
    expect(adviseCall(g, 0, pon)).toEqual([]);
  });
  it('Stage 4: 広く見える待ちを選ぶとフリテン警告が出て失敗になる', () => {
    const s = byId('4-1');
    const g = play(s, s.solution.slice(0, 1));
    const trap = parseTiles('8p')[0];
    expect(adviseDiscard(g, 0, trap).map((w) => w.kind)).toContain('FURITEN_IF_DISCARD');
    const safe = parseTiles('5p')[0];
    expect(adviseDiscard(g, 0, safe).map((w) => w.kind)).not.toContain('FURITEN_IF_DISCARD');
    const wrong = stepGame(g, toAction(g, { type: 'discard', tile: '8p' })!);
    expect(evaluateScenario(s, wrong).status).toBe('failed');
  });
});
