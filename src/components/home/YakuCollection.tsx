import type { YakuId } from '../../engine/types';
import { YAKU_NAMES } from '../../engine/yaku';
import { useProgressStore } from '../../store/useProgressStore';
import { YakuExampleHand } from '../guide/YakuDrawer';
import { YAKU_REFERENCES } from '../guide/yakuReference';
import type { YakuReference } from '../guide/yakuReference';
import { Screen, StatusBadge } from './Screen';

type YakuCounts = Partial<Record<YakuId, number>>;

/** ドラは役ではないので集める対象にしない */
export const COLLECTIBLE_YAKU = YAKU_REFERENCES.filter((yaku) => yaku.id !== 'dora');

/** 役牌のように複数の役をまとめた項目は合計する */
const countOf = (yaku: YakuReference, counts: YakuCounts) =>
  yaku.yakuIds.reduce((sum, id) => sum + (counts[id] ?? 0), 0);

export const countAcquired = (counts: YakuCounts) =>
  COLLECTIBLE_YAKU.filter((yaku) => countOf(yaku, counts) > 0).length;

function CollectionCard({ yaku, counts }: { yaku: YakuReference; counts: YakuCounts }) {
  const { id, name, reading, han, openHan, condition, callNote, tip, example, yakuIds } = yaku;
  const count = countOf(yaku, counts);
  const breakdown = yakuIds.length > 1 ? yakuIds.filter((y) => counts[y]) : [];
  return (
    <li
      data-testid={`yaku-card-${id}`}
      data-count={count}
      className={`space-y-2 rounded-xl border p-4 ${
        count > 0 ? 'border-lime-300 bg-emerald-900' : 'border-emerald-700 bg-emerald-900/40'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">{name}</h2>
          {reading && <p className="text-xs text-emerald-100">{reading}</p>}
        </div>
        <StatusBadge done={count > 0}>{count > 0 ? `獲得 ${count}回` : '未獲得'}</StatusBadge>
      </div>
      {breakdown.length > 0 && (
        <p className="text-xs text-lime-200">
          内訳：{breakdown.map((y) => `${YAKU_NAMES[y]} ${counts[y]}回`).join('、')}
        </p>
      )}
      <p className="text-sm leading-relaxed">{condition}</p>
      <YakuExampleHand example={example} />
      <p className="flex flex-wrap justify-between gap-x-3 text-sm font-bold">
        <span>
          <span aria-hidden="true" className="mr-1">{openHan === null ? '×' : '○'}</span>
          {callNote}
        </span>
        <span>{han}翻{openHan !== null && openHan !== han && `（鳴くと${openHan}翻）`}</span>
      </p>
      {tip && <p className="text-sm text-amber-100">{tip}</p>}
    </li>
  );
}

/** 役図鑑。まだ上がっていない役の説明も読める */
export function YakuCollection() {
  const counts = useProgressStore((s) => s.yakuCounts);
  return (
    <Screen
      testId="yaku-collection"
      title="役図鑑"
      eyebrow={<span data-testid="yaku-progress">獲得 {countAcquired(counts)}/{COLLECTIBLE_YAKU.length}</span>}
      lead="ステージやフリー対局で上がった役が記録されます。翻（ハン）は役の大きさで、合計が多いほど点数が高くなります。ドラは役ではないため、ここには載りません。"
    >
      <ul className="grid gap-3 md:grid-cols-2">
        {COLLECTIBLE_YAKU.map((yaku) => <CollectionCard key={yaku.id} yaku={yaku} counts={counts} />)}
      </ul>
    </Screen>
  );
}
