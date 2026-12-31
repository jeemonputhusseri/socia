import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** A folded group: a title and one line on what is inside, open on tap. */
export function Fold({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-line bg-card">
      <summary className="cursor-pointer list-none flex items-center gap-3 px-4 py-3 min-h-14">
        <span className="flex-1 min-w-0">
          <span className="block font-display text-[15px] font-semibold">{title}</span>
          <span className="block text-[13px] leading-snug text-muted">{hint}</span>
        </span>
        <ChevronDown size={18} className="text-muted shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-3 px-2 pb-3">{children}</div>
    </details>
  );
}
