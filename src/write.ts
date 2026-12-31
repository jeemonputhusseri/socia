import { createPackage, reviewPackage } from './api';
import { buildRequest, hashtagsFor, nextAsk } from './brief';
import { composeCaption } from './check';
import type { CreateResponse, ReviewResult } from './contracts';
import { yearOf } from './dates';
import type { Post } from './db';
import { festivalOn } from './festivals';
import { greetingOptions } from './greetings';
import { ownQuote } from './quoteMode';
import type { Settings } from './settings';

export interface Words {
  pkg: CreateResponse;
  caption: string;
}
type Request = ReturnType<typeof buildRequest>;

/** Has the post written, with its greeting, hashtags and sign-off. */
export async function writePost(req: Request, at: Pick<Post, 'date' | 'time' | 'format'>, posts: Post[], settings: Settings, onRetry?: () => void): Promise<Words> {
  let pkg = await createPackage(req, { retry: true, onRetry });
  // The greeting is its own text: start with the day's best option (none on an evening post).
  if (pkg.kind === 'reel' && pkg.greeting === undefined) {
    const morning = at.time < '12:00';
    pkg = { ...pkg, greeting: morning || festivalOn(at.date) ? (greetingOptions(at.date, morning, posts)[0]?.text ?? '') : '' };
  }
  return { pkg, caption: pkg.kind === 'story' ? '' : composeCaption(pkg.caption, settings, hashtagsFor(at.date, settings, at.format), yearOf(at.date)) };
}

/** What is asked for, for a post that is saved already: its own day, idea and kind of ending. */
function requestFor(post: Post, posts: Post[], settings: Settings, today: string): Request {
  const own = post.pkg && ownQuote(post.pkg);
  const ask = post.ask === 'send' || post.ask === 'save' ? post.ask : nextAsk(posts, today, settings.askMode, post.format);
  return buildRequest({ format: post.format, date: post.date, settings, posts, ask, idea: post.idea ?? '', remakeOf: post.remakeOf ?? '', ...(own ? { quote: own.quote, quoteBy: own.by } : {}) });
}

/** Writes a saved post again. */
export const writeAgain = (post: Post, posts: Post[], settings: Settings, today: string): Promise<Words> => writePost(requestFor(post, posts, settings, today), post, posts, settings);

/** Claude reads the post as it is now. */
export const reviewWords = (post: Post, words: Words, posts: Post[], settings: Settings, today: string): Promise<ReviewResult> =>
  reviewPackage({ request: requestFor({ ...post, pkg: words.pkg }, posts, settings, today), pkg: words.pkg, caption: words.caption });
