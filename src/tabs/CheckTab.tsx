import { useState } from 'react';
import { Card } from '../ui';
import { checkPost, fixEasy } from '../check';
import { CheckCard } from '../components/CheckCard';
import type { DayKey, Settings } from '../settings';
import { todayIST, yearOf } from '../dates';
import { useKept } from '../kept';

const DAYS: { key: DayKey | 'hard'; label: string }[] = [
  { key: 'mon', label: 'Mon' },
  { key: 'wed', label: 'Wed' },
  { key: 'fri', label: 'Fri' },
  { key: 'sat', label: 'Sat' },
  { key: 'sun', label: 'Sun' },
  { key: 'hard', label: 'Hard day' },
];

export function CheckTab({ settings }: { settings: Settings }) {
  const [text, setText] = useKept('check', '');
  const [day, setDay] = useState<DayKey | 'hard'>('sat');
  const [morning, setMorning] = useState(true);
  const results = text.trim()
    ? checkPost(text, { morning, hashtagSet: settings.hashtagSets[day], hardDay: day === 'hard', year: yearOf(todayIST()) }, settings)
    : [];

  const fixed = fixEasy(text, settings).text;

  return (
    <div className="flex flex-col gap-3">
      <Card>
        <label htmlFor="check-text" className="text-xs text-muted">
          Paste a caption
        </label>
        <textarea
          id="check-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={12}
          placeholder="Paste the full caption, sign-off and hashtags included"
          className="w-full rounded-xl border border-line bg-ground p-3 text-[13px] leading-relaxed"
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted" htmlFor="check-day">
            Hashtag set
          </label>
          <select id="check-day" value={day} onChange={(e) => setDay(e.target.value as DayKey | 'hard')} className="min-h-9 rounded-lg border border-line bg-ground px-2 text-sm">
            {DAYS.map((d) => (
              <option key={d.key} value={d.key}>
                {d.label}
              </option>
            ))}
          </select>
          <label className="ml-auto flex items-center gap-2 text-sm min-h-9">
            <input type="checkbox" checked={morning} onChange={(e) => setMorning(e.target.checked)} />
            Morning post
          </label>
        </div>
      </Card>
      {results.length > 0 && <CheckCard results={results} onFix={fixed !== text ? () => setText(fixed) : undefined} />}
    </div>
  );
}
