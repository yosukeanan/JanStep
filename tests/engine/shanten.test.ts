import { describe, expect, it } from 'vitest';
import {
  analyzeDiscards,
  calculateShanten,
  decomposeWinningHand,
  getWaitingTiles,
} from '../../src/engine/shanten';
import { ALL_TILE_TYPES, formatTiles, parseTiles, sortTiles, toCounts } from '../../src/engine/tiles';
import type { HandDecomposition, Meld, TileType } from '../../src/engine/types';

// ───────────────────────── テスト用ヘルパー ─────────────────────────

/** "234m" や "555z" から副露を作る */
function meld(text: string): Meld {
  const types = parseTiles(text);
  const tiles = sortTiles(types.map((type, i) => ({ id: type * 4 + i, type })));
  return { type: types[0] === types[1] ? 'pon' : 'chi', tiles, calledTile: tiles[0], fromSeat: 3 };
}
const melds = (...texts: string[]): Meld[] => texts.map(meld);
const shanten = (hand: string, ...open: string[]): number => calculateShanten(parseTiles(hand), melds(...open));
const waits = (hand: string, ...open: string[]): string =>
  formatTiles(getWaitingTiles(parseTiles(hand), melds(...open)));

/** 分解結果を "123m 456p ... +11z"（副露は [] 付き）に整形して比較しやすくする */
function describeForm(d: HandDecomposition): string {
  if (d.form === 'chiitoitsu') return `七対子 ${d.pairs.map((t) => formatTiles([t, t])).join(' ')}`;
  const mentsu = d.mentsu.map(({ kind, first, isOpen }) => {
    const text = formatTiles(kind === 'koutsu' ? [first, first, first] : [first, first + 1, first + 2]);
    return isOpen ? `[${text}]` : text;
  });
  return `${mentsu.sort().join(' ')} +${formatTiles([d.pair, d.pair])}`;
}
const forms = (hand: string, ...open: string[]): string[] =>
  decomposeWinningHand(parseTiles(hand), melds(...open)).map(describeForm).sort();

// ───────────────────────── 固定例 ─────────────────────────

describe('calculateShanten: 通常手', () => {
  it.each([
    ['和了形（14枚）', '123m456p789s11122z', -1],
    ['両面テンパイ', '123m456p789s23s11z', 0],
    ['14枚系のテンパイ', '123m456p789s23s117z', 0],
    ['完全イーシャンテン', '123m456p5667s55z9m', 1],
    ['雀頭なし・4面子の単騎', '123m456p789s111z2z', 0],
    ['雀頭なし・3面子+両面2つ相当', '123m456p789s23s45m', 1],
    ['面子2+両面2+対子', '123m456p23s67s11z9m', 1],
    ['雀頭なしで搭子過多（面子2+両面3）', '123m456p23s67s45m9p', 2],
    ['対子過多（面子1+対子5）は通常手2向聴・七対子1向聴の小さい方', '123m1155p2288s33z', 1],
    ['搭子過多は (4-面子数) で頭打ち', '12m45m78m12p45p78p1s', 4],
    ['数牌がすべて孤立', '147m258p369s1234z', 6],
  ] as const)('%s: %s', (_name, hand, expected) => {
    expect(shanten(hand)).toBe(expected);
  });
});

describe('calculateShanten: 七対子', () => {
  it.each([
    ['和了形', '1133m2255p4499s77z', -1],
    ['6対子+孤立牌', '1133m2255p4499s7z', 0],
    ['5対子+孤立牌3', '1133m2255p44s167z', 1],
    ['同種4枚は1対子。7種に1種足りない', '1111m3355p4499s7z', 2],
    ['14枚で同種4枚を含む6種は和了でない', '1111m3355p4499s77z', 1],
    ['刻子を含み7種に足りない', '111m333m55p77p99s1z', 1],
  ] as const)('%s: %s', (_name, hand, expected) => {
    expect(shanten(hand)).toBe(expected);
  });
});

describe('calculateShanten: 副露', () => {
  it.each([
    ['副露1・テンパイ', '456p789s23s11z', ['123m'], 0],
    ['副露1・和了', '456p789s234s11z', ['123m'], -1],
    ['副露2・1向聴', '23s67s117z', ['123m', '777p'], 1],
    ['副露3・シャンポン', '55m66s', ['123m', '777p', '111z'], 0],
    ['副露4・裸単騎', '5m', ['123m', '777p', '111z', '789s'], 0],
    ['副露4・和了', '55m', ['123m', '777p', '111z', '789s'], -1],
    ['副露4・14枚系で不和了', '56m', ['123m', '777p', '111z', '789s'], 0],
    ['副露があれば七対子にならない', '1133m2255p49s', ['777z'], 2],
  ] as const)('%s: %s + %s', (_name, hand, open, expected) => {
    expect(shanten(hand, ...open)).toBe(expected);
  });
});

describe('getWaitingTiles', () => {
  it.each([
    ['両面', '123m456p789s23s11z', '14s'],
    ['嵌張', '123m456p789s24s11z', '3s'],
    ['辺張', '123m456p789s12s11z', '3s'],
    ['単騎', '123m456p789s111z2z', '2z'],
    ['シャンポン', '123m456p789s11s22z', '1s2z'],
    ['ノベタン', '123m456p789m3456s', '36s'],
    ['三面張', '123m456p34567s11z', '258s'],
    ['三面ノベタン', '123m456p2345678s', '258s'],
    ['嵌張+単騎の複合', '123m456p789m3335s', '45s'],
    ['九蓮宝燈型（9面待ち）', '1112345678999m', '123456789m'],
    ['清一色の8面待ち', '2223456777888m', '12345678m'],
    ['七対子', '1133m2255p4499s7z', '7z'],
    ['二盃口型も単騎', '112233m445566p7z', '7z'],
    ['1向聴なら空', '123m456p23s67s11z9m', ''],
  ] as const)('%s: %s → %s', (_name, hand, expected) => {
    expect(waits(hand)).toBe(expected);
  });

  it('副露1〜4個の待ち', () => {
    expect(waits('456p789s23s11z', '123m')).toBe('14s');
    expect(waits('789m3456s', '123m', '456p')).toBe('36s');
    expect(waits('55m66s', '123m', '777p', '111z')).toBe('5m6s');
    expect(waits('5m', '123m', '777p', '111z', '789s')).toBe('5m');
  });
});

/**
 * 向聴数は「4枚制限の中で作れる和了形まで、あと何枚必要か - 1」と定義する。
 * よって calculateShanten === 0 と getWaitingTiles が空でないことは同値になる。
 */
describe('自分で4枚使い切った牌', () => {
  it('面子3+1111m は通常手テンパイにしない（1m単騎の5枚目は存在しない）', () => {
    expect(shanten('1111m456p789s222z')).toBe(1);
    expect(waits('1111m456p789s222z')).toBe('');
  });

  it('使い切っていない待ちが残ればテンパイで、使い切った牌だけを待ちから除く', () => {
    // 1m単騎でも 1-4m のノベタンでもあり得る形だが 1m は4枚使用済み
    expect(shanten('1111234m456p789s')).toBe(0);
    expect(waits('1111234m456p789s')).toBe('4m');
  });

  it('嵌張の待ち牌を使い切った形もテンパイにしない。別の取り方があればそちらで数える', () => {
    expect(shanten('24m55p789s', '333m', '345m')).toBe(1);
    expect(waits('24m55p789s', '333m', '345m')).toBe('');
    // 3333m24m は 333m+234m と取れるので 1z 単騎のテンパイ
    expect(shanten('3333m24m567p789s1z')).toBe(0);
    expect(waits('3333m24m567p789s1z')).toBe('1z');
  });

  it('副露で使った牌も使い切りに数える', () => {
    expect(shanten('1m456p789s222z', '111m')).toBe(1);
    expect(waits('1m456p789s222z', '111m')).toBe('');
    expect(shanten('12m55p', '333m', '345m', '789s')).toBe(1);
    expect(waits('3m', '333m', '789s', '111z', '456p')).toBe('');
    // 1-4s 待ちのうち 1s だけ使い切り
    expect(waits('123s23s55z', '111s', '456p')).toBe('4s');
  });
});

describe('analyzeDiscards', () => {
  const analyze = (hand: string, open: string[] = [], visible = '') =>
    analyzeDiscards(parseTiles(hand), melds(...open), parseTiles(visible));
  const pick = (hand: string, discard: string, open: string[] = [], visible = '') =>
    analyze(hand, open, visible).find((a) => a.discard === parseTiles(discard)[0])!;

  it('浮き牌を切ると両面テンパイ・受け入れ8枚が先頭に来る', () => {
    expect(analyze('123m456p789s23s117z')[0]).toEqual({
      discard: parseTiles('7z')[0],
      shanten: 0,
      acceptingTypes: parseTiles('14s'),
      acceptingCount: 8,
    });
  });

  it('同じ牌種の候補は1つにまとめる', () => {
    const result = analyze('123m456p789s23s117z');
    expect(result).toHaveLength(13);
    expect(new Set(result.map((a) => a.discard)).size).toBe(13);
  });

  it('向聴数昇順→受け入れ枚数降順→牌種昇順に並ぶ', () => {
    const result = analyze('123m45689p2367s11z');
    for (let i = 1; i < result.length; i++) {
      const [a, b] = [result[i - 1], result[i]];
      const order = a.shanten - b.shanten || b.acceptingCount - a.acceptingCount || a.discard - b.discard;
      expect(order).toBeLessThan(0);
    }
  });

  it('見えている牌を残り枚数から引く。種類には残す', () => {
    expect(pick('123m456p789s23s117z', '7z', [], '114s').acceptingCount).toBe(5);
    const exhausted = pick('123m456p789s23s117z', '7z', [], '1111s');
    expect(exhausted.acceptingTypes).toEqual(parseTiles('14s'));
    expect(exhausted.acceptingCount).toBe(4);
  });

  it('手牌と自分の副露を引く（visibleTiles に自分の副露は含めない）', () => {
    // 11z+55m のシャンポン: 1z残り2、5m は 456m の副露で1枚使用済みなので残り1
    const result = pick('123p55m117z', '7z', ['456m', '789s']);
    expect(result).toMatchObject({ shanten: 0, acceptingTypes: parseTiles('5m1z'), acceptingCount: 3 });
  });

  it('visibleTiles に副露が重複して渡されても残り枚数は牌種ごとに0未満にならない', () => {
    const result = pick('123p55m117z', '7z', ['456m', '789s'], '5555m');
    expect(result.acceptingCount).toBe(2);
  });

  it('切る牌自身も手牌に数える（4枚から1枚切ってその牌を待つと残り0枚）', () => {
    // 切った後の 111m は3枚なので形の上では 1m が受け入れになるが、4枚目は自分の河にある
    const result = pick('1111m23m456p789s55z', '1m');
    expect(result.shanten).toBe(0);
    expect(result.acceptingTypes).toContain(parseTiles('1m')[0]);
    const others = result.acceptingTypes.filter((t) => t !== parseTiles('1m')[0]);
    const own = toCounts(parseTiles('1111m23m456p789s55z'));
    expect(result.acceptingCount).toBe(others.reduce((sum, t) => sum + 4 - own[t], 0));
  });

  it('入力を変更しない', () => {
    const hand = Object.freeze(parseTiles('9m1m23m456p789s1155z')) as TileType[];
    expect(() => analyzeDiscards(hand, [], Object.freeze([]))).not.toThrow();
  });
});

describe('decomposeWinningHand', () => {
  it('単純な和了形', () => {
    expect(forms('123m456p789s11122z')).toEqual(['111z 123m 456p 789s +22z']);
  });

  it('111222333型は刻子3つと順子3つの両方', () => {
    expect(forms('111222333m789p55z')).toEqual([
      '111m 222m 333m 789p +55z',
      '123m 123m 123m 789p +55z',
    ]);
  });

  it('二盃口型は通常手と七対子の両方', () => {
    expect(forms('112233m445566p77z')).toEqual([
      '123m 123m 456p 456p +77z',
      '七対子 11m 22m 33m 44p 55p 66p 77z',
    ]);
  });

  it('七対子のみ・同種4枚は七対子にしない', () => {
    expect(forms('1133m2255p4499s77z')).toEqual(['七対子 11m 33m 22p 55p 44s 99s 77z']);
    expect(forms('1111m3355p4499s77z')).toEqual([]);
  });

  it('雀頭の取り方が複数ある形', () => {
    expect(forms('11122233344455m')).toEqual([
      '111m 222m 333m 444m +55m',
      '111m 234m 234m 234m +55m',
      '123m 123m 123m 444m +55m',
      '111m 234m 345m 345m +22m',
    ].sort());
  });

  it('副露は isOpen で含め、七対子にはしない', () => {
    expect(forms('123m11z', '456p', '777s', '555z')).toEqual(['123m [456p] [555z] [777s] +11z']);
    expect(forms('11z', '123m', '456p', '777s', '555z')).toHaveLength(1);
    expect(forms('112233m44p555z', '789s')).toEqual(['123m 123m 555z [789s] +44p']);
  });

  it('和了形でない・枚数不足なら空', () => {
    expect(forms('123m456p789s11123z')).toEqual([]);
    expect(forms('123m456p789s1112z')).toEqual([]);
  });
});

describe('枚数の検査', () => {
  it('13/14枚系でない手牌は例外にする', () => {
    expect(() => shanten('123m')).toThrow();
    expect(() => waits('123m456p789s11122z')).toThrow();
    expect(() => analyzeDiscards(parseTiles('123m456p789s1112z'), [], [])).toThrow();
    expect(() => shanten('11m456p789s22z', '111m')).toThrow();
  });
});

// ───────────────────────── 独立した素朴な実装との突き合わせ ─────────────────────────

const MENTSU: readonly (readonly TileType[])[] = [
  ...ALL_TILE_TYPES.map((t) => [t, t, t]),
  ...ALL_TILE_TYPES.filter((t) => t < 27 && t % 9 < 7).map((t) => [t, t + 1, t + 2]),
];

const ownCounts = (hand: readonly TileType[], open: readonly Meld[]): number[] =>
  toCounts([...hand, ...open.flatMap((m) => m.tiles.map((t) => t.type))]);

/** 面子を1つずつ取り除いて空にできるか */
function canRemoveAll(counts: number[]): boolean {
  if (counts.every((c) => c === 0)) return true;
  const first = counts.findIndex((c) => c > 0);
  return MENTSU.filter((m) => m[0] === first).some((m) => {
    const rest = [...counts];
    for (const t of m) rest[t]--;
    return rest.every((c) => c >= 0) && canRemoveAll(rest);
  });
}
function naiveIsWin(hand: readonly TileType[], open: readonly Meld[]): boolean {
  const counts = toCounts(hand);
  if (open.length === 0 && counts.filter((c) => c === 2).length === 7) return true;
  return ALL_TILE_TYPES.some((t) => {
    if (counts[t] < 2) return false;
    const rest = [...counts];
    rest[t] -= 2;
    return canRemoveAll(rest);
  });
}
/** 34種を1枚ずつ足して和了形になる牌を探す */
function naiveWaits(hand: readonly TileType[], open: readonly Meld[]): TileType[] {
  const own = ownCounts(hand, open);
  return ALL_TILE_TYPES.filter((t) => own[t] < 4 && naiveIsWin([...hand, t], open));
}
/** 4枚制限を守るすべての和了形を列挙し、不足枚数の最小値 - 1 を求める（分枝限定のみ） */
function naiveShanten(hand: readonly TileType[], open: readonly Meld[]): number {
  const have = toCounts(hand);
  const limit = ownCounts([], open).map((c) => 4 - c);
  const target = new Array<number>(34).fill(0);
  let best = 99;
  if (open.length === 0) {
    const missing = have.map((c) => Math.max(0, 2 - c)).sort((a, b) => a - b);
    best = missing.slice(0, 7).reduce((a, b) => a + b, 0);
  }
  /** 牌を足して増えた不足枚数。枚数制限を超えるなら Infinity */
  const add = (tiles: readonly TileType[]): number => {
    let missing = 0;
    for (const t of tiles) {
      target[t]++;
      if (target[t] > limit[t]) missing = Infinity;
      else if (target[t] > have[t]) missing++;
    }
    return missing;
  };
  const remove = (tiles: readonly TileType[]): void => {
    for (const t of tiles) target[t]--;
  };
  const search = (from: number, remaining: number, missing: number): void => {
    if (missing >= best) return;
    if (remaining === 0) {
      best = missing;
      return;
    }
    for (let i = from; i < MENTSU.length; i++) {
      search(i, remaining - 1, missing + add(MENTSU[i]));
      remove(MENTSU[i]);
    }
  };
  for (const t of ALL_TILE_TYPES) {
    search(0, 4 - open.length, add([t, t]));
    remove([t, t]);
  }
  return best - 1;
}

function rng(seed: number): (n: number) => number {
  let s = seed >>> 0;
  return (n) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), s | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) % n;
  };
}

/** 和了形をランダムに作って swaps 枚を入れ替え、副露 openCount 個の size 枚系手牌にする */
function randomHand(
  rand: (n: number) => number,
  { pool, openCount, swaps, size }: { pool: readonly TileType[]; openCount: number; swaps: number; size: 13 | 14 },
): { hand: TileType[]; open: Meld[] } {
  const candidates = MENTSU.filter((m) => m.every((t) => pool.includes(t)));
  for (;;) {
    const sets = Array.from({ length: 4 }, () => candidates[rand(candidates.length)]);
    const pair = pool[rand(pool.length)];
    if (toCounts([...sets.flat(), pair, pair]).some((c) => c > 4)) continue;
    const open = sets.slice(0, openCount).map((m) => meld(formatTiles(m)));
    const hand = [...sets.slice(openCount).flat(), pair, pair];
    for (let i = 0; i < swaps; i++) {
      hand.splice(rand(hand.length), 1);
      const own = ownCounts(hand, open);
      const available = pool.filter((t) => own[t] < 4);
      hand.push(available[rand(available.length)]);
    }
    if (size === 13) hand.splice(rand(hand.length), 1);
    return { hand, open };
  }
}
const label = (hand: readonly TileType[], open: readonly Meld[]): string =>
  [formatTiles(hand), ...open.map((m) => `[${formatTiles(m.tiles.map((t) => t.type))}]`)].join(' ');

const FULL = ALL_TILE_TYPES;
const MANZU = parseTiles('123456789m');
const MANZU_HONORS = parseTiles('123456789m1234567z');

describe('素朴な実装との突き合わせ（シード固定）', () => {
  it('待ち牌と「テンパイ⇔待ちあり」', () => {
    const rand = rng(1);
    let tenpai = 0;
    for (let i = 0; i < 1500; i++) {
      const pool = [FULL, MANZU, MANZU_HONORS][i % 3];
      const { hand, open } = randomHand(rand, { pool, openCount: rand(3) === 0 ? rand(5) : 0, swaps: rand(3), size: 13 });
      const expected = naiveWaits(hand, open);
      const name = label(hand, open);
      expect(formatTiles(getWaitingTiles(hand, open)), name).toBe(formatTiles(expected));
      expect(calculateShanten(hand, open) === 0, name).toBe(expected.length > 0);
      if (expected.length > 0) tenpai++;
    }
    expect(tenpai).toBeGreaterThan(500);
  });

  it('向聴数', () => {
    const rand = rng(2);
    const seen = new Set<number>();
    for (let i = 0; i < 240; i++) {
      const pool = [FULL, MANZU, MANZU_HONORS][i % 3];
      const { hand, open } = randomHand(rand, { pool, openCount: rand(2) * rand(5), swaps: rand(7), size: i % 2 ? 13 : 14 });
      const expected = naiveShanten(hand, open);
      seen.add(expected);
      expect(calculateShanten(hand, open), label(hand, open)).toBe(expected);
    }
    expect([...seen].sort()).toEqual(expect.arrayContaining([-1, 0, 1, 2, 3]));
  });

  it('打牌候補の向聴数・受け入れが定義どおり', () => {
    const rand = rng(3);
    for (let i = 0; i < 100; i++) {
      const pool = [FULL, MANZU, MANZU_HONORS][i % 3];
      const { hand, open } = randomHand(rand, { pool, openCount: rand(2) * rand(5), swaps: rand(6), size: 14 });
      const own = ownCounts(hand, open);
      const visible = FULL.flatMap((t) => new Array<TileType>(rand(5 - own[t])).fill(t));
      const seen = toCounts(visible);
      const result = analyzeDiscards(hand, open, visible);
      expect(result.map((a) => a.discard).sort((a, b) => a - b)).toEqual(FULL.filter((t) => hand.includes(t)));
      for (const a of result) {
        const rest = [...hand];
        rest.splice(rest.indexOf(a.discard), 1);
        const after = ownCounts(rest, open);
        const base = calculateShanten(rest, open);
        const accepting = FULL.filter((t) => after[t] < 4 && calculateShanten([...rest, t], open) < base);
        const name = `${label(hand, open)} 打${formatTiles([a.discard])}`;
        expect(a.shanten, name).toBe(base);
        expect(a.acceptingTypes, name).toEqual(accepting);
        expect(a.acceptingCount, name).toBe(accepting.reduce((n, t) => n + 4 - own[t] - seen[t], 0));
      }
    }
  });

  it('分解は和了形のときだけ得られ、重複がなく、元の牌に戻る', () => {
    const rand = rng(4);
    let wins = 0;
    for (let i = 0; i < 600; i++) {
      const pool = [FULL, MANZU, MANZU_HONORS][i % 3];
      const { hand, open } = randomHand(rand, { pool, openCount: rand(2) * rand(5), swaps: rand(2), size: 14 });
      const result = decomposeWinningHand(hand, open);
      const name = label(hand, open);
      expect(result.length > 0, name).toBe(naiveIsWin(hand, open));
      expect(calculateShanten(hand, open) === -1, name).toBe(result.length > 0);
      expect(new Set(result.map(describeForm)).size, name).toBe(result.length);
      for (const d of result) {
        const tiles =
          d.form === 'chiitoitsu'
            ? d.pairs.flatMap((t) => [t, t])
            : [d.pair, d.pair, ...d.mentsu.flatMap(({ kind, first: f }) => (kind === 'koutsu' ? [f, f, f] : [f, f + 1, f + 2]))];
        expect(toCounts(tiles), name).toEqual(ownCounts(hand, open));
      }
      if (result.length > 0) wins++;
    }
    expect(wins).toBeGreaterThan(200);
  });
});
