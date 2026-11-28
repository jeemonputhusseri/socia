/**
 * Appearance: System (follow the phone), Light or Dark. Kept per device (localStorage), applied as
 * data-theme on <html>; index.html applies it before first paint so there is no flash.
 */

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'socia.theme';
const BAR = { light: '#f8f5f6', dark: '#0d1117' };

export function getTheme(): ThemeChoice {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}

function resolved(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** Sets the theme on the page and the phone's status-bar colour. */
export function applyTheme(choice: ThemeChoice = getTheme()): void {
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[resolved(choice)]);
}

export function setTheme(choice: ThemeChoice): void {
  try {
    if (choice === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    /* private mode: applies for this visit only */
  }
  applyTheme(choice);
}

/** Keeps the status bar right when the phone switches between light and dark on its own. */
export function watchSystemTheme(): () => void {
  const mq = window.matchMedia?.('(prefers-color-scheme: light)');
  const on = () => getTheme() === 'system' && applyTheme('system');
  mq?.addEventListener('change', on);
  return () => mq?.removeEventListener('change', on);
}
