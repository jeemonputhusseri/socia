import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '../ui';
import { cardTones } from '../ui/Card';
import { afterOf, buttonOf, crowded, detailOf, stageOf, timeOf, titleOf, trackOf, whenOf, type Known, type PlanDay, type Step } from '../next';
import { checkInstagram } from '../stats';
import { toast } from '../toast';
import { Track } from './Track';

interface Props {
  steps: Step[];
  known: Known;
  today: string;
  clock: string;
  /** What to put up as today's story, in one line. */
  story: string;
  onDo: (step: Step) => void;
  /** Two posts wait for this day: pick one. */
  onChoose: (day: PlanDay) => void;
  onSkip: (what: 'story' | 'comments') => void;
  onStory: () => void;
}

/** The top of Plan: one thing to do, one button. */
export function NextCard({ steps, known, today, clock, story, onDo, onChoose, onSkip, onStory }: Props) {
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
  const two = step.kind !== 'comments' && step.kind !== 'story' && crowded(step.day) ? step.day : null;
  // Posted by hand a moment ago: Instagram has to be asked before Socia knows.
  const maybePosted = (step.kind === 'post' || step.kind === 'make') && step.date === today && clock >= timeOf(step.day);
  const title = step.kind === 'comments' ? `Answer ${step.waiting === 1 ? 'a comment' : `${step.waiting} comments`}` : step.kind === 'story' ? 'Share it to your story' : titleOf(step.day);
  const detail = step.kind === 'comments' ? 'From people on your page' : step.kind === 'story' ? story : step.kind === 'trouble' ? 'It did not go out as you set it' : detailOf(step.day, stageOf(step.day, known));
  return (
    <section aria-label="Next" className="fade-in rounded-2xl border-[1.5px] border-accent-line bg-card p-5 flex flex-col gap-4 shadow-[0_2px_8px_rgb(0_0_0/0.06)]">
      <div className="flex flex-col gap-1">
        <div className="text-sm font-semibold text-muted">{whenOf(step, today, clock)}</div>
        <h2 className="m-0 font-display text-xl font-semibold leading-snug line-clamp-3 break-words">{title}</h2>
        <p className="m-0 text-[15px] text-muted">{detail}</p>
      </div>
      {track && <Track steps={track} />}
      <Button variant="primary" className="min-h-13 text-base font-semibold" onClick={() => onDo(step)}>
        {buttonOf(step)}
      </Button>
      {(two || after || maybePosted || step.kind === 'story' || step.kind === 'comments') && (
        <div className="border-t border-line pt-2 -mb-2 flex flex-col text-sm text-ink-soft">
          {after && <span className="py-2">After this: {after}</span>}
          {two && <Line text="Another post waits for this day too." button="Choose" onClick={() => onChoose(two)} />}
          {(maybePosted || step.kind === 'story') && <CheckLine text={step.kind === 'story' ? 'Shared it already?' : 'Posted it already?'} />}
          {(step.kind === 'story' || step.kind === 'comments') && (
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => onSkip(step.kind as 'story' | 'comments')} className="min-h-11 text-muted cursor-pointer">
                Not today
              </button>
              {step.kind === 'story' && (
                <button type="button" onClick={onStory} className="min-h-11 font-semibold quiet-link cursor-pointer">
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
      <button type="button" disabled={disabled} onClick={onClick} className="shrink-0 min-h-11 inline-flex items-center gap-1.5 font-semibold quiet-link cursor-pointer disabled:opacity-60">
        {icon}
        {button}
      </button>
    </div>
  );
}

/** Asks Instagram now. Nothing is ticked by hand: Instagram is the record. */
export function CheckLine({ text }: { text: string }) {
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
