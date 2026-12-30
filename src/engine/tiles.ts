import type { Suit, TileInstance, TileType } from './types';

export const TILE_TYPE_COUNT = 34;
export const ALL_TILE_TYPES: readonly TileType[] = Array.from({ length: TILE_TYPE_COUNT }, (_, i) => i);

export const EAST = 27;
export const SOUTH = 28;
export const WEST = 29;
export const NORTH = 30;
export const HAKU = 31;
export const HATSU = 32;
export const CHUN = 33;

const SUITS: readonly Suit[] = ['m', 'p', 's', 'z'];
const KANJI = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const NUMBER_READINGS = ['いー', 'りゃん', 'さん', 'すー', 'うー', 'ろー', 'ちー', 'ぱー', 'きゅー'];
const SUIT_NAMES: Record<Exclude<Suit, 'z'>, { name: string; reading: string }> = {
  m: { name: '萬', reading: 'わん' },
  p: { name: '筒', reading: 'ぴん' },
  s: { name: '索', reading: 'そう' },
};
const HONORS = [
  { name: '東', reading: 'とん' },
  { name: '南', reading: 'なん' },
  { name: '西', reading: 'しゃー' },
  { name: '北', reading: 'ぺー' },
  { name: '白', reading: 'はく' },
  { name: '發', reading: 'はつ' },
  { name: '中', reading: 'ちゅん' },
];

function assertTileType(type: TileType): void {
  if (!Number.isInteger(type) || type < 0 || type >= TILE_TYPE_COUNT) {
    throw new Error(`不正な牌種です: ${type}`);
  }
}

export const suitOf = (type: TileType): Suit => SUITS[Math.floor(type / 9)];
/** 数牌は 1..9、字牌は 1..7 */
export const numberOf = (type: TileType): number => (type % 9) + 1;
export const isHonor = (type: TileType): boolean => type >= EAST;
export const isTerminal = (type: TileType): boolean => !isHonor(type) && (type % 9 === 0 || type % 9 === 8);
export const isTerminalOrHonor = (type: TileType): boolean => isHonor(type) || isTerminal(type);
/** 中張牌（2〜8の数牌） */
export const isSimple = (type: TileType): boolean => !isTerminalOrHonor(type);

/** "123m456p789s11z" → TileType[]。記述順を保持する。不正な文字列は例外 */
export function parseTiles(text: string): TileType[] {
  const source = text.replace(/\s+/g, '');
  if (!/^(?:[1-9]+[mps]|[1-7]+z)*$/.test(source)) {
    throw new Error(`牌の文字列が不正です: "${text}"`);
  }
  const result: TileType[] = [];
  for (const [, digits, suit] of source.matchAll(/(\d+)([mpsz])/g)) {
    const base = SUITS.indexOf(suit as Suit) * 9;
    for (const digit of digits) result.push(base + Number(digit) - 1);
  }
  if (toCounts(result).some((count) => count > 4)) {
    throw new Error(`同じ牌が5枚以上含まれています: "${text}"`);
  }
  return result;
}

export interface TileLabel {
  /** 日本語名（例: 一萬, 東） */
  readonly name: string;
  /** 読み仮名（例: いーわん, とん） */
  readonly reading: string;
  /** 短縮表記（例: 1m, 1z） */
  readonly short: string;
}

export function formatTile(type: TileType): TileLabel {
  assertTileType(type);
  const suit = suitOf(type);
  const n = numberOf(type);
  const short = `${n}${suit}`;
  if (suit === 'z') return { ...HONORS[n - 1], short };
  const s = SUIT_NAMES[suit];
  return { name: KANJI[n - 1] + s.name, reading: NUMBER_READINGS[n - 1] + s.reading, short };
}

/** 牌種の並びをソートして "123m11z" 形式にまとめる */
export function formatTiles(types: readonly TileType[]): string {
  const sorted = [...types].sort((a, b) => a - b);
  return SUITS.map((suit) => {
    const digits = sorted.filter((t) => suitOf(t) === suit).map(numberOf).join('');
    return digits && digits + suit;
  }).join('');
}

/** 長さ34の枚数配列に変換する */
export function toCounts(types: readonly TileType[]): number[] {
  const counts = new Array<number>(TILE_TYPE_COUNT).fill(0);
  for (const type of types) counts[type]++;
  return counts;
}

/** 136枚を id 昇順で生成する */
export function createAllTiles(): TileInstance[] {
  return Array.from({ length: TILE_TYPE_COUNT * 4 }, (_, id) => ({ id, type: Math.floor(id / 4) }));
}

export function sortTiles(tiles: readonly TileInstance[]): TileInstance[] {
  return [...tiles].sort((a, b) => a.id - b.id);
}

/** ドラ表示牌 → ドラ */
export function doraFromIndicator(indicator: TileType): TileType {
  if (indicator >= HAKU) return HAKU + ((indicator - HAKU + 1) % 3);
  if (indicator >= EAST) return EAST + ((indicator - EAST + 1) % 4);
  return Math.floor(indicator / 9) * 9 + ((indicator % 9) + 1) % 9;
}
