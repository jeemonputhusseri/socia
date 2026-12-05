import { geminiJson, lastModel } from '../lib/gemini';
import { SYSTEM } from './ask';

/** TEMPORARY (5 Dec 2026): try Jamzy on made-up sample data (no account data). Delete after. */
const TOKEN = 'b7452c05668f4c6cc5a303c0';
const SAMPLE = [
  'PAGE: @samplepage · today 2026-12-05 (Saturday) · week 2 of the 12-week playbook plan',
  'SCHEDULE: Mon 07:00 "Coffee"; Wed 07:00 "Remake"; Fri 07:00 "Meant for you"; Sat 07:00 "Calm"; Sun 07:00 "Flowers". Ask: send.',
  'THIS WEEK: 11-30 reel posted "Coffee line" | 12-02 reel posted "Remake line" | 12-04 reel posted "Trust the journey line" | 12-05 carousel not written "Sendable wishes carousel"',
  'POSTS (newest first; views, reach, shares, saves, likes, watch seconds, follows, vs usual views):',
  '- 2026-12-04 Fri 07:00 reel posted; theme "Meant for you"; ask send; "Trust the journey line"; 2100 views, 1900 reach, 40 shares, 9 saves, 80 likes, 5.0s watch, 3 follows, 0.8× usual',
  '- 2026-12-02 Wed 07:00 reel (remake) posted; theme "Remake"; ask send; "Remake line"; 8600 views, 8000 reach, 172 shares, 52 saves, 316 likes, 5.1s watch, 21 follows, 3.3× usual',
  '- 2026-11-30 Mon 07:00 reel posted; theme "Coffee"; ask send; "Coffee line"; 2600 views, 2400 reach, 57 shares, 13 saves, 90 likes, 5.2s watch, 4 follows, 1.0× usual',
  'PLAYBOOK TARGETS (now / 4 weeks / 12 weeks / baseline): Reels a week: 3 / 5 / 5–6 / 0–2; Median reel views: 2,600 / 5K / 10K–15K / ~2,200; Shares per 1,000 views: 21.8 / 20 / 25+ / ~7',
  'COMMENTS: 2 new waiting, 0 optional follow-ups; replied to 9 of 11 from others.',
  'IDEA BANK: 1 unused: "rain on the window, chai"',
].join('\n');

export default async (req: Request): Promise<Response> => {
  const q = new URL(req.url).searchParams;
  if (q.get('t') !== TOKEN) return new Response('Not found', { status: 404 });
  const t = Date.now();
  try {
    const text = await geminiJson(process.env.GEMINI_API_KEY!, SYSTEM, `DATA:\n${SAMPLE}\n\nQUESTION: ${q.get('q') ?? 'How did this week go?'}`, { temperature: 0.4, budgetMs: 22000 });
    return Response.json({ model: lastModel, seconds: ((Date.now() - t) / 1000).toFixed(1), raw: JSON.parse(text) });
  } catch (e) {
    return Response.json({ error: (e as Error).message });
  }
};

export const config = { path: '/api/ask-probe' };
