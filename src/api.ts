import { CreateResponse, type CreateRequest } from './contracts';

const PASSCODE_KEY = 'socia.passcode';

export function getPasscode(): string {
  try {
    return localStorage.getItem(PASSCODE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setPasscode(value: string): void {
  try {
    localStorage.setItem(PASSCODE_KEY, value);
  } catch {
    /* private mode: the passcode just won't persist */
  }
}

export async function createPackage(req: CreateRequest): Promise<CreateResponse> {
  const res = await fetch('/api/create', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-app-passcode': getPasscode() },
    body: JSON.stringify(req),
  });
  const data = await res.json().catch(() => ({ error: `Server returned ${res.status}` }));
  if (!res.ok) throw new Error(data.error ?? `Server returned ${res.status}`);
  return CreateResponse.parse(data);
}
