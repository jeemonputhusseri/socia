import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'ghost' | 'quiet';

const styles: Record<Variant, string> = {
  primary: 'bg-accent text-ground font-semibold border-0',
  ghost: 'bg-transparent text-ink border border-line-strong font-medium',
  quiet: 'bg-transparent text-muted border-0 font-medium',
};

export function Button({
  variant = 'ghost',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 min-h-11 rounded-xl px-4 text-sm cursor-pointer transition-transform active:scale-[0.97] motion-reduce:transition-none disabled:opacity-50 disabled:cursor-not-allowed ${styles[variant]} ${className}`}
      {...rest}
    />
  );
}
