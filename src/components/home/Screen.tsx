import type { ReactNode } from 'react';

export const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sky-400';

export const primaryButton =
  `flex min-h-14 items-center justify-center rounded-xl border-2 border-amber-200 bg-amber-300 px-5 py-2 text-lg font-bold text-stone-950 hover:bg-amber-200 ${focusRing}`;

/** 達成状況の印。色だけに頼らず、記号と文言で示す */
export function StatusBadge({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <span
      className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-bold whitespace-nowrap ${
        done ? 'border-lime-300 bg-lime-300 text-lime-950' : 'border-emerald-600 text-emerald-100'
      }`}
    >
      {done && <span aria-hidden="true">✓ </span>}
      {children}
    </span>
  );
}

/** ホームから開く画面の共通の枠 */
export function Screen({ title, eyebrow, lead, testId, footer, children }: {
  title: string;
  eyebrow?: ReactNode;
  lead?: ReactNode;
  testId: string;
  /** スクロールしても常に見える下部の操作欄 */
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col bg-emerald-950 text-white" data-testid={testId}>
      <div className="mx-auto w-full max-w-4xl flex-1 space-y-5 px-4 py-4">
        <header className="space-y-2">
          <a
            href="#/"
            data-testid="back-home"
            className={`inline-flex min-h-11 items-center rounded-lg border border-emerald-500 bg-emerald-900 px-3 text-sm font-bold ${focusRing}`}
          >
            ← ホームへもどる
          </a>
          {eyebrow && <div className="flex items-center gap-2 pt-1 text-sm font-bold text-amber-200">{eyebrow}</div>}
          <h1 className="text-2xl font-bold">{title}</h1>
          {lead && <p className="text-sm leading-relaxed text-emerald-100">{lead}</p>}
        </header>
        {children}
      </div>
      {footer && (
        <div className="sticky bottom-0 border-t border-emerald-800 bg-emerald-950 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-md">{footer}</div>
        </div>
      )}
    </main>
  );
}
