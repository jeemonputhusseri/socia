/** What a text in another language says, in a quiet line under it. Nothing when it is in English. */
export function InEnglish({ text, label = 'In English' }: { text?: string; label?: string }) {
  if (!text) return null;
  return (
    <p className="m-0 text-[13px] leading-snug text-ink-soft break-words">
      <span className="text-muted">{label}:</span> {text}
    </p>
  );
}
