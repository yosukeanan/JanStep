import type { ReactNode } from 'react';
import { ROUND_WIND, SEATS, seatWindOf } from '../../engine/rules';
import { doraFromIndicator, formatTile } from '../../engine/tiles';
import type { GameState, Meld, RoundResult, RoundWinInfo, Seat, TileInstance } from '../../engine/types';
import { YAKU_SUMMARIES } from '../guide/yakuReference';
import { MahjongTile } from '../tiles/MahjongTile';
import { Dialog, dialogButton } from '../ui/Dialog';

interface RoundResultModalProps {
  game: GameState;
  seat: Seat;
  onNext(): void;
  onRetry?(): void;
  onExit(): void;
  nextLabel?: string;
  outcome?: { status: 'cleared' | 'failed'; title: string; message: string };
}

const RELATIVE_NAMES = ['あなた', '下家', '対面', '上家'];
const relativeName = (viewer: Seat, seat: Seat) => RELATIVE_NAMES[(seat - viewer + 4) % 4];
const points = (value: number) => `${value.toLocaleString('ja-JP')}点`;
const signed = (value: number) =>
  value === 0 ? '±0' : `${value > 0 ? '+' : '−'}${Math.abs(value).toLocaleString('ja-JP')}`;

// ───────────────────────── 和了 ─────────────────────────

/** 横向きの牌の位置で、誰から鳴いたかを表す（左=上家, 中=対面, 右=下家） */
function MeldTiles({ meld, owner, viewer }: { meld: Meld; owner: Seat; viewer: Seat }) {
  const tiles: TileInstance[] = meld.tiles.filter((t) => t.id !== meld.calledTile.id);
  const position = [0, 2, 1, 0][(meld.fromSeat - owner + 4) % 4];
  tiles.splice(position, 0, meld.calledTile);
  return (
    <div>
      <div className="flex items-end">
        {tiles.map((t) => <MahjongTile key={t.id} type={t.type} size="sm" rotated={t.id === meld.calledTile.id} />)}
      </div>
      <p className="text-center text-xs text-emerald-100">
        {meld.type === 'pon' ? 'ポン' : 'チー'}（{relativeName(viewer, meld.fromSeat)}から）
      </p>
    </div>
  );
}

function WinningHand({ win, viewer }: { win: RoundWinInfo; viewer: Seat }) {
  return (
    <div data-testid="result-hand" className="space-y-2">
      <div className="flex items-end gap-2">
        <div className="flex min-w-0" style={{ flex: `0 1 ${win.hand.length * 34}px` }}>
          {win.hand.map((t) => (
            <span key={t.id} className="min-w-0 flex-1"><MahjongTile type={t.type} fluid /></span>
          ))}
        </div>
        {/* 上がり牌は離して枠で囲み、文字でも示す */}
        <div className="shrink-0 text-center" data-testid="result-winning-tile">
          <p className="text-xs font-bold text-amber-200">{win.isTsumo ? 'ツモ' : 'ロン'}</p>
          <span className="inline-block rounded border-2 border-amber-300 bg-amber-300">
            <MahjongTile type={win.winningTile.type} size="sm" />
          </span>
        </div>
      </div>
      {win.melds.length > 0 && (
        <div className="flex flex-wrap gap-3" data-testid="result-melds">
          {win.melds.map((meld) => (
            <MeldTiles key={meld.calledTile.id} meld={meld} owner={win.seat} viewer={viewer} />
          ))}
        </div>
      )}
    </div>
  );
}

function paymentText(win: RoundWinInfo, game: GameState, viewer: Seat): string {
  const { score, loserSeat } = win;
  if (loserSeat !== null) return `${relativeName(viewer, loserSeat)}が全額を支払います。`;
  return win.seat === game.dealer
    ? `ほかの3人が${points(score.tsumoFromNonDealer)}ずつ支払います。`
    : `親が${points(score.tsumoFromDealer)}、ほかの2人が${points(score.tsumoFromNonDealer)}ずつ支払います。`;
}

function encouragement(win: RoundWinInfo, viewer: Seat): string {
  if (win.seat === viewer) return 'おめでとうございます！ 役を作って上がれました。';
  if (win.loserSeat === viewer) {
    return '今回は相手の待ち牌でした。だれにでもあることです。相手がすでに捨てている牌を選べば、その人には当たりません。';
  }
  return 'どんな役で上がったか見てみましょう。次の局の参考になります。';
}

function WinSection({ game, win, viewer, hasOutcome }: {
  game: GameState;
  win: RoundWinInfo;
  viewer: Seat;
  /** ステージの成否を別に表示している。自分の和了への祝福と食い違わないよう、そちらに任せる */
  hasOutcome: boolean;
}) {
  const { evaluation, score } = win;
  const honbaPoints = game.honba * 300;
  const stickPoints = game.result!.scoreDeltas[win.seat] - score.total - honbaPoints;
  const extras = [
    honbaPoints > 0 && `${game.honba}本場 +${points(honbaPoints)}`,
    stickPoints > 0 && `リーチ棒 +${points(stickPoints)}`,
  ].filter(Boolean);
  return (
    <div className="space-y-3">
      {!(hasOutcome && win.seat === viewer) && (
        <p className="text-sm" data-testid="result-comment">{encouragement(win, viewer)}</p>
      )}
      <WinningHand win={win} viewer={viewer} />
      <div className="flex items-center gap-2 text-sm" data-testid="result-dora">
        ドラ
        {game.doraIndicators.map((t) => (
          <MahjongTile key={t.id} type={doraFromIndicator(t.type)} size="sm" />
        ))}
        <span className="text-xs text-emerald-100">
          （表示牌 {game.doraIndicators.map((t) => formatTile(t.type).name).join('・')} の次の牌）
        </span>
      </div>
      <section>
        <h3 className="text-sm font-bold">役</h3>
        <ul data-testid="result-yaku" className="divide-y divide-emerald-800">
          {evaluation.yaku.map(({ id, name, han }) => {
            const { reading, text } = YAKU_SUMMARIES[id];
            return (
              <li key={id} className="flex items-center justify-between gap-3 py-1.5">
                <div>
                  <p className="font-bold">
                    {name}
                    {reading && <span className="ml-1.5 text-xs font-normal text-emerald-100">{reading}</span>}
                  </p>
                  <p className="text-xs text-emerald-100">{text}</p>
                </div>
                <span className="shrink-0 font-bold">{han}翻</span>
              </li>
            );
          })}
        </ul>
      </section>
      <div className="rounded-lg bg-emerald-900 p-3" data-testid="result-total">
        <p className="flex flex-wrap items-baseline gap-x-3 font-bold">
          <span>合計 {evaluation.totalHan}翻</span>
          {score.limitName && <span className="text-amber-200">{score.limitName}</span>}
          <span className="ml-auto text-2xl">{points(score.total)}</span>
        </p>
        <p className="text-xs text-emerald-100">{paymentText(win, game, viewer)}</p>
        {extras.length > 0 && <p className="text-xs text-emerald-100">このほかに {extras.join('、')} を受け取ります。</p>}
      </div>
    </div>
  );
}

// ───────────────────────── 流局 ─────────────────────────

function DrawSection({ result, viewer }: { result: RoundResult; viewer: Seat }) {
  const { tenpaiSeats } = result;
  const names = SEATS.map((i) => ((viewer + i) % 4) as Seat)
    .filter((s) => tenpaiSeats.includes(s))
    .map((s) => relativeName(viewer, s));
  const isPaid = tenpaiSeats.length > 0 && tenpaiSeats.length < 4;
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      <p>引く牌がなくなり、だれも上がらずに終わりました。</p>
      <p data-testid="result-tenpai">
        テンパイ（あと1枚で上がれる形）だった人：<strong>{names.length > 0 ? names.join('・') : 'なし'}</strong>
      </p>
      <p className="rounded-lg bg-emerald-900 p-3">
        <strong>ノーテン罰符</strong>：
        {isPaid
          ? 'テンパイしていない人が、テンパイの人に合計3,000点を支払います。'
          : `流局のとき、テンパイしていない人が支払う点です。今回は${names.length > 0 ? '全員がテンパイ' : 'だれもテンパイしていない'}ため、点の移動はありません。`}
      </p>
    </div>
  );
}

// ───────────────────────── 点数 ─────────────────────────

const cell = 'py-1.5 text-right tabular-nums';

function ScoreTable({ game, viewer, result }: { game: GameState; viewer: Seat; result: RoundResult }) {
  return (
    <section>
      <table className="w-full text-sm">
        <caption className="text-left font-bold">点数の動き</caption>
        <thead className="text-xs text-emerald-100">
          <tr>
            <th scope="col" className="py-1 text-left font-normal">席</th>
            <th scope="col" className="text-right font-normal">増減</th>
            <th scope="col" className="text-right font-normal">現在の点</th>
          </tr>
        </thead>
        <tbody>
          {SEATS.map((i) => {
            const seat = ((viewer + i) % 4) as Seat;
            const delta = result.scoreDeltas[seat];
            return (
              <tr
                key={seat}
                data-testid={`result-score-${seat}`}
                className={`border-t border-emerald-800 ${i === 0 ? 'bg-emerald-900 font-bold' : ''}`}
              >
                <th scope="row" className="px-1 text-left font-[inherit]">
                  {RELATIVE_NAMES[i]}
                  <span className="ml-1.5 text-xs font-normal text-emerald-100">
                    {formatTile(seatWindOf(game, seat)).name}家{seat === game.dealer && '・親'}
                  </span>
                </th>
                <td className={`${cell} ${delta > 0 ? 'text-lime-300' : delta < 0 ? 'text-orange-300' : ''}`}>
                  {signed(delta)}
                </td>
                <td className={`${cell} pr-1`}>{points(game.players[seat].score)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {game.players.some((p) => p.isRiichi) && (
        <p className="mt-1 text-xs text-emerald-100">
          リーチした人が出した1,000点は、宣言したときに支払い済みです（増減には含みません）。
        </p>
      )}
    </section>
  );
}

function FinalRanking({ game, viewer }: { game: GameState; viewer: Seat }) {
  const ranking = [...game.players].sort((a, b) => b.score - a.score || a.seat - b.seat);
  const ownRank = ranking.findIndex((p) => p.seat === viewer) + 1;
  return (
    <div className="space-y-3">
      <p className="text-center text-xl font-bold">あなたは{ownRank}位でした</p>
      <p className="text-center text-sm text-emerald-100">
        {ownRank === 1 ? 'おめでとうございます！ トップです。' : '最後までおつかれさまでした。次の対局も楽しみましょう。'}
      </p>
      <ol data-testid="result-ranking" className="space-y-1.5">
        {ranking.map(({ seat, score }, i) => (
          <li
            key={seat}
            className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
              seat === viewer ? 'border-white bg-emerald-800 font-bold' : 'border-emerald-800'
            }`}
          >
            <span className="font-bold">{i + 1}位</span>
            <span>{relativeName(viewer, seat)}</span>
            <span className="ml-auto tabular-nums">{points(score)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// ───────────────────────── 本体 ─────────────────────────

function headline(result: RoundResult, viewer: Seat): ReactNode {
  const { win } = result;
  if (!win) return '流局（引き分け）';
  const winner = relativeName(viewer, win.seat);
  if (win.loserSeat === null) return `${winner}のツモ上がり`;
  return (
    <>
      {winner}のロン上がり<span className="text-sm">（{relativeName(viewer, win.loserSeat)}の捨て牌）</span>
    </>
  );
}

/** 局・対局の結果。ボタンを押すまで静止し、自動では絶対に進まない（AGENTS.md §3.2） */
export function RoundResultModal({
  game, seat, onNext, onRetry, onExit, nextLabel, outcome,
}: RoundResultModalProps) {
  const { result } = game;
  const isGameEnd = game.phase === 'GAME_END';
  if (!isGameEnd && !result) return <></>;

  const retry = (isPrimary: boolean): ReactNode =>
    onRetry && (
      <button
        type="button" onClick={onRetry} data-testid="result-retry" className={`${dialogButton(isPrimary)} flex-1`}
      >
        もう一度
      </button>
    );
  // 失敗したときは、やり直しをいちばん目立たせる
  const retryFirst = outcome?.status === 'failed' && onRetry !== undefined;
  const roundName = `${formatTile(ROUND_WIND).name}${game.roundIndex + 1}局${game.honba > 0 ? ` ${game.honba}本場` : ''}`;

  return (
    <Dialog
      testId="round-result"
      title={isGameEnd ? '最終結果' : headline(result!, seat)}
      headerAction={!isGameEnd && <span className="shrink-0 text-xs text-emerald-100">{roundName}</span>}
      footer={
        <div className="flex flex-col gap-2">
          {!isGameEnd && (
            <button
              type="button" onClick={onNext} data-testid="result-next" className={dialogButton(!retryFirst)}
            >
              {nextLabel ?? (result!.isGameOver ? '最終結果を見る' : '次の局へ')}
            </button>
          )}
          <div className="flex gap-2">
            {retry(retryFirst)}
            <button
              type="button"
              onClick={onExit}
              data-testid="result-exit"
              className={`${dialogButton(isGameEnd && !retryFirst)} flex-1`}
            >
              ホームへ戻る
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {outcome && (
          <div
            data-testid="result-outcome"
            data-status={outcome.status}
            className={`rounded-lg border-2 p-3 text-center ${
              outcome.status === 'cleared' ? 'border-lime-300 bg-lime-950' : 'border-amber-300 bg-amber-950'
            }`}
          >
            <p className="text-sm font-bold">{outcome.status === 'cleared' ? '○ クリア' : '△ もう少し'}</p>
            <p className="text-2xl font-bold">{outcome.title}</p>
            <p className="mt-1 text-sm">{outcome.message}</p>
          </div>
        )}
        {isGameEnd ? (
          <FinalRanking game={game} viewer={seat} />
        ) : (
          <>
            {result!.win ? (
              <WinSection game={game} win={result!.win} viewer={seat} hasOutcome={outcome !== undefined} />
            ) : (
              <DrawSection result={result!} viewer={seat} />
            )}
            <ScoreTable game={game} viewer={seat} result={result!} />
          </>
        )}
      </div>
    </Dialog>
  );
}
