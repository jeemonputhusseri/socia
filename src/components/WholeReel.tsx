import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play, X } from 'lucide-react';
import { useBack } from '../back';
import { playDraft, type Player, type PlayState } from '../playDraft';
import { lengthOf, type ReelDraft } from '../reelDraft';
import { REEL } from '../reelVideo';

/** The whole reel over the screen, as it will be. Stop where something is wrong, and go straight to that part. */
export function WholeReel({ draft, handle, bare, onClose }: { draft: ReelDraft; handle: string; bare: boolean; onClose: (toPart: number | null) => void }) {
  const [state, setState] = useState<PlayState>('opening');
  const [part, setPart] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const player = useRef<Player | null>(null);
  useBack(true, () => onClose(null));
  useEffect(() => {
    const p = playDraft(draft, canvas.current!, host.current, handle, bare, {
      state: setState,
      part: setPart,
      progress: (x) => line.current && (line.current.style.transform = `scaleX(${x})`), // many times a second: not through React
    });
    player.current = p;
    toggle.current?.focus();
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      p.close();
      document.body.style.overflow = before;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the draft does not change while this is open
  }, []);

  const going = state === 'playing' || state === 'opening';
  const press = () => (going ? player.current?.pause() : player.current?.play());
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="The whole reel"
      className="fixed inset-0 z-50 bg-black text-white flex flex-col items-center gap-3 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]"
      onKeyDown={(e) => e.key === 'Escape' && onClose(null)}
    >
      <div className="w-full max-w-xl flex items-center justify-between gap-2">
        <span className="text-sm" role="status">
          {state === 'opening' ? 'Opening the clips…' : `Part ${part + 1} of ${draft.parts.length} · ${lengthOf(draft).toFixed(1)}s in all`}
        </span>
        <button type="button" aria-label="Close" onClick={() => onClose(null)} className="w-11 h-11 -mr-2 grid place-items-center cursor-pointer">
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      <button type="button" tabIndex={-1} aria-hidden="true" onClick={press} className="relative flex-1 min-h-0 max-w-full aspect-[9/16] overflow-hidden rounded-xl cursor-pointer">
        <div ref={host} className="absolute inset-0 opacity-0" />
        <canvas ref={canvas} width={REEL.width} height={REEL.height} className="absolute inset-0 w-full h-full" />
        {!going && (
          <span className="absolute inset-0 grid place-items-center">
            <span className="grid place-items-center w-16 h-16 rounded-full bg-black/50">
              <Play size={28} />
            </span>
          </span>
        )}
      </button>
      <div className="w-full max-w-xl h-1 rounded-full bg-white/25 overflow-hidden" aria-hidden="true">
        <div ref={line} className="h-full bg-white origin-left" style={{ transform: 'scaleX(0)' }} />
      </div>
      <div className="w-full max-w-xl grid grid-flow-col auto-cols-fr gap-2">
        <button ref={toggle} type="button" onClick={press} className="min-h-11 rounded-xl bg-white text-black text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer">
          {going ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {going ? 'Pause' : state === 'over' ? 'Play again' : 'Go on'}
        </button>
        {state === 'paused' && (
          <button type="button" onClick={() => onClose(part)} className="min-h-11 rounded-xl border border-white/50 text-sm font-semibold cursor-pointer">
            Change part {part + 1}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
