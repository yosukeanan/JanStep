import { useRef } from 'react';
import type { AdvisorWarning } from '../../engine/types';
import { MahjongTile } from '../tiles/MahjongTile';
import { Dialog, dialogButton } from '../ui/Dialog';
import { WarningBadge } from './WarningBadge';

interface CallWarningModalProps {
  warnings: readonly AdvisorWarning[];
  callKind: 'pon' | 'chi';
  onPass(): void;
  onProceed(): void;
}

/** 鳴く前の確認。Escape・背景クリックは「パス」と取り違えやすいため反応しない */
export function CallWarningModal({ warnings, callKind, onPass, onProceed }: CallWarningModalProps) {
  const passRef = useRef<HTMLButtonElement>(null);
  const kindName = callKind === 'pon' ? 'ポン' : 'チー';
  return (
    <Dialog
      role="alertdialog"
      testId="call-warning"
      title={`本当に${kindName}しますか？`}
      initialFocus={passRef}
      footer={
        <div className="flex flex-col gap-2">
          <button
            ref={passRef} type="button" onClick={onPass} data-testid="call-warning-pass" className={dialogButton(true)}
          >
            やっぱりパスする<span className="ml-2 text-sm">（おすすめ）</span>
          </button>
          <button
            type="button" onClick={onProceed} data-testid="call-warning-proceed" className={dialogButton(false)}
          >
            そのまま鳴く
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {warnings.map((warning) => (
          <section key={warning.kind} className="space-y-2">
            <h3 className="flex items-center gap-2 font-bold">
              <WarningBadge severity={warning.severity} />
              {warning.title}
            </h3>
            <p className="text-sm leading-relaxed">{warning.message}</p>
            {warning.tileTypes.length > 0 && (
              <div className="flex items-center gap-2 text-sm text-emerald-100">
                <span>{kindName}する組</span>
                <span className="flex gap-0.5">
                  {/* tileTypes は重複を除いた牌種なので、ポンは同じ牌を3枚並べる */}
                  {(callKind === 'pon' && warning.tileTypes.length === 1
                    ? [0, 1, 2].map(() => warning.tileTypes[0])
                    : warning.tileTypes
                  ).map((type, i) => <MahjongTile key={i} type={type} size="md" />)}
                </span>
              </div>
            )}
          </section>
        ))}
        <p className="rounded-lg bg-emerald-900 p-3 text-sm">
          鳴く（ポン・チー）とは、ほかの人の捨て牌をもらうことです。早く進みますが、一度鳴くとこの局は「リーチ」ができません。
        </p>
      </div>
    </Dialog>
  );
}
