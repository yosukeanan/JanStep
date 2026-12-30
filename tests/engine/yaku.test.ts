import { describe, expect, it } from 'vitest';
import { parseTiles } from '../../src/engine/tiles';
import type { Meld, YakuContext, YakuId } from '../../src/engine/types';
import { calculateScore, evaluateYaku } from '../../src/engine/yaku';

const tile = (text: string) => parseTiles(text)[0];

/** "234m" → チー、"111z" → ポン */
function meld(text: string): Meld {
  const types = parseTiles(text);
  const tiles = types.map((type, i) => ({ id: type * 4 + i, type }));
  return { type: types[0] === types[1] ? 'pon' : 'chi', tiles, calledTile: tiles[0], fromSeat: 3 };
}

type Options = Partial<Pick<YakuContext, 'isTsumo' | 'isRiichi'>> & {
  melds?: string[];
  seat?: string;
  round?: string;
  dora?: string;
};

/** 既定は南家・東場・門前ロン・リーチなし・ドラ表示牌なし */
const context = (concealed: string, win: string, o: Options = {}): YakuContext => ({
  concealed: parseTiles(concealed),
  melds: (o.melds ?? []).map(meld),
  winningTile: tile(win),
  isTsumo: o.isTsumo ?? false,
  isRiichi: o.isRiichi ?? false,
  seatWind: tile(o.seat ?? '2z'),
  roundWind: tile(o.round ?? '1z'),
  doraIndicators: parseTiles(o.dora ?? ''),
});

type Expected = Partial<Record<YakuId, number>>;
type Case = [title: string, concealed: string, win: string, options: Options, expected: Expected];

const NONE = { yaku: [], totalHan: 0, hasYaku: false };

function check(_title: string, concealed: string, win: string, options: Options, expected: Expected) {
  const result = evaluateYaku(context(concealed, win, options));
  expect(Object.fromEntries(result.yaku.map((y) => [y.id, y.han]))).toEqual(expected);
  expect(result.yaku).toHaveLength(Object.keys(expected).length);
  expect(result.totalHan).toBe(Object.values(expected).reduce((a, b) => a + b, 0));
  expect(result.hasYaku).toBe(Object.keys(expected).length > 0);
}

describe('evaluateYaku', () => {
  describe('リーチ・門前清自摸和', () => {
    it.each<Case>([
      ['役なし（嵌張ロン）', '123m456789p46s599s', '5s', {}, {}],
      ['リーチ', '123m456789p46s599s', '5s', { isRiichi: true }, { riichi: 1 }],
      ['ツモ', '123m456789p46s599s', '5s', { isTsumo: true }, { menzen_tsumo: 1 }],
      ['リーチ+ツモ', '123m456789p46s599s', '5s', { isRiichi: true, isTsumo: true }, { riichi: 1, menzen_tsumo: 1 }],
      ['鳴きがあればどちらも無効', '456789p46s599s', '5s', { melds: ['123m'], isRiichi: true, isTsumo: true }, {}],
    ])('%s', check);
  });

  describe('タンヤオ', () => {
    it.each<Case>([
      ['門前', '234m456678p46s588s', '5s', {}, { tanyao: 1 }],
      ['喰いタン', '456678p46s588s', '5s', { melds: ['234m'] }, { tanyao: 1 }],
      ['手の内に端牌があれば不成立', '456789p46s588s', '5s', { melds: ['234m'] }, {}],
      ['副露に端牌があれば不成立', '456678p46s588s', '5s', { melds: ['123m'] }, {}],
      ['雀頭が字牌なら不成立', '234m456678p46s533z', '5s', {}, {}],
    ])('%s', check);
  });

  describe('役牌', () => {
    it.each<Case>([
      ['白（暗刻）', '123m46p5p789s99s555z', '5p', {}, { yakuhai_haku: 1 }],
      ['發（ポン）', '123m46p5p789s99s', '5p', { melds: ['666z'] }, { yakuhai_hatsu: 1 }],
      ['中（ポン）', '123m46p5p789s99s', '5p', { melds: ['777z'] }, { yakuhai_chun: 1 }],
      ['自風', '123m46p5p789s99s222z', '5p', {}, { yakuhai_seat_wind: 1 }],
      ['場風', '123m46p5p789s99s', '5p', { melds: ['111z'] }, { yakuhai_round_wind: 1 }],
      ['連風牌は2翻', '123m46p5p789s99s', '5p', { melds: ['111z'], seat: '1z' }, { yakuhai_seat_wind: 1, yakuhai_round_wind: 1 }],
      ['客風の刻子は不成立', '123m46p5p789s99s333z', '5p', {}, {}],
      ['役牌の雀頭だけでは不成立', '123m46p5p789s999s55z', '5p', {}, {}],
      ['白・發の複合', '123m46p5p99s', '5p', { melds: ['555z', '666z'] }, { yakuhai_haku: 1, yakuhai_hatsu: 1 }],
      ['南場の場風は南', '123m46p5p789s99s222z', '5p', { seat: '3z', round: '2z' }, { yakuhai_round_wind: 1 }],
    ])('%s', check);
  });

  describe('平和', () => {
    it.each<Case>([
      ['両面の低目', '123m456789p456s99s', '4s', {}, { pinfu: 1 }],
      ['両面の高目', '123m456789p456s99s', '6s', {}, { pinfu: 1 }],
      ['平和ツモ', '123m456789p456s99s', '6s', { isTsumo: true }, { menzen_tsumo: 1, pinfu: 1 }],
      ['嵌張', '123m456789p456s99s', '5s', {}, {}],
      ['辺張（12の3）', '123m456789p456s99s', '3m', {}, {}],
      ['辺張（89の7）', '123m456p789p456s99s', '7p', {}, {}],
      ['123の1は両面', '123m456789p456s99s', '1m', {}, { pinfu: 1 }],
      ['789の9は両面', '123m456789p456s99s', '9p', {}, { pinfu: 1 }],
      ['単騎', '123m456789p456s99s', '9s', {}, {}],
      ['刻子があれば不成立', '111m456789p456s99s', '6s', {}, {}],
      ['客風の雀頭は成立', '123m456789p456s33z', '6s', {}, { pinfu: 1 }],
      ['自風の雀頭は不成立', '123m456789p456s22z', '6s', {}, {}],
      ['場風の雀頭は不成立', '123m456789p456s11z', '6s', {}, {}],
      ['三元牌の雀頭は不成立', '123m456789p456s77z', '6s', {}, {}],
      ['鳴きがあれば不成立', '456789p456s99s', '6s', { melds: ['123m'] }, {}],
      ['両面とも嵌張とも取れれば両面を採用', '123m789p345456s99s', '4s', {}, { pinfu: 1 }],
      ['両面とも単騎とも取れれば両面を採用', '123m123789p34555s', '5s', {}, { pinfu: 1 }],
      ['両面とも辺張とも取れれば両面を採用', '789m789p12334599s', '3s', {}, { pinfu: 1 }],
    ])('%s', check);
  });

  describe('一盃口・七対子', () => {
    it.each<Case>([
      ['一盃口', '112233m456p46s5s99s', '5s', {}, { iipeikou: 1 }],
      ['平和と一盃口', '112233m456p456s99s', '6s', {}, { pinfu: 1, iipeikou: 1 }],
      ['鳴きがあれば一盃口は不成立', '112233m46s5s99s', '5s', { melds: ['456p'] }, {}],
      ['一方が副露の同一順子は不成立', '123m456p46s5s99s', '5s', { melds: ['123m'] }, {}],
      ['色違いの同じ並びは不成立', '123m123p456s789s99p', '5s', {}, {}],
      ['七対子', '1144m2255p3388s33z', '3z', {}, { chiitoitsu: 2 }],
      ['七対子+タンヤオ', '2244m2255p3388s66s', '6s', {}, { tanyao: 1, chiitoitsu: 2 }],
      ['七対子+混一色', '11223399m115577z', '7z', {}, { chiitoitsu: 2, honitsu: 3 }],
      ['七対子+リーチ+ツモ', '1144m2255p3388s33z', '3z', { isRiichi: true, isTsumo: true }, { riichi: 1, menzen_tsumo: 1, chiitoitsu: 2 }],
      ['同種4枚は2対子と数えない', '1111m2255p3388s33z', '3z', { isRiichi: true }, {}],
    ])('%s', check);
  });

  describe('対々和', () => {
    it.each<Case>([
      ['門前', '111m444p777s999s33z', '3z', {}, { toitoi: 2 }],
      ['鳴き', '444p33z', '3z', { melds: ['111m', '777s', '999s'] }, { toitoi: 2 }],
      ['順子が混ざれば不成立', '456p33z', '3z', { melds: ['111m', '777s', '999s'] }, {}],
      ['役牌+混一色+対々和', '111m999m22m', '2m', { melds: ['555z', '777z'] }, { yakuhai_haku: 1, yakuhai_chun: 1, toitoi: 2, honitsu: 2 }],
    ])('%s', check);
  });

  describe('混一色・清一色', () => {
    it.each<Case>([
      ['混一色（門前）', '111234456999m33z', '5m', {}, { honitsu: 3 }],
      ['混一色（喰い下がり）', '111456999m33z', '5m', { melds: ['234m'] }, { honitsu: 2 }],
      ['混一色は副露が他の色なら不成立', '111456999m33z', '5m', { melds: ['234p'] }, {}],
      ['清一色（門前）は混一色と重複しない', '11123445556999m', '5m', {}, { chinitsu: 6 }],
      ['清一色（喰い下がり）', '11145556999m', '5m', { melds: ['234m'] }, { chinitsu: 5 }],
      ['字牌だけの手は混一色にしない', '333z444z11z', '1z', { melds: ['555z', '666z'] }, { yakuhai_haku: 1, yakuhai_hatsu: 1, toitoi: 2 }],
    ])('%s', check);
  });

  describe('三色同順・一気通貫', () => {
    it.each<Case>([
      ['三色（門前）', '345m345p345s999s11p', '4m', {}, { sanshoku_doujun: 2 }],
      ['三色（喰い下がり）', '345p345s999s11p', '4p', { melds: ['345m'] }, { sanshoku_doujun: 1 }],
      ['二色だけでは不成立', '345m345p456s999s11p', '4m', {}, {}],
      ['三色同刻は三色同順ではない', '333m333p333s456s11p', '5s', {}, {}],
      ['一気通貫（門前）', '123456789m444p11s', '5m', {}, { ittsuu: 2 }],
      ['一気通貫（喰い下がり）', '123789m444p11s', '2m', { melds: ['456m'] }, { ittsuu: 1 }],
      ['色が混ざれば不成立', '123m456p789m444p11s', '5p', {}, {}],
      ['123・345・789は不成立', '123345789m444p11s', '4m', {}, {}],
      ['平和+一気通貫', '123456789m456p11s', '6p', {}, { pinfu: 1, ittsuu: 2 }],
      ['平和+タンヤオ+三色', '345m345p345s678s88p', '8s', {}, { tanyao: 1, pinfu: 1, sanshoku_doujun: 2 }],
      ['清一色+一気通貫+平和', '12345678956799m', '7m', {}, { pinfu: 1, chinitsu: 6, ittsuu: 2 }],
    ])('%s', check);
  });

  describe('複数分解は合計翻が最大のものを採用', () => {
    it.each<Case>([
      ['111222333: 対々和 > 一盃口', '111222333m444p55s', '5s', {}, { toitoi: 2 }],
      ['111222333: 順子形なら平和+一盃口', '111222333m456p99s', '6p', {}, { pinfu: 1, iipeikou: 1 }],
      ['二盃口形は七対子2翻 > 一盃口1翻', '112233m445566p55z', '5z', {}, { chiitoitsu: 2 }],
      ['同翻なら面子手（平和+一盃口）を優先', '112233m445566p99s', '6p', {}, { pinfu: 1, iipeikou: 1 }],
      ['平和+一盃口+三色', '223344m23499p234s', '4s', {}, { pinfu: 1, iipeikou: 1, sanshoku_doujun: 2 }],
      ['雀頭の取り方で一気通貫になる', '11123456789m456p', '6p', {}, { pinfu: 1, ittsuu: 2 }],
    ])('%s', check);
  });

  describe('ドラ', () => {
    it.each<Case>([
      ['役があれば枚数分加算', '234m456678p46s588s', '5s', { dora: '7s' }, { tanyao: 1, dora: 2 }],
      ['ドラのみは役なし・0翻', '123m456789p46s599s', '5s', { dora: '8s' }, {}],
      ['副露の牌も数える', '123m46p5p789s99s', '5p', { melds: ['777z'], dora: '6z' }, { yakuhai_chun: 1, dora: 3 }],
      ['副露1枚と手の内2枚を合算', '456678p46s588s', '5s', { melds: ['456p'], dora: '5p' }, { tanyao: 1, dora: 3 }],
      ['9→1 の循環', '123m456789p456s99s', '6s', { dora: '9m' }, { pinfu: 1, dora: 1 }],
      ['北→東 の循環', '123m46p5p789s99s', '5p', { melds: ['111z'], dora: '4z' }, { yakuhai_round_wind: 1, dora: 3 }],
      ['中→白 の循環', '123m46p5p789s99s', '5p', { melds: ['555z'], dora: '7z' }, { yakuhai_haku: 1, dora: 3 }],
      ['手に無いドラは出さない', '123m456789p456s99s', '6s', { dora: '1z' }, { pinfu: 1 }],
      ['同じ表示牌が2枚なら2倍', '123m456789p456s99s', '6s', { dora: '88s' }, { pinfu: 1, dora: 4 }],
    ])('%s', check);

    it('ドラは最後に付く', () => {
      const result = evaluateYaku(context('234m456678p456s88s', '6s', { isRiichi: true, isTsumo: true, dora: '7s' }));
      expect(result.yaku.at(-1)).toEqual({ id: 'dora', name: 'ドラ', han: 2 });
      expect(result.totalHan).toBe(6);
    });
  });

  it.each<[string, string, string, Options]>([
    ['テンパイ止まり', '123m456789p46s999s', '6s', {}],
    ['ばらばら', '159m159p159s12345z', '1m', {}],
    ['枚数不足', '123m99s', '1m', {}],
    ['空の手牌', '', '1m', {}],
    ['和了牌が手に含まれない', '123m456789p456s99s', '1z', {}],
    ['国士無双は扱わない', '19m19p19s12345677z', '7z', {}],
  ])('和了形でない入力はリーチ・ツモでも役なし: %s', (_title, concealed, win, options) => {
    expect(evaluateYaku(context(concealed, win, { ...options, isRiichi: true, isTsumo: true, dora: '9m' }))).toEqual(NONE);
  });

  it('役名は日本語で、すべて異なる', () => {
    const names = [
      context('123m456789p456s99s', '6s', { isRiichi: true, isTsumo: true, dora: '8s' }),
      context('112233m456p46s5s99s', '5s'),
      context('2244m2255p3388s66s', '6s'),
      context('111m999m22m', '2m', { melds: ['555z', '777z'] }),
      context('123m46p5p99s', '5p', { melds: ['111z', '666z'], seat: '1z' }),
      context('12345678956799m', '7m'),
      context('345m345p345s999s11p', '4m'),
    ].flatMap((c) => evaluateYaku(c).yaku);
    const byId = new Map(names.map((y) => [y.id, y.name]));
    expect(Object.fromEntries(byId)).toEqual({
      riichi: 'リーチ',
      menzen_tsumo: '門前清自摸和',
      tanyao: 'タンヤオ',
      yakuhai_seat_wind: '役牌（自風）',
      yakuhai_round_wind: '役牌（場風）',
      yakuhai_haku: '役牌（白）',
      yakuhai_hatsu: '役牌（發）',
      yakuhai_chun: '役牌（中）',
      pinfu: '平和',
      iipeikou: '一盃口',
      chiitoitsu: '七対子',
      toitoi: '対々和',
      honitsu: '混一色',
      chinitsu: '清一色',
      sanshoku_doujun: '三色同順',
      ittsuu: '一気通貫',
      dora: 'ドラ',
    });
  });

  it('入力を変更しない', () => {
    const ctx = context('645s99s123m456789p', '6s');
    const before = structuredClone(ctx);
    evaluateYaku(ctx);
    expect(ctx).toEqual(before);
  });
});

describe('calculateScore', () => {
  // SPEC §2.5: [翻, 子ロン, 子ツモ(子), 子ツモ(親), 親ロン, 親ツモ(各), 名称]
  const TABLE: [number, number, number, number, number, number, string | null][] = [
    [1, 1000, 300, 500, 1500, 500, null],
    [2, 2000, 500, 1000, 2900, 1000, null],
    [3, 3900, 1000, 2000, 5800, 2000, null],
    [4, 7700, 2000, 3900, 11600, 3900, null],
    [5, 8000, 2000, 4000, 12000, 4000, '満貫'],
    [6, 12000, 3000, 6000, 18000, 6000, '跳満'],
    [7, 12000, 3000, 6000, 18000, 6000, '跳満'],
    [8, 16000, 4000, 8000, 24000, 8000, '倍満'],
    [9, 16000, 4000, 8000, 24000, 8000, '倍満'],
    [10, 16000, 4000, 8000, 24000, 8000, '倍満'],
    [11, 24000, 6000, 12000, 36000, 12000, '三倍満'],
    [12, 24000, 6000, 12000, 36000, 12000, '三倍満'],
    [13, 32000, 8000, 16000, 48000, 16000, '役満'],
    [20, 32000, 8000, 16000, 48000, 16000, '役満'],
  ];

  describe.each(TABLE)('%i翻', (han, ron, tsumoChild, tsumoDealer, dealerRon, dealerTsumo, limitName) => {
    it('子ロン', () =>
      expect(calculateScore(han, false, false)).toEqual({
        total: ron, ronPayment: ron, tsumoFromDealer: 0, tsumoFromNonDealer: 0, limitName,
      }));
    it('子ツモ', () =>
      expect(calculateScore(han, false, true)).toEqual({
        total: tsumoDealer + tsumoChild * 2, ronPayment: 0, tsumoFromDealer: tsumoDealer, tsumoFromNonDealer: tsumoChild, limitName,
      }));
    it('親ロン', () =>
      expect(calculateScore(han, true, false)).toEqual({
        total: dealerRon, ronPayment: dealerRon, tsumoFromDealer: 0, tsumoFromNonDealer: 0, limitName,
      }));
    it('親ツモ', () =>
      expect(calculateScore(han, true, true)).toEqual({
        total: dealerTsumo * 3, ronPayment: 0, tsumoFromDealer: 0, tsumoFromNonDealer: dealerTsumo, limitName,
      }));
  });

  it.each([0, -1, 1.5, NaN])('不正な翻数 %s は例外', (han) => {
    expect(() => calculateScore(han, false, false)).toThrow();
  });
});
