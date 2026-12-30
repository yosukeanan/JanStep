import { useRef, useState } from 'react';
import { FREE_PLAY_STAGE_ID, STAGES } from '../../curriculum/stages';
import { parseTiles } from '../../engine/tiles';
import { useProgressStore } from '../../store/useProgressStore';
import { MahjongTile } from '../tiles/MahjongTile';
import { Dialog, dialogButton } from '../ui/Dialog';
import { StatusBadge, focusRing, primaryButton } from './Screen';
import { COLLECTIBLE_YAKU, countAcquired } from './YakuCollection';

const LOGO_TILES = parseTiles('123m55p777z');

const card = `flex flex-col gap-1 rounded-xl border p-4 hover:bg-emerald-800 ${focusRing}`;

function StageCard({ href, testId, label, title, summary, isCleared }: {
  href: string;
  testId: string;
  label: string;
  title: string;
  summary: string;
  isCleared: boolean;
}) {
  return (
    <li className="flex">
      <a
        href={href}
        data-testid={testId}
        data-cleared={isCleared}
        className={`${card} w-full ${isCleared ? 'border-lime-300' : 'border-emerald-600'} bg-emerald-900`}
      >
        <span className="flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-amber-200">{label}</span>
          <StatusBadge done={isCleared}>{isCleared ? 'クリア済み' : 'まだ'}</StatusBadge>
        </span>
        <span className="text-lg font-bold">{title}</span>
        <span className="text-sm leading-relaxed text-emerald-100">{summary}</span>
      </a>
    </li>
  );
}

function ResetDialog({ onClose }: { onClose: () => void }) {
  const resetProgress = useProgressStore((s) => s.resetProgress);
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      role="alertdialog"
      testId="reset-dialog"
      title="学習の記録を消しますか？"
      onDismiss={onClose}
      initialFocus={cancelRef}
      footer={
        <div className="flex flex-col gap-2">
          <button ref={cancelRef} type="button" onClick={onClose} data-testid="reset-cancel" className={dialogButton(true)}>
            消さずにもどる
          </button>
          <button
            type="button"
            onClick={() => {
              resetProgress();
              onClose();
            }}
            data-testid="reset-confirm"
            className={dialogButton(false)}
          >
            記録を消す
          </button>
        </div>
      }
    >
      <p className="text-sm leading-relaxed">
        クリアしたステージと役図鑑の記録がすべて消えます。元には戻せません。補助輪などの表示設定は残ります。
      </p>
    </Dialog>
  );
}

export function HomeScreen() {
  const { clearedStages, yakuCounts } = useProgressStore();
  const [isResetOpen, setResetOpen] = useState(false);

  const clearedCount = STAGES.filter((s) => clearedStages.includes(s.id)).length;
  const nextStage = STAGES.find((s) => !clearedStages.includes(s.id));

  return (
    <main className="min-h-dvh bg-emerald-950 text-white" data-testid="home-screen">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <header className="space-y-3 text-center">
          <div className="flex justify-center gap-0.5" aria-hidden="true">
            {LOGO_TILES.map((type, i) => <MahjongTile key={i} type={type} size="sm" />)}
          </div>
          <h1 className="text-3xl font-bold">雀ステップ</h1>
          <p className="text-sm leading-relaxed text-emerald-100">
            はじめてでも、3つの役から一歩ずつ麻雀を打てるようになる練習アプリです。
          </p>
        </header>

        <section aria-label="次のおすすめ" className="mx-auto max-w-md space-y-3">
          <a
            href={nextStage ? `#/stage/${nextStage.id}` : '#/free'}
            data-testid="home-recommended"
            className={`${primaryButton} min-h-20 flex-col gap-0.5 text-center`}
          >
            <span className="text-sm">次のおすすめ{nextStage && `・ステージ${nextStage.id}`}</span>
            <span className="text-xl">{nextStage?.title ?? 'フリー東風戦で腕だめし'}</span>
          </a>
          <div className="flex items-center gap-3">
            <div className="flex flex-1 gap-1" aria-hidden="true">
              {STAGES.map((s) => (
                <span
                  key={s.id}
                  className={`h-2 flex-1 rounded-full ${clearedStages.includes(s.id) ? 'bg-lime-300' : 'bg-emerald-800'}`}
                />
              ))}
            </div>
            <p className="text-sm font-bold" data-testid="home-progress">クリア {clearedCount}/{STAGES.length}</p>
          </div>
        </section>

        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-bold">ステップ学習</h2>
            <p className="text-sm text-emerald-100">どのステージからでも始められます。</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {STAGES.map(({ id, title, summary }) => (
              <StageCard
                key={id}
                href={`#/stage/${id}`}
                testId={`stage-card-${id}`}
                label={`ステージ${id}`}
                title={title}
                summary={summary}
                isCleared={clearedStages.includes(id)}
              />
            ))}
            <StageCard
              href="#/free"
              testId="free-play"
              label={`ステージ${FREE_PLAY_STAGE_ID}`}
              title="フリー東風戦"
              summary="コンピュータ3人と自由に対局。東風戦を最後まで打つとクリアです。"
              isCleared={clearedStages.includes(FREE_PLAY_STAGE_ID)}
            />
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-bold">しらべる</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <a href="#/yaku" data-testid="open-collection" className={`${card} border-emerald-600`}>
              <span className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold">役図鑑</span>
                <span className="text-sm font-bold">獲得 {countAcquired(yakuCounts)}/{COLLECTIBLE_YAKU.length}</span>
              </span>
              <span className="text-sm text-emerald-100">役の条件と、上がったことのある役を見られます。</span>
            </a>
            <a href="#/tiles" data-testid="open-catalog" className={`${card} border-emerald-600`}>
              <span className="text-lg font-bold">牌カタログ</span>
              <span className="text-sm text-emerald-100">全34種類の牌の絵柄と読み方を確認できます。</span>
            </a>
          </div>
        </section>

        <div className="text-center">
          <button
            type="button"
            onClick={() => setResetOpen(true)}
            data-testid="reset-progress"
            className={`min-h-11 rounded-lg px-4 text-sm text-emerald-100 underline underline-offset-4 ${focusRing}`}
          >
            学習の記録をリセット
          </button>
        </div>
      </div>
      {isResetOpen && <ResetDialog onClose={() => setResetOpen(false)} />}
    </main>
  );
}
