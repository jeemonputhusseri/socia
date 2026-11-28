import { authHeaders } from './api';
import { supabase } from './supabase';

/** Turning notifications on for this device: permission, a push subscription, saved to your account. */

export type PushState = 'unsupported' | 'blocked' | 'off' | 'on';

const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function pushState(): Promise<PushState> {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /iPhone|iPad/.test(ua) ? 'iOS' : 'Device';
  const browser = (navigator as Navigator & { brave?: unknown }).brave ? 'Brave' : /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : 'Browser';
  return `${os} · ${browser}`;
}

export async function enablePush(): Promise<void> {
  if (!supported()) throw new Error("This browser can't receive notifications from a web app.");
  if (!supabase) throw new Error('Sign in first: notifications are tied to your account.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications are blocked. Allow them for this site in the browser settings, then try again.');

  const res = await fetch('/api/push');
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.publicKey) throw new Error(body.error ?? 'Could not get the push key from the server.');

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(body.publicKey) });
    } catch (e) {
      const brave = !!(navigator as Navigator & { brave?: unknown }).brave;
      throw new Error(
        brave && !/Android/.test(navigator.userAgent)
          ? 'Brave blocks web push by default on computers. Turn on "Use Google services for push messaging" in brave://settings/privacy, then try again.'
          : `The browser refused to subscribe: ${(e as Error).message}`,
      );
    }
  }
  const json = sub.toJSON();
  const { error } = await supabase.from('push_subscriptions').upsert({ endpoint: json.endpoint, keys: json.keys, device: deviceLabel() });
  if (error) throw new Error(/push_subscriptions/.test(error.message) ? 'Run supabase/migrations/0003_push.sql in Supabase first.' : error.message);
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await supabase?.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
    await sub.unsubscribe();
  }
}

export async function sendTest(): Promise<{ sent: number }> {
  const res = await fetch('/api/push', { method: 'POST', headers: authHeaders() });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Server returned ${res.status}`);
  return body;
}
