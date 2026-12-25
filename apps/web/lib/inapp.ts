'use client';
// Inside one of our own Android apps (Admin, Seller, Rider). The app lends the page what a phone browser window cannot do there: printing, saving files, the ring.
type Bridge = { print(html: string): void; loggedOut(): void };
export type AppName = 'admin' | 'seller' | 'rider';
const found = () => (typeof navigator === 'undefined' ? null : /ZahiBazaar(Admin|Seller|Rider)App\/[\d.]+(?: \(c(\d+)\))?/.exec(navigator.userAgent));
export const appName = () => (found()?.[1].toLowerCase() as AppName | undefined) ?? null;
/** The number of this installed version; the first admin app did not say it. */
export const appCode = () => Number(found()?.[2] ?? 1);
export const inApp = () => !!found();
export const bridge = (): Bridge | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { ZahiAdmin?: Bridge }).ZahiAdmin);
/** Logged out by hand: the app forgets its key, so this phone rings for nobody. */
export const leaveApp = () => { try { bridge()?.loggedOut(); } catch { /* an older app */ } };
