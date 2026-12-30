import type { MeldType, YakuId } from '../../engine/types';

/** 牌はすべて parseTiles 形式 */
export interface YakuExample {
  /** 面子・雀頭ごとの区切り。call があれば鳴いた組 */
  readonly groups: readonly { readonly tiles: string; readonly call?: MeldType }[];
  /** 上がり牌。鳴いていない組に含まれる */
  readonly winningTile: string;
  readonly isTsumo?: boolean;
  readonly isRiichi?: boolean;
  readonly doraIndicator?: string;
}

export interface YakuReference {
  /** 一覧での識別子。役牌は代表として白の id を使う */
  readonly id: YakuId;
  /** この項目が説明する役（役牌だけ複数） */
  readonly yakuIds: readonly YakuId[];
  readonly name: string;
  /** 漢字の役名の読み */
  readonly reading?: string;
  readonly han: number;
  /** 鳴いた場合の翻数。null は鳴くと成立しない */
  readonly openHan: number | null;
  readonly condition: string;
  /** 鳴いてよいか */
  readonly callNote: string;
  readonly tip?: string;
  readonly example: YakuExample;
}

const closed = (text: string): YakuExample['groups'] => text.split(' ').map((tiles) => ({ tiles }));

/** 最初に覚える3役 */
export const BASIC_THREE_YAKU: readonly YakuReference[] = [
  {
    id: 'riichi',
    yakuIds: ['riichi'],
    name: 'リーチ',
    han: 1,
    openHan: null,
    condition: '一度も鳴かずに「あと1枚で上がり」の形（テンパイ）にして、1000点を出して宣言します。',
    callNote: '鳴くと使えません',
    tip: '形が決まっていないので、迷ったらまずリーチを目指しましょう。',
    example: { groups: closed('123m 678p 234s 789s 22m'), winningTile: '7p', isRiichi: true },
  },
  {
    id: 'tanyao',
    yakuIds: ['tanyao'],
    name: 'タンヤオ',
    han: 1,
    openHan: 1,
    condition: '2〜8の数字の牌だけでそろえます。1・9・字牌は1枚も使えません。',
    callNote: '鳴いても大丈夫',
    tip: '1・9・字牌から先に切っていくと作りやすい役です。',
    example: { groups: closed('234m 567p 345s 888s 66m'), winningTile: '6p' },
  },
  {
    id: 'yakuhai_haku',
    yakuIds: ['yakuhai_haku', 'yakuhai_hatsu', 'yakuhai_chun', 'yakuhai_round_wind', 'yakuhai_seat_wind'],
    name: '役牌',
    reading: 'ヤクハイ',
    han: 1,
    openHan: 1,
    condition: '白・發・中・東（場の風）・自分の風のどれかを3枚そろえます。',
    callNote: '鳴いても大丈夫',
    tip: '2枚持っていたら、3枚目が捨てられたときにポンするのが近道です。',
    example: {
      groups: [{ tiles: '123m' }, { tiles: '456p' }, { tiles: '789s' }, { tiles: '22p' }, { tiles: '555z', call: 'pon' }],
      winningTile: '5p',
    },
  },
];

/** 3役の次に覚える基本役（ドラを含む） */
export const BASIC_YAKU: readonly YakuReference[] = [
  {
    id: 'menzen_tsumo',
    yakuIds: ['menzen_tsumo'],
    name: 'ツモ',
    reading: '門前清自摸和（メンゼンツモ）',
    han: 1,
    openHan: null,
    condition: '一度も鳴かずに、上がり牌を自分で引いて上がります。',
    callNote: '鳴くと役になりません',
    example: { groups: closed('123m 678p 444s 789s 22m'), winningTile: '7p', isTsumo: true },
  },
  {
    id: 'pinfu',
    yakuIds: ['pinfu'],
    name: '平和',
    reading: 'ピンフ',
    han: 1,
    openHan: null,
    condition: '数字の並び（順子）4つと、役牌ではない2枚組。最後は「34」で2か5を待つような両側の待ちにします。',
    callNote: '鳴くと使えません',
    example: { groups: closed('234m 678m 345p 789s 22p'), winningTile: '2m' },
  },
  {
    id: 'iipeikou',
    yakuIds: ['iipeikou'],
    name: '一盃口',
    reading: 'イーペーコー',
    han: 1,
    openHan: null,
    condition: '同じ種類・同じ数字の並びを2組そろえます。',
    callNote: '鳴くと使えません',
    example: { groups: closed('234m 234m 567p 789s 99p'), winningTile: '3m' },
  },
  {
    id: 'chiitoitsu',
    yakuIds: ['chiitoitsu'],
    name: '七対子',
    reading: 'チートイツ',
    han: 2,
    openHan: null,
    condition: '同じ牌2枚の組を7つそろえます。同じ牌4枚を2組とは数えません。',
    callNote: '鳴くと使えません',
    example: { groups: closed('11m 44m 77p 99p 33s 66s 55z'), winningTile: '5z' },
  },
  {
    id: 'toitoi',
    yakuIds: ['toitoi'],
    name: '対々和',
    reading: 'トイトイ',
    han: 2,
    openHan: 2,
    condition: '同じ牌3枚の組を4つと、2枚の組を1つそろえます。',
    callNote: '鳴いても大丈夫',
    example: {
      groups: [
        { tiles: '222m' }, { tiles: '444s' }, { tiles: '55p' }, { tiles: '888p', call: 'pon' }, { tiles: '999s', call: 'pon' },
      ],
      winningTile: '4s',
    },
  },
  {
    id: 'honitsu',
    yakuIds: ['honitsu'],
    name: '混一色',
    reading: 'ホンイツ',
    han: 3,
    openHan: 2,
    condition: '萬子・筒子・索子のどれか1種類と、字牌だけでそろえます。',
    callNote: '鳴いてもよい（1翻下がる）',
    example: { groups: closed('123p 567p 888p 444z 33p'), winningTile: '6p' },
  },
  {
    id: 'chinitsu',
    yakuIds: ['chinitsu'],
    name: '清一色',
    reading: 'チンイツ',
    han: 6,
    openHan: 5,
    condition: '萬子・筒子・索子のどれか1種類だけでそろえます。字牌も使いません。',
    callNote: '鳴いてもよい（1翻下がる）',
    example: { groups: closed('123s 345s 678s 999s 55s'), winningTile: '7s' },
  },
  {
    id: 'sanshoku_doujun',
    yakuIds: ['sanshoku_doujun'],
    name: '三色同順',
    reading: 'サンショクドウジュン',
    han: 2,
    openHan: 1,
    condition: '萬子・筒子・索子の3種類で、同じ数字の並びをそろえます。',
    callNote: '鳴いてもよい（1翻下がる）',
    example: { groups: closed('234m 234p 234s 789m 55z'), winningTile: '3p' },
  },
  {
    id: 'ittsuu',
    yakuIds: ['ittsuu'],
    name: '一気通貫',
    reading: 'イッキツウカン',
    han: 2,
    openHan: 1,
    condition: '同じ種類で「123」「456」「789」をそろえます。',
    callNote: '鳴いてもよい（1翻下がる）',
    example: { groups: closed('123s 456s 789s 234m 88p'), winningTile: '5s' },
  },
  {
    id: 'dora',
    yakuIds: ['dora'],
    name: 'ドラ',
    han: 1,
    openHan: 1,
    condition: 'ドラ表示牌の「次の牌」がドラです。持って上がると、1枚につき1翻増えます。',
    callNote: '鳴いても大丈夫',
    tip: 'ドラは役ではありません。ドラだけでは上がれないので、別に役が必要です。',
    example: {
      groups: closed('123m 456p 234s 789s 22m'), winningTile: '3s', isRiichi: true, doraIndicator: '4p',
    },
  },
];

export const YAKU_REFERENCES: readonly YakuReference[] = [...BASIC_THREE_YAKU, ...BASIC_YAKU];

/** 結果画面などで役名に添える、読みと一言説明 */
export const YAKU_SUMMARIES: Record<YakuId, { readonly reading?: string; readonly text: string }> = {
  riichi: { text: '鳴かずにテンパイして、リーチを宣言した' },
  menzen_tsumo: { reading: 'メンゼンツモ', text: '鳴かずに、自分で上がり牌を引いた' },
  tanyao: { text: '2〜8の数字の牌だけでそろえた' },
  yakuhai_seat_wind: { text: '自分の風の牌を3枚そろえた' },
  yakuhai_round_wind: { text: '場の風の牌（東）を3枚そろえた' },
  yakuhai_haku: { text: '白を3枚そろえた' },
  yakuhai_hatsu: { text: '發を3枚そろえた' },
  yakuhai_chun: { text: '中を3枚そろえた' },
  pinfu: { reading: 'ピンフ', text: '全部が数字の並びで、両側の待ちで上がった' },
  iipeikou: { reading: 'イーペーコー', text: '同じ数字の並びを2組そろえた' },
  chiitoitsu: { reading: 'チートイツ', text: '2枚の組を7つそろえた' },
  toitoi: { reading: 'トイトイ', text: '同じ牌3枚の組だけでそろえた' },
  honitsu: { reading: 'ホンイツ', text: '1種類の数牌と字牌だけでそろえた' },
  chinitsu: { reading: 'チンイツ', text: '1種類の数牌だけでそろえた' },
  sanshoku_doujun: { reading: 'サンショクドウジュン', text: '3種類で同じ数字の並びをそろえた' },
  ittsuu: { reading: 'イッキツウカン', text: '同じ種類で123・456・789をそろえた' },
  dora: { text: '役ではなく、持っている枚数だけ翻が増えるおまけ' },
};
