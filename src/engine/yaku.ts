import { decomposeWinningHand } from './shanten';
import { CHUN, doraFromIndicator, HAKU, HATSU, isHonor, isSimple, suitOf } from './tiles';
import type { HandDecomposition, Mentsu, ScoreResult, TileType, YakuContext, YakuEvaluation, YakuId, YakuResult } from './types';

export const YAKU_NAMES: Record<YakuId, string> = {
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
};

const NO_YAKU: YakuEvaluation = { yaku: [], totalHan: 0, hasYaku: false };

const makeYaku = (id: YakuId, han: number): YakuResult => ({ id, name: YAKU_NAMES[id], han });
const sumHan = (yaku: readonly YakuResult[]): number => yaku.reduce((sum, y) => sum + y.han, 0);

/** 和了牌を両端のどちらかで受け、かつ辺張（12の3・89の7）でない順子か */
function isRyanmenWait(mentsu: Mentsu, winningTile: TileType): boolean {
  const start = mentsu.first % 9;
  return (winningTile === mentsu.first && start !== 6) || (winningTile === mentsu.first + 2 && start !== 0);
}

/** 1つの分解に対して成立する役（ドラを除く） */
function yakuOf(decomposition: HandDecomposition, allTiles: readonly TileType[], ctx: YakuContext): YakuResult[] {
  const isMenzen = ctx.melds.length === 0;
  const yaku: YakuResult[] = [];
  const add = (id: YakuId, han: number) => yaku.push(makeYaku(id, han));

  if (isMenzen && ctx.isRiichi) add('riichi', 1);
  if (isMenzen && ctx.isTsumo) add('menzen_tsumo', 1);
  if (allTiles.every(isSimple)) add('tanyao', 1);

  if (decomposition.form === 'chiitoitsu') {
    if (isMenzen) add('chiitoitsu', 2);
  } else {
    const { pair, mentsu } = decomposition;
    const koutsu = mentsu.filter((m) => m.kind === 'koutsu').map((m) => m.first);
    const shuntsu = mentsu.filter((m) => m.kind === 'shuntsu');
    const starts = new Set(shuntsu.map((m) => m.first));

    const yakuhai: readonly (readonly [YakuId, TileType])[] = [
      ['yakuhai_seat_wind', ctx.seatWind],
      ['yakuhai_round_wind', ctx.roundWind],
      ['yakuhai_haku', HAKU],
      ['yakuhai_hatsu', HATSU],
      ['yakuhai_chun', CHUN],
    ];
    for (const [id, type] of yakuhai) if (koutsu.includes(type)) add(id, 1);

    if (isMenzen) {
      const isPinfu =
        koutsu.length === 0 &&
        yakuhai.every(([, type]) => type !== pair) &&
        shuntsu.some((m) => isRyanmenWait(m, ctx.winningTile));
      if (isPinfu) add('pinfu', 1);
      if (starts.size < shuntsu.length) add('iipeikou', 1);
    }
    if (shuntsu.length === 0) add('toitoi', 2);

    const hasAll = (...types: TileType[]) => types.every((type) => starts.has(type));
    // 萬子の n に対し、筒子は n+9、索子は n+18
    if ([0, 1, 2, 3, 4, 5, 6].some((n) => hasAll(n, n + 9, n + 18))) add('sanshoku_doujun', isMenzen ? 2 : 1);
    if ([0, 9, 18].some((base) => hasAll(base, base + 3, base + 6))) add('ittsuu', isMenzen ? 2 : 1);
  }

  const suits = new Set(allTiles.filter((type) => !isHonor(type)).map(suitOf));
  if (suits.size === 1) {
    if (allTiles.some(isHonor)) add('honitsu', isMenzen ? 3 : 2);
    else add('chinitsu', isMenzen ? 6 : 5);
  }
  return yaku;
}

/** 和了手の役を判定する。複数の解釈があれば合計翻が最大のものを採用し、和了形でなければ役なしを返す */
export function evaluateYaku(ctx: YakuContext): YakuEvaluation {
  if (!ctx.concealed.includes(ctx.winningTile)) return NO_YAKU;

  const allTiles = [...ctx.concealed, ...ctx.melds.flatMap((m) => m.tiles.map((t) => t.type))];
  let best: YakuResult[] = [];
  let bestForm: HandDecomposition['form'] | null = null;
  for (const decomposition of decomposeWinningHand(ctx.concealed, ctx.melds)) {
    const yaku = yakuOf(decomposition, allTiles, ctx);
    const diff = sumHan(yaku) - sumHan(best);
    // 同翻なら面子手を優先し、分解の列挙順に依存させない
    if (diff > 0 || (diff === 0 && bestForm === 'chiitoitsu' && decomposition.form === 'standard')) {
      best = yaku;
      bestForm = decomposition.form;
    }
  }
  if (best.length === 0) return NO_YAKU;

  const doraHan = ctx.doraIndicators
    .map(doraFromIndicator)
    .reduce((sum, dora) => sum + allTiles.filter((type) => type === dora).length, 0);
  const yaku = doraHan > 0 ? [...best, makeYaku('dora', doraHan)] : best;
  return { yaku, totalHan: sumHan(yaku), hasYaku: true };
}

interface ScoreRow {
  readonly minHan: number;
  readonly limitName: string | null;
  readonly childRon: number;
  /** 子ツモ時の [子の支払い, 親の支払い] */
  readonly childTsumo: readonly [number, number];
  readonly dealerRon: number;
  /** 親ツモ時の子1人の支払い */
  readonly dealerTsumo: number;
}

/** docs/SPEC.md §2.5（30符相当の簡易表）。翻数の降順 */
const SCORE_TABLE: readonly ScoreRow[] = [
  { minHan: 13, limitName: '役満', childRon: 32000, childTsumo: [8000, 16000], dealerRon: 48000, dealerTsumo: 16000 },
  { minHan: 11, limitName: '三倍満', childRon: 24000, childTsumo: [6000, 12000], dealerRon: 36000, dealerTsumo: 12000 },
  { minHan: 8, limitName: '倍満', childRon: 16000, childTsumo: [4000, 8000], dealerRon: 24000, dealerTsumo: 8000 },
  { minHan: 6, limitName: '跳満', childRon: 12000, childTsumo: [3000, 6000], dealerRon: 18000, dealerTsumo: 6000 },
  { minHan: 5, limitName: '満貫', childRon: 8000, childTsumo: [2000, 4000], dealerRon: 12000, dealerTsumo: 4000 },
  { minHan: 4, limitName: null, childRon: 7700, childTsumo: [2000, 3900], dealerRon: 11600, dealerTsumo: 3900 },
  { minHan: 3, limitName: null, childRon: 3900, childTsumo: [1000, 2000], dealerRon: 5800, dealerTsumo: 2000 },
  { minHan: 2, limitName: null, childRon: 2000, childTsumo: [500, 1000], dealerRon: 2900, dealerTsumo: 1000 },
  { minHan: 1, limitName: null, childRon: 1000, childTsumo: [300, 500], dealerRon: 1500, dealerTsumo: 500 },
];

/** 合計翻から点数を求める（供託・本場を除く）。翻数が正の整数でなければ例外 */
export function calculateScore(han: number, isDealer: boolean, isTsumo: boolean): ScoreResult {
  const row = Number.isInteger(han) ? SCORE_TABLE.find((r) => han >= r.minHan) : undefined;
  if (!row) throw new Error(`不正な翻数です: ${han}`);

  const { limitName } = row;
  if (!isTsumo) {
    const ronPayment = isDealer ? row.dealerRon : row.childRon;
    return { total: ronPayment, ronPayment, tsumoFromDealer: 0, tsumoFromNonDealer: 0, limitName };
  }
  if (isDealer) {
    const each = row.dealerTsumo;
    return { total: each * 3, ronPayment: 0, tsumoFromDealer: 0, tsumoFromNonDealer: each, limitName };
  }
  const [fromChild, fromDealer] = row.childTsumo;
  return {
    total: fromDealer + fromChild * 2,
    ronPayment: 0,
    tsumoFromDealer: fromDealer,
    tsumoFromNonDealer: fromChild,
    limitName,
  };
}
