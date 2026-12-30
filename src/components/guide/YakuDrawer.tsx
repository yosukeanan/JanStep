import { useRef } from 'react';
import { doraFromIndicator, parseTiles } from '../../engine/tiles';
import { MahjongTile } from '../tiles/MahjongTile';
import { Dialog, dialogButton } from '../ui/Dialog';
import { BASIC_THREE_YAKU, BASIC_YAKU } from './yakuReference';
import type { YakuExample, YakuReference } from './yakuReference';

const CALL_NAMES = { pon: 'ポン', chi: 'チー' };

/** 役の例。14枚が折り返さずに並ぶよう、幅に合わせて縮む */
export function YakuExampleHand({ example }: { example: YakuExample }) {
  const dora = example.doraIndicator ? doraFromIndicator(parseTiles(example.doraIndicator)[0]) : null;
  return (
    <div className="space-y-2">
      <div className="flex max-w-md items-start gap-1.5">
        {example.groups.map(({ tiles, call }, i) => {
          const types = parseTiles(tiles);
          return (
            <div key={i} className="min-w-0" style={{ flex: types.length }}>
              <div className="flex">
                {types.map((type, j) => (
                  <span key={j} className="min-w-0 flex-1">
                    <MahjongTile type={type} fluid highlighted={type === dora} />
                  </span>
                ))}
              </div>
              {call && <p className="text-center text-xs text-emerald-100">{CALL_NAMES[call]}</p>}
            </div>
          );
        })}
      </div>
      {example.doraIndicator && dora !== null && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-emerald-100">
          ドラ表示牌 <MahjongTile type={parseTiles(example.doraIndicator)[0]} size="sm" /> → ドラ
          <MahjongTile type={dora} size="sm" />
        </p>
      )}
    </div>
  );
}

const hanText = ({ id, han, openHan }: YakuReference) => {
  if (id === 'dora') return '1枚につき1翻';
  return openHan === null || openHan === han ? `${han}翻` : `${han}翻（鳴くと${openHan}翻）`;
};

function YakuCard({ yaku, featured = false }: { yaku: YakuReference; featured?: boolean }) {
  return (
    <li
      data-testid={`yaku-card-${yaku.id}`}
      className={`space-y-2 rounded-lg border p-3 ${
        featured ? 'border-amber-300 bg-emerald-900' : 'border-emerald-800 bg-emerald-900/50'
      }`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h4 className={`font-bold ${featured ? 'text-xl' : 'text-base'}`}>{yaku.name}</h4>
        {yaku.reading && <span className="text-xs text-emerald-100">{yaku.reading}</span>}
        <span className="ml-auto text-sm font-bold">{hanText(yaku)}</span>
      </div>
      <p className="text-sm leading-relaxed">{yaku.condition}</p>
      <YakuExampleHand example={yaku.example} />
      <p className="text-sm font-bold">
        <span aria-hidden="true" className="mr-1">{yaku.openHan === null ? '×' : '○'}</span>
        {yaku.callNote}
      </p>
      {yaku.tip && <p className="text-sm text-amber-100">{yaku.tip}</p>}
    </li>
  );
}

/** 対局中いつでも開ける役の早見表 */
export function YakuDrawer({ open, onClose }: { open: boolean; onClose(): void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  if (!open) return null;
  return (
    <Dialog
      testId="yaku-drawer"
      placement="side"
      title="役の早見表"
      onDismiss={onClose}
      initialFocus={closeRef}
      headerAction={
        <button
          ref={closeRef} type="button" onClick={onClose} data-testid="yaku-drawer-close" className={dialogButton(false)}
        >
          閉じる
        </button>
      }
    >
      <div className="space-y-5">
        <ul className="list-disc space-y-1 rounded-lg bg-emerald-900 py-3 pr-3 pl-7 text-sm leading-relaxed">
          <li><strong>役がないと上がれません。</strong>形がそろっても、役が1つ以上必要です。</li>
          <li><strong>ドラは役ではありません。</strong>点数が増えるおまけです。</li>
          <li>翻（ハン）は役の大きさ。合計が多いほど点数が高くなります。</li>
        </ul>
        <section className="space-y-2">
          <h3 className="text-lg font-bold">まずはこの3役</h3>
          <ul className="space-y-3">
            {BASIC_THREE_YAKU.map((yaku) => <YakuCard key={yaku.id} yaku={yaku} featured />)}
          </ul>
        </section>
        <section className="space-y-2">
          <h3 className="text-lg font-bold">なれてきたら基本役</h3>
          <ul className="space-y-3">
            {BASIC_YAKU.map((yaku) => <YakuCard key={yaku.id} yaku={yaku} />)}
          </ul>
        </section>
      </div>
    </Dialog>
  );
}
