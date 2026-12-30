import type { Meld, Seat } from '../../engine/types';
import { MahjongTile } from '../tiles/MahjongTile';
import { seatName } from './seats';

/** 横向きの鳴き牌1枚を含む副露1組の幅（牌の幅を1とする） */
export const MELD_WIDTH = 3.34;

/** 副露1組。鳴いた牌は横向きにし、鳴いた相手の側（上家=左、対面=中、下家=右）に置く */
export function MeldView({ meld, owner, viewer, tileWidth }: {
  meld: Meld;
  owner: Seat;
  viewer: Seat;
  tileWidth: string;
}) {
  const ordered = meld.tiles.filter((t) => t.id !== meld.calledTile.id);
  ordered.splice(3 - ((meld.fromSeat - owner + 4) % 4), 0, meld.calledTile);
  return (
    <span
      role="group"
      aria-label={`${meld.type === 'pon' ? 'ポン' : 'チー'}（${seatName(meld.fromSeat, viewer)}から）`}
      className="inline-flex shrink-0 items-end"
    >
      {ordered.map((tile) => {
        const rotated = tile.id === meld.calledTile.id;
        return (
          <span key={tile.id} className="flex" style={{ width: rotated ? `calc(${tileWidth} * 4 / 3)` : tileWidth }}>
            <MahjongTile fluid className="w-full" type={tile.type} rotated={rotated} />
          </span>
        );
      })}
    </span>
  );
}
