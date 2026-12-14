import { serverDb } from './db';
import { json } from './http';

/**
 * A short log of what failed on the server (feature, time, the exact message), kept 14 days, so a
 * "Gemini keeps failing" can be traced to its real cause. Never holds post text or keys.
 */
export interface Problem {
  at: string;
  where: string;
  message: string;
}

export async function logProblem(where: string, message: string): Promise<void> {
  try {
    const db = serverDb();
    if (!db) return;
    const at = new Date().toISOString();
    await db.from('secrets').upsert({
      name: `problem:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      value: JSON.stringify({ at, where, message: message.slice(0, 400) } satisfies Problem),
      expires_at: new Date(Date.now() + 14 * 86400000).toISOString(),
      updated_at: at,
    });
  } catch {
    /* logging must never break the request */
  }
}

/** Logs the failure, then answers with it (502). */
export async function fail(where: string, message: string, status = 502): Promise<Response> {
  await logProblem(where, message);
  return json({ error: message }, status);
}

/** Pure: stored rows to problems, newest first. */
export function readProblems(rows: { value: string | null }[]): Problem[] {
  return rows
    .map((r) => {
      try {
        return JSON.parse(r.value ?? '') as Problem;
      } catch {
        return null;
      }
    })
    .filter((p): p is Problem => !!p?.at && !!p.message)
    .sort((a, b) => b.at.localeCompare(a.at));
}
