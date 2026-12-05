import { RefreshCw } from 'lucide-react';

/** The strip that appears while pulling down to refresh. */
export function PullIndicator({ pull, refreshing }: { pull: number; refreshing: boolean }) {
  if (!pull && !refreshing) return null;
  return (
    <div className="flex items-center justify-center gap-2 text-xs text-muted overflow-hidden" style={{ height: refreshing ? 32 : Math.min(pull, 1) * 32 }} aria-live="polite">
      <RefreshCw size={14} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} style={refreshing ? undefined : { transform: `rotate(${pull * 270}deg)` }} />
      {refreshing ? 'Refreshing…' : pull >= 1 ? 'Release to refresh' : 'Pull to refresh'}
    </div>
  );
}
