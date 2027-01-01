import { noteProblem } from './problems';

/**
 * A new version replaces the files on the site. A copy of Socia that was open before then asks for a file that is
 * gone, and the page went blank (seen 1 Jan 2027). Loading again gets the new version.
 */
const KEY = 'socia.reloadedAt';
/** Not again within this time: if loading again did not help, the error screen says what to do. */
const WAIT = 60_000;

/** Pure: may it load again by itself now? */
export const mayReload = (last: string | null, now: number) => !(Number(last) > now - WAIT);

export function watchNewVersion(): void {
  window.addEventListener('vite:preloadError', () => {
    try {
      if (!navigator.onLine || !mayReload(sessionStorage.getItem(KEY), Date.now())) return;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return; // it could not remember, so it might go round and round
    }
    noteProblem('Socia', 'A part of an older copy was gone, so the page loaded again.');
    window.location.reload();
  });
}
