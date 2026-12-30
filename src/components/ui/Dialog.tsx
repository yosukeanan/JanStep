import { useEffect, useId, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';

interface DialogProps {
  title: ReactNode;
  children: ReactNode;
  /** スクロールしても常に見える下部の操作欄 */
  footer?: ReactNode;
  /** 見出しの右に置く操作（閉じるボタンなど） */
  headerAction?: ReactNode;
  /** Escape・背景クリックで呼ばれる。省略すると、どちらにも反応しない */
  onDismiss?: () => void;
  /** 開いた直後にフォーカスする要素。省略時はダイアログ自体（続けて押したキーでの誤操作を防ぐ） */
  initialFocus?: RefObject<HTMLElement | null>;
  /** center: 中央 / side: PCは右端、スマホは画面全体の引き出し */
  placement?: 'center' | 'side';
  role?: 'dialog' | 'alertdialog';
  testId?: string;
}

const FOCUSABLE = 'button:not([disabled]), a[href], summary, input:not([disabled]), select:not([disabled]), [tabindex="0"]';

/** 開いている順。重なったときにキー操作を受けるのは最前面だけ */
const openDialogs: HTMLElement[] = [];
let bodyOverflow = '';

/** 主要な操作に使うボタンの見た目 */
export const dialogButton = (primary: boolean) =>
  `min-h-12 rounded-lg border px-4 py-2 text-base font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
    primary ? 'border-white bg-white text-emerald-950' : 'border-emerald-500 bg-emerald-900 text-white'
  }`;

/** 共通のモーダルダイアログ。表示している間だけマウントすること */
export function Dialog({
  title, children, footer, headerAction, onDismiss, initialFocus, placement = 'center', role = 'dialog', testId,
}: DialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  });

  useEffect(() => {
    const panel = panelRef.current!;
    const opener = document.activeElement;
    if (openDialogs.length === 0) {
      bodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openDialogs.push(panel);
    (initialFocus?.current ?? panel).focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (openDialogs.at(-1) !== panel) return;
      if (event.key === 'Escape') {
        dismissRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const current = document.activeElement;
      const isInside = panel.contains(current) && current !== panel;
      const edge = event.shiftKey ? items[0] : items.at(-1);
      if (items.length > 0 && isInside && current !== edge) return;
      event.preventDefault();
      ((event.shiftKey ? items.at(-1) : items[0]) ?? panel).focus();
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      openDialogs.splice(openDialogs.indexOf(panel), 1);
      if (openDialogs.length === 0) document.body.style.overflow = bodyOverflow;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
    // 開閉はマウント・アンマウントで表すため、開いた時点の initialFocus だけを使う
  }, []);

  const isSide = placement === 'side';
  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex justify-center bg-black/70 text-white ${
        isSide ? 'sm:justify-end' : 'items-center p-2 sm:p-4'
      }`}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        // 背景を押してもフォーカスをダイアログの外へ逃がさない
        event.preventDefault();
        onDismiss?.();
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid={testId}
        className={`flex w-full flex-col overflow-hidden bg-emerald-950 shadow-2xl outline-none ${
          isSide
            ? 'h-full sm:max-w-md sm:border-l sm:border-emerald-600'
            : 'max-h-full max-w-xl rounded-xl border border-emerald-600'
        }`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-emerald-800 px-4 py-2">
          <h2 id={titleId} className="min-w-0 text-lg font-bold">{title}</h2>
          {headerAction}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-emerald-800 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
