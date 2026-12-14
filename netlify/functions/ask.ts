import { z } from 'zod';
import { authError, json } from '../lib/http';
import { geminiJson } from '../lib/gemini';
import { fail } from '../lib/problems';

/**
 * POST /api/ask {question, context, history?}: Jamzy answers a question about your page from the
 * summary your phone sends (your own posts, numbers and plan; never commenters' names). Answers
 * only: Jamzy doesn't change anything.
 */
const Body = z.object({
  question: z.string().trim().min(2).max(600),
  context: z.string().max(30000),
  history: z.array(z.object({ q: z.string().max(600), a: z.string().max(2000) })).max(4).optional(),
});
const Out = z.object({ answer: z.string().min(1), followUps: z.array(z.string()).max(3).default([]) });

export const SYSTEM = [
  'You are Jamzy, the assistant inside Socia, an Instagram manager for one faceless good-morning quote page.',
  'You answer the owner’s questions about their page using ONLY the DATA below and well-known Instagram practice.',
  'Rules:',
  '- Use the real numbers from the data; never invent numbers, dates or posts. If the data cannot answer, say what is missing in one line.',
  '- Compare numbers with targets exactly: below a target is below it (3 reels against a target of 5 is 2 short). Never call something on track unless the numbers show it.',
  '- Short and plain: at most about 120 words, a few short lines or a short list. No tables, no headings, no long dashes.',
  '- When it helps, end with one concrete next step in Socia (for example: "Open Create on Monday" or "Reply to the 3 waiting comments").',
  '- Warm and direct, like a sharp social media manager who knows this page well. Never pushy.',
  '- You cannot change anything in the app; if asked to, say which screen to use.',
  '- Also suggest up to 3 short follow-up questions the owner might ask next (under 8 words each).',
  'Return only JSON: {"answer":"...","followUps":["...","..."]}',
].join('\n');

export default async (req: Request): Promise<Response> => {
  const denied = await authError(req);
  if (denied) return denied;
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return json({ error: 'Ask a question (up to 600 characters).' }, 400);
  const key = process.env.GEMINI_API_KEY;
  if (!key) return json({ error: 'GEMINI_API_KEY is not set.' }, 500);

  const past = (body.data.history ?? []).map((h) => `Earlier question: ${h.q}\nYour answer: ${h.a}`).join('\n\n');
  const user = [`DATA:\n${body.data.context}`, past, `QUESTION: ${body.data.question}`].filter(Boolean).join('\n\n');
  try {
    const text = await geminiJson(key, SYSTEM, user, { temperature: 0.4, budgetMs: 22000 });
    const out = Out.safeParse(JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')));
    if (!out.success) return json({ error: 'Jamzy’s answer came back garbled. Ask again.' }, 502);
    return json({ answer: out.data.answer.replace(/[—–]/g, ', '), followUps: out.data.followUps.slice(0, 3) });
  } catch (e) {
    return fail('Ask', (e as Error).message);
  }
};

export const config = { path: '/api/ask' };
