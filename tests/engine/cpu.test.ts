import { describe, expect, it } from 'vitest';
import { decideCpuCall, decideCpuTurn } from '../../src/engine/cpu';
import { createIdleState, getTurnOptions, stepGame } from '../../src/engine/reducer';
import { formatTile, parseTiles } from '../../src/engine/tiles';
import type { CpuDifficulty, GameState, WallScript } from '../../src/engine/types';

/** 席0（親）のCPUが第1ツモを引いた状態 */
const start = (cpuDifficulty: CpuDifficulty, script: Partial<WallScript>, seed = 1, scripted?: string): GameState =>
  stepGame(createIdleState(), {
    type: 'START_GAME',
    config: {
      seed, humanSeat: null, cpuDifficulty, length: 'single',
      script: { hands: ['', '', '', ''], draws: '', seed, ...script },
      ...(scripted && { scriptedDiscards: { 0: scripted } }),
    },
  });
const cut = (s: GameState): string => {
  const a = decideCpuTurn(s, 0);
  if (a.type !== 'DISCARD') throw new Error(a.type);
  const p = s.players[0];
  return formatTile([...p.hand, p.drawnTile!].find((t) => t.id === a.tileId)!.type).short;
};
const TENPAI = '234m345678s77s45p';

describe('decideCpuTurn', () => {
  it.each<CpuDifficulty>(['tutorial_passive', 'easy', 'normal'])('%s: 200シードの任意の手で合法手を返す', (d) => {
    for (let seed = 0; seed < 200; seed++) {
      const s = start(d, {}, seed);
      const a = decideCpuTurn(s, 0);
      if (a.type === 'TSUMO') expect(getTurnOptions(s, 0).canTsumo).toBe(true);
      else if (a.type === 'DISCARD') expect(getTurnOptions(s, 0).legalDiscardIds).toContain(a.tileId);
      else throw new Error(a.type);
    }
  });
  it('決定論的', () => {
    const s = start('normal', {}, 5);
    expect(decideCpuTurn(s, 0)).toEqual(decideCpuTurn(s, 0));
  });
  it('passive: 和了形でもツモらず、字牌から切る', () => {
    expect(decideCpuTurn(start('tutorial_passive', { hands: [TENPAI, '', '', ''], draws: '6p' }), 0).type).toBe('DISCARD');
    expect(cut(start('tutorial_passive', { hands: ['1234m345678s77s3z', '', '', ''], draws: '6p' }))).toBe('3z');
    expect(cut(start('tutorial_passive', { hands: ['1234m345678s77s5p', '', '', ''], draws: '6p' }))).toBe('1m');
  });
  it('passive: 台本の打牌を優先し、手牌に無ければ既定の選択に戻る', () => {
    const hands: WallScript['hands'] = ['1234m345678s77s3z', '', '', ''];
    expect(cut(start('tutorial_passive', { hands, draws: '6p' }, 1, '5s'))).toBe('5s');
    expect(cut(start('tutorial_passive', { hands, draws: '6p' }, 1, '9m'))).toBe('3z');
  });
  it.each<CpuDifficulty>(['easy', 'normal'])('%s: 和了形ならツモ、テンパイならリーチ', (d) => {
    expect(decideCpuTurn(start(d, { hands: [TENPAI, '', '', ''], draws: '6p' }), 0)).toEqual({ type: 'TSUMO' });
    const s = start(d, { hands: [TENPAI, '', '', ''], draws: '1z' });
    expect(cut(s)).toBe('1z');
    expect(decideCpuTurn(s, 0)).toMatchObject({ riichi: true });
  });
});

describe('decideCpuCall', () => {
  /** 席0が discard を捨てた直後の状態 */
  const afterDiscard = (d: CpuDifficulty, seat1: string, tile: string): GameState => {
    const s = start(d, { hands: ['', seat1, '', ''], draws: tile });
    return stepGame({ ...s, phase: 'PLAYER_TURN' }, { type: 'DISCARD', tileId: s.players[0].drawnTile!.id });
  };
  const respond = (d: CpuDifficulty, seat1: string, tile: string) => {
    const s = afterDiscard(d, seat1, tile);
    const own = (s.pendingCall?.options ?? []).filter((o) => o.seat === 1);
    expect(own.length).toBeGreaterThan(0);
    return decideCpuCall(s, 1, own)?.kind ?? null;
  };
  const HAKU_PAIR = '234m34p567899s55z';
  const SIMPLE = '2346m346p34588s8s';
  it('白の対子は easy / normal がポン、passive は見送り', () => {
    expect(respond('easy', HAKU_PAIR, '5z')).toBe('pon');
    expect(respond('normal', HAKU_PAIR, '5z')).toBe('pon');
    expect(respond('tutorial_passive', HAKU_PAIR, '5z')).toBeNull();
  });
  it('タンヤオが見えて向聴数が進む鳴きは normal だけが行う', () => {
    expect(parseTiles(SIMPLE)).toHaveLength(13);
    expect(respond('normal', SIMPLE, '5p')).toBe('chi');
    expect(respond('easy', SIMPLE, '5p')).toBeNull();
  });
  it('役の見込みがない鳴きは normal もしない', () => {
    expect(respond('normal', '789m1179p123s99s1z', '8p')).toBeNull();
  });
  it('ロンできるなら必ずロンする', () => {
    expect(respond('easy', TENPAI, '6p')).toBe('ron');
    expect(respond('tutorial_passive', TENPAI, '6p')).toBeNull();
  });
});
