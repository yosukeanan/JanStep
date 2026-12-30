import { useState } from 'react';
import type { ReactNode } from 'react';
import { getHumanCallOptions, getTurnOptions } from '../../engine/reducer';
import { formatTile } from '../../engine/tiles';
import type { CallOption, GameState, PendingCall, Seat, TileType } from '../../engine/types';
import { MahjongTile } from '../tiles/MahjongTile';
import { seatName } from './seats';

const CALL_LABELS = { ron: 'ロン', pon: 'ポン', chi: 'チー' } as const;

const STYLES = {
  win: 'border-amber-200 bg-amber-300 text-stone-950',
  call: 'border-white bg-white text-emerald-950',
  riichi: 'border-red-200 bg-red-700 text-white',
  quiet: 'border-emerald-400 bg-emerald-900 text-white',
} as const;

function ActionButton({ kind, testId, onClick, children, label }: {
  kind: keyof typeof STYLES;
  testId?: string;
  onClick: () => void;
  children: ReactNode;
  label?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      onClick={onClick}
      className={`flex h-11 min-w-14 max-w-40 flex-1 touch-manipulation items-center justify-center rounded-lg border-2 px-1.5 font-bold whitespace-nowrap focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${STYLES[kind]}`}
    >
      {children}
    </button>
  );
}

/** 使う2枚の牌種の組み合わせが同じ選択肢を1つにまとめる */
function uniqueByTypes(options: readonly CallOption[], typeOf: (id: number) => TileType) {
  const seen = new Map<string, { option: CallOption; types: TileType[] }>();
  for (const option of options) {
    const types = option.tileIds.map(typeOf).sort((a, b) => a - b);
    const key = types.join();
    if (!seen.has(key)) seen.set(key, { option, types });
  }
  return [...seen.values()];
}

function turnMessage(game: GameState, seat: Seat, selectedType: TileType | null, isDeclaringRiichi: boolean, hasRecommendation: boolean) {
  if (selectedType !== null) {
    return `${formatTile(selectedType).name}：もう一度タップで${isDeclaringRiichi ? 'リーチ宣言' : '捨てる'}`;
  }
  if (isDeclaringRiichi) return 'リーチ宣言：明るい牌から捨てる牌を選ぶ';
  const { canTsumo } = getTurnOptions(game, seat);
  if (canTsumo) return 'あがれます！「ツモ」を押そう';
  if (game.players[seat].isRiichi) return 'リーチ中：自動でツモ切りします';
  return hasRecommendation ? 'あなたの番：捨てる牌をタップ（◎はおすすめ）' : 'あなたの番：捨てる牌をタップ';
}

/** 状況の一言と、いまできる行動のボタン。中身がなくても同じ高さを保つ */
export function ActionBar({ game, seat, selectedType, isDeclaringRiichi, hasRecommendation, onTsumo, onToggleRiichi, onCall, onPass }: {
  game: GameState;
  seat: Seat;
  selectedType: TileType | null;
  isDeclaringRiichi: boolean;
  hasRecommendation: boolean;
  onTsumo: () => void;
  onToggleRiichi: () => void;
  onCall: (option: CallOption) => void;
  onPass: () => void;
}) {
  // どの鳴き待ちに対して開いたかを覚え、次の鳴き待ちに持ち越さない
  const [chiOpenFor, setChiOpenFor] = useState<PendingCall | null>(null);

  const callOptions = getHumanCallOptions(game);
  const pending = callOptions.length > 0 ? game.pendingCall : null;
  const typeOf = (id: number) => game.players[seat].hand.find((t) => t.id === id)!.type;
  const calls = uniqueByTypes(callOptions.filter((o) => o.kind === 'chi'), typeOf);
  const isChoosingChi = pending !== null && chiOpenFor === pending;

  let message = '';
  let announce = true;
  let buttons: ReactNode = null;

  if (pending) {
    const kinds = (['ron', 'pon', 'chi'] as const).filter((kind) => callOptions.some((o) => o.kind === kind));
    message = isChoosingChi
      ? 'チーに使う2枚を選んでください'
      : `${seatName(pending.fromSeat, seat)}が${formatTile(pending.tile.type).name}を捨てました`;
    buttons = isChoosingChi ? (
      <>
        {calls.map(({ option, types }) => (
          <ActionButton
            key={types.join()}
            kind="call"
            testId="chi-option"
            label={`${types.map((t) => formatTile(t).name).join('と')}でチー`}
            onClick={() => onCall(option)}
          >
            {types.map((type, i) => (
              <span key={i} className="flex w-[1.6rem]"><MahjongTile fluid className="w-full" type={type} /></span>
            ))}
          </ActionButton>
        ))}
        <ActionButton kind="quiet" testId="chi-back" onClick={() => setChiOpenFor(null)}>もどる</ActionButton>
      </>
    ) : (
      <>
        {kinds.map((kind) => (
          <ActionButton
            key={kind}
            kind={kind === 'ron' ? 'win' : 'call'}
            testId={`action-${kind}`}
            onClick={() => {
              if (kind === 'chi' && calls.length > 1) setChiOpenFor(pending);
              else onCall(callOptions.find((o) => o.kind === kind)!);
            }}
          >
            {CALL_LABELS[kind]}
          </ActionButton>
        ))}
        <ActionButton kind="quiet" testId="action-pass" onClick={onPass}>パス</ActionButton>
      </>
    );
  } else if (game.phase === 'PLAYER_TURN' && game.currentSeat === seat) {
    const { canTsumo, riichiDiscardIds } = getTurnOptions(game, seat);
    message = turnMessage(game, seat, selectedType, isDeclaringRiichi, hasRecommendation);
    buttons = (
      <>
        {canTsumo && !isDeclaringRiichi && (
          <ActionButton kind="win" testId="action-tsumo" onClick={onTsumo}>ツモ</ActionButton>
        )}
        {riichiDiscardIds.length > 0 && (
          <ActionButton kind={isDeclaringRiichi ? 'quiet' : 'riichi'} testId="action-riichi" onClick={onToggleRiichi}>
            {isDeclaringRiichi ? 'リーチをやめる' : 'リーチ'}
          </ActionButton>
        )}
      </>
    );
  } else if (game.phase === 'CPU_TURN' || game.phase === 'WAIT_CALL_RESPONSE') {
    // CPUの進行は速いので、読み上げはしない
    announce = false;
    message = game.phase === 'CPU_TURN' ? `${seatName(game.currentSeat, seat)}の番です` : '';
  }

  return (
    <section aria-label="行動" data-testid="action-bar" className="flex h-[4.5rem] items-stretch justify-center gap-2 px-2">
      {pending && (
        <div className="flex shrink-0 items-center" data-testid="call-target">
          <span className="flex w-11 rounded outline-3 outline-amber-400">
            <MahjongTile fluid className="w-full" type={pending.tile.type} />
          </span>
        </div>
      )}
      <div className="flex min-w-0 max-w-md flex-1 flex-col justify-between">
        <p className="h-6 truncate text-center text-sm leading-6 font-bold" data-testid="action-message">{message}</p>
        <div className="flex h-11 justify-center gap-2">{buttons}</div>
      </div>
      <p aria-live="polite" className="sr-only">{announce ? message : ''}</p>
    </section>
  );
}
