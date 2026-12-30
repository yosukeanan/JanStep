import { doraFromIndicator, formatTile } from '../../engine/tiles';
import type { GameState } from '../../engine/types';
import { MahjongTile } from '../tiles/MahjongTile';

export const roundName = (game: GameState): string => `東${game.roundIndex + 1}局`;

/** 卓の中央。局・残り枚数・ドラ・供託 */
export function TableInfo({ game, showBadge, className = '' }: { game: GameState; showBadge: boolean; className?: string }) {
  const indicators = game.doraIndicators.map((t) => t.type);
  return (
    <section
      aria-label="局の情報"
      className={`flex items-center justify-around gap-2 rounded-lg bg-emerald-900 px-2 py-1 text-xs whitespace-nowrap ${className}`}
    >
      <div className="text-center leading-tight">
        <p className="text-sm font-bold">{roundName(game)}</p>
        <p>{game.honba}本場</p>
      </div>
      {indicators.map((type, i) => (
        <div key={i} className="flex items-center gap-1.5" data-testid="dora">
          <span className="text-right leading-tight font-bold text-amber-300">
            ドラ
            <span className="block text-[0.6875rem] text-white">
              {formatTile(doraFromIndicator(type))[showBadge ? 'reading' : 'name']}
            </span>
          </span>
          <span className="flex w-6">
            <MahjongTile fluid className="w-full" type={doraFromIndicator(type)} />
          </span>
          <span className="flex flex-col items-center text-[0.625rem] leading-tight text-emerald-200">
            表示牌
            <span className="flex w-4 opacity-80">
              <MahjongTile fluid className="w-full" type={type} />
            </span>
            <span className="sr-only">（{formatTile(type).name}の次の牌がドラ）</span>
          </span>
        </div>
      ))}
      <div className="text-center leading-tight">
        <p>
          残り<span data-testid="wall-count" className="px-0.5 text-sm font-bold tabular-nums">{game.liveWall.length}</span>枚
        </p>
        <p>
          供託{game.riichiSticks}本
        </p>
      </div>
    </section>
  );
}
