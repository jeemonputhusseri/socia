/** Socia's mark: a soft sun rising over a line, in the page's rose. */
export function Logo({ size = 32, withName = false }: { size?: number; withName?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
        <rect width="32" height="32" rx="9" className="fill-socia" />
        <circle cx="16" cy="19" r="6.5" className="fill-ground" opacity="0.95" />
        <rect x="6" y="19" width="20" height="7" className="fill-socia" />
        <path d="M6 20.5h20" className="stroke-ground" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M16 7.5v2.2M9.2 10.4l1.5 1.5M22.8 10.4l-1.5 1.5" className="stroke-ground" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      {withName && <span className="font-display text-xl font-semibold">Socia</span>}
    </span>
  );
}
