import type { ReactNode } from 'react';

type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'info';

const tones: Record<Tone, string> = {
  neutral: 'text-muted border-line',
  good: 'text-good border-good-line',
  warn: 'text-warn border-warn/40',
  bad: 'text-bad border-bad/40',
  info: 'text-info border-info/40',
};

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] ${tones[tone]}`}>{children}</span>;
}
