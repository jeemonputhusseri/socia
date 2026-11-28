import { useState } from 'react';

/** Copies text to the clipboard. Falls back to a hidden textarea when the
 *  Clipboard API is unavailable (older Android WebViews, insecure origins). */
export function CopyButton({ text, label = 'Copy', primary = false }: { text: string; label?: string; primary?: boolean }) {
  const [done, setDone] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1500);
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={`min-h-9 rounded-lg px-3 text-xs cursor-pointer ${
        primary ? 'bg-accent text-ground font-semibold border-0' : 'bg-transparent text-ink border border-line-strong font-medium'
      }`}
    >
      {done ? 'Copied' : label}
    </button>
  );
}
