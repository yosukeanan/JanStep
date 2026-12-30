import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { adviseDiscard, adviseState, getYakuHints, recommendDiscards } from '../../engine/advisor';
import type { YakuHint } from '../../engine/advisor';
import { checkFuriten } from '../../engine/furiten';
import { getTurnOptions, getVisibleTiles } from '../../engine/reducer';
import { calculateShanten, getWaitingTiles } from '../../engine/shanten';
import { formatTile, toCounts } from '../../engine/tiles';
import type { AdvisorWarning, GameState, PlayerState, Seat, TileType } from '../../engine/types';
import type { AssistLevel } from '../../store/useProgressStore';
import { MahjongTile } from '../tiles/MahjongTile';
import { WarningBadge } from './WarningBadge';

interface AdvisorBannerProps {
  game: GameState;
  seat: Seat;
  selectedType: TileType | null;
  assistLevel: AssistLevel;
}

// ───────────────────────── 表示内容の組み立て ─────────────────────────

interface Wait {
  readonly type: TileType;
  /** 自分から見えていない残り枚数 */
  readonly remaining: number;
}

interface Progress {
  readonly headline: string;
  readonly note: string;
  readonly waits: readonly Wait[];
  /** 待ちに対してフリテンか（ロンできない） */
  readonly isFuriten: boolean;
}

const concealed = (player: PlayerState): TileType[] =>
  [...player.hand, ...(player.drawnTile ? [player.drawnTile] : [])].map((t) => t.type);

const without = (types: readonly TileType[], removed: TileType): TileType[] => {
  const index = types.indexOf(removed);
  return types.filter((_, i) => i !== index);
};

function describeTenpai(
  game: GameState, seat: Seat, waits: readonly TileType[], discard: TileType | null, headline: string,
): Progress {
  const player = game.players[seat];
  const own = [...concealed(player), ...player.melds.flatMap((m) => m.tiles.map((t) => t.type))];
  const seen = toCounts([...own, ...getVisibleTiles(game, seat)]);
  const { isFuriten } = checkFuriten(player, waits);
  return {
    headline,
    note: 'テンパイ＝あと1枚で上がれる形です。',
    waits: waits.map((type) => ({ type, remaining: Math.max(0, 4 - seen[type]) })),
    isFuriten: isFuriten || (discard !== null && waits.includes(discard)),
  };
}

/** 切ると不利になる牌（フリテンなど）は、効率が良くても勧めない */
const safeRecommendations = (game: GameState, seat: Seat): TileType[] =>
  recommendDiscards(game, seat)
    .map((a) => a.discard)
    .filter((type) => adviseDiscard(game, seat, type).every((w) => w.severity === 'info'));

function describeProgress(
  game: GameState, seat: Seat, selectedType: TileType | null, recommended: readonly TileType[],
): Progress {
  const plain = (headline: string, note: string): Progress => ({ headline, note, waits: [], isFuriten: false });
  if (game.phase === 'ROUND_END' || game.phase === 'GAME_END') return plain('この局は終わりました', '');
  if (getTurnOptions(game, seat).canTsumo) {
    return plain('上がれます！', '「ツモ」を押すと上がりです。');
  }

  const player = game.players[seat];
  const { melds } = player;
  const all = concealed(player);
  const isDiscardTurn = all.length % 3 === 2;
  const heldTypes = player.hand.map((t) => t.type);
  const heldWaits = heldTypes.length % 3 === 1 ? getWaitingTiles(heldTypes, melds) : [];
  const waitsAfter = (discard: TileType) => getWaitingTiles(without(all, discard), melds);

  if (player.isRiichi) return describeTenpai(game, seat, heldWaits, null, 'リーチ中');

  // 打牌番は、いちばん良い1枚を切ったあとの形で数える
  const best = isDiscardTurn ? recommendDiscards(game, seat)[0] : undefined;
  const shanten = best ? best.shanten : calculateShanten(all, melds);

  if (shanten <= 0) {
    if (isDiscardTurn && selectedType !== null && all.includes(selectedType)) {
      const waits = waitsAfter(selectedType);
      const name = formatTile(selectedType).name;
      return waits.length > 0
        ? describeTenpai(game, seat, waits, selectedType, `${name}を切るとテンパイ`)
        : plain(`${name}を切るとテンパイになりません`, 'ほかの牌を切れば、あと1枚で上がれる形（テンパイ）です。');
    }
    if (heldWaits.length > 0) return describeTenpai(game, seat, heldWaits, null, 'テンパイ中');
    if (recommended.length > 0) {
      const [discard] = recommended;
      return describeTenpai(game, seat, waitsAfter(discard), discard, `${formatTile(discard).name}を切るとテンパイ`);
    }
    return plain('1枚切ればテンパイ（あと1枚で上がれる形）', '牌を1枚選ぶと、待ち牌を確認できます。');
  }
  const tenpai = melds.length === 0 ? 'リーチできる状態' : 'あと1枚で上がれる形';
  return plain(`あと${shanten}枚でテンパイ（${tenpai}）`, '必要な牌を引いて、いらない牌を切って進めます。');
}

const SEVERITY_ORDER = { danger: 0, warning: 1, info: 2 };
const isFuritenKind = ({ kind }: AdvisorWarning) => kind === 'FURITEN_ACTIVE' || kind === 'FURITEN_IF_DISCARD';

/** 選んだ牌への警告を優先し、同じ内容（フリテン同士・役なし同士）の現状の警告は省く */
function collectWarnings(game: GameState, seat: Seat, selectedType: TileType | null): AdvisorWarning[] {
  if (game.phase === 'ROUND_END' || game.phase === 'GAME_END') return [];
  const forDiscard = selectedType === null ? [] : adviseDiscard(game, seat, selectedType);
  const forState = adviseState(game, seat).filter(
    (w) => !forDiscard.some((d) => isFuritenKind(d) === isFuritenKind(w)),
  );
  const bySeverity = (a: AdvisorWarning, b: AdvisorWarning) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
  return [...forDiscard.sort(bySeverity), ...forState.sort(bySeverity)];
}

// ───────────────────────── 表示 ─────────────────────────

const HINT_STATUS = { ready: { mark: '◎', label: 'そろっている' }, possible: { mark: '△', label: 'ねらえる' } };

function HintChips({ hints }: { hints: readonly YakuHint[] }) {
  if (hints.length === 0) {
    return <p data-testid="yaku-hints" className="text-xs">役の候補はまだありません。早見表を参考にしましょう。</p>;
  }
  return (
    // 入りきらない候補は2行目へ折り返して隠し、「くわしく」で全部見せる
    <ul data-testid="yaku-hints" aria-label="役の候補" className="flex h-[22px] flex-wrap gap-1 overflow-hidden">
      {hints.map(({ id, name, status }) => (
        <li
          key={id}
          data-status={status}
          className={`rounded border px-1.5 text-xs leading-5 font-bold ${
            status === 'ready' ? 'border-white bg-white text-emerald-950' : 'border-emerald-400 text-white'
          }`}
        >
          <span aria-hidden="true">{HINT_STATUS[status].mark}</span> {name}
          <span className="sr-only">（{HINT_STATUS[status].label}）</span>
        </li>
      ))}
    </ul>
  );
}

/** 重ねて表示しても切れない縦の範囲。スクロール領域の中なら、その枠まで */
function visibleBounds(element: HTMLElement): { top: number; bottom: number } {
  let top = 0;
  let bottom = window.innerHeight;
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (getComputedStyle(parent).overflowY === 'visible') continue;
    const rect = parent.getBoundingClientRect();
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
  }
  return { top, bottom };
}

function Banner({ game, seat, selectedType, isFull }: Omit<AdvisorBannerProps, 'assistLevel'> & { isFull: boolean }) {
  const detailsId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  /** null は閉じている。開く向きと高さは、開いた瞬間に広く空いている側で決める */
  const [panel, setPanel] = useState<{ below: boolean; maxHeight: number } | null>(null);
  const isOpen = panel !== null;

  const warnings = useMemo(() => collectWarnings(game, seat, selectedType), [game, seat, selectedType]);
  const { hints, recommended } = useMemo(() => {
    const isPlaying = game.phase !== 'ROUND_END' && game.phase !== 'GAME_END';
    return isFull && isPlaying
      ? { hints: getYakuHints(game, seat), recommended: safeRecommendations(game, seat) }
      : { hints: [], recommended: [] };
  }, [game, seat, isFull]);
  const progress = useMemo(
    () => describeProgress(game, seat, selectedType, recommended),
    [game, seat, selectedType, recommended],
  );

  useEffect(() => {
    if (!isOpen) return;
    const close = () => setPanel(null);
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const toggle = () => {
    if (isOpen) return setPanel(null);
    const { top, bottom } = rootRef.current!.getBoundingClientRect();
    const bounds = visibleBounds(rootRef.current!);
    const spaceAbove = top - bounds.top;
    const spaceBelow = bounds.bottom - bottom;
    const below = spaceBelow >= spaceAbove;
    setPanel({ below, maxHeight: Math.max(120, (below ? spaceBelow : spaceAbove) - 12) });
  };

  const { headline, note, waits, isFuriten } = progress;
  const [warning, ...otherWarnings] = warnings;
  const border = !warning
    ? 'border-emerald-600'
    : { danger: 'border-red-400', warning: 'border-amber-300', info: 'border-sky-300' }[warning.severity];

  return (
    <div
      ref={rootRef}
      data-testid="advisor-banner"
      className={`relative w-full rounded-lg border-2 bg-emerald-900 text-white ${isOpen ? 'z-40' : ''} ${border}`}
    >
      <div className="flex h-16 items-stretch">
        <div aria-live="polite" className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 pl-2">
          <p data-testid="shanten" className="truncate text-sm leading-5">
            <strong>{headline}</strong>
            {isFuriten && <strong className="ml-1 rounded bg-amber-300 px-1 text-xs text-stone-950">ロン不可</strong>}
            {waits.length > 0 && (
              <span className="ml-1.5 text-xs">
                待ち {waits.map(({ type, remaining }) => `${formatTile(type).name} 残り${remaining}`).join('・')}
              </span>
            )}
          </p>
          {warning ? (
            <p data-testid="advisor-warning" data-kind={warning.kind} className="line-clamp-2 text-xs leading-[18px]">
              <WarningBadge severity={warning.severity} /> <strong>{warning.title}</strong>
              {otherWarnings.length > 0 && <strong>（ほか{otherWarnings.length}件）</strong>} {warning.message}
            </p>
          ) : isFull && note !== '' && hints.length + recommended.length > 0 ? (
            <HintChips hints={hints} />
          ) : (
            <p className="truncate text-xs leading-[18px] text-emerald-100">{note}</p>
          )}
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={isOpen}
          aria-controls={isOpen ? detailsId : undefined}
          // 押せる範囲を帯全体に広げる
          className="w-14 shrink-0 text-xs font-bold underline underline-offset-2 outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-3 focus-visible:after:outline-sky-400"
        >
          {isOpen ? '閉じる' : 'くわしく'}
        </button>
      </div>

      {panel && (
        <div
          id={detailsId}
          data-testid="advisor-details"
          style={{ maxHeight: panel.maxHeight }}
          className={`absolute -inset-x-0.5 space-y-3 overflow-y-auto overscroll-contain rounded-lg border-2 border-emerald-500 bg-emerald-950 p-3 text-sm leading-relaxed shadow-2xl ${
            panel.below ? 'top-full mt-1' : 'bottom-full mb-1'
          }`}
        >
          {warnings.map((w) => (
            <div key={w.kind}>
              <p className="flex items-center gap-1.5 font-bold"><WarningBadge severity={w.severity} />{w.title}</p>
              <p>{w.message}</p>
            </div>
          ))}
          <div>
            <p className="font-bold">{headline}</p>
            <p className="text-emerald-100">{note}</p>
            {waits.length > 0 && (
              <ul aria-label="待ち牌" className="mt-2 flex flex-wrap gap-3">
                {waits.map(({ type, remaining }) => (
                  <li key={type} className="flex flex-col items-center text-xs">
                    <MahjongTile type={type} size="sm" />
                    残り{remaining}枚
                  </li>
                ))}
              </ul>
            )}
            {isFuriten && (
              <p className="mt-1">フリテンなので、ほかの人の捨て牌では上がれません（ロン不可）。自分で引くツモはできます。</p>
            )}
          </div>
          {recommended.length > 0 && (
            <div>
              <p className="mb-1 font-bold">おすすめの打牌</p>
              <div className="flex flex-wrap items-center gap-1">
                {recommended.map((type) => <MahjongTile key={type} type={type} size="sm" />)}
                <span className="ml-1 text-xs text-emerald-100">切ると、手が進む牌がいちばん多く残ります。</span>
              </div>
            </div>
          )}
          {hints.length > 0 && (
            <dl data-testid={warning ? 'yaku-hints' : undefined} className="space-y-1.5">
              {hints.map(({ id, name, status, comment }) => (
                <div key={id}>
                  <dt className="font-bold">
                    <span aria-hidden="true">{HINT_STATUS[status].mark}</span> {name}
                    <span className="ml-1 text-xs font-normal text-emerald-100">{HINT_STATUS[status].label}</span>
                  </dt>
                  <dd className="text-xs">{comment}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
    </div>
  );
}

/** 打牌前ガイド。高さは内容によらず一定で、詳細は卓に重ねて開く */
export function AdvisorBanner({ game, seat, selectedType, assistLevel }: AdvisorBannerProps) {
  if (assistLevel === 'off' || !game.players[seat]?.hand.length) return null;
  return <Banner game={game} seat={seat} selectedType={selectedType} isFull={assistLevel === 'full'} />;
}
