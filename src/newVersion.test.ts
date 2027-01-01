import { expect, it } from 'vitest';
import { mayReload } from './newVersion';

it('loads again once, not round and round', () => {
  expect(mayReload(null, 1_000_000)).toBe(true);
  expect(mayReload('990000', 1_000_000)).toBe(false);
  expect(mayReload('900000', 1_000_000)).toBe(true);
  expect(mayReload('odd', 1_000_000)).toBe(true);
});
