import { useEffect, type ReactNode } from 'react';
import { useBack } from '../back';

/** A sheet from the bottom of the screen. Escape, the phone's Back button or a tap outside closes it. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useBack(true, onClose);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={label}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40 sheet-fade" onClick={onClose} />
      <div className="relative w-full max-w-xl max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-ground border-t border-line p-4 pb-[max(20px,env(safe-area-inset-bottom))] flex flex-col gap-3 sheet-up">
        <div className="mx-auto w-10 h-1 rounded-full bg-line-strong shrink-0" aria-hidden="true" />
        {children}
      </div>
    </div>
  );
}
