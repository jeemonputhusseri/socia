import type { Post } from '../../src/db';
import { defaultSettings, type Settings } from '../../src/settings';
import { addDays, mondayOf, weekdayOf } from '../../src/dates';
import { buildWeek, daysSinceLastPost, type DayPlan } from '../../src/week';
import { reviewDue } from '../../src/review';
import type { PushMessage } from './push';

/**
 * What to remind you of, at a given India-time slot, from the synced plan. Pure, so it is tested.
 *
 *  06:15  today      Today's post is Ready / your draft is waiting / the slot is empty / a 2-day gap
 *  07:30  comments   You posted this morning: reply to the first comments
 *  08:30  comments   ...second check
 *  18:00  sunday     (Sundays) Plan my week: how many slots next week are open
 *  20:00  comments   You posted this evening: check comments
 *  21:00  comments   ...second reminder
 *  21:00  tomorrow   Tomorrow's slot is still empty
 */
export type Slot = 'morning' | 'morning730' | 'morning830' | 'sunday' | 'evening8' | 'evening9';

const isDraft = (p: Post | undefined) => p?.status === 'idea' && !!p.pkg;
const open = (d: DayPlan) => !!d.slot && (!d.post || d.post.status === 'empty' || (d.post.status === 'idea' && !d.post.pkg));

export function slotForIstTime(hour: number, minute: number, weekday: number): Slot | null {
  if (hour === 6 && minute >= 0 && minute < 45) return 'morning';
  if (hour === 7 && minute >= 15) return 'morning730';
  if (hour === 8) return 'morning830';
  if (hour === 18 && weekday === 0) return 'sunday';
  if (hour === 20) return 'evening8';
  if (hour === 21) return 'evening9';
  return null;
}

export function messagesFor(slot: Slot, today: string, posts: Post[], settingsIn: Partial<Settings> | null): PushMessage[] {
  const settings: Settings = { ...defaultSettings, ...(settingsIn ?? {}) };
  const prefs = { ...defaultSettings.notify, ...(settings.notify ?? {}) };
  const live = posts.filter((p) => !p.deleted_at);
  const week = buildWeek(mondayOf(today), settings, live);
  const day = (date: string) => week.find((d) => d.date === date) ?? buildWeek(mondayOf(date), settings, live).find((d) => d.date === date)!;
  const out: PushMessage[] = [];

  if (slot === 'morning' && prefs.today) {
    const d = day(today);
    if (d.slot && d.post?.status !== 'posted') {
      const at = d.slot.time;
      if (d.post?.status === 'ready') {
        out.push({ title: `Today's ${d.slot.format} is Ready · ${at}`, body: d.post.firstLine ?? d.slot.theme, url: '/?tab=plan', tag: 'today' });
      } else if (isDraft(d.post)) {
        out.push({ title: `Today's draft is waiting · ${at}`, body: `Review "${d.post!.firstLine ?? d.slot.theme}" and save it as Ready.`, url: '/?tab=create', tag: 'today' });
      } else {
        out.push({ title: `Today's slot is empty · ${at}`, body: `Theme: ${d.slot.theme}. Tap to write it.`, url: '/?tab=create', tag: 'today' });
      }
    }
    // Never more than 2 days without a post (the playbook's biggest finding).
    const gap = daysSinceLastPost(live, today);
    const goingOut = live.some((p) => p.format !== 'story' && p.date === today && (p.status === 'ready' || p.status === 'posted'));
    if (gap != null && gap >= 2 && !goingOut) {
      const note = `${gap} days since your last post. Gaps caused most of the decline: post today, even a remake.`;
      if (out.length) out[out.length - 1] = { ...out[out.length - 1], body: `${out[out.length - 1].body} ${note}` };
      else out.push({ title: `${gap} days since your last post`, body: 'Gaps caused most of the decline. Post today, even a remake from the bank.', url: '/?tab=create', tag: 'gap' });
    }
  }

  // Reply to every comment within 2 hours of a morning post: checks at 7:30 and 8:30am.
  if ((slot === 'morning730' || slot === 'morning830') && prefs.comments) {
    const thisMorning = live.find((p) => p.date === today && p.format !== 'story' && p.time < '12:00' && (p.status === 'posted' || p.status === 'ready'));
    if (thisMorning) {
      out.push({
        title: slot === 'morning730' ? 'Reply to the first comments' : 'Second comment check',
        body:
          slot === 'morning730'
            ? 'Reply warmly with a small question back, and heart every comment. The first 2 hours matter most.'
            : 'Catch the comments that came in since 7:30. Pin one warm comment.',
        url: thisMorning.permalink?.startsWith('https://') ? thisMorning.permalink : '/?tab=log',
        tag: 'comments',
      });
    }
  }

  if (slot === 'sunday' && prefs.sunday && weekdayOf(today) === 0) {
    const next = buildWeek(addDays(mondayOf(today), 7), settings, live);
    const feed = next.filter(open).length; // reels and image Thursdays
    const stickers = next.filter((d) => d.slot?.sticker && !d.story?.pkg).length;
    if (feed || stickers) {
      const parts = [feed && `${feed} post${feed > 1 ? 's' : ''}`, stickers && `${stickers} story sticker${stickers > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
      out.push({ title: 'Plan my week', body: `Next week has ${parts} open. One tap writes the drafts.`, url: '/?tab=plan', tag: 'sunday' });
    }
    if (reviewDue(today, settings) === today) {
      out.push({ title: 'Your 2-week review is ready', body: 'How the last two weeks went, and up to three changes worth trying.', url: '/?tab=plan', tag: 'review' });
    }
  }

  if ((slot === 'evening8' || slot === 'evening9') && prefs.comments) {
    const tonight = live.find((p) => p.date === today && p.format !== 'story' && p.time >= '17:00' && (p.status === 'posted' || p.status === 'ready'));
    if (tonight) {
      out.push({
        title: slot === 'evening8' ? 'Check comments on tonight’s post' : 'One more look at the comments',
        body: tonight.firstLine ?? 'Reply to the first comments while the post is fresh.',
        url: tonight.permalink?.startsWith('https://') ? tonight.permalink : '/?tab=log',
        tag: 'comments',
      });
    }
  }

  if (slot === 'evening9' && prefs.tomorrow) {
    const tomorrow = addDays(today, 1);
    const d = day(tomorrow);
    if (open(d)) {
      out.push({ title: "Tomorrow's slot is still empty", body: `${d.slot!.time} · ${d.slot!.theme}. Tap to write it.`, url: '/?tab=create', tag: 'tomorrow' });
    } else if (isDraft(d.post)) {
      out.push({ title: "Tomorrow's draft isn't Ready yet", body: `Review "${d.post!.firstLine ?? d.slot!.theme}" tonight.`, url: '/?tab=create', tag: 'tomorrow' });
    }
  }
  return out;
}
