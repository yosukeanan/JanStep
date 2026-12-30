import { create } from 'zustand';
import { createIdleState, getHumanCallOptions, getTurnOptions, stepGame } from '../engine/reducer';
import type { GameAction, GameConfig, GameState } from '../engine/types';

/** CPUの思考、およびリーチ中の自動ツモ切りまでの待ち時間 */
export const CPU_DELAY_MS = 400;

interface GameStore {
  readonly game: GameState;
  /** 1タップ目で選択中の手牌 */
  readonly selectedTileId: number | null;
  /** 「リーチ」を押して宣言牌を選んでいる状態 */
  readonly isDeclaringRiichi: boolean;
  startGame: (config: GameConfig) => void;
  dispatch: (action: GameAction) => void;
  /** 手牌のタップ。1回目で選択、同じ牌の2回目で打牌（またはリーチ宣言） */
  tapTile: (tileId: number) => void;
  toggleRiichi: () => void;
  clearSelection: () => void;
  /** 画面を離れる。予約を破棄して IDLE に戻す */
  leaveGame: () => void;
}

const NO_SELECTION = { selectedTileId: null, isDeclaringRiichi: false } as const;

let timer: ReturnType<typeof setTimeout> | null = null;

function cancelTimer(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
}

/** 人間の操作なしに進めてよい状態なら、次のアクションを返す。局の終了後は必ず null */
function automaticAction(game: GameState): GameAction | null {
  switch (game.phase) {
    case 'CPU_TURN':
      return { type: 'STEP_CPU' };
    case 'WAIT_CALL_RESPONSE':
      return getHumanCallOptions(game).length > 0 ? null : { type: 'STEP_CPU' };
    case 'PLAYER_TURN': {
      const player = game.players[game.currentSeat];
      if (!player.isRiichi || !player.drawnTile) return null;
      return getTurnOptions(game, player.seat).canTsumo ? null : { type: 'DISCARD', tileId: player.drawnTile.id };
    }
    default:
      return null;
  }
}

export const useGameStore = create<GameStore>()((set, get) => {
  const commit = (game: GameState) => {
    cancelTimer();
    set({ game, ...NO_SELECTION });
    const action = automaticAction(game);
    if (action) timer = setTimeout(() => commit(stepGame(get().game, action)), CPU_DELAY_MS);
  };

  return {
    game: createIdleState(),
    ...NO_SELECTION,
    startGame: (config) => commit(stepGame(createIdleState(), { type: 'START_GAME', config })),
    dispatch: (action) => {
      const next = stepGame(get().game, action);
      // 不正なアクションは同じ参照が返る。予約中のCPU進行を壊さないよう何もしない
      if (next !== get().game) commit(next);
    },
    tapTile: (tileId) => {
      const { game, selectedTileId, isDeclaringRiichi, dispatch } = get();
      if (game.phase !== 'PLAYER_TURN') return;
      const options = getTurnOptions(game, game.currentSeat);
      const selectable = isDeclaringRiichi ? options.riichiDiscardIds : options.legalDiscardIds;
      if (!selectable.includes(tileId)) return;
      if (selectedTileId === tileId) dispatch({ type: 'DISCARD', tileId, riichi: isDeclaringRiichi });
      else set({ selectedTileId: tileId });
    },
    toggleRiichi: () => {
      const { game, isDeclaringRiichi } = get();
      const canRiichi = getTurnOptions(game, game.currentSeat).riichiDiscardIds.length > 0;
      set({ selectedTileId: null, isDeclaringRiichi: !isDeclaringRiichi && game.phase === 'PLAYER_TURN' && canRiichi });
    },
    clearSelection: () => set(NO_SELECTION),
    leaveGame: () => commit(createIdleState()),
  };
});
