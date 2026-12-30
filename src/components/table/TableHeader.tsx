import type { ReactNode } from 'react';
import { ASSIST_LEVELS, useProgressStore } from '../../store/useProgressStore';
import type { AssistLevel } from '../../store/useProgressStore';

const ASSIST_LABELS: Record<AssistLevel, { short: string; full: string }> = {
  full: { short: 'フル', full: 'フル（警告・役候補・おすすめ打牌）' },
  hint: { short: 'ヒント', full: 'ヒント（警告と向聴数だけ）' },
  off: { short: 'なし', full: 'なし' },
};

function HeaderButton({ testId, onClick, pressed, label, className = '', children }: {
  testId: string;
  onClick: () => void;
  pressed?: boolean;
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`h-11 min-w-11 shrink-0 rounded-lg border px-1 text-xs leading-tight font-bold whitespace-nowrap focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-sky-400 sm:px-2.5 ${
        pressed ? 'border-white bg-white text-emerald-950' : 'border-emerald-600 bg-emerald-900 text-white'
      } ${className}`}
    >
      {children}
    </button>
  );
}

/** やめる・役一覧・補助輪・読みバッジ */
export function TableHeader({ title, onExit, onOpenYaku }: { title: string; onExit: () => void; onOpenYaku: () => void }) {
  const { assistLevel, showBadge, setAssistLevel, setShowBadge } = useProgressStore();
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-emerald-800 px-1.5 sm:gap-2 sm:px-3">
      <HeaderButton testId="exit-game" onClick={onExit}>やめる</HeaderButton>
      <h1 className="min-w-0 flex-1 truncate text-center text-xs font-bold max-[359px]:sr-only sm:text-base">{title}</h1>
      <HeaderButton testId="open-yaku" onClick={onOpenYaku} className="max-[359px]:mr-auto">役一覧</HeaderButton>
      <div role="group" aria-label="補助輪" className="flex">
        {ASSIST_LEVELS.map((level) => (
          <HeaderButton
            key={level}
            testId={`assist-${level}`}
            pressed={assistLevel === level}
            label={`補助輪 ${ASSIST_LABELS[level].full}`}
            onClick={() => setAssistLevel(level)}
            className="rounded-none first:rounded-l-lg last:rounded-r-lg"
          >
            <span className="block text-[0.625rem] font-normal">補助輪</span>
            {ASSIST_LABELS[level].short}
          </HeaderButton>
        ))}
      </div>
      <HeaderButton testId="toggle-badge" pressed={showBadge} label="牌の読みバッジ" onClick={() => setShowBadge(!showBadge)}>
        <span className="block text-[0.625rem] font-normal">読み</span>
        {showBadge ? 'ON' : 'OFF'}
      </HeaderButton>
    </header>
  );
}
