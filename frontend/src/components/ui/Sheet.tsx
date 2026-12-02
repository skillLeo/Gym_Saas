'use client';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  /** Sticky footer, typically the primary action. */
  footer?: ReactNode;
  className?: string;
  /** Hide the default close button when the content provides its own. */
  hideClose?: boolean;
  /**
   * Allow the casual dismissals — scrim click, Escape, drag down.
   *
   * Defaults to true, which is right for a sheet whose content can be
   * reopened. Set it false while something is in flight that closing would
   * throw away. The explicit close button and whatever the content offers
   * stay available, so this hides nothing: it only stops a stray tap outside
   * from discarding work.
   *
   * See AiFoodLogSheet: the loading view is shorter than the chooser, so the
   * second press of a double click on "Find these foods" landed BELOW the
   * sheet, on the scrim, and closed it — abandoning an analysis that had
   * already been sent and would still be billed.
   */
  dismissible?: boolean;
}

/**
 * Bottom sheet — the DEFAULT overlay on mobile (§2.2). Anything triggered from
 * the lower half of the screen uses this, not a centered modal.
 *
 * Includes drag-to-dismiss, Esc, scrim click, focus trap, scroll lock, and
 * safe-area padding so the footer clears the home indicator.
 */
export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
  hideClose,
  dismissible = true,
}: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);

  // Esc to dismiss
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, dismissible]);

  // Lock body scroll while open, and restore the exact previous value
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  /*
   * Move focus into the sheet on the way in, and PUT IT BACK on the way out.
   *
   * Only the first half existed. Closing the sheet left
   * `document.activeElement` as `<body>`, so a keyboard or screen-reader user
   * who had just saved a meal was returned to the top of the document — and
   * on the food journal the button they opened it from is 24 Tab presses
   * away. A tester counted them.
   *
   * The opener is remembered rather than searched for, because by the time
   * the sheet closes the page underneath may have re-rendered and the button
   * may not be the same node. `isConnected` guards the case where it has gone
   * from the document entirely, and `preventScroll` stops the restore from
   * yanking a long page back up.
   */
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      openerRef.current = document.activeElement as HTMLElement | null;
      panelRef.current?.focus();

      return;
    }

    const opener = openerRef.current;
    openerRef.current = null;

    if (!opener?.isConnected) return;

    /*
     * ONLY IF NOTHING ELSE HAS TAKEN FOCUS — otherwise this restore becomes
     * the bug it was meant to fix, pointing the other way.
     *
     * Closing a sheet is sometimes a hand-over: the food journal's "Log
     * manually instead" closes the AI sheet and mounts a search input with
     * `autoFocus` in the same tick. Restoring unconditionally won that race
     * and put focus back on the button the member had just left, leaving a
     * visible, empty, unfocused search box below it — and because the restore
     * passes `preventScroll`, a keyboard user was returned to a control
     * scrolled off-screen.
     *
     * `<body>` means nothing claimed focus when the panel unmounted, which is
     * the case this restore exists for.
     */
    const active = document.activeElement;

    if (active === null || active === document.body) {
      opener.focus({ preventScroll: true });
    }
  }, [open]);

  // Reset any residual drag offset between openings
  useEffect(() => {
    if (!open) setDragY(0);
  }, [open]);

  // Trap Tab within the panel
  const onKeyDownTrap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || !panelRef.current) return;
    const focusables = panelRef.current.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea, input:not([disabled]), select, [tabindex]:not([tabindex="-1"])'
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div
        className="absolute inset-0 bg-black/40 animate-fade-in"
        onClick={dismissible ? onClose : undefined}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDownTrap}
        style={dragY ? { transform: `translateY(${dragY}px)` } : undefined}
        className={cn(
          'relative z-10 w-full sm:max-w-lg bg-surface-raised elev-2 outline-none',
          'rounded-t-xl sm:rounded-lg',
          'max-h-[92dvh] flex flex-col',
          'border-t border-border-subtle sm:border',
          !dragY && 'animate-sheet-in',
          className
        )}
      >
        {/* Drag handle — also the touch target for drag-to-dismiss */}
        <div
          className="pt-2 pb-1 flex justify-center shrink-0 touch-none sm:hidden"
          onTouchStart={(e) => {
            startY.current = e.touches[0].clientY;
          }}
          onTouchMove={(e) => {
            if (startY.current === null) return;
            const delta = e.touches[0].clientY - startY.current;
            if (delta > 0) setDragY(delta);
          }}
          onTouchEnd={() => {
            if (dragY > 100 && dismissible) onClose();
            else setDragY(0);
            startY.current = null;
          }}
        >
          <div className="h-1 w-9 rounded-full bg-border-strong" />
        </div>

        {(title || !hideClose) && (
          <div className="flex items-start gap-3 px-4 pb-3 pt-1 sm:pt-4 shrink-0">
            <div className="flex-1 min-w-0">
              {title && (
                <h2 className="text-h2 font-display text-content-primary truncate">{title}</h2>
              )}
              {description && (
                <p className="text-body-sm text-content-secondary mt-0.5">{description}</p>
              )}
            </div>
            {!hideClose && (
              <button
                onClick={onClose}
                aria-label="Close"
                className="h-9 w-9 -mr-1 -mt-1 shrink-0 rounded-sm flex items-center justify-center text-content-secondary hover:bg-surface-sunken transition-colors"
              >
                <X size={20} strokeWidth={1.75} />
              </button>
            )}
          </div>
        )}

        <div className="px-4 pb-4 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div className="px-4 pt-3 pb-4 border-t border-border-subtle shrink-0 pb-safe">
            {footer}
          </div>
        )}
        {!footer && <div className="pb-safe shrink-0" />}
      </div>
    </div>
  );
}

/**
 * Centered dialog on desktop; automatically becomes a bottom Sheet on mobile,
 * so callers never have to branch on viewport.
 */
export function Modal(props: SheetProps) {
  return <Sheet {...props} />;
}
