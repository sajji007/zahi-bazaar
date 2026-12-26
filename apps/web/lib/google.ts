'use client';
// Log in with Google. The button leaves for Google's own page; Google comes back to /login/google. No script of Google runs on our pages.
import type { Config } from './flags';
import { inApp } from './inapp';

export type Trip = { state: string; nonce: string; verifier: string; next: string; keep: boolean; ref?: string; app?: string };
const KEY = 'zb_google', b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const word = () => b64(crypto.getRandomValues(new Uint8Array(32)));

/** Google refuses its login inside the shop, rider and admin apps (they show the website in a window of their own), so the button is not offered there. */
export const googleReady = (cfg: Config | null) => !!cfg?.google && cfg.flags.google_login === true && !inApp();

export async function toGoogle(cfg: Config, o: { next: string; keep: boolean; ref?: string; app?: string }) {
  const t: Trip = { state: word(), nonce: word(), verifier: word(), ...o };
  sessionStorage.setItem(KEY, JSON.stringify(t));
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t.verifier))));
  location.assign(`${cfg.google!.authUrl}?${new URLSearchParams({ client_id: cfg.google!.clientId, redirect_uri: `${location.origin}/login/google`, response_type: 'code', scope: 'openid email profile',
    state: t.state, nonce: t.nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' })}`);
}
/** The trip this window started; used once. A return that this window did not start is not accepted. */
export function takeTrip(state: string | null): Trip | null {
  try { const t = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Trip | null; sessionStorage.removeItem(KEY); return t && state && t.state === state ? t : null; } catch { return null; }
}
