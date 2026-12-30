import type { ScenarioOutcome } from '../../curriculum/evaluator';
import type { Scenario } from '../../curriculum/stages';
import { focusRing } from '../home/Screen';

const WAITING_TEXT = 'ほかの人の番です。少し待ちましょう。';

/**
 * 卓の上（PCでは右）に出す手順パネル。
 * スマホでは手順が変わるたびに卓の大きさが動かないよう、そのシナリオで最も長い文の高さを確保しておく。
 */
export function StageGuide({ scenario, position, outcome, text, onRetry }: {
  scenario: Scenario;
  /** ステージ内の何問目か（例 1/2） */
  position: string;
  outcome: ScenarioOutcome;
  /** 現在の手順。人間の判断待ちでなければ null */
  text: string | null;
  onRetry: () => void;
}) {
  const isFailed = outcome.status === 'failed';
  const longest = [scenario.fallback, ...scenario.steps.map((s) => s.text)].reduce((a, b) => (b.length > a.length ? b : a));
  return (
    <section
      aria-label="手順の解説"
      data-testid="stage-guide"
      data-status={outcome.status}
      className="space-y-1 border-b border-emerald-800 bg-emerald-900 px-3 py-1.5 lg:h-full lg:space-y-3 lg:overflow-y-auto lg:border-b-0 lg:p-4"
    >
      {/* 失敗の説明は目標も言い直しているので、狭い画面では目標を省いて卓の場所を空ける */}
      <p className={`text-sm leading-snug font-bold text-amber-200 lg:block lg:text-base ${isFailed ? 'hidden' : ''}`}>
        <span className="mr-1.5 rounded bg-amber-300 px-1.5 text-xs text-stone-950">問{position}</span>
        {scenario.goal}
      </p>
      <div aria-live="polite">
        {isFailed ? (
          <div className="flex items-center gap-2 rounded-lg border-2 border-amber-300 bg-amber-950 px-2 py-1.5 lg:flex-col lg:items-stretch lg:gap-3 lg:p-3">
            <p className="min-w-0 flex-1 text-sm leading-snug lg:leading-relaxed">{outcome.message}</p>
            <div className="shrink-0 text-center">
              <button
                type="button"
                onClick={onRetry}
                data-testid="stage-guide-retry"
                className={`min-h-11 w-full rounded-lg border-2 border-amber-200 bg-amber-300 px-3 font-bold text-stone-950 ${focusRing}`}
              >
                もう一度
              </button>
              <p className="mt-0.5 text-xs text-amber-100">続けてもOK</p>
            </div>
          </div>
        ) : (
          <div
            data-longest={longest}
            className="grid text-sm leading-snug before:invisible before:content-[attr(data-longest)/''] before:[grid-area:1/1] lg:text-base lg:leading-relaxed"
          >
            <p className={`[grid-area:1/1] ${text === null ? 'text-emerald-100' : ''}`}>{text ?? WAITING_TEXT}</p>
          </div>
        )}
      </div>
    </section>
  );
}
