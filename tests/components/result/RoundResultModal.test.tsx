// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoundResultModal } from '../../../src/components/result/RoundResultModal';
import { getCallOptions } from '../../../src/engine/rules';
import { createIdleState, stepGame } from '../../../src/engine/reducer';
import type { GameState } from '../../../src/engine/types';
import { buildState } from '../../helpers/state';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const show = (game: GameState, props: Partial<ComponentProps<typeof RoundResultModal>> = {}) => {
  const handlers = { onNext: vi.fn(), onExit: vi.fn() };
  render(<RoundResultModal game={game} seat={0} {...handlers} {...props} />);
  return handlers;
};
const text = (id: string) => screen.getByTestId(id).textContent;

/** 子の自分が、白ポン・ドラ1・2本場・供託1本でツモ */
const TSUMO = stepGame(
  buildState({
    dealer: 1, honba: 2, riichiSticks: 1, dora: '4p',
    players: {
      0: { hand: '234m46p78999s', drawn: '5p', melds: [{ type: 'pon', tiles: '555z', from: 2 }] },
      1: { isRiichi: true, score: 24000 },
    },
  }),
  { type: 'TSUMO' },
);

/** 自分が捨てた 5p で対面がロン */
const DEAL_IN = (() => {
  const base = buildState({
    pending: { tile: '5p', from: 0 }, dora: '1z',
    players: { 1: { hand: '19m19p19s1234567z' }, 2: { hand: '234m46p777888s22m' }, 3: { hand: '19m19p19s1234567z' } },
  });
  const options = getCallOptions(base, base.pendingCall!.tile, 0).filter((o) => o.kind === 'ron');
  return stepGame({ ...base, pendingCall: { ...base.pendingCall!, options } }, { type: 'STEP_CPU' });
})();

const drawResult = (tenpaiSeats: readonly (0 | 1 | 2 | 3)[], scoreDeltas: [number, number, number, number]): GameState => ({
  ...buildState(),
  phase: 'ROUND_END',
  result: { kind: 'exhaustive_draw', win: null, tenpaiSeats, scoreDeltas, dealerContinues: true, isGameOver: false },
});

describe('RoundResultModal: 和了', () => {
  it('和了者・手牌・副露・和了牌・役・点数・増減を示す', () => {
    expect(TSUMO.phase).toBe('ROUND_END');
    show(TSUMO);
    const dialog = screen.getByRole('dialog', { name: 'あなたのツモ上がり' });
    expect(within(screen.getByTestId('result-winning-tile')).getByRole('img', { name: '五筒' })).toBeTruthy();
    expect(within(screen.getByTestId('result-melds')).getAllByRole('img', { name: '白' })).toHaveLength(3);
    expect(text('result-melds')).toContain('対面から');
    expect(within(screen.getByTestId('result-dora')).getByRole('img', { name: '五筒' })).toBeTruthy();
    const yaku = within(screen.getByTestId('result-yaku')).getAllByRole('listitem').map((li) => li.textContent);
    expect(yaku).toHaveLength(2);
    expect(yaku[0]).toContain('役牌（白）');
    expect(yaku[0]).toContain('1翻');
    expect(yaku[1]).toContain('ドラ');
    expect(text('result-total')).toContain('合計 2翻');
    expect(text('result-total')).toContain('2,000点');
    expect(text('result-total')).toContain('2本場 +600点、リーチ棒 +1,000点');
    expect(text('result-score-0')).toContain('+3,600');
    expect(text('result-score-0')).toContain('28,600点');
    expect(text('result-score-1')).toContain('−1,200');
    expect(dialog.textContent).toContain('東1局 2本場');
  });

  it('自分が放銃しても責めず、誰の和了かを示す', () => {
    expect(DEAL_IN.result?.win?.loserSeat).toBe(0);
    show(DEAL_IN);
    expect(screen.getByRole('dialog', { name: '対面のロン上がり（あなたの捨て牌）' })).toBeTruthy();
    expect(text('result-comment')).toContain('だれにでもあること');
  });

  it('満貫以上は名称を出す', () => {
    const win = { ...TSUMO.result!.win!, score: { ...TSUMO.result!.win!.score, limitName: '満貫' } };
    show({ ...TSUMO, result: { ...TSUMO.result!, win } });
    expect(text('result-total')).toContain('満貫');
  });
});

describe('RoundResultModal: 流局', () => {
  it('テンパイ者とノーテン罰符を示す', () => {
    show(drawResult([0, 2], [1500, -1500, 1500, -1500]));
    expect(text('result-tenpai')).toContain('あなた・対面');
    expect(screen.getByRole('dialog').textContent).toContain('ノーテン罰符');
    expect(text('result-score-3')).toContain('−1,500');
  });
  it('全員ノーテンなら点の移動なしと示す', () => {
    show(drawResult([], [0, 0, 0, 0]));
    expect(text('result-tenpai')).toContain('なし');
    expect(screen.getByRole('dialog').textContent).toContain('点の移動はありません');
    expect(text('result-score-0')).toContain('±0');
  });
});

describe('RoundResultModal: 操作', () => {
  it('10分放置しても変化せず、Escape・背景でも進まない', () => {
    vi.useFakeTimers();
    const handlers = show(TSUMO, { onRetry: vi.fn() });
    const before = document.body.innerHTML;
    act(() => vi.advanceTimersByTime(10 * 60 * 1000));
    expect(vi.getTimerCount()).toBe(0);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.mouseDown(screen.getByTestId('round-result').parentElement!);
    expect(document.body.innerHTML).toBe(before);
    expect(handlers.onNext).not.toHaveBeenCalled();
    expect(handlers.onExit).not.toHaveBeenCalled();
    // 直前の操作のキーが続けて入っても進まないよう、ボタンには初期フォーカスを置かない
    expect(document.activeElement).toBe(screen.getByTestId('round-result'));
  });

  it('ボタンごとに対応する処理を呼び、ラベルは局の状況で変わる', () => {
    const onRetry = vi.fn();
    const handlers = show(TSUMO, { onRetry });
    expect(text('result-next')).toBe('次の局へ');
    fireEvent.click(screen.getByTestId('result-next'));
    fireEvent.click(screen.getByTestId('result-retry'));
    fireEvent.click(screen.getByTestId('result-exit'));
    expect(handlers.onNext).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(handlers.onExit).toHaveBeenCalledTimes(1);
    cleanup();
    const over = { ...TSUMO, result: { ...TSUMO.result!, isGameOver: true } };
    show(over);
    expect(text('result-next')).toBe('最終結果を見る');
    expect(screen.queryByTestId('result-retry')).toBeNull();
    cleanup();
    show(over, { nextLabel: '次のステップへ' });
    expect(text('result-next')).toBe('次のステップへ');
  });

  it.each([['cleared', 'クリア'], ['failed', 'もう少し']] as const)('outcome %s を文言でも示す', (status, label) => {
    show(TSUMO, { outcome: { status, title: '題', message: '説明' } });
    expect(text('result-outcome')).toContain(label);
    expect(text('result-outcome')).toContain('題');
  });
});

describe('RoundResultModal: 最終結果', () => {
  it('順位表を出し、同点は席番号の小さい方を上位にする', () => {
    const scores = [25000, 30000, 25000, 20000];
    const base = buildState({ phase: 'GAME_END' });
    show({ ...base, players: base.players.map((p) => ({ ...p, score: scores[p.seat] })) }, { onRetry: vi.fn() });
    const rows = within(screen.getByTestId('result-ranking')).getAllByRole('listitem').map((li) => li.textContent);
    expect(rows).toEqual(['1位下家30,000点', '2位あなた25,000点', '3位対面25,000点', '4位上家20,000点']);
    expect(screen.queryByTestId('result-next')).toBeNull();
    expect(text('result-exit')).toBe('ホームへ戻る');
    expect(text('result-retry')).toBe('もう一度');
  });
  it('結果のない局では何も表示しない', () => {
    show(createIdleState());
    expect(screen.queryByTestId('round-result')).toBeNull();
  });
});
