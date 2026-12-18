import { ReviewResult, type ReviewRequest } from '../../src/contracts';
import { FORMULAS } from '../../src/hooks';
import { geminiJson } from './gemini';
import { systemPrompt, writingRules } from '../functions/create';

/**
 * "Review again": Gemini reads a package the creator edited by hand and checks it against the same
 * rules Create writes with. It respects the edits: only real problems come back, each as an exact
 * piece of text to change and what to put instead. It never rewrites the package itself.
 */
export function reviewPrompt(r: ReviewRequest): string {
  const b = r.request;
  // Only the parts a reader sees or the creator pastes; the rest is noise for a review.
  const { pexels: _p, negativePrompt: _n, ...pkg } = r.pkg as Record<string, unknown>;
  return [
    `Review this ${r.pkg.kind} package for ${b.weekday} ${b.date}. The creator edited it by hand.`,
    `Theme: ${b.theme}.`,
    `The caption's ask, exactly once, as its own line near the end: "${b.ask}"`,
    ...writingRules(b),
    '',
    'Check it against the VOICE RULES and CAPTION RULES above, and:',
    '- Hooks and the cover/first card: 40 to 80 characters, start with a word (not an emoji), open on the point (no filler like "So" or "This is"), speak to "you", ideally hold something the reader can see.',
    r.request.captionOpen === 'lead'
      ? '- This post is in the caption test: the caption opens with a short lead line (15 to 50 characters), then the hook in use on its own line. Keep that order; never move the quote back to line 1.'
      : '- The caption\'s first line equals the hook in use (usually hooks[0]).',
    '- On-screen cards and slide texts: short enough to read in the time given (about 3 words a second), one idea each.',
    '- Image and video prompts: produce text-free visuals with no people and no hands; something moves in the first second of a video.',
    '- Nothing repeats a word or idea twice in a row; no long dashes (— or –); none of the words to avoid.',
    '- The CRAFT bar above: a line that could sit on any quote page, uses a cliché, or stays abstract (no picture the reader can see) is a real problem; give a sharper, concrete replacement.',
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

export async function reviewPackage(key: string, r: ReviewRequest, o: { budgetMs: number; thinking?: 'low'; keepThinking?: boolean }): Promise<ReviewResult> {
  const system = `${systemPrompt(r.request)}\n\nYou are now the page's editor, reviewing a post the creator changed by hand.`;
  let user = reviewPrompt(r);
  const t0 = Date.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = o.budgetMs - (Date.now() - t0);
    if (attempt > 0 && left < 8000) break;
    const text = await geminiJson(key, system, user, { temperature: 0.3, budgetMs: left, thinking: o.thinking, keepThinking: o.keepThinking });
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
      const fixes = checked.data.fixes.filter((f) => f.find !== f.replace && (all.includes(f.find) || all.includes(JSON.stringify(f.find).slice(1, -1))));
      return { ...checked.data, summary: checked.data.summary.replace(/[—–]/g, ', '), fixes };
    }
    user += `\n\nYour last answer failed validation (${checked.error.issues
      .slice(0, 4)
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')}). Return the corrected JSON only.`;
  }
  throw new Error('The review came back garbled. Try again.');
}
