// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CPU_DELAY_MS, useGameStore } from '../../src/store/useGameStore';
import type { GameConfig, WallScript } from '../../src/engine/types';

const TENPAI = '234m345678s77s45p';
const config = (script: Partial<WallScript> = {}, over: Partial<GameConfig> = {}): GameConfig => ({
  seed: 1, humanSeat: 0, cpuDifficulty: 'tutorial_passive', length: 'single',
  script: { hands: [TENPAI, '', '', ''], draws: '1z', seed: 1, ...script }, ...over,
});
const store = () => useGameStore.getState();
const drawn = () => store().game.players[0].drawnTile!.id;

beforeEach(() => vi.useFakeTimers());
afterEach(() => { store().leaveGame(); vi.useRealTimers(); });

describe('useGameStore', () => {
  it('打牌すると400ms間隔でCPUが進み、人間の番で止まる', () => {
    store().startGame(config({ draws: '1z9m9m9m9s' }));
    store().dispatch({ type: 'DISCARD', tileId: drawn() });
    const before = store().game;
    vi.advanceTimersByTime(CPU_DELAY_MS - 1);
    expect(store().game).toBe(before);
    vi.advanceTimersByTime(1);
    expect(store().game).not.toBe(before);
    vi.advanceTimersByTime(CPU_DELAY_MS * 20);
    expect(['PLAYER_TURN', 'WAIT_CALL_RESPONSE']).toContain(store().game.phase);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('1タップ目は選択、同じ牌の2タップ目で打牌', () => {
    store().startGame(config());
    const id = drawn();
    store().tapTile(id);
    expect(store().selectedTileId).toBe(id);
    expect(store().game.phase).toBe('PLAYER_TURN');
    const other = store().game.players[0].hand[0].id;
    store().tapTile(other);
    expect(store().selectedTileId).toBe(other);
    store().tapTile(id);
    store().tapTile(id);
    expect(store().selectedTileId).toBeNull();
    expect(store().game.players[0].discards.map((d) => d.tile.id)).toEqual([id]);
  });
  it('リーチ選択中は宣言できる牌だけ選べ、2タップで宣言する', () => {
    store().startGame(config());
    store().toggleRiichi();
    expect(store().isDeclaringRiichi).toBe(true);
    store().tapTile(store().game.players[0].hand[0].id); // 2m はテンパイが崩れる
    expect(store().selectedTileId).toBeNull();
    const id = drawn();
    store().tapTile(id);
    store().tapTile(id);
    expect(store().game.players[0].isRiichi).toBe(true);
    expect(store().isDeclaringRiichi).toBe(false);
  });
  it('リーチできない手ではリーチ選択に入れない', () => {
    store().startGame(config({ hands: ['147m258p369s1234z', '', '', ''], draws: '9p' }));
    store().toggleRiichi();
    expect(store().isDeclaringRiichi).toBe(false);
  });
  it('リーチ後は自動でツモ切りし、和了できるときは止まって待つ', () => {
    store().startGame(config({ draws: '1z999m9s111p6p' }, { scriptedDiscards: { 1: '9m1p', 2: '9m1p', 3: '9m1p' } }));
    store().toggleRiichi();
    const id = drawn();
    store().tapTile(id);
    store().tapTile(id);
    vi.advanceTimersByTime(CPU_DELAY_MS * 30);
    const g = store().game;
    expect(g.players[0].discards.map((d) => d.tile.type)).toEqual([27, 26]);
    expect(g.phase).toBe('PLAYER_TURN');
    expect(g.players[0].drawnTile).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('局が終わったら何も予約せず、放置しても進まない', () => {
    store().startGame(config({ draws: '6p' }));
    store().dispatch({ type: 'TSUMO' });
    const end = store().game;
    expect(end.phase).toBe('ROUND_END');
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(600_000);
    expect(store().game).toBe(end);
  });
  it('離脱・再開始で古い予約が残らない', () => {
    store().startGame(config());
    store().dispatch({ type: 'DISCARD', tileId: drawn() });
    expect(vi.getTimerCount()).toBe(1);
    store().startGame(config());
    expect(vi.getTimerCount()).toBe(0);
    store().dispatch({ type: 'DISCARD', tileId: drawn() });
    store().leaveGame();
    expect(vi.getTimerCount()).toBe(0);
    expect(store().game.phase).toBe('IDLE');
  });
});
