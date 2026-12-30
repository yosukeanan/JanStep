import { describe, expect, it } from 'vitest';
import {
  countAllTiles, createIdleState, getHumanCallOptions, getTurnOptions, stepGame, totalPoints,
} from '../../src/engine/reducer';
import { formatTiles, parseTiles } from '../../src/engine/tiles';
import type { GameAction, GameConfig, GameState, WallScript } from '../../src/engine/types';

const START = (over: Partial<GameConfig> = {}, script?: Partial<WallScript>): GameState => {
  const s = stepGame(createIdleState(), {
    type: 'START_GAME',
    config: {
      seed: 1, humanSeat: 0, cpuDifficulty: 'tutorial_passive', length: 'east',
      ...(script && { script: { hands: ['', '', '', ''], draws: '', seed: 1, ...script } }),
      ...over,
    },
  });
  check(s);
  return s;
};
function check(s: GameState) {
  expect(countAllTiles(s)).toBe(136);
  expect(totalPoints(s)).toBe(100000);
}
const step = (s: GameState, a: GameAction): GameState => {
  const n = stepGame(s, a);
  check(n);
  return n;
};
const idOf = (s: GameState, tile: string): number => {
  const p = s.players[0];
  const type = parseTiles(tile)[0];
  const found = (p.drawnTile?.type === type ? p.drawnTile : undefined) ?? p.hand.find((t) => t.type === type);
  if (!found) throw new Error(`${tile} が手牌にない`);
  return found.id;
};
const discard = (s: GameState, tile: string, riichi = false) => step(s, { type: 'DISCARD', tileId: idOf(s, tile), riichi });
/** 人間の判断が必要になるか局が終わるまでCPUを進める */
const run = (s: GameState): GameState => {
  for (let i = 0; i < 300; i++) {
    const n = step(s, { type: 'STEP_CPU' });
    if (n === s) return s;
    s = n;
  }
  throw new Error('進行が止まらない');
};
const scores = (s: GameState) => s.players.map((p) => p.score);

// 他家の手: 0が切る牌に反応しないバラバラの手
const JUNK1 = '147m258p369s1234z';

describe('開始と不正アクション', () => {
  it('IDLEから開始すると親が第1ツモを持つ', () => {
    expect(createIdleState().phase).toBe('IDLE');
    const s = START();
    expect(s.phase).toBe('PLAYER_TURN');
    expect(s.players[0].hand).toHaveLength(13);
    expect(s.players[0].drawnTile).not.toBeNull();
    expect(s.liveWall).toHaveLength(69);
    expect(scores(s)).toEqual([25000, 25000, 25000, 25000]);
  });
  it('フェーズに合わない・持っていない牌のアクションは同じ参照を返す', () => {
    const s = START({}, { hands: ['147m258p369s1234z', '', '', ''], draws: '9p' });
    const foreign = s.liveWall[0].id;
    const bad: GameAction[] = [
      { type: 'STEP_CPU' }, { type: 'TSUMO' }, { type: 'RON' }, { type: 'PASS' }, { type: 'NEXT_ROUND' },
      { type: 'PON', tileIds: [0, 1] }, { type: 'DISCARD', tileId: foreign },
      { type: 'DISCARD', tileId: idOf(s, '1m'), riichi: true },
    ];
    for (const a of bad) expect(stepGame(s, a)).toBe(s);
    const idle = createIdleState();
    expect(stepGame(idle, { type: 'STEP_CPU' })).toBe(idle);
  });
  it('入力のstateを変更しない', () => {
    const s = START();
    const snapshot = structuredClone(s);
    stepGame(s, { type: 'DISCARD', tileId: s.players[0].drawnTile!.id });
    expect(s).toEqual(snapshot);
  });
  it('打牌すると手牌がソートされ下家がツモる', () => {
    const s = START({}, { hands: ['147m258p369s1234z', '', '', ''], draws: '2m' });
    const n = discard(s, '1z');
    expect(formatTiles(n.players[0].hand.map((t) => t.type))).toBe('1247m258p369s234z');
    expect(n.players[0].drawnTile).toBeNull();
    expect(n.players[0].discards[0]).toMatchObject({ isTsumogiri: false, wasCalled: false });
  });
});

describe('和了と点数', () => {
  it('親のツモ和了で3人が支払い、連荘になる', () => {
    const s = START({}, { hands: ['234m345p456s6788s', '', '', ''], draws: '8s', doraIndicator: '1z' });
    expect(getTurnOptions(s, 0).canTsumo).toBe(true);
    const n = step(s, { type: 'TSUMO' });
    expect(n.phase).toBe('ROUND_END');
    expect(n.result!.win!.evaluation.yaku.map((y) => y.id)).toEqual(expect.arrayContaining(['menzen_tsumo', 'tanyao']));
    const each = n.result!.win!.score.tsumoFromNonDealer;
    expect(n.result!.scoreDeltas).toEqual([each * 3, -each, -each, -each]);
    expect(n.result!.dealerContinues).toBe(true);
    const next = step(n, { type: 'NEXT_ROUND' });
    expect(next).toMatchObject({ dealer: 0, roundIndex: 0, honba: 1, handNumber: 1 });
  });
  it('ロン和了: 放銃者だけが支払い、和了牌は河に残る', () => {
    let s = START({ scriptedDiscards: { 1: '6p' } }, {
      hands: ['234m345678s77s45p', '16p147m258s12345z', '', ''], draws: '1z', doraIndicator: '1z',
    });
    s = discard(s, '1z');
    s = run(s);
    expect(s.phase).toBe('WAIT_CALL_RESPONSE');
    expect(getHumanCallOptions(s).map((o) => o.kind)).toContain('ron');
    const n = step(s, { type: 'RON' });
    const w = n.result!.win!;
    expect(w).toMatchObject({ seat: 0, isTsumo: false, loserSeat: 1 });
    expect(n.result!.scoreDeltas).toEqual([w.score.total, -w.score.total, 0, 0]);
    expect(n.players[1].discards.at(-1)!.wasCalled).toBe(false);
    expect(run(n)).toBe(n); // 結果画面は静止する
  });
});

describe('鳴きと優先順位', () => {
  const PONNER = '55p147m28s123456z';
  const RON_A = '234m345678s77s46p'; // 5p嵌張
  const RON_B = '678m234567s22s46p';
  it('ロン > ポン', () => {
    const s = START({ cpuDifficulty: 'easy' }, { hands: ['5p19m19s1234567z1p', PONNER, RON_A, JUNK1], draws: '9p' });
    let n = discard(s, '5p');
    expect(n.pendingCall!.options.map((o) => o.kind)).toEqual(expect.arrayContaining(['pon', 'ron']));
    n = step(n, { type: 'STEP_CPU' });
    expect(n.result!.win).toMatchObject({ seat: 2, loserSeat: 0 });
  });
  it('同時ロンは頭ハネ', () => {
    const s = START({ cpuDifficulty: 'easy' }, { hands: ['5p19m19s1234567z1p', JUNK1, RON_A, RON_B], draws: '9p' });
    const n = step(discard(s, '5p'), { type: 'STEP_CPU' });
    expect(n.result!.win!.seat).toBe(2);
  });
  it('人間がポンを選んでもCPUのロンが優先される', () => {
    const s = START({ humanSeat: 1, cpuDifficulty: 'easy' }, { hands: ['19m19s1234567z19p', PONNER, RON_A, '147m248p369s1234z'], draws: '5p' });
    // 席0(CPU)が何を切るかに依存しないよう、河の打牌を直接指定する
    const forced = stepGame({ ...s, config: { ...s.config, humanSeat: 0 }, phase: 'PLAYER_TURN' }, { type: 'DISCARD', tileId: s.players[0].drawnTile!.id });
    const w: GameState = { ...forced, config: s.config };
    const pon = getHumanCallOptions(w).find((o) => o.kind === 'pon')!;
    expect(step(w, { type: 'PON', tileIds: pon.tileIds }).result!.win!.seat).toBe(2);
  });
  it('ポンすると手番が移り、捨て牌は wasCalled になり、喰い替えできない', () => {
    let s = START({ scriptedDiscards: { 1: '1s', 2: '5z' } }, {
      hands: ['1234m34599p68s55z', JUNK1, '5z19m189p19s12346z', ''], draws: '9s1s',
    });
    s = run(discard(s, '9s'));
    const pon = getHumanCallOptions(s).find((o) => o.kind === 'pon')!;
    s = step(s, { type: 'PON', tileIds: pon.tileIds });
    expect(s).toMatchObject({ phase: 'PLAYER_TURN', currentSeat: 0, forbiddenDiscardTypes: parseTiles('5z') });
    expect(s.players[0].drawnTile).toBeNull();
    expect(s.players[0].hand).toHaveLength(11);
    expect(s.players[0].melds[0]).toMatchObject({ type: 'pon', fromSeat: 2 });
    expect(s.players[2].discards.at(-1)!.wasCalled).toBe(true);
    s = discard(s, '1m');
    expect(s.players[0].hand).toHaveLength(10);
    expect(s.forbiddenDiscardTypes).toEqual([]);
  });
  it('チーは上家からだけ。両面チーは筋喰い替えも禁止', () => {
    const hands: WallScript['hands'] = ['3467m2255p1379s1z', '15m19p19s1234567z', '', '5m258p258s123456z'];
    let s = START({ scriptedDiscards: { 1: '5m', 2: '9s', 3: '5m' } }, { hands, draws: '9p' });
    s = step(discard(s, '9p'), { type: 'STEP_CPU' }); // 下家の5m → チー不可
    expect(getHumanCallOptions(s).filter((o) => o.kind === 'chi')).toEqual([]);
    s = run(s);
    while (s.phase === 'WAIT_CALL_RESPONSE' && s.pendingCall!.fromSeat !== 3) s = run(step(s, { type: 'PASS' }));
    const chis = getHumanCallOptions(s).filter((o) => o.kind === 'chi');
    expect(chis).toHaveLength(3); // 34, 46, 67
    const low = chis.find((o) => o.tileIds.every((id) => Math.floor(id / 4) <= 3))!;
    s = step(s, { type: 'CHI', tileIds: low.tileIds });
    expect(s.forbiddenDiscardTypes).toEqual(parseTiles('25m'));
    expect(stepGame(s, { type: 'PON', tileIds: low.tileIds })).toBe(s);
  });
});

describe('リーチとフリテン', () => {
  const TENPAI = '234m345678s77s45p'; // 3-6p
  it('宣言が通ると1000点を供託し、以後ツモ切りのみ', () => {
    let s = START({}, { hands: [TENPAI, JUNK1, '', ''], draws: '1z9m9m9m9s' });
    expect(getTurnOptions(s, 0).riichiDiscardIds).toContain(idOf(s, '1z'));
    expect(stepGame(s, { type: 'DISCARD', tileId: idOf(s, '2m'), riichi: true })).toBe(s);
    s = run(discard(s, '1z', true));
    expect(s.players[0]).toMatchObject({ isRiichi: true, score: 24000 });
    expect(s.riichiSticks).toBe(1);
    while (s.phase === 'WAIT_CALL_RESPONSE') s = run(step(s, { type: 'PASS' }));
    expect(getTurnOptions(s, 0).legalDiscardIds).toEqual([s.players[0].drawnTile!.id]);
    expect(getTurnOptions(s, 0).riichiDiscardIds).toEqual([]);
  });
  it('宣言牌でロンされたらリーチ棒は払わない', () => {
    const s = START({ cpuDifficulty: 'easy' }, { hands: [TENPAI, '1122m3344p5566s1z', JUNK1, ''], draws: '1z' });
    const n = step(discard(s, '1z', true), { type: 'STEP_CPU' });
    expect(n.result!.win).toMatchObject({ seat: 1, loserSeat: 0 });
    expect(n.riichiSticks).toBe(0);
    expect(n.players[0].isRiichi).toBe(false);
    expect(n.players[0].score).toBe(25000 - n.result!.win!.score.total);
  });
  const missScript = { hands: [TENPAI, '6p147m258s123456z', '6p147m258s123456z', ''] as WallScript['hands'], draws: '1z9m9m9m9s' };
  it('見逃すと同巡フリテン、次のツモで解消する', () => {
    let s = START({ scriptedDiscards: { 1: '6p', 2: '6p' } }, missScript);
    s = step(discard(s, '1z'), { type: 'STEP_CPU' });
    expect(getHumanCallOptions(s).some((o) => o.kind === 'ron')).toBe(true);
    s = step(s, { type: 'PASS' });
    expect(s.players[0].sameTurnMissedTypes).toEqual(parseTiles('6p'));
    s = step(s, { type: 'STEP_CPU' }); // 対面も6p → ロンできない
    expect(getHumanCallOptions(s).some((o) => o.kind === 'ron')).toBe(false);
    for (let i = 0; i < 10 && s.phase !== 'PLAYER_TURN'; i++) s = s.phase === 'WAIT_CALL_RESPONSE' ? step(s, { type: 'PASS' }) : step(s, { type: 'STEP_CPU' });
    expect(s.players[0].sameTurnMissedTypes).toEqual([]);
  });
  it('リーチ後の見逃しは残り続け、それでもツモ和了はできる', () => {
    let s = START({ scriptedDiscards: { 1: '6p', 2: '6p' } }, { ...missScript, draws: '1z9m9m9m3p' });
    s = step(discard(s, '1z', true), { type: 'STEP_CPU' });
    s = step(s, { type: 'PASS' });
    for (let i = 0; i < 10 && s.phase !== 'PLAYER_TURN'; i++) s = s.phase === 'WAIT_CALL_RESPONSE' ? step(s, { type: 'PASS' }) : step(s, { type: 'STEP_CPU' });
    expect(s.players[0].riichiMissedTypes).toEqual(parseTiles('6p'));
    expect(getTurnOptions(s, 0).canTsumo).toBe(true);
    const n = step(s, { type: 'TSUMO' });
    expect(n.riichiSticks).toBe(0);
    expect(n.players[0].score).toBe(25000 + n.result!.win!.score.total);
  });
  it('捨て牌フリテンならロンの選択肢が出ない', () => {
    let s = START({ scriptedDiscards: { 1: '6p' } }, { hands: [TENPAI, '6p147m258s123456z', '', ''], draws: '3p' });
    s = step(discard(s, '3p'), { type: 'STEP_CPU' });
    expect(getHumanCallOptions(s).some((o) => o.kind === 'ron')).toBe(false);
  });
});

describe('流局・次局・終局・やり直し', () => {
  const playOut = (s: GameState): GameState => {
    for (let i = 0; i < 400 && s.phase !== 'ROUND_END'; i++) {
      if (s.phase === 'PLAYER_TURN') s = step(s, { type: 'DISCARD', tileId: getTurnOptions(s, 0).legalDiscardIds.at(-1)! });
      else if (getHumanCallOptions(s).length > 0) s = step(s, { type: 'PASS' });
      else s = step(s, { type: 'STEP_CPU' });
    }
    return s;
  };
  it('山が尽きると流局し、罰符の合計は0、テンパイ人数と整合する', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const s = playOut(START({ seed }));
      expect(s.result!.kind).toBe('exhaustive_draw');
      expect(s.liveWall).toHaveLength(0);
      const n = s.result!.tenpaiSeats.length;
      const d = s.result!.scoreDeltas;
      expect(d.reduce((a, b) => a + b, 0)).toBe(0);
      if (n === 0 || n === 4) expect(d).toEqual([0, 0, 0, 0]);
      else for (const seat of s.result!.tenpaiSeats) expect(d[seat]).toBe(3000 / n);
      expect(s.result!.dealerContinues).toBe(s.result!.tenpaiSeats.includes(0));
      const next = step(s, { type: 'NEXT_ROUND' });
      expect(next.honba).toBe(1);
      expect(next.dealer).toBe(s.result!.dealerContinues ? 0 : 1);
    }
  });
  it('single は1局で終局する', () => {
    const s = playOut(START({ length: 'single' }));
    expect(s.result!.isGameOver).toBe(true);
    const end = step(s, { type: 'NEXT_ROUND' });
    expect(end.phase).toBe('GAME_END');
    expect(stepGame(end, { type: 'NEXT_ROUND' })).toBe(end);
  });
  it('RETRY_STAGE で開始直後と同じ状態に戻る', () => {
    const first = START({ length: 'single' }, { hands: [JUNK1, '', '', ''] });
    expect(step(playOut(first), { type: 'RETRY_STAGE' })).toEqual(first);
  });
  it('終局時に残った供託は1位が取る', () => {
    const s = playOut(START({ length: 'single' }));
    const withStick: GameState = {
      ...s, riichiSticks: 1,
      players: s.players.map((p) => ({ ...p, score: p.seat === 2 ? 24000 : p.seat === 1 ? 26000 : p.seat === 3 ? 24000 : 25000 })),
    };
    const end = step(withStick, { type: 'NEXT_ROUND' });
    expect(end.riichiSticks).toBe(0);
    expect(end.players[1].score).toBe(27000);
  });
});
