import { createAllTiles, formatTile, parseTiles, sortTiles } from './tiles';
import type { TileInstance, TileType, WallScript, WallSetup } from './types';

const HAND_SIZE = 13;
const LIVE_WALL_SIZE = 70;

/** シード付き疑似乱数（mulberry32）。[0, 1) を返す */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createRandomWall(seed: number): WallSetup {
  return createScriptedWall({ hands: ['', '', '', ''], draws: '', seed });
}

/** 指定された牌を先に確保し、残りをシードでシャッフルして未指定部分を埋める */
export function createScriptedWall(script: WallScript): WallSetup {
  const pool = shuffle(createAllTiles(), createRng(script.seed));

  const take = (type: TileType): TileInstance => {
    const index = pool.findIndex((t) => t.type === type);
    if (index < 0) throw new Error(`台本で牌 ${formatTile(type).short} が5枚以上使われています`);
    return pool.splice(index, 1)[0];
  };

  const fixedHands = script.hands.map((text, seat) => {
    const types = parseTiles(text);
    if (types.length !== 0 && types.length !== HAND_SIZE) {
      throw new Error(`席${seat}の配牌は13枚で指定してください（${types.length}枚）`);
    }
    return types.map(take);
  });

  const fixedDraws = parseTiles(script.draws).map(take);
  if (fixedDraws.length > LIVE_WALL_SIZE) throw new Error('ツモ順の指定は70枚までです');

  const indicatorTypes = parseTiles(script.doraIndicator ?? '');
  if (indicatorTypes.length > 1) throw new Error('ドラ表示牌は1枚だけ指定してください');
  const fixedIndicator = indicatorTypes.map(take);

  const hands = fixedHands.map((hand) => sortTiles(hand.length > 0 ? hand : pool.splice(0, HAND_SIZE)));
  const liveWall = [...fixedDraws, ...pool.splice(0, LIVE_WALL_SIZE - fixedDraws.length)];
  const doraIndicator = fixedIndicator[0] ?? pool.splice(0, 1)[0];
  return { hands, liveWall, deadWall: pool, doraIndicator };
}
