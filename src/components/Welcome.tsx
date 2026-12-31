import { useState } from 'react';
import { CalendarDays, MessageCircle, PenLine, Sparkles } from 'lucide-react';
import type { Settings, Slot } from '../settings';
import { saveSettings } from '../db';
import { WEEKDAYS } from '../dates';
import { Button } from '../ui';
import { Logo } from './Logo';
import { toast } from '../toast';

/**
 * First run: what Socia does, which days you post, your voice. Three short steps you can skip;
 * everything stays editable in Settings. (Also the base of "Add a page" later.)
 */
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function Welcome({ settings, onDone }: { settings: Settings; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const [days, setDays] = useState<Set<number>>(new Set(settings.slots.map((s) => s.weekday)));
  const [time, setTime] = useState(settings.slots[0]?.time ?? '07:00');
  const [voice, setVoice] = useState(settings.voice);
  const [page, setPage] = useState(settings.pageName ?? '');

  async function finish() {
    const slots: Slot[] = ORDER.filter((d) => days.has(d)).map(
      (d) => settings.slots.find((s) => s.weekday === d) ? { ...settings.slots.find((s) => s.weekday === d)!, time } : { weekday: d, time, theme: 'Calm morning', set: 'sat' },
    );
    await saveSettings({ ...settings, slots, ownDays: true, voice, pageName: page.replace(/^@/, '').trim() || settings.pageName, onboarded: true });
    toast('All set. Your week is ready on Plan.');
    onDone();
  }

  const skip = async () => {
    await saveSettings({ ...settings, onboarded: true });
    onDone();
  };

  return (
    <div className="min-h-dvh flex flex-col px-5 pt-10 pb-8 max-w-md mx-auto gap-6">
      <div className="flex items-center justify-between">
        <Logo size={36} withName />
        <Button variant="quiet" className="text-xs" onClick={() => void skip()}>
          Skip
        </Button>
      </div>
      <ol className="m-0 p-0 list-none grid grid-cols-3 gap-1" aria-label="Setup steps">
        {[0, 1, 2].map((i) => (
          <li key={i} className={`h-1.5 rounded-full ${i <= step ? 'bg-accent' : 'bg-line'}`} aria-current={i === step ? 'step' : undefined} />
        ))}
      </ol>

      {step === 0 && (
        <div className="flex flex-col gap-5 fade-in">
          <h1 className="m-0 font-display text-2xl font-semibold leading-tight">Your page, planned, written and answered.</h1>
          {[
            [CalendarDays, 'Plan', 'Your week at a glance, with today’s post, story and replies as one checklist.'],
            [PenLine, 'Create', 'Reels, images and carousels in your voice, checked against your rules before you post.'],
            [MessageCircle, 'Comments', 'Every new comment in one place, with warm replies drafted for you.'],
            [Sparkles, 'Numbers', 'What worked, why, and what to do next.'],
          ].map(([Icon, title, text]) => {
            const I = Icon as typeof CalendarDays;
            return (
              <div key={title as string} className="flex gap-3">
                <span className="w-10 h-10 rounded-xl bg-accent-ground text-accent flex items-center justify-center shrink-0">
                  <I size={20} aria-hidden="true" />
                </span>
                <div>
                  <div className="font-semibold text-sm">{title as string}</div>
                  <div className="text-sm text-ink-soft">{text as string}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-4 fade-in">
          <h1 className="m-0 font-display text-2xl font-semibold leading-tight">Which days do you post?</h1>
          <p className="m-0 text-sm text-ink-soft">Reels go out on these days. Your photos and carousels have their own days in Settings.</p>
          <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="Posting days">
            {ORDER.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days.has(d)}
                onClick={() => {
                  const next = new Set(days);
                  if (next.has(d)) next.delete(d);
                  else next.add(d);
                  setDays(next);
                }}
                className={`min-h-12 rounded-xl text-sm font-medium border ${days.has(d) ? 'bg-accent-ground text-accent border-accent-line font-semibold' : 'border-line text-muted'}`}
              >
                {WEEKDAYS[d].slice(0, 2)}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-3 text-sm">
            Posting time
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="min-h-11 rounded-xl border border-line bg-ground px-3" />
          </label>
          <p className="m-0 text-xs text-muted">{days.size} days a week. Themes and hashtags for each day are in Settings.</p>
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-3 fade-in">
          <h1 className="m-0 font-display text-2xl font-semibold leading-tight">Your page and how it sounds</h1>
          <label className="flex flex-col gap-1 text-sm">
            Instagram handle
            <input value={page} placeholder="@yourpage" onChange={(e) => setPage(e.target.value)} className="min-h-11 rounded-xl border border-line bg-ground px-3" />
          </label>
          <p className="m-0 text-sm text-ink-soft">A few lines on your audience and tone. Every caption and reply follows it.</p>
          <label className="sr-only" htmlFor="welcome-voice">
            Your voice
          </label>
          <textarea id="welcome-voice" rows={9} value={voice} onChange={(e) => setVoice(e.target.value)} className="w-full rounded-xl border border-line bg-ground p-3 text-[13px]" />
        </div>
      )}

      <div className="mt-auto flex gap-2">
        {step > 0 && (
          <Button className="flex-1" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        )}
        <Button variant="primary" className="flex-1" disabled={step === 1 && days.size === 0} onClick={() => (step < 2 ? setStep(step + 1) : void finish())}>
          {step === 0 ? 'Get started' : step === 1 ? 'Next' : 'Finish'}
        </Button>
      </div>
    </div>
  );
}
