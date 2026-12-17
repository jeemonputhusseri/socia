import { QuoteReview, type QuoteReviewRequest } from '../../src/contracts';
import { geminiJson } from './gemini';
import { systemPrompt } from '../functions/create';

/** "Rate my quote": Gemini's second opinion on a line the creator typed, before anything is written. */
export function quotePrompt(r: QuoteReviewRequest): string {
  const b = r.request;
  return [
    `Rate this line as the first line (the cover and the caption's opening) of a ${b.format} for ${b.weekday} ${b.date}. The day's theme: ${b.theme}.`,
    `LINE: "${r.quote}"${r.quoteBy ? ` (a quote by ${r.quoteBy})` : " (the creator's own words)"}`,
    '',
    'Judge it for this page\'s readers: mostly Indian, many read English as a second language, scrolling early in the morning. They stop for a simple, warm, true line they can see themselves in and want to send to someone.',
    'Score 1 to 10: 8 or more means it can beat the page\'s usual; 5 to 7 is fine; under 5 needs work. Be honest, not polite.',
    'Name the page\'s proven theme it fits: morning hope, coffee or a small joy, meant for you / trust the timing, smile and calm, a weakness turned into a strength, hard days. Or "none".',
    b.insights?.length ? `What has beaten this page's usual lately:\n- ${b.insights.join('\n- ')}` : '',
    b.recentFirstLines.length ? `Recent first lines (a good line does not echo them):\n- ${b.recentFirstLines.slice(-15).join('\n- ')}` : '',
    '',
    r.quoteBy
      ? 'It is someone else\'s quote: never change its words, so return no tweaks. Say whether it suits the page and the day.'
      : 'Tweaks: up to 2 better versions of the same line, only if clearly better. Same meaning, the creator\'s voice, simple English, 40 to 80 characters, no clichés, no long dashes. None if the line is already strong.',
    '',
    'Return only JSON:',
    '{"score":7,"verdict":"one or two plain sentences","theme":"the theme it fits, or none","good":["up to 2 short things that work"],"watch":["up to 2 short things to watch"],"tweaks":[{"line":"a better version","why":"a few words"}]}',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function reviewQuote(key: string, r: QuoteReviewRequest, budgetMs: number): Promise<QuoteReview> {
  const system = `${systemPrompt(r.request)}\n\nYou are now the page's editor, rating a line the creator wants to post.`;
  let user = quotePrompt(r);
  const t0 = Date.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = budgetMs - (Date.now() - t0);
    if (attempt > 0 && left < 6000) break;
    const text = await geminiJson(key, system, user, { temperature: 0.3, budgetMs: left });
    try {
      const checked = QuoteReview.safeParse(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')));
      if (checked.success) return r.quoteBy ? { ...checked.data, tweaks: [] } : checked.data;
      user += `\n\nYour last answer did not match the shape (${checked.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}). Return the corrected JSON only.`;
    } catch {
      user += '\n\nYour last answer was not valid JSON. Return only the JSON object.';
    }
  }
  throw new Error('Gemini could not rate it just now. Try again in a minute.');
}
