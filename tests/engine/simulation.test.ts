import { describe, expect, it } from 'vitest';
import { countAllTiles, createIdleState, stepGame, totalPoints } from '../../src/engine/reducer';
import type { CpuDifficulty, GameState } from '../../src/engine/types';

const MAX_STEPS = 200;

function assertInvariants(s: GameState, label: string) {
  // expect を毎ステップ呼ぶと遅いため、違反時だけ失敗させる
  if (countAllTiles(s) !== 136) throw new Error(`${label}: 総牌数 ${countAllTiles(s)}`);
  if (totalPoints(s) !== 100000) throw new Error(`${label}: 総点数 ${totalPoints(s)}`);
}

function start(seed: number, cpuDifficulty: CpuDifficulty, length: 'single' | 'east'): GameState {
  return stepGame(createIdleState(), { type: 'START_GAME', config: { seed, humanSeat: null, cpuDifficulty, length } });
}

function playRound(state: GameState, label: string): GameState {
  let s = state;
  for (let i = 0; i < MAX_STEPS; i++) {
    assertInvariants(s, `${label} step ${i}`);
    if (s.phase === 'ROUND_END') return s;
    const next = stepGame(s, { type: 'STEP_CPU' });
    if (next === s) throw new Error(`${label}: step ${i} で進行しない (${s.phase})`);
    s = next;
  }
  throw new Error(`${label}: ${MAX_STEPS}ステップ超過`);
}

describe('CPU自動対局シミュレーション', () => {
  it.each<CpuDifficulty>(['normal', 'easy', 'tutorial_passive'])('%s: 100局連続で不変条件を満たす', (difficulty) => {
    const tally = { tsumo: 0, ron: 0, draw: 0, melds: 0, riichi: 0 };
    for (let seed = 1; seed <= 100; seed++) {
      const end = playRound(start(seed, difficulty, 'single'), `${difficulty} seed ${seed}`);
      const win = end.result!.win;
      if (!win) tally.draw++;
      else {
        if (win.isTsumo) tally.tsumo++; else tally.ron++;
        expect(win.evaluation.hasYaku).toBe(true);
      }
      tally.melds += end.players.reduce((n, p) => n + p.melds.length, 0);
      tally.riichi += end.players.filter((p) => p.isRiichi).length;
    }
    if (difficulty === 'tutorial_passive') expect(tally).toEqual({ tsumo: 0, ron: 0, draw: 100, melds: 0, riichi: 0 });
    else {
      // 正常系の経路が実際に通っていることを確認する
      for (const key of ['tsumo', 'ron', 'draw', 'melds', 'riichi'] as const) expect(tally[key], key).toBeGreaterThan(0);
    }
  }, 60_000);

  it('東風戦20回分を終局まで続けても不変条件を満たす', () => {
    for (let seed = 1000; seed < 1020; seed++) {
      let s = start(seed, 'normal', 'east');
      for (let round = 0; s.phase !== 'GAME_END'; round++) {
        if (round > 60) throw new Error(`seed ${seed}: 終局しない`);
        s = stepGame(playRound(s, `east seed ${seed} round ${round}`), { type: 'NEXT_ROUND' });
        assertInvariants(s, `east seed ${seed} 次局`);
      }
      expect(s.riichiSticks).toBe(0);
    }
  }, 60_000);
});
