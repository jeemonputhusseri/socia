import type { ReactNode } from 'react';

/**
 * Card priority, so the eye lands on what matters first:
 *   hero   today and anything waiting on you (rose tint)
 *   warn   something is off or late (amber)
 *   info   good to know: festivals, reviews, work in progress (blue)
 *   good   done (green)
 *   quiet  nothing to do (recedes)
 */
export type CardTone = 'default' | 'hero' | 'warn' | 'info' | 'good' | 'quiet';

export const cardTones: Record<CardTone, string> = {
  default: 'border-line bg-card shadow-[0_1px_2px_rgb(0_0_0/0.05)]',
  hero: 'border-accent-line bg-accent-ground shadow-[0_2px_8px_rgb(0_0_0/0.06)]',
  warn: 'border-warn-line bg-warn-ground',
  info: 'border-info-line bg-info-ground',
  good: 'border-good-line bg-good-ground',
  quiet: 'border-line bg-transparent',
};

export function Card({ children, className = '', tone = 'default' }: { children: ReactNode; className?: string; tone?: CardTone }) {
  return <section className={`fade-in rounded-2xl border p-4 flex flex-col gap-3 ${cardTones[tone]} ${className}`}>{children}</section>;
}

export function CardHeader({ title, right, eyebrow }: { title: string; right?: ReactNode; eyebrow?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="text-[11px] font-semibold uppercase tracking-wider text-accent">{eyebrow}</div>}
        <h2 className="m-0 font-display text-[15px] font-semibold">{title}</h2>
      </div>
      {right}
    </div>
  );
}
