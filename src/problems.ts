/**
 * What failed lately, so "it keeps failing" can be traced to a real cause: the server's own log
 * (from /api/stats) plus what this device saw (no connection, or the server cut off at 30s, which
 * never reaches the server's log). Kept on the device, newest first.
 */
export interface Problem {
  at: string;
  where: string;
  message: string;
}

const LOCAL = 'socia.problems';
const SERVER = 'socia.serverProblems';

const read = (key: string): Problem[] => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]') as Problem[];
  } catch {
    return [];
  }
};

export function noteProblem(where: string, message: string): void {
  const list = [{ at: new Date().toISOString(), where, message: message.slice(0, 400) }, ...read(LOCAL)].slice(0, 30);
  localStorage.setItem(LOCAL, JSON.stringify(list));
}

export function saveServerProblems(list: Problem[] | undefined): void {
  if (list) localStorage.setItem(SERVER, JSON.stringify(list.slice(0, 40)));
}

/** Pure: both logs merged, the same failure seen by both kept once, newest first, last 14 days. */
export function mergeProblems(local: Problem[], server: Problem[], now = Date.now()): Problem[] {
  const all = [...server, ...local].filter((p) => now - Date.parse(p.at) < 14 * 86400000);
  const kept: Problem[] = [];
  for (const p of all.sort((a, b) => b.at.localeCompare(a.at))) {
    const dupe = kept.some((k) => k.message === p.message && Math.abs(Date.parse(k.at) - Date.parse(p.at)) < 60_000);
    if (!dupe) kept.push(p);
  }
  return kept;
}

export const recentProblems = () => mergeProblems(read(LOCAL), read(SERVER));

/** Pure: a readable name for a server address ("/api/comments" -> "Comments"). */
export function featureOf(url: string): string {
  const path = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
  const name = path.replace(/^\/(api|\.netlify\/functions)\//, '').replace(/-background$/, ' (background)');
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Watches the app's own server calls and notes failures (installed once, at start). */
export function watchServerCalls(): void {
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const ours = /^(\/|https?:\/\/(localhost|socia-jp\.netlify\.app))/.test(url) && /\/(api|\.netlify\/functions)\//.test(url);
    try {
      const res = await real(input, init);
      if (ours && res.status >= 500) {
        const body = (await res.clone().json().catch(() => null)) as { error?: string } | null;
        noteProblem(featureOf(url), body?.error ?? (res.status === 502 || res.status === 504 ? `The server took too long and was cut off (${res.status}).` : `The server failed (${res.status}).`));
      }
      return res;
    } catch (e) {
      if (ours && (e as Error).name !== 'AbortError') noteProblem(featureOf(url), 'No connection to the server (offline or the network dropped).');
      throw e;
    }
  };
}
