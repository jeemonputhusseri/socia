import { useState } from 'react';
import { Check, RefreshCw } from 'lucide-react';
import { Button } from '../ui';
import { cardTones } from '../ui/Card';
import type { Post } from '../db';
import { afterOf, buttonOf, detailOf, otherOn, stageOf, timeOf, titleOf, trackOf, whenOf, type Known, type Step } from '../next';
import { checkInstagram } from '../stats';
import { toast } from '../toast';

interface Props {
  steps: Step[];
  known: Known;
  today: string;
  clock: string;
  /** What to put up as today's story, in one line. */
  story: string;
  onDo: (step: Step) => void;
  onOther: (post: Post) => void;
  onSkip: (what: 'story' | 'comments') => void;
  onStory: () => void;
}

/** The top of Plan: one thing to do, one button. */
export function NextCard({ steps, known, today, clock, story, onDo, onOther, onSkip, onStory }: Props) {
  const [step, second] = steps;
  if (!step)
    return (
      <section className={`fade-in rounded-2xl border p-5 flex flex-col gap-1 ${cardTones.good}`}>
        <h2 className="m-0 font-display text-xl font-semibold">Nothing to do now</h2>
        <p className="m-0 text-[15px] text-ink-soft">The next days are ready.</p>
      </section>
    );
  const after = afterOf(second, today);
  const track = trackOf(step);
  const other = step.kind === 'comments' || step.kind === 'story' ? null : otherOn(step.day);
  // Posted by hand a moment ago: Instagram has to be asked before Socia knows.
  const maybePosted = (step.kind === 'post' || step.kind === 'make') && step.date === today && clock >= timeOf(step.day);
  const title = step.kind === 'comments' ? `Answer ${step.waiting === 1 ? 'a comment' : `${step.waiting} comments`}` : step.kind === 'story' ? 'Share it to your story' : titleOf(step.day);
  const detail = step.kind === 'comments' ? 'From people on your page' : step.kind === 'story' ? story : step.kind === 'trouble' ? 'It did not go out as you set it' : detailOf(step.day, stageOf(step.day, known));
  return (
    <section aria-label="Next" className="fade-in rounded-2xl border-[1.5px] border-accent bg-card p-5 flex flex-col gap-4 shadow-[0_2px_8px_rgb(0_0_0/0.06)]">
      <div className="flex flex-col gap-1">
        <div className="text-sm font-semibold text-accent">{whenOf(step, today, clock)}</div>
        <h2 className="m-0 font-display text-xl font-semibold leading-snug line-clamp-3 break-words">{title}</h2>
        <p className="m-0 text-[15px] text-muted">{detail}</p>
      </div>
      {track && (
        <ol className="m-0 p-0 list-none flex items-center gap-2 text-sm">
          {track.map((t, i) => (
            <li key={t.label} aria-current={t.state === 'now' ? 'step' : undefined} className={`flex items-center gap-2 ${i ? 'flex-1' : ''} ${t.state === 'done' ? 'text-good' : t.state === 'now' ? 'text-accent font-semibold' : 'text-muted'}`}>
              {i > 0 && <span className="flex-1 h-0.5 rounded bg-line" aria-hidden="true" />}
              <span className={`w-[18px] h-[18px] shrink-0 rounded-full border-2 border-current flex items-center justify-center ${t.state === 'now' ? 'bg-current' : ''}`} aria-hidden="true">
                {t.state === 'done' ? <Check size={11} strokeWidth={3} /> : t.state === 'now' ? <span className="w-1.5 h-1.5 rounded-full bg-card" /> : null}
              </span>
              {t.label}
              {t.state === 'done' && <span className="sr-only">, done</span>}
            </li>
          ))}
        </ol>
      )}
      <Button variant="primary" className="min-h-13 text-base font-semibold" onClick={() => onDo(step)}>
        {buttonOf(step)}
      </Button>
      {(other || after || maybePosted || step.kind === 'story' || step.kind === 'comments') && (
        <div className="border-t border-line pt-2 -mb-2 flex flex-col text-sm text-ink-soft">
          {after && <span className="py-2">After this: {after}</span>}
          {other && (
            <Line text="There is another draft for this day." button="See it" onClick={() => onOther(other)} />
          )}
          {(maybePosted || step.kind === 'story') && <CheckLine text={step.kind === 'story' ? 'Shared it already?' : 'Posted it already?'} />}
          {(step.kind === 'story' || step.kind === 'comments') && (
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => onSkip(step.kind as 'story' | 'comments')} className="min-h-11 text-muted cursor-pointer">
                Not today
              </button>
              {step.kind === 'story' && (
                <button type="button" onClick={onStory} className="min-h-11 font-semibold text-accent cursor-pointer">
                  See the steps
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Line({ text, button, onClick, disabled, icon }: { text: string; button: string; onClick: () => void; disabled?: boolean; icon?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0">{text}</span>
      <button type="button" disabled={disabled} onClick={onClick} className="shrink-0 min-h-11 inline-flex items-center gap-1.5 font-semibold text-accent cursor-pointer disabled:opacity-60">
        {icon}
        {button}
      </button>
    </div>
  );
}

/** Asks Instagram now. Nothing is ticked by hand: Instagram is the record. */
function CheckLine({ text }: { text: string }) {
  const [checking, setChecking] = useState(false);
  const check = () => {
    setChecking(true);
    void checkInstagram()
      .then(() => toast('Checked Instagram'))
      .catch((e: Error) => toast(e.message, 'warn'))
      .finally(() => setChecking(false));
  };
  return (
    <Line
      text={text}
      button={checking ? 'Checking…' : 'Check Instagram'}
      disabled={checking}
      onClick={check}
      icon={checking ? <RefreshCw size={14} className="animate-spin" aria-hidden="true" /> : undefined}
    />
  );
}
