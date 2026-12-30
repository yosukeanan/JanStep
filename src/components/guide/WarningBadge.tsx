import type { AdvisorWarning } from '../../engine/types';

type Severity = AdvisorWarning['severity'];

const LABELS: Record<Severity, string> = { danger: '危険', warning: '注意', info: 'ヒント' };
const COLORS: Record<Severity, string> = {
  danger: 'bg-red-700 text-white',
  warning: 'bg-amber-300 text-stone-950',
  info: 'bg-sky-200 text-sky-950',
};
const OUTLINES: Record<Severity, string> = {
  danger: 'M7 1.5h6L18.5 7v6L13 18.5H7L1.5 13V7Z',
  warning: 'M10 1.5L19 18H1Z',
  info: 'M10 1.5a8.5 8.5 0 1 0 .01 0Z',
};

/** 重大度。色だけに頼らず、形の違うアイコンと文言で区別する */
export function WarningBadge({ severity }: { severity: Severity }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 rounded px-1 align-top text-xs leading-[18px] font-bold ${COLORS[severity]}`}
    >
      <svg viewBox="0 0 20 20" className="size-3.5" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2}>
        <path d={OUTLINES[severity]} strokeLinejoin="round" />
        <path d={severity === 'info' ? 'M10 9v5M10 5.6v.1' : 'M10 6.5v5M10 14.6v.1'} strokeLinecap="round" />
      </svg>
      {LABELS[severity]}
    </span>
  );
}
