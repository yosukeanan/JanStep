// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AdvisorBanner } from '../../../src/components/guide/AdvisorBanner';
import { parseTiles } from '../../../src/engine/tiles';
import type { GameState } from '../../../src/engine/types';
import type { AssistLevel } from '../../../src/store/useProgressStore';
import { buildState } from '../../helpers/state';

afterEach(cleanup);
const tile = (text: string) => parseTiles(text)[0];
const show = (game: GameState, assistLevel: AssistLevel = 'full', selected?: string) =>
  render(<AdvisorBanner game={game} seat={0} selectedType={selected ? tile(selected) : null} assistLevel={assistLevel} />);
const shanten = () => screen.getByTestId('shanten').textContent;

const FAR = buildState({ players: { 0: { hand: '234m567p34s6688m1z', drawn: '9p' } } });
/** 3-6-9待ち。9sを捨てている */
const FURITEN = buildState({
  phase: 'CPU_TURN', currentSeat: 1, dora: '1z',
  players: { 0: { hand: '234m567p34578s55m', discards: '9s' } },
});

describe('AdvisorBanner: 補助輪', () => {
  it('full は向聴数と役候補、hint は向聴数だけ、off は何も出さず、切替はすぐ反映される', () => {
    const banner = (level: AssistLevel) => (
      <AdvisorBanner game={FAR} seat={0} selectedType={null} assistLevel={level} />
    );
    const { rerender, container } = render(banner('full'));
    expect(shanten()).toContain('あと1枚でテンパイ（リーチできる状態）');
    expect(screen.getByTestId('yaku-hints').textContent).toContain('タンヤオ');
    fireEvent.click(screen.getByRole('button', { name: 'くわしく' }));
    expect(screen.getByText('おすすめの打牌')).toBeTruthy();

    rerender(banner('hint'));
    expect(shanten()).toContain('あと1枚でテンパイ');
    expect(screen.queryByTestId('yaku-hints')).toBeNull();
    expect(screen.queryByText('おすすめの打牌')).toBeNull();

    rerender(banner('off'));
    expect(container.innerHTML).toBe('');
  });

  it.each(['full', 'hint'] as const)('%s では警告を文言とアイコンで出す', (level) => {
    show(FURITEN, level);
    const warning = screen.getByTestId('advisor-warning');
    expect(warning.dataset.kind).toBe('FURITEN_ACTIVE');
    expect(warning.textContent).toContain('注意');
    expect(warning.querySelector('svg')).toBeTruthy();
    expect(warning.closest('[aria-live="polite"]')).toBeTruthy();
  });
});

describe('AdvisorBanner: テンパイ', () => {
  it('待ち牌と、見えている牌を引いた残り枚数を示す', () => {
    show(buildState({
      phase: 'CPU_TURN', currentSeat: 1, dora: '1z',
      players: { 0: { hand: '234m567p34588s66m' }, 1: { discards: '66m8s' } },
    }));
    expect(shanten()).toContain('テンパイ中');
    expect(shanten()).toContain('六萬 残り0・八索 残り1');
    expect(shanten()).not.toContain('ロン不可');
  });

  it('フリテンならロン不可も示す', () => {
    show(FURITEN);
    expect(shanten()).toContain('ロン不可');
    fireEvent.click(screen.getByRole('button', { name: 'くわしく' }));
    expect(screen.getByRole('list', { name: '待ち牌' }).children.length).toBeGreaterThan(0);
  });

  const TURN = buildState({ dora: '1z', players: { 0: { hand: '234m567p3478s55m9p', drawn: '5s' } } });

  it('打牌番は最善の1枚を切った形で考える。hint では切る牌の名前を明かさない', () => {
    show(TURN);
    expect(shanten()).toContain('九筒を切るとテンパイ');
    expect(shanten()).toContain('待ち');
    cleanup();
    show(TURN, 'hint');
    expect(shanten()).toContain('1枚切ればテンパイ');
    expect(shanten()).not.toContain('九筒');
  });

  it('牌を選ぶと、その牌を切った場合の形に変わる', () => {
    show(TURN, 'hint', '9p');
    expect(shanten()).toContain('九筒を切るとテンパイ');
    cleanup();
    show(TURN, 'hint', '2m');
    expect(shanten()).toContain('二萬を切るとテンパイになりません');
  });

  it('ツモ和了できるときは最優先で伝える', () => {
    show(buildState({ players: { 0: { hand: '234m567p34578s55m', drawn: '6s' } } }));
    expect(shanten()).toContain('上がれます');
  });

  it('リーチ中は引いた牌に関係なく元の待ちを示す', () => {
    show(buildState({ players: { 0: { hand: '234m567p34578s55m', drawn: '1z', isRiichi: true } } }));
    expect(shanten()).toContain('リーチ中');
    expect(shanten()).toContain('六索');
  });

  it('鳴いた手ではリーチできると書かない', () => {
    show(buildState({ players: { 0: { hand: '234m57p1147s1z', melds: [{ type: 'pon', tiles: '555z' }] } } }));
    expect(shanten()).not.toContain('リーチ');
  });
});

describe('AdvisorBanner: 選択中の牌の警告', () => {
  const game = buildState({
    dora: '1z', players: { 0: { hand: '234m567p34578s55m', drawn: '1z', discards: '9s' } },
  });

  it('打牌の警告を優先し、同じ内容の現状の警告を重ねない', () => {
    show(game);
    expect(screen.getByTestId('advisor-warning').dataset.kind).toBe('FURITEN_ACTIVE');
    cleanup();
    show(game, 'full', '1z');
    expect(screen.getByTestId('advisor-warning').dataset.kind).toBe('FURITEN_IF_DISCARD');
    fireEvent.click(screen.getByRole('button', { name: 'くわしく' }));
    expect(screen.queryByText('いまフリテンです')).toBeNull();
  });
});

it('詳細は Escape と外側のタップで閉じる', () => {
  show(FAR);
  const open = () => fireEvent.click(screen.getByRole('button', { name: 'くわしく' }));
  open();
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(screen.queryByTestId('advisor-details')).toBeNull();
  open();
  fireEvent.pointerDown(document.body);
  expect(screen.queryByTestId('advisor-details')).toBeNull();
});

it('対局前と局の終了後も例外にならない', () => {
  show({ ...FAR, players: [] });
  expect(screen.queryByTestId('advisor-banner')).toBeNull();
  show({ ...FAR, phase: 'ROUND_END' });
  expect(screen.queryByTestId('advisor-warning')).toBeNull();
});
