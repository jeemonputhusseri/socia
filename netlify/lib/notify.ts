import type { Post } from '../../src/db';
import { defaultSettings, withDefaults, type Settings } from '../../src/settings';
import { addDays, mondayOf, weekdayOf } from '../../src/dates';
import { buildWeek, daysSinceLastPost, type DayPlan } from '../../src/week';
import { recapDue, reviewDue } from '../../src/review';
import { madeKey } from '../../src/made';
import type { PushMessage } from './push';

/**
 * When the server could count the comments still waiting (`waitingComments`), the comment
 * reminders say how many and open Socia's Comments screen, and stay quiet at 0. When it
 * couldn't (no comments permission yet), they fall back to the plain reminder.
 *
 * What to remind you of, at a given India-time slot, from the synced plan. Pure, so it is tested.
 *
 *  06:15  today      Today's post is Ready / your draft is waiting / the slot is empty / a 2-day gap
 *  07:05  story      Reshare today's post to your story (and the day's sticker)
 *  07:30  comments   N comments waiting (or: you posted this morning, reply to the first comments)
 *  08:30  comments   ...second check
 *  18:00  sunday     (Sundays) Plan my week: how many slots next week are open
 *  18:00  tonight    (other days) The photo or carousel for 7 pm, on the days that have one
 *  20:00  comments   You posted this evening: check comments
 *  21:00  comments   ...second reminder
 *  21:00  tomorrow   Tomorrow's slot is still empty
 */
export type Slot = 'morning' | 'story705' | 'morning730' | 'morning830' | 'sunday' | 'tonight' | 'evening8' | 'evening9';

const isDraft = (p: Post | undefined) => p?.status === 'idea' && !!p.pkg;
const open = (d: DayPlan) => !!d.slot && (!d.post || d.post.status === 'empty' || (d.post.status === 'idea' && !d.post.pkg));

export function slotForIstTime(hour: number, minute: number, weekday: number): Slot | null {
  if (hour === 6 && minute >= 0 && minute < 45) return 'morning';
  if (hour === 7 && minute < 15) return 'story705';
  if (hour === 7 && minute >= 15) return 'morning730';
  if (hour === 8) return 'morning830';
  if (hour === 18) return weekday === 0 ? 'sunday' : 'tonight';
  if (hour === 20) return 'evening8';
  if (hour === 21) return 'evening9';
  return null;
}

/** What the server remembers about today's comment pings. */
export interface PingState {
  date: string;
  sent: number;
  ids: string[];
}

/**
 * At most two comment pings a day, and only when a comment arrived that no earlier ping covered.
 * Returns whether to ping and the state to store afterwards. Pure.
 */
export function commentPing(state: PingState | null, today: string, waitingIds: string[], maxPerDay = 2): { ping: boolean; next: PingState } {
  const cur = state?.date === today ? state : { date: today, sent: 0, ids: [] };
  const fresh = waitingIds.some((id) => !cur.ids.includes(id));
  const ping = waitingIds.length > 0 && fresh && cur.sent < maxPerDay;
  return { ping, next: ping ? { date: today, sent: cur.sent + 1, ids: [...new Set([...cur.ids, ...waitingIds])].slice(-300) } : cur };
}

const STICKER = { poll: 'Poll', addyours: 'Add Yours', question: 'Question box' } as const;

/** "3 comments waiting": the count-aware comment reminder. */
function waitingMessage(n: number, slot: Slot): PushMessage {
  const evening = slot === 'evening8' || slot === 'evening9';
  return {
    title: `${n} comment${n > 1 ? 's' : ''} waiting for a reply`,
    body: evening ? 'A short, warm reply keeps the post going. Drafts are ready in one tap.' : 'The first 2 hours matter most. Socia drafts the replies; you tap Send.',
    url: '/?tab=comments',
    tag: 'comments',
  };
}

/** Create on that day: it opens the draft that is there, or an empty post for it. */
/** The video or pictures are made, with the words the post has now. */
const isMade = (post: Post) => !!post.made && post.made === madeKey(post)[1];
const writeUrl = (day: string, second = false) => `/?tab=create&day=${day}${second ? '&post=photo' : ''}`;
const THING = { reel: 'reel', image: 'photo', carousel: 'carousel' } as const;

/** A reel draft that has its day (src/reelDraft.ts): on that day it is the post, as on Plan. */
export interface DayReel {
  title: string;
  day: string;
}

export function messagesFor(
  slot: Slot,
  today: string,
  posts: Post[],
  settingsIn: Partial<Settings> | null,
  extra: { waitingComments?: number | null; reels?: DayReel[] } = {},
): PushMessage[] {
  const waiting = extra.waitingComments ?? null;
  const settings: Settings = withDefaults(settingsIn ?? undefined);
  const prefs = { ...defaultSettings.notify, ...(settings.notify ?? {}) };
  const live = posts.filter((p) => !p.deleted_at);
  const week = buildWeek(mondayOf(today), settings, live);
  /** The posts of a date: one, or the reel and then the photo. */
  const daysOn = (date: string) => (mondayOf(date) === mondayOf(today) ? week : buildWeek(mondayOf(date), settings, live)).filter((d) => d.date === date);
  const day = (date: string) => daysOn(date)[0];
  const reelOn = (date: string) => (day(date).post?.status === 'posted' ? undefined : extra.reels?.find((r) => r.day === date));
  const out: PushMessage[] = [];

  if (slot === 'morning' && prefs.today) {
    const d = day(today);
    const reel = reelOn(today);
    if (reel) {
      out.push({ title: `Today's reel · ${d.post?.time ?? d.slot?.time ?? '07:00'}`, body: `"${reel.title}" is on Plan: make the video if you have not yet, then post it.`, url: '/?tab=plan', tag: 'today' });
    } else if (d.slot && d.post?.status !== 'posted') {
      const at = d.slot.time;
      if (d.post?.status === 'ready') {
        const what = d.post.format === 'reel' ? 'video' : d.post.format === 'carousel' ? 'pictures' : 'picture';
        const made = isMade(d.post);
        const line = d.post.firstLine ?? d.slot.theme;
        out.push({
          title: made ? `Today's ${d.slot.format} is Ready · ${at}` : `Today's words are done · ${at}`,
          body: made ? line : `Make the ${what} if you have not yet: ${line}`,
          url: writeUrl(today),
          tag: 'today',
        });
      } else if (isDraft(d.post)) {
        out.push({ title: `Today's draft is waiting · ${at}`, body: `Review "${d.post!.firstLine ?? d.slot.theme}" and save it as Ready.`, url: writeUrl(today), tag: 'today' });
      } else {
        out.push({ title: `Today's slot is empty · ${at}`, body: `Theme: ${d.slot.theme}. Tap to write it.`, url: writeUrl(today), tag: 'today' });
      }
    }
    // Never more than 2 days without a post (the playbook's biggest finding).
    const gap = daysSinceLastPost(live, today);
    const goingOut = live.some((p) => p.format !== 'story' && p.date === today && (p.status === 'ready' || p.status === 'posted'));
    if (gap != null && gap >= 2 && !goingOut) {
      const note = `${gap} days since your last post. Gaps caused most of the decline: post today, even a remake.`;
      if (out.length) out[out.length - 1] = { ...out[out.length - 1], body: `${out[out.length - 1].body} ${note}` };
      else out.push({ title: `${gap} days since your last post`, body: 'Gaps caused most of the decline. Post today, even a remake from the bank.', url: writeUrl(today), tag: 'gap' });
    }
  }

  // 7:05am: put today's post on your story (stories send people to the post), plus the sticker.
  if (slot === 'story705' && prefs.story) {
    const d = day(today);
    const p = d.post;
    if (d.slot && p && !p.storyDone && (p.status === 'posted' || p.status === 'ready')) {
      const tier = p.storyTier ?? (d.slot.sticker ? 'normal' : 'minimum');
      const sticker = d.slot.sticker ? `${STICKER[d.slot.sticker]} sticker: "${d.slot.stickerText}"` : 'a Poll or Question sticker';
      const evening = tier !== 'minimum' && d.slot.sticker === 'addyours' ? ' Tonight, reshare 2 or 3 of the answers.' : '';
      const body = tier === 'minimum' ? 'One tap: share the post to your story.' : `Then add the ${sticker}${tier === 'bonus' ? ', and one extra frame' : ''}.${evening}`;
      out.push({ title: `Reshare today's ${p.format} to your story`, body, url: p.permalink?.startsWith('https://') ? p.permalink : '/?tab=plan', tag: 'story' });
    }
  }

  // Comments waiting, counted by the server: say how many, or nothing at 0.
  const commentSlot = slot === 'morning730' || slot === 'morning830' || slot === 'evening8' || slot === 'evening9';
  if (commentSlot && prefs.comments && waiting != null) {
    if (waiting > 0) out.push(waitingMessage(waiting, slot));
  }

  // Reply to every comment within 2 hours of a morning post: checks at 7:30 and 8:30am.
  if ((slot === 'morning730' || slot === 'morning830') && prefs.comments && waiting == null) {
    const thisMorning = live.find((p) => p.date === today && p.format !== 'story' && p.time < '12:00' && (p.status === 'posted' || p.status === 'ready'));
    if (thisMorning) {
      out.push({
        title: slot === 'morning730' ? 'Reply to the first comments' : 'Second comment check',
        body:
          slot === 'morning730'
            ? 'Reply warmly and heart every comment. The first 2 hours matter most.'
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
    if (recapDue(today) === today) {
      out.push({ title: 'Your week in numbers', body: 'Posts made, views against last week, shares, watch time and replies.', url: '/?tab=plan', tag: 'recap' });
    }
    if (reviewDue(today, settings) === today) {
      out.push({ title: 'Your 2-week review is ready', body: 'How the last two weeks went, and up to three changes worth trying.', url: '/?tab=plan', tag: 'review' });
    }
  }

  if ((slot === 'evening8' || slot === 'evening9') && prefs.comments && waiting == null) {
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

  // An hour before the evening photo or carousel.
  if (slot === 'tonight' && prefs.today) {
    const d = daysOn(today).find((x) => x.second);
    if (d?.slot && d.post?.status !== 'posted') {
      const what = THING[d.slot.format];
      const line = d.post?.firstLine ?? d.slot.theme;
      if (d.post?.status === 'ready' && !isMade(d.post)) out.push({ title: `Tonight's ${what} · 7:00 pm`, body: `The words are done: "${line}". If it is not made yet, tap to make it.`, url: writeUrl(today, true), tag: 'tonight' });
      else if (d.post?.status === 'ready') out.push({ title: `Tonight's ${what} · 7:00 pm`, body: `"${line}" is Ready. If you set it to go out by itself, there is nothing to do.`, url: '/?tab=plan', tag: 'tonight' });
      else if (isDraft(d.post)) out.push({ title: `Tonight's ${what} is still a draft · 7:00 pm`, body: `Review "${line}" and save it as Ready.`, url: writeUrl(today, true), tag: 'tonight' });
      else out.push({ title: `Tonight's ${what} is not written yet · 7:00 pm`, body: 'Tap to write it. If tonight is too much, skip it: the reel matters more.', url: writeUrl(today, true), tag: 'tonight' });
    }
  }

  if (slot === 'evening9' && prefs.tomorrow) {
    const tomorrow = addDays(today, 1);
    const reel = reelOn(tomorrow);
    // The first of tomorrow's posts that still needs you.
    const d = daysOn(tomorrow).find((x) => open(x) || isDraft(x.post)) ?? day(tomorrow);
    if (reel) {
      out.push({ title: "Tomorrow's reel", body: `"${reel.title}": make the video tonight if you have not yet, and the morning is easy.`, url: '/?tab=plan', tag: 'tomorrow' });
    } else if (open(d)) {
      out.push({ title: "Tomorrow's slot is still empty", body: `${d.slot!.time} · ${d.slot!.theme}. Tap to write it.`, url: writeUrl(tomorrow, d.second), tag: 'tomorrow' });
    } else if (isDraft(d.post)) {
      out.push({ title: "Tomorrow's draft isn't Ready yet", body: `Review "${d.post!.firstLine ?? d.slot!.theme}" tonight.`, url: writeUrl(tomorrow, d.second), tag: 'tomorrow' });
    }
  }
  return out;
}
