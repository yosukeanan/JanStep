// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/App';
import { COLLECTIBLE_YAKU } from '../../../src/components/home/YakuCollection';
import { useGameStore } from '../../../src/store/useGameStore';
import { useProgressStore } from '../../../src/store/useProgressStore';

const go = (hash: string) =>
  act(() => {
    location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
const open = (hash = '#/') => {
  history.replaceState(null, '', `/${hash}`);
  return render(<StrictMode><App /></StrictMode>);
};
const progress = () => useProgressStore.getState();

beforeEach(() => {
  vi.useFakeTimers();
  // 実ブラウザと同じく Promise を返させる
  vi.stubGlobal('scrollTo', vi.fn(() => Promise.resolve()));
  act(() => useProgressStore.setState({ clearedStages: [], yakuCounts: {}, assistLevel: 'full' }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('画面の切り替え', () => {
  it.each([
    ['', 'home-screen'], ['#/', 'home-screen'], ['#/stage/2', 'stage-intro'], ['#/free', 'free-setup'],
    ['#/yaku', 'yaku-collection'],
  ])('%s で %s を開く', (hash, testId) => {
    open(hash);
    expect(screen.getByTestId(testId)).toBeTruthy();
  });
  it('牌カタログからホームへ戻れる', () => {
    open('#/tiles');
    fireEvent.click(screen.getByTestId('back-home'));
    expect(screen.getByTestId('home-screen')).toBeTruthy();
  });
  it.each(['#/stage/9', '#/stage/6', '#/stage/', '#/nothing', '#x'])('不正な %s はホームへ', (hash) => {
    open(hash);
    expect(screen.getByTestId('home-screen')).toBeTruthy();
    expect(location.hash).toBe('#/');
  });
  it.each([['#/stage/1', 'stage-start'], ['#/free', 'free-start']])(
    '%s の対局中に戻ると対局が破棄され、予約も残らない', (hash, startId) => {
      open(hash);
      fireEvent.click(screen.getByTestId(startId));
      expect(screen.getByTestId('game-table')).toBeTruthy();
      const { game, dispatch } = useGameStore.getState();
      act(() => dispatch({ type: 'DISCARD', tileId: game.players[0].drawnTile!.id, riichi: false }));
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      go('#/');
      expect(screen.getByTestId('home-screen')).toBeTruthy();
      expect(useGameStore.getState().game.phase).toBe('IDLE');
      // jsdom自身のhashchange通知（0ms）だけを流す。400msのCPU予約が残っていればここで見つかる
      act(() => vi.advanceTimersByTime(1));
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});

describe('ホーム', () => {
  it('未クリアの最小ステージを勧め、クリア状況を文言でも示す', () => {
    act(() => useProgressStore.setState({ clearedStages: [1, 3, 6] }));
    open();
    expect(screen.getByTestId('home-recommended').getAttribute('href')).toBe('#/stage/2');
    expect(screen.getByTestId('home-progress').textContent).toBe('クリア 2/5');
    expect(screen.getByTestId('stage-card-1').dataset.cleared).toBe('true');
    expect(screen.getByTestId('stage-card-1').textContent).toContain('クリア済み');
    expect(screen.getByTestId('stage-card-2').dataset.cleared).toBe('false');
    expect(screen.getByTestId('stage-card-2').textContent).not.toContain('クリア済み');
    expect(screen.getByTestId('free-play').dataset.cleared).toBe('true');
  });
  it('全ステージクリア後はフリー東風戦を勧める', () => {
    act(() => useProgressStore.setState({ clearedStages: [1, 2, 3, 4, 5] }));
    open();
    expect(screen.getByTestId('home-recommended').getAttribute('href')).toBe('#/free');
  });
  it('リセットは確認してから行い、表示設定は残す', () => {
    act(() => useProgressStore.setState({ clearedStages: [1], yakuCounts: { riichi: 1 }, assistLevel: 'hint' }));
    open();
    fireEvent.click(screen.getByTestId('reset-progress'));
    fireEvent.click(screen.getByTestId('reset-cancel'));
    expect(progress().clearedStages).toEqual([1]);
    fireEvent.click(screen.getByTestId('reset-progress'));
    fireEvent.click(screen.getByTestId('reset-confirm'));
    expect(screen.queryByTestId('reset-dialog')).toBeNull();
    expect(progress()).toMatchObject({ clearedStages: [], yakuCounts: {}, assistLevel: 'hint' });
    expect(screen.getByTestId('home-progress').textContent).toBe('クリア 0/5');
  });
});

describe('役図鑑', () => {
  it('ドラ以外の全役を、獲得回数または未獲得で表示する', () => {
    act(() => useProgressStore.setState({ yakuCounts: { riichi: 3, yakuhai_haku: 1, yakuhai_chun: 2 } }));
    open('#/yaku');
    expect(screen.queryByTestId('yaku-card-dora')).toBeNull();
    expect(screen.getByTestId('yaku-progress').textContent).toBe(`獲得 2/${COLLECTIBLE_YAKU.length}`);
    expect(screen.getByTestId('yaku-card-riichi').dataset.count).toBe('3');
    expect(screen.getByTestId('yaku-card-yakuhai_haku').dataset.count).toBe('3');
    expect(screen.getByTestId('yaku-card-yakuhai_haku').textContent).toContain('役牌（中） 2回');
    const pinfu = screen.getByTestId('yaku-card-pinfu');
    expect(pinfu.dataset.count).toBe('0');
    expect(within(pinfu).getByText('未獲得')).toBeTruthy();
    expect(pinfu.textContent).toContain('両側の待ち');
  });
});
