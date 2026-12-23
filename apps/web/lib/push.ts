'use client';
// Notifications on this phone or browser. Works with the browser alone: no app store and no outside account.
import { api, isLoggedIn } from './api';

export type PushState = 'unsupported' | 'install' | 'denied' | 'off' | 'on';
const ok = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
/** An iPhone allows notifications only after the website was added to its Home Screen. */
const iphone = () => /iPhone|iPad/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;
export const worker = () => navigator.serviceWorker.register('/sw.js');
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const text = (b: ArrayBuffer | null) => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '');

export async function pushState(): Promise<PushState> {
  if (!ok()) return typeof window !== 'undefined' && iphone() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const s = await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();
  return s && Notification.permission === 'granted' && localStorage.getItem('zb_push') === '1' ? 'on' : 'off';
}
async function register() {
  await worker(); const reg = await navigator.serviceWorker.ready, key = (await api<{ key: string }>('/push/key')).key;
  let s = await reg.pushManager.getSubscription();
  if (s && text(s.options.applicationServerKey) !== key) { await s.unsubscribe(); s = null; }
  s ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
  await api('/push/subscribe', { method: 'POST', body: { endpoint: s.endpoint, p256dh: text(s.getKey('p256dh')), auth: text(s.getKey('auth')) } });
  localStorage.setItem('zb_push', '1');
}
export async function turnOn(): Promise<PushState> {
  if (await Notification.requestPermission() !== 'granted') return pushState();
  await register(); await api('/push/test', { method: 'POST' }).catch(() => {}); return 'on';
}
export async function turnOff() {
  try { localStorage.removeItem('zb_push'); const s = await (await navigator.serviceWorker?.getRegistration('/'))?.pushManager.getSubscription();
    if (s) { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: s.endpoint } }).catch(() => {}); await s.unsubscribe(); } } catch { /* nothing to turn off */ }
}
/** After somebody signs in: this phone's notifications go to the person who is signed in now. */
export async function keepPush() { if (ok() && isLoggedIn() && Notification.permission === 'granted' && localStorage.getItem('zb_push') === '1') await register().catch(() => {}); }
