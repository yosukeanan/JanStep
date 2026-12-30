import { describe, expect, it } from 'vitest';
import { adviseCall, adviseDiscard, adviseState, getYakuHints, recommendDiscards } from '../../src/engine/advisor';
import { formatTiles, parseTiles } from '../../src/engine/tiles';
import type { AdvisorWarning, CallKind, GameState, Seat } from '../../src/engine/types';
import { buildState, callOption, type MeldSpec, type PlayerSpec, type StateSpec } from '../helpers/state';

const type = (text: string) => parseTiles(text)[0];
const kinds = (warnings: readonly AdvisorWarning[]) => warnings.map((w) => w.kind);
const find = (warnings: readonly AdvisorWarning[], kind: AdvisorWarning['kind']) => {
  const found = warnings.find((w) => w.kind === kind);
  if (!found) throw new Error(`${kind} が出ていません: ${kinds(warnings).join()}`);
  return found;
};
const me = (player: PlayerSpec, rest: StateSpec = {}): GameState =>
  buildState({ ...rest, players: { ...rest.players, 0: player } });

const HAKU_PON: MeldSpec = { type: 'pon', tiles: '555z' };
const CHI_123M: MeldSpec = { type: 'chi', tiles: '123m' };
const PON_9P: MeldSpec = { type: 'pon', tiles: '999p' };

describe('テスト用ビルダー', () => {
  it('136枚の牌を重複なく使う', () => {
    const s = me({ hand: '23456m55p', melds: [HAKU_PON, CHI_123M] }, { pending: { tile: '7m', from: 3 } });
    const ids = [
      ...s.players.flatMap((p) => [
        ...p.hand, ...(p.drawnTile ? [p.drawnTile] : []), ...p.melds.flatMap((m) => m.tiles),
        ...p.discards.filter((d) => !d.wasCalled).map((d) => d.tile),
      ]),
      ...s.liveWall, ...s.deadWall, ...s.doraIndicators,
    ].map((t) => t.id);
    expect(ids).toHaveLength(136);
    expect(new Set(ids).size).toBe(136);
  });
});

describe('adviseCall', () => {
  interface Case {
    readonly name: string;
    readonly hand: string;
    readonly melds?: readonly MeldSpec[];
    readonly call: readonly [CallKind, string, string];
    readonly rest?: StateSpec;
  }
  const advise = ({ hand, melds, call: [kind, tile, use], rest }: Case) => {
    const s = me({ hand, melds }, { ...rest, pending: { tile, from: 3 } });
    return adviseCall(s, 0, callOption(s, 0, kind, use));
  };

  const fires: Case[] = [
    { name: '門前で端牌を含むチー', hand: '23m456p789s1199m2p', call: ['chi', '1m', '23m'] },
    { name: '客風のポン（東家が西をポン）', hand: '33z123m456p78s99m5s', call: ['pon', '3z', '33z'] },
    { name: '端牌のポン', hand: '99p123m567s34m22s6p', call: ['pon', '9p', '99p'] },
    { name: '中張牌のチーでも么九牌が手に多い', hand: '34m19p19s123p789s5z', call: ['chi', '5m', '34m'] },
    { name: '么九牌が2枚でも対子に固まっている', hand: '34m99s234p5678p68s', call: ['chi', '5m', '34m'] },
    { name: '役牌が1枚だけでは見込みと数えない', hand: '23m456p789s1199m5z', call: ['chi', '1m', '23m'] },
    {
      name: '役牌の対子があっても残り2枚が場に見えている',
      hand: '23m456p789s119m55z', call: ['chi', '1m', '23m'], rest: { players: { 2: { discards: '55z' } } },
    },
    { name: 'すでに鳴いていて、さらに端牌を鳴く', hand: '23m456p789s99m', melds: [PON_9P], call: ['chi', '1m', '23m'] },
    { name: 'タンヤオ鳴きの後に端牌をチーして役を失う', hand: '78p456s33567p', melds: [{ type: 'chi', tiles: '234m' }], call: ['chi', '9p', '78p'] },
    { name: '対子が少ないポンは対々和と見なさない', hand: '99m123p456s78s22p1z', call: ['pon', '9m', '99m'] },
  ];
  it.each(fires)('発火: $name', (c) => {
    const [warning, ...others] = advise(c);
    expect(others).toEqual([]);
    expect(warning.kind).toBe('CALL_BREAKS_YAKU');
    expect(warning.tileTypes).toContain(type(c.call[1]));
  });

  const silent: Case[] = [
    { name: '白のポン', hand: '55z123m456p99s78s1p', call: ['pon', '5z', '55z'] },
    { name: '自風のポン（南家の南）', hand: '22z123m456p99s78s1p', call: ['pon', '2z', '22z'], rest: { dealer: 3 } },
    { name: '場風のポン（南家の東）', hand: '11z123m456p99s78s1p', call: ['pon', '1z', '11z'], rest: { dealer: 3 } },
    { name: '中張牌だけの手のタンヤオ鳴き', hand: '34m234p567p345s66s', call: ['chi', '5m', '34m'] },
    { name: '孤立した么九牌2枚なら切ってタンヤオを狙える', hand: '34m234p567p34s6s9m3z', call: ['chi', '5m', '34m'] },
    { name: '役牌の刻子を手に持つ', hand: '23m777z456p789s9m1s', call: ['chi', '1m', '23m'] },
    { name: '役牌の対子があり残りも見えていない', hand: '23m66z456p789s99m1p', call: ['chi', '1m', '23m'] },
    { name: '役牌をすでにポンしている', hand: '23m456p789s99m', melds: [HAKU_PON], call: ['chi', '1m', '23m'] },
    { name: '対々和が濃厚', hand: '99m11p44s33z777s2m5p', call: ['pon', '9m', '99m'] },
    { name: '一色手（混一色）', hand: '23m456m789m99m33z4p', call: ['chi', '1m', '23m'] },
    { name: '一色手（清一色）', hand: '23m456789m99m355m', call: ['chi', '1m', '23m'] },
    { name: '鳴く面子を含めて一気通貫が見えている', hand: '23m456m78m99p123s4p', call: ['chi', '1m', '23m'] },
    { name: '鳴く面子を含めて三色同順が見えている', hand: '23m123p12s99p789s4p', call: ['chi', '1m', '23m'] },
  ];
  it.each(silent)('非発火: $name', (c) => expect(advise(c)).toEqual([]));

  it('一気通貫に必要な最後の牌が場に4枚見えていれば見込みに数えない', () => {
    const c: Case = { name: '', hand: '23m456m78m99p123s4p', call: ['chi', '1m', '23m'] };
    expect(kinds(advise({ ...c, rest: { players: { 1: { discards: '9999m' } } } }))).toEqual(['CALL_BREAKS_YAKU']);
  });
  it('非発火: ロン', () => {
    const s = me({ hand: '23m456p789s11p123s' }, { pending: { tile: '1m', from: 3 } });
    expect(adviseCall(s, 0, callOption(s, 0, 'ron'))).toEqual([]);
  });
  it('鳴き待ちでない・席が違う・手牌にない牌の選択肢には何も出さない', () => {
    const player = { hand: '23m456p789s1199m2p' };
    const pending = me(player, { pending: { tile: '1m', from: 3 } });
    const option = callOption(pending, 0, 'chi', '23m');
    expect(adviseCall(me(player), 0, option)).toEqual([]);
    expect(adviseCall(pending, 1, option)).toEqual([]);
    expect(adviseCall(pending, 0, { ...option, tileIds: [135, 134] })).toEqual([]);
  });
  it('門前なら失う役を、鳴いた後なら役がないままになることを伝える', () => {
    expect(advise(fires[0])[0].message).toMatch(/一萬.*リーチ/);
    expect(advise(fires[7])[0].message).toContain('一萬');
    expect(advise(fires[7])[0].message).not.toContain('リーチ');
  });
});

describe('adviseDiscard: FURITEN_IF_DISCARD', () => {
  it('切る牌自体が待ちになる（456678p から 4p を切って 4-7p… の形）', () => {
    const s = me({ hand: '234m56678p234s55s', drawn: '4p' });
    const w = find(adviseDiscard(s, 0, type('4p')), 'FURITEN_IF_DISCARD');
    expect(w.tileTypes).toEqual(parseTiles('4p'));
    expect(w.message).toContain('四筒');
  });
  it('過去の河に待ちがある', () => {
    const s = me({ hand: '234m55p23467s345p', drawn: '9m', discards: '5s1z' });
    const w = find(adviseDiscard(s, 0, type('9m')), 'FURITEN_IF_DISCARD');
    expect(w.tileTypes).toEqual(parseTiles('5s'));
    expect(w.message).toContain('五索');
  });
  it('他家に鳴かれた自分の捨て牌も原因になる', () => {
    const s = me(
      { hand: '234m55p234678s34p', drawn: '9m' },
      { players: { 1: { melds: [{ type: 'chi', tiles: '567p', called: '5p', from: 0 }] } } },
    );
    expect(kinds(adviseDiscard(s, 0, type('9m')))).toEqual(['FURITEN_IF_DISCARD']);
  });
  it('上がれる形から待ち牌を切るなら、いまツモで上がれることを伝える', () => {
    const s = me({ hand: '234m55p234678s34p', drawn: '5p' });
    const w = find(adviseDiscard(s, 0, type('5p')), 'FURITEN_IF_DISCARD');
    expect(w.severity).toBe('danger');
    expect(w.message).toMatch(/いま「ツモ」/);
  });
  it('非発火: 待ちに触れない・テンパイしない・持っていない牌・13枚の状態', () => {
    const ready = me({ hand: '234m55p234678s34p', drawn: '9m', discards: '19s' });
    expect(adviseDiscard(ready, 0, type('9m'))).toEqual([]);
    const far = me({ hand: '147m258p369s1234z', drawn: '9m', discards: '147m' });
    expect(adviseDiscard(far, 0, type('9m'))).toEqual([]);
    expect(adviseDiscard(ready, 0, type('1z'))).toEqual([]);
    expect(adviseDiscard(me({ hand: '234m55p234678s34p', discards: '5p' }), 0, type('3p'))).toEqual([]);
  });
  it('非発火: 見逃し牌は河ではないので対象にしない（状態の警告で扱う）', () => {
    const s = me({ hand: '234m55p234678s34p', drawn: '9m', sameTurnMissed: '5p' });
    expect(adviseDiscard(s, 0, type('9m'))).toEqual([]);
  });
  it('リーチ中は、すでにフリテンでもツモ切りのたびには出さない', () => {
    const s = me({ hand: '234m55p234678s34p', drawn: '9m', discards: '2p', isRiichi: true });
    expect(adviseDiscard(s, 0, type('9m'))).toEqual([]);
  });
});

describe('adviseState: FURITEN_ACTIVE', () => {
  const HAND = '234m55p234678s34p';
  it.each([
    ['自分の捨て牌', { discards: '2p' }, '2p', '二筒'],
    ['同じ巡目の見逃し', { sameTurnMissed: '5p' }, '5p', '五筒'],
    ['リーチ後の見逃し', { isRiichi: true, riichiMissed: '5p' }, '5p', '五筒'],
    ['複数の原因', { discards: '2p', sameTurnMissed: '5p' }, '25p', '二筒'],
  ] as const)('%s', (_, over, culprit, name) => {
    const w = find(adviseState(me({ hand: HAND, ...over }), 0), 'FURITEN_ACTIVE');
    expect(formatTiles(w.tileTypes)).toBe(culprit);
    expect(w.message).toContain(name);
    expect(w.message).toMatch(/ツモ.*上がれます/);
  });
  it('同巡フリテンだけなら、次のツモで解けると伝える', () => {
    const message = (over: PlayerSpec) => adviseState(me({ hand: HAND, ...over }), 0)[0].message;
    expect(message({ sameTurnMissed: '5p' })).toContain('次に自分が牌を引く');
    expect(message({ discards: '2p', sameTurnMissed: '5p' })).not.toContain('次に自分が牌を引く');
  });
  it('一部の牌だけツモで上がれるなら、その牌だけを案内する', () => {
    // 1m なら役なし、4m ならタンヤオ
    const s = me({ hand: '23m55p678s', melds: [{ type: 'chi', tiles: '234p' }, { type: 'chi', tiles: '345s' }], discards: '1m' });
    const { message } = find(adviseState(s, 0), 'FURITEN_ACTIVE');
    expect(message).toMatch(/ツモ」なら四萬で上がれます/);
  });
  it('鳴いていて役がなければ、ツモにも役が必要だと伝える', () => {
    const s = me({ hand: '23m55p678s', melds: [CHI_123M, PON_9P], discards: '1m' });
    const warnings = adviseState(s, 0);
    expect(kinds(warnings)).toEqual(['FURITEN_ACTIVE', 'NO_YAKU_TENPAI']);
    expect(warnings[0].message).toMatch(/ツモ.*役/);
  });
  it('非発火: フリテンでない・テンパイでない・鳴いた直後の打牌番', () => {
    expect(adviseState(me({ hand: HAND, discards: '1z9m' }), 0)).toEqual([]);
    expect(adviseState(me({ hand: '147m258p369s1234z', discards: '147m' }), 0)).toEqual([]);
    expect(adviseState(me({ hand: '23m55p6789s', melds: [CHI_123M, PON_9P], discards: '1m' }), 0)).toEqual([]);
  });
});

describe('NO_YAKU_TENPAI', () => {
  /** 役なしの嵌張 2p 待ち */
  const MENZEN = '123m789s456s99m13p';
  const OPEN: PlayerSpec = { hand: '55p13p678s', melds: [CHI_123M, PON_9P] };

  it('門前の役なしテンパイはリーチを案内する', () => {
    const w = find(adviseState(me({ hand: MENZEN }), 0), 'NO_YAKU_TENPAI');
    expect(w.message).toContain('リーチをかければ');
    expect(w.message).toContain('二筒');
    expect(w.tileTypes).toEqual(parseTiles('2p'));
  });
  it('打牌で役なしテンパイになる場合も案内する', () => {
    const w = find(adviseDiscard(me({ hand: MENZEN, drawn: '4z' }), 0, type('4z')), 'NO_YAKU_TENPAI');
    expect(w.message).toMatch(/北.*リーチをかければ/);
  });
  it('鳴いた手にはリーチを案内しない', () => {
    const state = find(adviseState(me(OPEN), 0), 'NO_YAKU_TENPAI');
    const discard = find(adviseDiscard(me({ ...OPEN, drawn: '4z' }), 0, type('4z')), 'NO_YAKU_TENPAI');
    for (const w of [state, discard]) {
      expect(w.message).not.toContain('リーチ');
      expect(w.severity).toBe('warning');
    }
  });
  it.each([
    ['持ち点1000点未満', { score: 900 }, {}, false],
    ['持ち点ちょうど1000点', { score: 1000 }, {}, true],
    ['ツモ山残り3枚', {}, { wallCount: 3 }, false],
    ['ツモ山残り4枚', {}, { wallCount: 4 }, true],
  ] as const)('門前でも%sならリーチの可否に合わせる', (_, player, rest, canRiichi) => {
    const s = me({ hand: MENZEN, drawn: '4z', ...player }, rest);
    const { message } = find(adviseDiscard(s, 0, type('4z')), 'NO_YAKU_TENPAI');
    expect(message.includes('リーチをかければ')).toBe(canRiichi);
  });
  it('自分の番が来る前に残り4枚なら、次の番では宣言できないので案内しない', () => {
    const message = (wallCount: number) =>
      find(adviseState(me({ hand: MENZEN }, { wallCount }), 0), 'NO_YAKU_TENPAI').message;
    expect(message(4)).not.toContain('リーチをかければ');
    expect(message(5)).toContain('リーチをかければ');
  });
  it('非発火: リーチ済み', () => {
    expect(adviseState(me({ hand: MENZEN, isRiichi: true }), 0)).toEqual([]);
    expect(adviseDiscard(me({ hand: MENZEN, drawn: '4z', isRiichi: true }), 0, type('4z'))).toEqual([]);
  });
  it('非発火: 一部の待ちで役がつく', () => {
    const melds: MeldSpec[] = [{ type: 'chi', tiles: '234p' }, { type: 'chi', tiles: '345s' }];
    expect(adviseState(me({ hand: '23m55p678s', melds }), 0)).toEqual([]);
    expect(adviseDiscard(me({ hand: '23m55p678s', drawn: '4z', melds }), 0, type('4z'))).toEqual([]);
  });
  it('非発火: 役牌の副露がある・ノーテン', () => {
    expect(adviseState(me({ hand: '55p13p678s', melds: [HAKU_PON, CHI_123M] }), 0)).toEqual([]);
    expect(adviseState(me({ hand: '147m258p369s1234z' }), 0)).toEqual([]);
  });
  it('非発火: いま門前でツモ上がりできる', () => {
    expect(adviseState(me({ hand: MENZEN, drawn: '2p' }), 0)).toEqual([]);
  });
});

describe('getYakuHints', () => {
  const hints = (player: PlayerSpec, rest?: StateSpec) =>
    Object.fromEntries(getYakuHints(me(player, rest), 0).map((h) => [h.id, h.status]));

  it('門前はリーチの可能性、テンパイなら準備完了', () => {
    expect(hints({ hand: '147m258p369s1234z' })).toEqual({ riichi: 'possible' });
    expect(hints({ hand: '123m789s456s99m13p' })).toEqual({ riichi: 'ready' });
  });
  it('鳴いた手やリーチできない持ち点ではリーチを出さない', () => {
    expect(hints({ hand: '55p13p678s', melds: [CHI_123M, PON_9P] })).toEqual({});
    expect(hints({ hand: '147m258p369s1234z', score: 900 })).toEqual({});
  });
  it('役牌は刻子なら確定、対子なら候補。場風と自風は別々に出す', () => {
    expect(hints({ hand: '55p13p678s', melds: [HAKU_PON, CHI_123M] })).toEqual({ yakuhai_haku: 'ready' });
    const h = hints({ hand: '147m258p369s1177z' });
    expect(h).toMatchObject({ yakuhai_seat_wind: 'possible', yakuhai_round_wind: 'possible', yakuhai_chun: 'possible' });
  });
  it('タンヤオは全部2〜8なら準備完了、少し残っていれば候補', () => {
    expect(hints({ hand: '234m567p345s6688s' })).toMatchObject({ tanyao: 'ready' });
    expect(hints({ hand: '234m567p345s668s9m' })).toMatchObject({ tanyao: 'possible' });
  });
  it('七対子・対々和・一色手も候補に出す', () => {
    expect(hints({ hand: '1133m55p7799s23z1p' })).toMatchObject({ chiitoitsu: 'possible' });
    expect(hints({ hand: '111444s333z7799p' })).toMatchObject({ toitoi: 'ready' });
    expect(hints({ hand: '1234567899m123z' })).toMatchObject({ honitsu: 'ready' });
  });
  it('名前と説明は空でない', () => {
    for (const h of getYakuHints(me({ hand: '234m567p345s6688s' }), 0)) {
      expect(h.name).not.toBe('');
      expect(h.comment).not.toBe('');
    }
  });
});

describe('getYakuHints: 手を変えられない・枚数の境界', () => {
  const hints = (player: PlayerSpec) => getYakuHints(me(player), 0);
  it('リーチ後は、手を変える前提の候補を出さない', () => {
    const all = hints({ hand: '44m23467p456789s', isRiichi: true });
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((h) => h.status === 'ready')).toBe(true);
  });
  it('対子6組でも7種類に足りなければ、七対子はまだ「あと1組」ではない', () => {
    const chiitoi = (hand: string) => hints({ hand }).find((h) => h.id === 'chiitoitsu')?.status;
    expect(chiitoi('1122m3344p55666s')).toBe('possible');
    expect(chiitoi('1122m3344p5566s7z')).toBe('ready');
  });
});

describe('NO_YAKU_TENPAI: 山の残り', () => {
  it('もう自分のツモが来ないときは「自分で引けば」と言わない', () => {
    const player: PlayerSpec = { hand: '123m456m789p46s99s', drawn: '1z' };
    const message = (wallCount: number) =>
      find(adviseDiscard({ ...me(player), liveWall: me(player).liveWall.slice(0, wallCount) }, 0, type('1z')), 'NO_YAKU_TENPAI').message;
    expect(message(3)).not.toContain('自分で引けば');
    expect(message(10)).toContain('リーチ');
  });
});

describe('recommendDiscards', () => {
  const best = (s: GameState) => recommendDiscards(s, 0).map((a) => formatTiles([a.discard]));

  it('最善の打牌を返す', () => {
    expect(best(me({ hand: '234m55p234678s34p', drawn: '9m' }))).toEqual(['9m']);
  });
  it('同じ評価の候補はすべて返す', () => {
    const all = recommendDiscards(me({ hand: '123m456p789s1234z', drawn: '6z' }), 0);
    expect(all.length).toBeGreaterThan(1);
    expect(new Set(all.map((a) => `${a.shanten}/${a.acceptingCount}`)).size).toBe(1);
  });
  it('同じ評価なら、客風 → 役牌 → 1・9 → 2〜8 の順で手放しやすい牌だけに絞る', () => {
    // 席0は東家なので東は役牌、南・西・北は客風
    expect(best(me({ hand: '123m456p789s1235z', drawn: '6z' })).sort()).toEqual(['2z', '3z']);
  });
  it('残り0枚待ちのテンパイより、受け入れのある形を優先する', () => {
    const player = { hand: '123m456p789s13s55z', drawn: '9m' };
    const normal = recommendDiscards(me(player), 0);
    expect(normal[0].shanten).toBe(0);
    const dead = recommendDiscards(me(player, { players: { 1: { discards: '2222s' } } }), 0);
    expect(dead.length).toBeGreaterThan(0);
    for (const a of dead) expect(a.acceptingCount).toBeGreaterThan(0);
  });
  it('喰い替えになる牌を除き、鳴いた直後（ツモ牌なし）でも使える', () => {
    const player: PlayerSpec = { hand: '55p13p678s4z', melds: [CHI_123M, PON_9P] };
    expect(best(me(player))).toEqual(['4z']);
    expect(best(me(player, { forbidden: '4z' }))).not.toContain('4z');
  });
  it('打牌番でない・リーチ中は空', () => {
    expect(best(me({ hand: '234m55p234678s34p' }))).toEqual([]);
    expect(best(me({ hand: '234m55p234678s34p', drawn: '9m', isRiichi: true }))).toEqual([]);
  });
});

describe('見えない情報に依存しない', () => {
  const run = (s: GameState, seat: Seat = 0) => [
    adviseState(s, seat), adviseDiscard(s, seat, type('9m')), getYakuHints(s, seat), recommendDiscards(s, seat),
    s.pendingCall ? adviseCall(s, seat, callOption(s, seat, 'chi', '23m')) : null,
  ];
  const specs: readonly [string, PlayerSpec, StateSpec][] = [
    ['打牌番', { hand: '234m55p234678s34p', drawn: '9m', discards: '2p' }, {}],
    ['鳴き待ち', { hand: '23m456p789s1199m2p' }, { pending: { tile: '1m', from: 3 } }],
  ];
  it.each(specs)('%s: 他家の手牌・ツモ山・王牌を差し替えても結果が同じ', (_, player, rest) => {
    const base = me(player, rest);
    const expected = run(base);
    expect(expected.flat().length).toBeGreaterThan(1);
    for (const seed of [2, 3, 4, 5]) {
      const other = me(player, { ...rest, seed });
      expect(other.players[1].hand).not.toEqual(base.players[1].hand);
      expect(other.liveWall).not.toEqual(base.liveWall);
      expect(other.deadWall).not.toEqual(base.deadWall);
      expect(run(other)).toEqual(expected);
    }
  });
  it.each(specs)('%s: 入力の state を書き換えない', (_, player, rest) => {
    const s = me(player, rest);
    const before = structuredClone(s);
    run(s);
    expect(s).toEqual(before);
  });
});

describe('IDLE など席がない状態', () => {
  it('すべて空を返す', () => {
    const s = { ...me({}), players: [] };
    expect([adviseState(s, 0), adviseDiscard(s, 0, 0), getYakuHints(s, 0), recommendDiscards(s, 0)]).toEqual([[], [], [], []]);
  });
});
