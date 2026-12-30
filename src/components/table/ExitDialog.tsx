import { useRef } from 'react';
import { Dialog, dialogButton } from '../ui/Dialog';

/** 対局を途中でやめる前の確認 */
export function ExitDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      role="alertdialog"
      testId="exit-dialog"
      title="対局をやめますか？"
      onDismiss={onCancel}
      initialFocus={cancelRef}
      footer={
        <div className="flex flex-col gap-2">
          <button ref={cancelRef} type="button" onClick={onCancel} data-testid="exit-cancel" className={dialogButton(true)}>
            対局を続ける
          </button>
          <button type="button" onClick={onConfirm} data-testid="exit-confirm" className={dialogButton(false)}>
            やめる
          </button>
        </div>
      }
    >
      <p className="text-sm leading-relaxed">この対局の途中経過は保存されません。</p>
    </Dialog>
  );
}
