import type { DiscardEntry, TileType } from '../../engine/types';
import { MahjongTile } from '../tiles/MahjongTile';

export const RIVER_COLUMNS = 6;

/**
 * 1人分の河。6枚で折り返す。牌の幅は卓が決める CSS 変数 --t に従う。
 * リーチ宣言牌は横向き、鳴かれた牌は薄く表示する。
 */
export function DiscardRiver({ discards, label, testId, culpritTypes = [], latestTileId = null, highlightLatest = false }: {
  discards: readonly DiscardEntry[];
  label: string;
  testId: string;
  /** フリテンの原因になっている牌種 */
  culpritTypes?: readonly TileType[];
  /** 直前に捨てられた牌 */
  latestTileId?: number | null;
  /** 直前の牌を、ステージ解説が指す牌として強調する */
  highlightLatest?: boolean;
}) {
  return (
    <ol
      aria-label={label}
      data-testid={testId}
      className="flex min-h-[calc(var(--t)*4+2px)] w-[calc(var(--t)*6.34+5px)] flex-wrap content-start gap-px"
    >
      {discards.map(({ tile, wasCalled, isRiichiDeclaration }) => {
        const isLatest = tile.id === latestTileId;
        return (
          <li
            key={tile.id}
            data-called={wasCalled || undefined}
            data-riichi={isRiichiDeclaration || undefined}
            data-latest={isLatest || undefined}
            className="flex h-[calc(var(--t)*4/3)] items-end"
            style={{ width: isRiichiDeclaration ? 'calc(var(--t) * 4 / 3)' : 'var(--t)' }}
          >
            <span
              className={`flex w-full rounded-[3px] ${wasCalled ? 'opacity-35' : ''} ${
                isLatest ? 'relative z-10 outline-3 outline-amber-400' : ''
              }`}
            >
              <MahjongTile
                fluid
                className="w-full"
                type={tile.type}
                rotated={isRiichiDeclaration}
                danger={culpritTypes.includes(tile.type)}
                highlighted={isLatest && highlightLatest}
              />
            </span>
            {(wasCalled || isRiichiDeclaration) && (
              <span className="sr-only">{[isRiichiDeclaration && 'リーチ宣言牌', wasCalled && '鳴かれた牌'].filter(Boolean).join('、')}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
