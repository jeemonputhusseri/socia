import { useEffect, useMemo, useState } from 'react';
import type { CreateRequest, CreateResponse } from '../contracts';
import { Button, Card } from '../ui';
import { createPackage } from '../api';
import { checkCaption, composeCaption, summarise } from '../check';
import { CheckPanel } from '../components/CheckPanel';
import { PackageView } from '../components/PackageView';
import { newId, upsertPost, type Post } from '../db';
import { addDays, daysBetween, shortLabel, todayIST, WEEKDAYS, weekdayOf, yearOf } from '../dates';
import type { Settings } from '../settings';

type Format = 'reel' | 'story';

interface Props {
  settings: Settings;
  posts: Post[];
  target: { date?: string; remakeOf?: string } | null;
  onSaved: () => void;
}

export function CreateTab({ settings, posts, target, onSaved }: Props) {
  const today = todayIST();
  const live = posts.filter((p) => !p.deleted_at);

  // Slots in the next 14 days, earliest first
  const upcoming = useMemo(() => {
    const out: { date: string; weekday: number; time: string; theme: string; set: string }[] = [];
    for (let i = 0; i < 14; i++) {
      const date = addDays(today, i);
      const wd = weekdayOf(date);
      const slot = settings.slots.find((s) => s.weekday === wd);
      if (slot) out.push({ date, weekday: wd, time: slot.time, theme: slot.theme, set: slot.set });
    }
    return out;
  }, [today, settings.slots]);

  const firstOpen = upcoming.find((u) => {
    const p = live.find((x) => x.date === u.date && x.format === 'reel');
    return !p || p.status === 'empty' || p.status === 'idea';
  });

  const [format, setFormat] = useState<Format>('reel');
  const [date, setDate] = useState(target?.date ?? firstOpen?.date ?? upcoming[0]?.date ?? today);
  const [idea, setIdea] = useState('');
  const [remakeOf, setRemakeOf] = useState(target?.remakeOf ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pkg, setPkg] = useState<CreateResponse | null>(null);
  const [caption, setCaption] = useState('');

  useEffect(() => {
    if (target?.date) setDate(target.date);
    if (target?.remakeOf) setRemakeOf(target.remakeOf);
  }, [target]);

  const slot = upcoming.find((u) => u.date === date);
  const weekday = weekdayOf(date);
  const hashtags = settings.hashtagSets[(slot?.set ?? 'sat') as keyof Settings['hashtagSets']];
  const existing = live.find((p) => p.date === date && p.format === format);

  // Alternate the ask: use whichever was used less in the last 14 days
  const recent = live.filter((p) => daysBetween(p.date, today) <= 14);
  const sends = recent.filter((p) => p.ask === 'send').length;
  const saves = recent.filter((p) => p.ask === 'save').length;
  const askKey: 'send' | 'save' = sends > saves ? 'save' : 'send';

  const results = caption
    ? checkCaption(caption, { morning: (slot?.time ?? '07:00') < '12:00', hashtagSet: hashtags, hardDay: /hard|heal/i.test(slot?.theme ?? ''), year: yearOf(date) }, settings)
    : [];
  const { fails } = summarise(results);

  async function write() {
    setBusy(true);
    setError('');
    const req: CreateRequest = {
      format,
      date,
      weekday: WEEKDAYS[weekday],
      time: slot?.time ?? '07:00',
      theme: slot?.theme ?? 'Calm morning',
      greeting: `Good morning. Wishing you a gentle ${WEEKDAYS[weekday]} ${weekday === 1 ? '☕' : '☀️'}`,
      hashtags,
      idea: idea || undefined,
      remakeOf: remakeOf || undefined,
      ask: settings.asks[askKey],
      voice: settings.voice,
      captionTemplate: settings.captionTemplate,
      signOff: settings.signOff,
      avoid: [...settings.bannedEmoji, ...settings.stockPhrases],
      recentFirstLines: live.filter((p) => p.firstLine).slice(-30).map((p) => p.firstLine!),
      promptTemplate: settings.promptTemplate,
      negativePrompt: settings.negativePrompt,
    };
    try {
      const out = await createPackage(req);
      setPkg(out);
      setCaption(out.kind === 'reel' ? composeCaption(out.caption, settings, hashtags, yearOf(date)) : '');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function pickHook(line: string) {
    const [, ...rest] = caption.split('\n');
    setCaption([line, ...rest].join('\n'));
  }

  async function save() {
    if (!pkg) return;
    const firstLine = format === 'reel' ? caption.split('\n').find((l) => l.trim())?.trim() : idea || 'Story frames';
    await upsertPost({
      id: existing?.id ?? newId(),
      date,
      time: slot?.time ?? '07:00',
      format,
      theme: slot?.theme ?? 'Story',
      status: format === 'reel' && fails ? 'idea' : 'ready',
      idea: idea || undefined,
      firstLine,
      caption: format === 'reel' ? caption : undefined,
      ask: format === 'reel' ? askKey : undefined,
      hashtags: format === 'reel' ? hashtags : undefined,
      pkg,
    });
    setPkg(null);
    setCaption('');
    setIdea('');
    setRemakeOf('');
    onSaved();
  }

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Format" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-card p-1">
        {(['reel', 'story'] as Format[]).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={format === f}
            onClick={() => {
              setFormat(f);
              setPkg(null);
            }}
            className={`min-h-10 rounded-lg text-sm capitalize ${format === f ? 'bg-accent text-ground font-semibold' : 'text-muted'}`}
          >
            {f}
          </button>
        ))}
      </div>

      <div role="group" aria-label="Day" className="flex gap-2 overflow-x-auto pb-1">
        {upcoming.slice(0, 7).map((u) => {
          const p = live.find((x) => x.date === u.date && x.format === 'reel');
          return (
            <button
              key={u.date}
              type="button"
              aria-pressed={date === u.date}
              onClick={() => setDate(u.date)}
              className={`shrink-0 min-h-11 rounded-xl border px-3 text-[13px] ${date === u.date ? 'border-accent bg-raised font-semibold' : 'border-line text-muted'}`}
            >
              {shortLabel(u.date).slice(0, 6)}
              {p && (p.status === 'ready' || p.status === 'posted') ? ' ✓' : ''}
            </button>
          );
        })}
      </div>

      <Card>
        <div className="text-xs text-muted">
          {slot ? `${shortLabel(date)} · ${slot.time} · ${slot.theme}` : shortLabel(date)} · ask: {askKey === 'send' ? 'Send this to…' : 'Save this for…'}
        </div>
        <label className="text-xs text-muted" htmlFor="idea">
          Idea (optional)
        </label>
        <input
          id="idea"
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          placeholder={format === 'reel' ? 'e.g. rain on the window, soft start' : 'e.g. poll: coffee or tea?'}
          className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm"
        />
        {format === 'reel' && (
          <>
            <label className="text-xs text-muted" htmlFor="remake">
              Remake of a past post (optional)
            </label>
            <select id="remake" value={remakeOf} onChange={(e) => setRemakeOf(e.target.value)} className="min-h-11 rounded-xl border border-line bg-ground px-3 text-sm">
              <option value="">None</option>
              {live
                .filter((p) => p.status === 'posted' && p.firstLine)
                .map((p) => (
                  <option key={p.id} value={p.firstLine}>
                    {p.firstLine}
                  </option>
                ))}
            </select>
          </>
        )}
        {existing && existing.status !== 'empty' && <p className="m-0 text-xs text-warn">This day already has a {existing.status} {format}; saving replaces it.</p>}
        <Button variant="primary" onClick={write} disabled={busy}>
          {busy ? 'Writing…' : pkg ? 'Write again' : 'Write'}
        </Button>
        {error && <p className="m-0 text-sm text-bad">{error}</p>}
      </Card>

      {pkg && (
        <>
          {format === 'reel' && <CheckPanel results={results} text={caption} onFix={setCaption} />}
          <PackageView pkg={pkg} caption={format === 'reel' ? caption : undefined} onCaptionChange={setCaption} onPickHook={pickHook} />
          <Button variant="primary" onClick={save}>
            {format === 'reel' && fails ? 'Save as idea (fix the caption to make it Ready)' : `Save to Plan · ${shortLabel(date)}`}
          </Button>
        </>
      )}
    </div>
  );
}
