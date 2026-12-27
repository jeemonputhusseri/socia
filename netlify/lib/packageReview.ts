import { aiJson } from './ai';
import { ReviewResult, type ReviewRequest } from '../../src/contracts';
import { FORMULAS } from '../../src/hooks';
import { systemPrompt, writingRules } from '../functions/create';

/**
 * Claude's part of the one check before posting (src/check.ts is the instant part): it reads the
 * package for what rules can't judge, and never repeats what the app already checks. Only real
 * problems come back, each as an exact piece of text to change and what to put instead.
 */
export function reviewPrompt(r: ReviewRequest): string {
  const b = r.request;
  // Only the parts a reader sees or the creator pastes; the rest is noise for a review.
  const { pexels: _p, negativePrompt: _n, ...pkg } = r.pkg as Record<string, unknown>;
  return [
    `Review this ${r.pkg.kind} package for ${b.weekday} ${b.date}. The creator may have edited it by hand.`,
    `Theme: ${b.theme}.`,
    `The caption's ask, exactly once, as its own line near the end: "${b.ask}"`,
    ...writingRules(b),
    '',
    'The app has already checked lengths, emoji, long dashes, the greeting, the number of closing lines, sign-off, hashtags, reading time, and worn or hard words. Do not report those. Read it the way a reader would, against the VOICE RULES and the CRAFT bar above:',
    '- Hooks and the cover/first card: do they open on the point, speak to "you", and hold something true or something the reader can see?',
    '- Does the caption carry on the thought of the quote, or drift to another topic?',
    ...ownLineRules(r),
    r.request.captionOpen === 'lead'
      ? '- This post is in the caption test: the caption opens with a short lead line (15 to 50 characters), then the hook in use on its own line. Keep that order; never move the quote back to line 1.'
      : '- The caption\'s first line equals the hook in use (usually hooks[0]).',
    '- On-screen cards and slide texts: one idea each.',
    '- Image and video prompts: produce text-free visuals with no people and no hands; something moves in the first second of a video.',
    '- Nothing says the same idea twice in a row.',
    '- The CRAFT bar above: a line that could sit on any quote page, or stays abstract (no picture the reader can see) is a real problem; give a sharper, concrete replacement.',
    `Hook formulas this page uses: ${FORMULAS.map((f) => f.name).join(', ')}.`,
    '',
    'Respect the edits: keep the creator\'s meaning and wording wherever it works. Flag only real problems, most important first. Do not suggest changes to things that are fine, and do not rewrite the whole post.',
    '',
    `PACKAGE (JSON): ${JSON.stringify(pkg)}`,
    '',
    `CAPTION:\n${r.caption || '(none: story frames)'}`,
    '',
    'Return only JSON:',
    '{"verdict":"ready | small fixes | needs work",',
    ' "summary":"one or two plain sentences on how it reads now",',
    ' "good":["up to 2 short things that work"],',
    ' "fixes":[{"where":"caption | hook 1 | card 2 | slide 3 | text on image | prompt | sticker","problem":"what is wrong, in a few words","find":"the exact text to change, copied character for character from the package or caption (a phrase or one sentence, never a whole paragraph)","replace":"the new text for exactly that part"}]}',
    'At most 5 fixes. With no real problems: verdict "ready" and no fixes.',
  ].join('\n');
}

/** My quote: the creator's own line may get one better version; someone else's is never changed. */
function ownLineRules(r: ReviewRequest): string[] {
  const { quote, quoteBy } = r.request;
  if (!quote) return [];
  return quoteBy
    ? [`- "${quote}" is a quote by ${quoteBy}. Never change a word of it. Say in the summary if it does not suit the page or the day.`]
    : [`- "${quote}" is the creator's own line. Say in the summary, honestly, if it is strong enough for this page. Only if it is clearly weak, offer one better version of the whole line as a fix with where "hook 1": same meaning, simple English, 40 to 80 characters.`];
}

/** Pure: is this fix about someone else's quote? Those are dropped, whatever the AI says. */
export const touchesQuote = (r: ReviewRequest, find: string) => !!r.request.quote && !!r.request.quoteBy && (r.request.quote.includes(find.trim()) || find.includes(r.request.quote));

export async function reviewPackage(r: ReviewRequest, o: { budgetMs: number }): Promise<ReviewResult> {
  const system = `${systemPrompt(r.request)}\n\nYou are now the page's editor, reviewing a post the creator changed by hand.`;
  let user = reviewPrompt(r);
  const t0 = Date.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = o.budgetMs - (Date.now() - t0);
    if (attempt > 0 && left < 8000) break;
    const text = await aiJson(system, user, { temperature: 0.3, budgetMs: left });
    let candidate: unknown;
    try {
      candidate = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch {
      user += '\n\nYour last answer was not valid JSON. Return only the JSON object.';
      continue;
    }
    const checked = ReviewResult.safeParse(candidate);
    if (checked.success) {
      // Keep only fixes that point at text that is really there (the app applies them by finding it).
      const all = `${JSON.stringify(r.pkg)}\n${r.caption}`;
      const fixes = checked.data.fixes.filter((f) => f.find !== f.replace && !touchesQuote(r, f.find) && (all.includes(f.find) || all.includes(JSON.stringify(f.find).slice(1, -1))));
      return { ...checked.data, summary: checked.data.summary.replace(/[—–]/g, ', '), fixes };
    }
    user += `\n\nYour last answer failed validation (${checked.error.issues
      .slice(0, 4)
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')}). Return the corrected JSON only.`;
  }
  throw new Error('The review came back garbled. Try again.');
}
