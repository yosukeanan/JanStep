import type { ComponentProps, ReactNode } from 'react';
import { seatWindOf } from '../../engine/reducer';
import { formatTile } from '../../engine/tiles';
import type { GameState, Seat } from '../../engine/types';
import { DiscardRiver } from './DiscardRiver';
import { MELD_WIDTH, MeldView } from './MeldView';
import { seatName } from './seats';

const Tag = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className={`shrink-0 rounded px-1.5 text-[0.6875rem] leading-4.5 font-bold ${className}`}>{children}</span>
);

/** 卓上の1席分。風・点数・手番・リーチ・副露（自分の副露は手牌の横）と河を表示する */
export function SeatPanel({ game, seat, viewer, isFuriten = false, className = '', ...river }: {
  game: GameState;
  seat: Seat;
  viewer: Seat;
  isFuriten?: boolean;
  className?: string;
} & Pick<ComponentProps<typeof DiscardRiver>, 'culpritTypes' | 'latestTileId' | 'highlightLatest'>) {
  const player = game.players[seat];
  const name = seatName(seat, viewer);
  const isMe = seat === viewer;
  const isTurn = game.currentSeat === seat && (game.phase === 'PLAYER_TURN' || game.phase === 'CPU_TURN');
  const melds = isMe ? [] : player.melds;
  const handCount = player.hand.length + (player.drawnTile ? 1 : 0);

  return (
    <section
      aria-label={`${name}の席`}
      data-testid={`seat-${seat}`}
      data-turn={isTurn || undefined}
      className={`rounded-lg border-2 bg-emerald-900/70 p-[3px] ${isTurn ? 'border-amber-300' : 'border-emerald-800'} ${className}`}
    >
      <div className="flex h-5 items-center gap-1 px-0.5 text-xs whitespace-nowrap">
        <span
          className={`shrink-0 rounded px-1 leading-4.5 font-bold ${
            seat === game.dealer ? 'bg-red-700 text-white' : 'bg-emerald-100 text-emerald-950'
          }`}
        >
          {formatTile(seatWindOf(game, seat)).name}
          {seat === game.dealer && <span className="text-[0.625rem]">親</span>}
        </span>
        <span className="font-bold">{name}</span>
        {isTurn && (
          <span className="text-amber-300">
            <span aria-hidden="true">◀</span>
            <span className="sr-only">手番</span>
          </span>
        )}
        <span className="ml-auto font-bold tabular-nums" data-testid={`score-${seat}`}>
          {player.score.toLocaleString('ja-JP')}
          <span className="sr-only">点</span>
        </span>
      </div>
      <div className="flex h-6 items-center gap-1 overflow-hidden px-0.5 text-[0.6875rem] text-emerald-100">
        {/* 副露が3組以上なら枚数は読み上げだけにして牌に幅を譲る */}
        {!isMe && <span className={melds.length > 2 ? 'sr-only' : 'shrink-0'}>手牌{handCount}枚</span>}
        {isMe && !player.isRiichi && !isFuriten && <span>あなたの捨て牌</span>}
        {player.isRiichi && <Tag className="bg-white text-red-700">● リーチ</Tag>}
        {isFuriten && <Tag className="bg-red-700 text-white">▲ フリテン</Tag>}
        {melds.length > 0 && (
          <span className="ml-auto flex items-end gap-[3px]">
            {melds.map((meld) => (
              <MeldView
                key={meld.calledTile.id}
                meld={meld}
                owner={seat}
                viewer={viewer}
                tileWidth={`min(17px, calc((var(--t) * 6.34 - ${melds.length > 2 ? 10 : 56}px) / ${MELD_WIDTH * melds.length}))`}
              />
            ))}
          </span>
        )}
      </div>
      <DiscardRiver discards={player.discards} label={`${name}の捨て牌`} testId={`river-${seat}`} {...river} />
    </section>
  );
}
