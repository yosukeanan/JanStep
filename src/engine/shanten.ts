import { ALL_TILE_TYPES, EAST, TILE_TYPE_COUNT, toCounts } from './tiles';
import type { DiscardAnalysis, HandDecomposition, Meld, Mentsu, TileType } from './types';

/*
 * 向聴数の定義:
 *   「1種4枚の制限（副露で使った牌も含む）を守って作れる和了形」のうち、今の手牌から
 *   不足する枚数が最も少ないものを探し、その不足枚数 - 1 を向聴数とする。
 *
 * 面子・搭子を数える公式と違い、搭子過多や雀頭なしの補正が要らない。また
 * 1111m+3面子 のように自分で使い切った牌しか待てない形はテンパイにならない。
 * この定義により calculateShanten === 0 と getWaitingTiles が空でないことは同値になる。
 */

/** 色（字牌を含む）ごとの不足枚数表。添字は 面子数(0..4) * 2 + 雀頭の有無 */
type GroupCosts = Uint8Array;
const COST_SIZE = 10;
const IMPOSSIBLE = 99;
const GROUP_STARTS = [0, 9, 18, EAST] as const;
const groupOf = (type: TileType): number => Math.floor(type / 9);

interface Step {
  /** この牌から始まる順子の数。同じ順子3つは刻子3つと同じ牌なので 0..2 で足りる */
  readonly runs: number;
  readonly used: number;
  readonly nextState: number;
  /** COST_SIZE の添字に足す量（面子数 * 2 + 雀頭） */
  readonly gain: number;
}

/** 状態 = 2つ前の牌から始まる順子の数 * 3 + 1つ前の牌から始まる順子の数 */
const STEPS: readonly (readonly Step[])[] = Array.from({ length: 9 }, (_, state) => {
  const [older, newer] = [Math.floor(state / 3), state % 3];
  const steps: Step[] = [];
  for (let runs = 0; runs <= 2; runs++) {
    for (let koutsu = 0; koutsu <= 1; koutsu++) {
      for (let pair = 0; pair <= 1; pair++) {
        const used = older + newer + runs + koutsu * 3 + pair * 2;
        if (used <= 4) steps.push({ runs, used, nextState: newer * 3 + runs, gain: (runs + koutsu) * 2 + pair });
      }
    }
  }
  return steps;
});

function computeGroupCosts(counts: readonly number[], melded: readonly number[], group: number): GroupCosts {
  const start = GROUP_STARTS[group];
  const isHonorGroup = start === EAST;
  const size = isHonorGroup ? 7 : 9;
  let current = new Uint8Array(9 * COST_SIZE).fill(IMPOSSIBLE);
  current[0] = 0;
  for (let i = 0; i < size; i++) {
    const have = counts[start + i];
    const limit = 4 - melded[start + i];
    const maxRuns = isHonorGroup || i > 6 ? 0 : 2;
    const next = new Uint8Array(9 * COST_SIZE).fill(IMPOSSIBLE);
    for (let state = 0; state < 9; state++) {
      for (const { runs, used, nextState, gain } of STEPS[state]) {
        if (runs > maxRuns || used > limit) continue;
        const missing = used > have ? used - have : 0;
        // gain が奇数なら雀頭を足すので、まだ雀頭のない（偶数の）添字からだけ進める
        const stride = gain & 1 ? 2 : 1;
        for (let k = 0; k + gain < COST_SIZE; k += stride) {
          const cost = current[state * COST_SIZE + k] + missing;
          const to = nextState * COST_SIZE + k + gain;
          if (cost < next[to]) next[to] = cost;
        }
      }
    }
    current = next;
  }
  return current.slice(0, COST_SIZE);
}

/** computeGroupCosts の純粋なメモ化。あふれたら捨てるだけで、結果には影響しない */
const costCaches: readonly Map<number, GroupCosts>[] = [new Map(), new Map()];
const CACHE_LIMIT = 100_000;

function groupCosts(counts: readonly number[], melded: readonly number[], group: number): GroupCosts {
  const start = GROUP_STARTS[group];
  const end = Math.min(start + 9, TILE_TYPE_COUNT);
  let key = 0;
  for (let t = start; t < end; t++) key = key * 5 + counts[t];
  for (let t = start; t < end; t++) key = key * 5 + melded[t];
  const cache = costCaches[start === EAST ? 1 : 0];
  let costs = cache.get(key);
  if (!costs) {
    costs = computeGroupCosts(counts, melded, group);
    if (cache.size >= CACHE_LIMIT) cache.clear();
    cache.set(key, costs);
  }
  return costs;
}

/** 2つの不足枚数表を合成する */
function mergeCosts(a: GroupCosts, b: GroupCosts): GroupCosts {
  const merged = new Uint8Array(COST_SIZE).fill(IMPOSSIBLE);
  for (let i = 0; i < COST_SIZE; i++) {
    if (a[i] >= IMPOSSIBLE) continue;
    for (let j = 0; i + j < COST_SIZE; j += i & 1 ? 2 : 1) {
      const cost = a[i] + b[j];
      if (cost < merged[i + j]) merged[i + j] = cost;
    }
  }
  return merged;
}

/** 合成後にちょうど「面子 mentsuCount 個 + 雀頭」となる最小の不足枚数 */
function completeCost(a: GroupCosts, b: GroupCosts, mentsuCount: number): number {
  const goal = mentsuCount * 2 + 1;
  let best = IMPOSSIBLE;
  for (let i = 0; i <= goal; i++) best = Math.min(best, a[i] + b[goal - i]);
  return best;
}

/** 七対子の不足枚数。異なる7種が必要なので、同種4枚は1対子、種類不足は1種につき1枚加算 */
function chiitoitsuCost(counts: readonly number[]): number {
  let pairs = 0;
  let kinds = 0;
  for (const count of counts) {
    if (count >= 1) kinds++;
    if (count >= 2) pairs++;
  }
  return 7 - pairs + Math.max(0, 7 - kinds);
}

interface HandShape {
  /** 手の内の枚数（副露を除く） */
  readonly counts: number[];
  readonly melded: readonly number[];
  readonly meldCount: number;
}

function createShape(hand: readonly TileType[], melds: readonly Meld[], allowedSizes: readonly number[]): HandShape {
  const size = hand.length + melds.length * 3;
  if (!allowedSizes.includes(size)) {
    throw new Error(`手牌の枚数が不正です: 手の内${hand.length}枚・副露${melds.length}個`);
  }
  const counts = toCounts(hand);
  const melded = toCounts(melds.flatMap((meld) => meld.tiles.map((tile) => tile.type)));
  if (counts.some((count, type) => count + melded[type] > 4)) {
    throw new Error('同じ牌が5枚以上含まれています');
  }
  return { counts, melded, meldCount: melds.length };
}

function shantenOf({ counts, melded, meldCount }: HandShape): number {
  const [m, p, s, z] = GROUP_STARTS.map((_, group) => groupCosts(counts, melded, group));
  const standard = completeCost(mergeCosts(m, p), mergeCosts(s, z), 4 - meldCount);
  return (meldCount === 0 ? Math.min(standard, chiitoitsuCost(counts)) : standard) - 1;
}

/** 1枚加えると向聴数が下がる牌種（昇順）。自分で4枚使い切った牌は含めない */
function acceptingTypesOf(shape: HandShape, shanten: number): TileType[] {
  const { counts, melded, meldCount } = shape;
  const costs = GROUP_STARTS.map((_, group) => groupCosts(counts, melded, group));
  const front = mergeCosts(costs[0], costs[1]);
  const back = mergeCosts(costs[2], costs[3]);
  /** 自分以外の3色を合成した表 */
  const others = costs.map((_, group) => (group < 2 ? mergeCosts(costs[1 - group], back) : mergeCosts(costs[5 - group], front)));
  return ALL_TILE_TYPES.filter((type) => {
    if (counts[type] + melded[type] >= 4) return false;
    const group = groupOf(type);
    counts[type]++;
    // 1枚で不足枚数は高々1しか減らないので、「shanten 枚の不足」まで減れば有効牌
    const accepted =
      completeCost(groupCosts(counts, melded, group), others[group], 4 - meldCount) <= shanten ||
      (meldCount === 0 && chiitoitsuCost(counts) <= shanten);
    counts[type]--;
    return accepted;
  });
}

/**
 * 向聴数（和了 -1、テンパイ 0）。通常手と、門前なら七対子の小さい方。
 * 13枚系・14枚系（副露1つを3枚と数える）の両方を受け、それ以外の枚数は例外。
 */
export function calculateShanten(hand: readonly TileType[], melds: readonly Meld[]): number {
  return shantenOf(createShape(hand, melds, [13, 14]));
}

/**
 * 13枚系のテンパイ形の待ち牌（昇順）。テンパイでなければ空。
 * 手の内と副露で4枚使い切った牌は含めない。他家の河などは考慮しない。
 */
export function getWaitingTiles(hand: readonly TileType[], melds: readonly Meld[]): TileType[] {
  const shape = createShape(hand, melds, [13]);
  return shantenOf(shape) === 0 ? acceptingTypesOf(shape, 0) : [];
}

/**
 * 14枚系の手牌から切れる牌種ごとの向聴数と受け入れ。
 * 向聴数昇順 → 受け入れ枚数降順 → 牌種昇順。
 *
 * visibleTiles は自分の手牌以外で見えている牌で、【自分の副露は含めない】ものと解釈する
 * （副露は melds から数える）。残り枚数 = 4 - 手牌(切る牌を含む14枚) - 副露 - visibleTiles。
 * 重複して渡された場合に備え、牌種ごとに下限を0とする。
 *
 * shanten と acceptingTypes は切った後の手牌の形だけで決まる（calculateShanten /
 * getWaitingTiles と一致する）。場に見えて残り0枚の牌や、4枚持ちから1枚切ってその牌を待つ形も
 * 種類には残り、acceptingCount にだけ 0 枚として反映される。
 */
export function analyzeDiscards(
  hand: readonly TileType[],
  melds: readonly Meld[],
  visibleTiles: readonly TileType[],
): DiscardAnalysis[] {
  const shape = createShape(hand, melds, [14]);
  const { counts, melded } = shape;
  const visible = toCounts(visibleTiles);
  const remaining = counts.map((count, type) => Math.max(0, 4 - count - melded[type] - visible[type]));
  return ALL_TILE_TYPES.filter((type) => counts[type] > 0)
    .map((discard): DiscardAnalysis => {
      counts[discard]--;
      const shanten = shantenOf(shape);
      const acceptingTypes = acceptingTypesOf(shape, shanten);
      counts[discard]++;
      const acceptingCount = acceptingTypes.reduce((sum, type) => sum + remaining[type], 0);
      return { discard, shanten, acceptingTypes, acceptingCount };
    })
    .sort((a, b) => a.shanten - b.shanten || b.acceptingCount - a.acceptingCount || a.discard - b.discard);
}

/** counts をすべて面子に分ける方法を重複なく列挙する。小さい牌から順に刻子の有無を決め、残りを順子にする */
function splitIntoMentsu(counts: readonly number[], from: TileType = 0): Mentsu[][] {
  let first = from;
  while (first < TILE_TYPE_COUNT && counts[first] === 0) first++;
  if (first === TILE_TYPE_COUNT) return [[]];

  const results: Mentsu[][] = [];
  const canStartRun = first < EAST && first % 9 <= 6;
  for (let koutsu = Math.floor(counts[first] / 3); koutsu >= 0; koutsu--) {
    const runs = counts[first] - koutsu * 3;
    if (runs > 0 && (!canStartRun || counts[first + 1] < runs || counts[first + 2] < runs)) continue;
    const rest = [...counts];
    rest[first] = 0;
    if (runs > 0) {
      rest[first + 1] -= runs;
      rest[first + 2] -= runs;
    }
    const head: Mentsu[] = [
      ...Array.from({ length: koutsu }, (): Mentsu => ({ kind: 'koutsu', first, isOpen: false })),
      ...Array.from({ length: runs }, (): Mentsu => ({ kind: 'shuntsu', first, isOpen: false })),
    ];
    for (const tail of splitIntoMentsu(rest, first + 1)) results.push([...head, ...tail]);
  }
  return results;
}

/**
 * 14枚系の和了形のすべての分解。和了形でなければ空。
 * mentsu は手の内の面子（牌の昇順）、副露面子（鳴いた順）の順に並ぶ。
 */
export function decomposeWinningHand(hand: readonly TileType[], melds: readonly Meld[]): HandDecomposition[] {
  if (hand.length + melds.length * 3 !== 14) return [];
  const counts = toCounts(hand);
  const openMentsu = melds.map(
    ({ type, tiles }): Mentsu => ({ kind: type === 'pon' ? 'koutsu' : 'shuntsu', first: tiles[0].type, isOpen: true }),
  );
  const results: HandDecomposition[] = [];
  for (const pair of ALL_TILE_TYPES) {
    if (counts[pair] < 2) continue;
    const rest = [...counts];
    rest[pair] -= 2;
    for (const mentsu of splitIntoMentsu(rest)) {
      results.push({ form: 'standard', pair, mentsu: [...mentsu, ...openMentsu] });
    }
  }
  if (melds.length === 0) {
    const pairs = ALL_TILE_TYPES.filter((type) => counts[type] === 2);
    if (pairs.length === 7) results.push({ form: 'chiitoitsu', pairs });
  }
  return results;
}
