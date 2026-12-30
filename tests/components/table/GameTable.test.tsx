// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameTable } from '../../../src/components/table/GameTable';
import { getCallOptions } from '../../../src/engine/rules';
import { formatTile, parseTiles } from '../../../src/engine/tiles';
import type { GameState, PlayerState, Seat } from '../../../src/engine/types';
import { CPU_DELAY_MS, useGameStore } from '../../../src/store/useGameStore';
import { useProgressStore } from '../../../src/store/useProgressStore';
import { buildState } from '../../helpers/state';
import type { StateSpec } from '../../helpers/state';

const game = () => useGameStore.getState().game;
const spyDispatch = () => {
  const dispatch = vi.fn();
  useGameStore.setState({ dispatch });
  return dispatch;
};
const realDispatch = useGameStore.getState().dispatch;

/** 盤面を直接セットして描画する。鳴き待ちなら合法な選択肢も計算する */
function show(spec: StateSpec, props: Partial<Parameters<typeof GameTable>[0]> = {}, patch: (s: GameState) => GameState = (s) => s) {
  let state = buildState(spec);
  if (state.pendingCall) {
    const { tile, fromSeat } = state.pendingCall;
    state = { ...state, pendingCall: { tile, fromSeat, options: getCallOptions(state, tile, fromSeat) } };
  }
  act(() => useGameStore.setState({ game: patch(state), selectedTileId: null, isDeclaringRiichi: false }));
  return render(<GameTable onExit={vi.fn()} {...props} />);
}
const patchPlayer = (seat: Seat, patch: (p: PlayerState) => Partial<PlayerState>) => (s: GameState): GameState => ({
  ...s, players: s.players.map((p) => (p.seat === seat ? { ...p, ...patch(p) } : p)),
});

const hand = () => screen.getAllByTestId('hand-tile');
const button = (li: HTMLElement) => within(li).getByRole<HTMLButtonElement>('button');
const handButtons = (short: string) => hand().filter((li) => li.querySelector(`[data-tile="${short}"]`)).map(button);
const highlightedHand = () =>
  hand().map((li) => li.querySelector('[data-tile]')!)
    .filter((el) => el.getAttribute('aria-label')!.includes('有効牌'))
    .map((el) => el.getAttribute('data-tile'));
const tap = (el: HTMLElement) => fireEvent.click(el);
const actions = () =>
  ['tsumo', 'riichi', 'ron', 'pon', 'chi', 'pass'].filter((a) => screen.queryByTestId(`action-${a}`));

beforeEach(() => {
  vi.useFakeTimers();
  act(() => useProgressStore.setState({ assistLevel: 'full', showBadge: true }));
});
afterEach(() => {
  cleanup();
  useGameStore.setState({ dispatch: realDispatch });
  useGameStore.getState().leaveGame();
  vi.useRealTimers();
});

const PLAIN = { players: { 0: { hand: '147m258p369s1234z', drawn: '5z' } } } satisfies StateSpec;

describe('手牌', () => {
  it('1タップ目は選択と文言だけ、2タップ目で捨てる', () => {
    show(PLAIN);
    expect(hand()).toHaveLength(14);
    expect(hand().filter((li) => li.dataset.drawn === 'true')).toEqual([hand()[13]]);
    tap(handButtons('1m')[0]);
    expect(handButtons('1m')[0].getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('action-message').textContent).toMatch(/一萬.*もう一度タップで捨てる/);
    expect(game().players[0].discards).toHaveLength(0);
    tap(handButtons('1m')[0]);
    expect(within(screen.getByTestId('river-0')).getByRole('img', { name: '一萬' })).toBeTruthy();
    // 打牌番でなくなったら牌は押せない
    expect(within(screen.getByTestId('player-hand')).queryByRole('button')).toBeNull();
  });

  it('喰い替えになる牌は disabled', () => {
    show({ ...PLAIN, forbidden: '1m' });
    expect(handButtons('1m')[0].disabled).toBe(true);
    expect(handButtons('4m')[0].disabled).toBe(false);
  });

  it('リーチ宣言中は宣言できる牌だけ選べ、取り消せる', () => {
    show({ players: { 0: { hand: '234m345678s77s45p', drawn: '1z' } } });
    tap(screen.getByTestId('action-riichi'));
    expect(hand().filter((li) => !button(li).disabled)).toEqual([hand()[13]]);
    expect(screen.getByTestId('action-riichi').textContent).toBe('リーチをやめる');
    tap(screen.getByTestId('action-riichi'));
    expect(handButtons('2m')[0].disabled).toBe(false);
    tap(screen.getByTestId('action-riichi'));
    tap(handButtons('1z')[0]);
    expect(screen.getByTestId('action-message').textContent).toContain('リーチ宣言');
    tap(handButtons('1z')[0]);
    expect(game().players[0].isRiichi).toBe(true);
    expect(within(screen.getByTestId('seat-0')).getByText(/リーチ$/)).toBeTruthy();
  });

  it('おすすめ打牌は full のときだけ強調し、切替は即時に反映する', () => {
    // 1z を切るとテンパイ。「リーチすれば役がつく」という案内は除外理由にしない
    show({ players: { 0: { hand: '234m345678s77s45p', drawn: '1z' } } });
    expect(highlightedHand()).toEqual(['1z']);
    tap(screen.getByTestId('assist-hint'));
    expect(highlightedHand()).toEqual([]);
    tap(screen.getByTestId('assist-off'));
    expect(screen.queryByTestId('advisor-banner')).toBeNull();
    tap(screen.getByTestId('assist-full'));
    expect(highlightedHand()).toEqual(['1z']);
  });

  it('フリテンになるおすすめ打牌は強調しない', () => {
    show({ players: { 0: { hand: '234m345678s77s45p', drawn: '1z', discards: '6p' } } });
    expect(highlightedHand()).toEqual([]);
  });

  it('ステージ解説が指す牌は、おすすめより優先して補助輪なしでも強調する', () => {
    act(() => useProgressStore.setState({ assistLevel: 'off' }));
    show(PLAIN, { highlightTypes: parseTiles('4m') });
    expect(highlightedHand()).toEqual(['4m']);
  });
});

describe('ActionBar', () => {
  it('できる行動がなければボタンを出さない', () => {
    show(PLAIN);
    expect(actions()).toEqual([]);
  });

  it('和了形ならツモを出し、押すと結果が出て自動では進まない', () => {
    show({ players: { 0: { hand: '234m345678s77s45p', drawn: '6p' } } });
    expect(actions()).toContain('tsumo');
    tap(screen.getByTestId('action-tsumo'));
    expect(screen.getByTestId('round-result')).toBeTruthy();
    const ended = game();
    act(() => void vi.advanceTimersByTime(CPU_DELAY_MS * 100));
    expect(game()).toBe(ended);
  });

  it('ロンできる牌では、対象の牌と捨てた人を示す', () => {
    show({ players: { 0: { hand: '234m345678s77s45p' } }, pending: { tile: '6p', from: 2 } });
    expect(actions()).toEqual(['ron', 'pass']);
    expect(screen.getByTestId('action-message').textContent).toBe('対面が六筒を捨てました');
    expect(within(screen.getByTestId('call-target')).getByRole('img', { name: '六筒' })).toBeTruthy();
    tap(screen.getByTestId('action-ron'));
    expect(game().result?.win?.seat).toBe(0);
  });

  it('チーの形が複数あれば牌を見せて選ばせ、同じ牌種の組は1つにまとめる', () => {
    act(() => useProgressStore.setState({ assistLevel: 'off' }));
    show({ players: { 0: { hand: '33467m258p369s12z' } }, pending: { tile: '5m', from: 3 } });
    const dispatch = spyDispatch();
    cleanup();
    render(<GameTable onExit={vi.fn()} />);
    expect(actions()).toEqual(['chi', 'pass']);
    tap(screen.getByTestId('action-chi'));
    expect(screen.getAllByTestId('chi-option').map((b) => b.getAttribute('aria-label'))).toEqual([
      '三萬と四萬でチー', '四萬と六萬でチー', '六萬と七萬でチー',
    ]);
    tap(screen.getByTestId('chi-back'));
    expect(dispatch).not.toHaveBeenCalled();
    tap(screen.getByTestId('action-chi'));
    tap(screen.getAllByTestId('chi-option')[2]);
    const [[{ type, tileIds }]] = dispatch.mock.calls;
    expect(type).toBe('CHI');
    expect(tileIds.map((id: number) => formatTile(Math.floor(id / 4)).short).sort()).toEqual(['6m', '7m']);
  });

  const TRAP = { players: { 0: { hand: '99m13m258p369s123z' } }, pending: { tile: '9m', from: 1 } } satisfies StateSpec;

  it('役がなくなる鳴きは確認を挟み、パスか続行を選べる', () => {
    show(TRAP);
    tap(screen.getByTestId('action-pon'));
    expect(game().phase).toBe('WAIT_CALL_RESPONSE');
    tap(screen.getByTestId('call-warning-proceed'));
    expect(game().players[0].melds).toHaveLength(1);
    expect(within(screen.getByTestId('my-melds')).getByRole('group', { name: 'ポン（下家から）' })).toBeTruthy();
    expect(screen.queryByTestId('call-warning')).toBeNull();

    cleanup();
    show(TRAP);
    tap(screen.getByTestId('action-pon'));
    tap(screen.getByTestId('call-warning-pass'));
    expect(game().players[0].melds).toHaveLength(0);
    expect(game().pendingCall).toBeNull();
  });

  it('補助輪なしでは確認せずに鳴く', () => {
    act(() => useProgressStore.setState({ assistLevel: 'off' }));
    show(TRAP);
    tap(screen.getByTestId('action-pon'));
    expect(game().players[0].melds).toHaveLength(1);
  });
});

describe('卓', () => {
  it('4人の点数・風・副露・残り枚数・ドラを表示する', () => {
    show({
      dealer: 1, honba: 2, riichiSticks: 1, dora: '9s',
      players: { 1: { score: 31000 }, 2: { melds: [{ type: 'chi', tiles: '456p' }] }, 3: { isRiichi: true } },
    });
    expect(screen.getByTestId('score-1').textContent).toContain('31,000');
    expect(screen.getByTestId('seat-1').textContent).toContain('東親');
    expect(screen.getByTestId('seat-3').textContent).toContain('リーチ');
    expect(within(screen.getByTestId('seat-2')).getByRole('group', { name: 'チー（下家から）' })).toBeTruthy();
    expect(screen.getByTestId('wall-count').textContent).toBe(String(game().liveWall.length));
    const dora = within(screen.getByTestId('dora')).getAllByRole('img').map((el) => el.dataset.tile);
    expect(dora).toEqual(['1s', '9s']);
    expect(screen.getByLabelText('局の情報').textContent).toMatch(/2本場.*供託1本/);
  });

  it('他家の手牌の牌種を DOM に出さない', () => {
    // 他家だけが字牌を持つ
    show({
      dora: '1s',
      players: {
        0: { hand: '147m258p369s2468m', drawn: '2p' }, 1: { hand: '1112223334445z' },
        2: { hand: '5556667771234z'.replace('1234', '') + '999s8s' }, 3: {},
      },
    });
    expect(document.querySelector('[data-tile$="z"]')).toBeNull();
    expect(screen.getByTestId('seat-1').textContent).toContain('手牌13枚');
  });

  it('河はリーチ宣言牌を横向き、鳴かれた牌を区別して並べる', () => {
    show({ ...PLAIN, players: { ...PLAIN.players, 1: { discards: '9m8m' } } }, {}, patchPlayer(1, (p) => ({
      discards: p.discards.map((d, i) => (i === 0 ? { ...d, isRiichiDeclaration: true } : { ...d, wasCalled: true })),
    })));
    const [riichi, called] = within(screen.getByTestId('river-1')).getAllByRole('listitem');
    expect(riichi.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 80 60');
    expect(riichi.textContent).toContain('リーチ宣言牌');
    expect(called.querySelector('svg')!.getAttribute('viewBox')).toBe('0 0 60 80');
    expect(called.dataset.called).toBe('true');
  });

  it('フリテンの原因牌を自分の河だけで強調し、補助輪なしでは出さない', () => {
    show({ players: { 0: { hand: '234m345678s77s45p', drawn: '1z', discards: '6p9m' }, 1: { discards: '6p' } } });
    const danger = () => screen.queryAllByRole('img', { name: /危険牌/ });
    expect(danger().map((el) => el.dataset.tile)).toEqual(['6p']);
    expect(screen.getByTestId('river-0').contains(danger()[0])).toBe(true);
    expect(screen.getByTestId('seat-0').textContent).toContain('フリテン');
    tap(screen.getByTestId('assist-off'));
    expect(danger()).toHaveLength(0);
    expect(screen.getByTestId('seat-0').textContent).not.toContain('フリテン');
  });
});

describe('ヘッダーと画面遷移', () => {
  it('対局中の「やめる」は確認を挟む', () => {
    const onExit = vi.fn();
    show(PLAIN, { onExit });
    tap(screen.getByTestId('exit-game'));
    tap(screen.getByTestId('exit-cancel'));
    expect(onExit).not.toHaveBeenCalled();
    expect(game().phase).toBe('PLAYER_TURN');
    tap(screen.getByTestId('exit-game'));
    tap(screen.getByTestId('exit-confirm'));
    expect(onExit).toHaveBeenCalledOnce();
    expect(game().phase).toBe('IDLE');
  });

  it('読みバッジと役一覧を切り替えられる', () => {
    show(PLAIN);
    const handHeight = () => hand()[0].querySelector('svg')!.getAttribute('viewBox');
    const withBadge = handHeight();
    tap(screen.getByTestId('toggle-badge'));
    expect(handHeight()).not.toBe(withBadge);
    tap(screen.getByTestId('open-yaku'));
    expect(screen.getByTestId('yaku-drawer')).toBeTruthy();
    tap(screen.getByTestId('yaku-drawer-close'));
    expect(screen.queryByTestId('yaku-drawer')).toBeNull();
  });

  it('最終結果から同じ設定で新しい対局を始められる', () => {
    show({ players: { 0: { hand: '234m345678s77s45p', drawn: '6p' } }, config: { seed: 1, humanSeat: 0, cpuDifficulty: 'easy', length: 'single' } });
    tap(screen.getByTestId('action-tsumo'));
    tap(screen.getByTestId('result-next'));
    expect(game().phase).toBe('GAME_END');
    tap(screen.getByTestId('result-retry'));
    expect(game().phase).toBe('PLAYER_TURN');
    expect(game().config).toMatchObject({ cpuDifficulty: 'easy', length: 'single' });
  });

  it('title・guide・renderResult を差し込める', () => {
    show({ players: { 0: { hand: '234m345678s77s45p', drawn: '6p' } } }, {
      title: 'Stage 1', guide: <p>解説</p>, renderResult: (g) => <p>{`独自の結果 ${g.phase}`}</p>,
    });
    expect(screen.getByRole('heading', { name: 'Stage 1' })).toBeTruthy();
    expect(screen.getByText('解説')).toBeTruthy();
    tap(screen.getByTestId('action-tsumo'));
    expect(screen.getByText('独自の結果 ROUND_END')).toBeTruthy();
    expect(screen.queryByTestId('round-result')).toBeNull();
  });
});
