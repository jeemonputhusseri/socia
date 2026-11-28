import { Card, CardHeader } from '../ui';

export function NumbersTab() {
  return (
    <Card>
      <CardHeader title="Numbers" />
      <p className="m-0 text-sm text-ink-soft leading-relaxed">
        Numbers arrive in the next build step (MVP weekend 2): a 6:00am job pulls your posts and insights from Instagram, backfills your history, and
        works out each post against your usual, shares and saves per 100 reach, and the theme and Send vs Save comparisons.
      </p>
      <p className="m-0 text-xs text-muted">Until then, Log keeps every post you make here.</p>
    </Card>
  );
}
