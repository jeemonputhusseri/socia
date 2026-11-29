import type { ReactNode } from 'react';

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'accent';

/** Filled, tinted chips so a status reads at a glance, not just as a thin outline. */
const tones: Record<Tone, string> = {
  neutral: 'text-muted border-line bg-raised',
  good: 'text-good border-good-line bg-good-ground',
  warn: 'text-warn border-warn-line bg-warn-ground',
  bad: 'text-bad border-bad-line bg-bad-ground',
  info: 'text-info border-info-line bg-info-ground',
  accent: 'text-accent border-accent-line bg-accent-ground',
};

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}
