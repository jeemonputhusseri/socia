import { readdirSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import drafts from '../functions/drafts';

afterEach(() => vi.unstubAllEnvs());

it('gives every draft in docs/drafts', async () => {
  const body = await (await drafts(new Request('http://localhost/api/drafts'))).json();
  expect(body.drafts).toHaveLength(readdirSync('docs/drafts').filter((f) => f.endsWith('.json')).length);
});

it('gives nothing to someone who is not signed in', async () => {
  vi.stubEnv('SITE_ID', 'live');
  expect((await drafts(new Request('https://example.com/api/drafts'))).status).toBe(401);
});
