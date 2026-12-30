import type { Meld, Seat, TileInstance, TileType } from '../../engine/types';
import { MahjongTile } from '../tiles/MahjongTile';
import { MeldView } from './MeldView';

/** 手牌14枚とツモ牌の隙間が必ず1列に収まる牌幅 */
const TILE_WIDTH = 'min(3.5rem, calc((100cqw - 0.625rem) / 14))';
/** 副露1組が、手牌から減った3枚分の幅に隙間込みで収まる縮小率 */
const MELD_TILE_WIDTH = `calc(${TILE_WIDTH} * 0.82)`;

/** 自分の手牌（右端に自分の副露）。selectableIds が null なら打牌番ではなく、牌は押せない */
export function PlayerHand({ hand, drawnTile, melds, seat, selectedTileId, selectableIds, highlightTypes, showBadge, onTapTile }: {
  hand: readonly TileInstance[];
  drawnTile: TileInstance | null;
  melds: readonly Meld[];
  seat: Seat;
  selectedTileId: number | null;
  selectableIds: readonly number[] | null;
  highlightTypes: readonly TileType[];
  showBadge: boolean;
  onTapTile: (tileId: number) => void;
}) {
  const renderTile = (tile: TileInstance, isDrawn = false) => {
    const selectable = selectableIds?.includes(tile.id) ?? false;
    return (
      <li
        key={tile.id}
        data-testid="hand-tile"
        data-drawn={isDrawn || undefined}
        className={`flex min-h-11 shrink-0 items-end px-px ${isDrawn ? 'ml-2.5' : ''}`}
        style={{ width: TILE_WIDTH }}
      >
        <MahjongTile
          fluid
          className="w-full"
          type={tile.type}
          showBadge={showBadge}
          selected={tile.id === selectedTileId}
          highlighted={highlightTypes.includes(tile.type) && (selectableIds === null || selectable)}
          disabled={selectableIds !== null && !selectable}
          onClick={selectableIds === null ? undefined : () => onTapTile(tile.id)}
        />
      </li>
    );
  };

  return (
    <section aria-label="あなたの手牌" data-testid="player-hand" className="@container w-full">
      <div className="flex items-end justify-center">
        <ul className="flex items-end">
          {hand.map((tile) => renderTile(tile))}
          {drawnTile && renderTile(drawnTile, true)}
        </ul>
        {melds.length > 0 && (
          <div className="ml-1.5 flex items-end gap-1" data-testid="my-melds">
            {melds.map((meld) => (
              <MeldView key={meld.calledTile.id} meld={meld} owner={seat} viewer={seat} tileWidth={MELD_TILE_WIDTH} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
