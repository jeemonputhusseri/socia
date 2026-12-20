import { describe, expect, it } from 'vitest';
import { isLocal } from './http';

describe('isLocal', () => {
  it('is never true once deployed, whatever else is set', () => {
    expect(isLocal({})).toBe(false);
    expect(isLocal({ SOCIA_LOCAL: '1' })).toBe(true);
    expect(isLocal({ VITEST: 'true' })).toBe(true);
    expect(isLocal({ SOCIA_LOCAL: '1', AWS_LAMBDA_FUNCTION_NAME: 'comments' })).toBe(false);
    expect(isLocal({ VITEST: 'true', SITE_ID: 'abc' })).toBe(false);
    expect(isLocal({ NETLIFY: undefined })).toBe(false);
  });
});
