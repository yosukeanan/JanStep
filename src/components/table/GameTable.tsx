import { useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { adviseCall, adviseDiscard, recommendDiscards } from '../../engine/advisor';
import { checkFuriten } from '../../engine/furiten';
import { getTurnOptions } from '../../engine/reducer';
import { getWaitingTiles } from '../../engine/shanten';
import type { AdvisorWarning, CallOption, GameState, PlayerState, TileType } from '../../engine/types';
import { useGameStore } from '../../store/useGameStore';
import { useProgressStore } from '../../store/useProgressStore';
import { AdvisorBanner } from '../guide/AdvisorBanner';
import { CallWarningModal } from '../guide/CallWarningModal';
import { YakuDrawer } from '../guide/YakuDrawer';
import { RoundResultModal } from '../result/RoundResultModal';
import { ActionBar } from './ActionBar';
import { RIVER_COLUMNS } from './DiscardRiver';
import { ExitDialog } from './ExitDialog';
import { PlayerHand } from './PlayerHand';
import { SeatPanel } from './SeatPanel';
import { TableHeader } from './TableHeader';
import { TableInfo, roundName } from './TableInfo';
import { seatAt } from './seats';
import './table.css';

const NO_TYPES: readonly TileType[] = [];

/** 直前に捨てられ、まだ誰にも鳴かれていない牌 */
function latestDiscardId(game: GameState): number | null {
  if (game.pendingCall) return game.pendingCall.tile.id;
  if (!game.players[game.currentSeat].drawnTile) return null;
  return game.players[seatAt(game.currentSeat, 3)].discards.at(-1)?.tile.id ?? null;
}

/** 手牌のうちツモ牌を除く13枚系がテンパイしているときだけ、フリテンの原因牌を返す */
function furitenCulprits(player: PlayerState): readonly TileType[] {
  if (player.hand.length % 3 !== 1) return NO_TYPES;
  const waits = getWaitingTiles(player.hand.map((t) => t.type), player.melds);
  return checkFuriten(player, waits).culpritTileTypes;
}

/** 河が最も長い席に合わせた行数。通常の3行を確保し、超えたときだけ牌を縮めて収める */
const riverRows = (...players: readonly PlayerState[]) =>
  Math.max(3, ...players.map((p) => Math.ceil(p.discards.length / RIVER_COLUMNS)));

/** 対局画面。ゲームの状態は useGameStore、表示設定は useProgressStore から取る */
export function GameTable({ onExit, title, guide, highlightTypes, renderResult }: {
  /** 対局をやめてホームへ */
  onExit: () => void;
  /** 省略時は局名 */
  title?: string;
  /** ステージの手順解説 */
  guide?: ReactNode;
  /** ステージ解説が指す牌。指定中はおすすめ打牌の代わりにこちらを強調する */
  highlightTypes?: readonly TileType[];
  /** 結果画面の差し替え */
  renderResult?: (game: GameState) => ReactNode;
}) {
  const { game, selectedTileId, isDeclaringRiichi, startGame, dispatch, tapTile, toggleRiichi, leaveGame } = useGameStore();
  const { assistLevel, showBadge } = useProgressStore();
  const [isYakuOpen, setYakuOpen] = useState(false);
  const [isExitOpen, setExitOpen] = useState(false);
  const [callWarning, setCallWarning] = useState<{ game: GameState; option: CallOption; warnings: AdvisorWarning[] } | null>(null);

  const seat = game.config.humanSeat ?? 0;
  const player = game.players[seat];
  const isOver = game.phase === 'ROUND_END' || game.phase === 'GAME_END';
  const isMyTurn = game.phase === 'PLAYER_TURN' && game.currentSeat === seat;

  const selectableIds = useMemo(() => {
    if (!isMyTurn) return null;
    const options = getTurnOptions(game, seat);
    if (isDeclaringRiichi) return options.riichiDiscardIds;
    // リーチ後は自動でツモ切りするので、和了を見送れる場面を除いて牌を押させない
    return player.isRiichi && !options.canTsumo ? null : options.legalDiscardIds;
  }, [game, seat, isMyTurn, isDeclaringRiichi, player.isRiichi]);

  const recommended = useMemo(
    () =>
      isMyTurn && assistLevel === 'full'
        ? recommendDiscards(game, seat)
            .map((a) => a.discard)
            // 「リーチをかければ役がつく」のような案内（info）は、勧めない理由にならない
            .filter((type) => adviseDiscard(game, seat, type).every((w) => w.severity === 'info'))
        : NO_TYPES,
    [game, seat, isMyTurn, assistLevel],
  );
  const culprits = useMemo(() => (assistLevel === 'off' ? NO_TYPES : furitenCulprits(player)), [player, assistLevel]);

  const pointed = highlightTypes?.length ? highlightTypes : null;
  const handTiles = player.drawnTile ? [...player.hand, player.drawnTile] : player.hand;
  const selectedType = handTiles.find((t) => t.id === selectedTileId)?.type ?? null;
  const latestTileId = isOver ? null : latestDiscardId(game);
  const hasVisibleRecommendation =
    !pointed && handTiles.some((t) => recommended.includes(t.type) && selectableIds?.includes(t.id));

  const exit = () => {
    leaveGame();
    onExit();
  };
  const call = (option: CallOption) => {
    if (option.kind === 'ron') dispatch({ type: 'RON' });
    else dispatch({ type: option.kind === 'pon' ? 'PON' : 'CHI', tileIds: option.tileIds });
  };
  const requestCall = (option: CallOption) => {
    const warnings = assistLevel === 'off' ? [] : adviseCall(game, seat, option);
    if (warnings.length > 0) setCallWarning({ game, option, warnings });
    else call(option);
  };
  const activeWarning = callWarning?.game === game ? callWarning : null;

  const [me, right, across, left] = [0, 1, 2, 3].map((offset) => seatAt(seat, offset));
  const rows = riverRows(game.players[across], game.players[left]) + riverRows(game.players[me], game.players[right]);
  const highlightLatest = game.pendingCall !== null && (pointed?.includes(game.pendingCall.tile.type) ?? false);
  const panel = { game, viewer: seat, latestTileId, highlightLatest };

  return (
    <div className="h-dvh overflow-hidden bg-emerald-950 text-white" data-testid="game-table" data-phase={game.phase}>
      <div className="flex h-full flex-col">
        <TableHeader
          title={title ?? roundName(game)}
          onExit={() => (isOver || game.phase === 'IDLE' ? exit() : setExitOpen(true))}
          onOpenYaku={() => setYakuOpen(true)}
        />

        <div className="table-body min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
          {guide && <div className="table-guide">{guide}</div>}
          <main className="table-felt" style={{ '--rows': rows } as CSSProperties}>
            <div className="table-seats">
              <SeatPanel {...panel} seat={left} className="[grid-area:left]" />
              <SeatPanel {...panel} seat={across} className="[grid-area:across]" />
              <TableInfo game={game} showBadge={showBadge} className="[grid-area:info]" />
              <SeatPanel {...panel} seat={me} className="[grid-area:me]" culpritTypes={culprits} isFuriten={culprits.length > 0} />
              <SeatPanel {...panel} seat={right} className="[grid-area:right]" />
            </div>
          </main>
          {assistLevel !== 'off' && (
            <aside className="table-advisor" aria-label="アドバイス">
              <AdvisorBanner game={game} seat={seat} selectedType={selectedType} assistLevel={assistLevel} />
            </aside>
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-emerald-800 bg-emerald-950 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
          <ActionBar
            game={game}
            seat={seat}
            selectedType={selectedType}
            isDeclaringRiichi={isDeclaringRiichi}
            hasRecommendation={hasVisibleRecommendation}
            onTsumo={() => dispatch({ type: 'TSUMO' })}
            onToggleRiichi={toggleRiichi}
            onCall={requestCall}
            onPass={() => dispatch({ type: 'PASS' })}
          />
          <div className="px-1">
            <PlayerHand
              hand={player.hand}
              drawnTile={player.drawnTile}
              melds={player.melds}
              seat={seat}
              selectedTileId={selectedTileId}
              selectableIds={selectableIds}
              highlightTypes={pointed ?? recommended}
              showBadge={showBadge}
              onTapTile={tapTile}
            />
          </div>
        </div>
      </div>

      {activeWarning && (
        <CallWarningModal
          warnings={activeWarning.warnings}
          callKind={activeWarning.option.kind as 'pon' | 'chi'}
          onPass={() => dispatch({ type: 'PASS' })}
          onProceed={() => call(activeWarning.option)}
        />
      )}
      {isOver &&
        (renderResult ? renderResult(game) : (
          <RoundResultModal
            game={game}
            seat={seat}
            onNext={() => dispatch({ type: 'NEXT_ROUND' })}
            onRetry={
              game.phase === 'GAME_END'
                ? () => startGame({ ...game.config, script: undefined, seed: Math.floor(Math.random() * 2 ** 31) })
                : undefined
            }
            onExit={exit}
          />
        ))}
      <YakuDrawer open={isYakuOpen} onClose={() => setYakuOpen(false)} />
      {isExitOpen && <ExitDialog onCancel={() => setExitOpen(false)} onConfirm={exit} />}
    </div>
  );
}
