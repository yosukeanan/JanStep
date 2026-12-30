// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/App';
import { currentGuide, solutionOf, toAction } from '../../../src/curriculum/evaluator';
import { STAGES } from '../../../src/curriculum/stages';
import type { ScriptedMove } from '../../../src/curriculum/stages';
import { useGameStore } from '../../../src/store/useGameStore';
import { useProgressStore } from '../../../src/store/useProgressStore';

const game = () => useGameStore.getState().game;
const progress = () => useProgressStore.getState();
const open = (hash: string) => {
  history.replaceState(null, '', `/${hash}`);
  return render(<StrictMode><App /></StrictMode>);
};
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
/** CPUの番を、その行動ができるようになるまで進めてから実行する */
function play(move: ScriptedMove) {
  for (let i = 0; i < 100; i += 1) {
    const action = toAction(game(), move);
    const before = game();
    if (action) act(() => useGameStore.getState().dispatch(action));
    if (game() !== before) return;
    act(() => vi.advanceTimersByTime(400));
  }
  throw new Error(`実行できない: ${JSON.stringify(move)}`);
}
const finishRound = () => {
  for (let i = 0; i < 400 && !screen.queryByTestId('round-result'); i += 1) {
    const { phase, players } = game();
    if (phase === 'PLAYER_TURN') {
      const { drawnTile } = players[0];
      act(() => useGameStore.getState().dispatch({ type: 'DISCARD', tileId: drawnTile!.id, riichi: false }));
    } else if (phase === 'WAIT_CALL_RESPONSE') act(() => useGameStore.getState().dispatch({ type: 'PASS' }));
    act(() => vi.advanceTimersByTime(400));
  }
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('scrollTo', vi.fn());
  act(() => useProgressStore.setState({ clearedStages: [], yakuCounts: {}, assistLevel: 'full' }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ステージ', () => {
  it.each(STAGES)('ステージ$id を全シナリオ通すとクリアになる', (stage) => {
    open(`#/stage/${stage.id}`);
    click('stage-start');
    stage.scenarios.forEach((scenario, i) => {
      expect(screen.getByTestId('stage-guide').textContent).toContain(scenario.goal);
      expect(screen.getByTestId('stage-guide').textContent).toContain(currentGuide(scenario, game())!.text);
      expect(progress().clearedStages).toEqual([]);
      solutionOf(scenario).forEach(play);
      expect(screen.getByTestId('result-outcome').dataset.status).toBe('cleared');
      const isLast = i === stage.scenarios.length - 1;
      expect(progress().clearedStages).toEqual(isLast ? [stage.id] : []);
      click('result-next');
    });
    expect(screen.getByTestId(stage.id === 5 ? 'free-setup' : 'stage-intro')).toBeTruthy();
    expect(location.hash).toBe(stage.id === 5 ? '#/free' : `#/stage/${stage.id + 1}`);
  });

  it('結果画面は時間がたっても進まない', () => {
    open('#/stage/1');
    click('stage-start');
    solutionOf(STAGES[0].scenarios[0]).forEach(play);
    const before = game();
    act(() => vi.advanceTimersByTime(60_000));
    expect(game()).toBe(before);
  });

  it('途中で失敗したら理由と「もう一度」を出し、自動ではやり直さない', () => {
    open('#/stage/3');
    click('stage-start');
    const [scenario] = STAGES[2].scenarios;
    play({ type: 'discard', tile: '2z' });
    play({ type: 'chi', with: '34s' });
    expect(screen.getByTestId('stage-guide').textContent).toContain(scenario.failMessage);
    const before = game();
    act(() => vi.advanceTimersByTime(10_000));
    expect(game()).toBe(before);
    click('stage-guide-retry');
    expect(game().players[0].melds).toEqual([]);
    expect(screen.getByTestId('stage-guide').dataset.status).toBe('in_progress');
    solutionOf(scenario).forEach(play);
    expect(screen.getByTestId('result-outcome').dataset.status).toBe('cleared');
  });

  it('フリテンで失敗した後は、ツモ番でも局の終了時でも失敗のまま', () => {
    open('#/stage/4');
    click('stage-start');
    play({ type: 'discard', tile: '4p' });
    play({ type: 'discard', tile: '8p' });
    expect(screen.getByTestId('stage-guide').dataset.status).toBe('failed');
    for (let i = 0; i < 20 && game().phase !== 'PLAYER_TURN'; i += 1) act(() => vi.advanceTimersByTime(400));
    expect(game().phase).toBe('PLAYER_TURN');
    expect(screen.getByTestId('stage-guide').dataset.status).toBe('failed');
    finishRound();
    expect(screen.getByTestId('result-outcome').dataset.status).toBe('failed');
    expect(progress().clearedStages).toEqual([]);
    click('result-retry');
    expect(screen.getByTestId('stage-guide').dataset.status).toBe('in_progress');
    solutionOf(STAGES[3].scenarios[0]).forEach(play);
    expect(progress().clearedStages).toEqual([4]);
  });

  it('補助輪なしでも手順を表示する', () => {
    act(() => useProgressStore.setState({ assistLevel: 'off' }));
    open('#/stage/1');
    click('stage-start');
    expect(screen.getByTestId('stage-guide').textContent).toContain('使わない「東」');
  });
});

describe('役の記録', () => {
  it('1局につき1回だけ記録し、やり直して上がれば増える', () => {
    const view = open('#/stage/2');
    click('stage-start');
    const solution = solutionOf(STAGES[1].scenarios[0]);
    solution.forEach(play);
    expect(progress().yakuCounts.riichi).toBe(1);
    view.rerender(<StrictMode><App /></StrictMode>);
    act(() => vi.advanceTimersByTime(5_000));
    expect(progress().yakuCounts.riichi).toBe(1);
    click('result-retry');
    solution.forEach(play);
    expect(progress().yakuCounts.riichi).toBe(2);
    expect(progress().yakuCounts.dora).toBeUndefined();
  });
});

describe('フリー東風戦', () => {
  it('選んだ条件と ?seed で始まる', () => {
    history.replaceState(null, '', '/?seed=123#/free');
    render(<StrictMode><App /></StrictMode>);
    click('free-length-single');
    click('free-difficulty-normal');
    click('free-assist-hint');
    click('free-start');
    expect(game().config).toMatchObject({ seed: 123, humanSeat: 0, cpuDifficulty: 'normal', length: 'single' });
    expect(progress().assistLevel).toBe('hint');
  });

  it.each([['east', [6]], ['single', []]] as const)('%s を最後まで打ったときのステージ6: %j', (length, cleared) => {
    open('#/free');
    click(`free-length-${length}`);
    click('free-start');
    for (let round = 0; round < 60 && game().phase !== 'GAME_END'; round += 1) {
      finishRound();
      expect(progress().clearedStages).toEqual([]);
      click('result-next');
    }
    expect(game().phase).toBe('GAME_END');
    expect(progress().clearedStages).toEqual(cleared);
  }, 60_000);
});
