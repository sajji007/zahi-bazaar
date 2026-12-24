'use client';
// Inside the owner's own Android app ("Zahi Bazaar Admin"). The app lends the page what a phone browser window cannot do there: printing and saving files.
type Bridge = { print(html: string): void; loggedOut(): void };
export const adminApp = () => typeof navigator !== 'undefined' && navigator.userAgent.includes('ZahiBazaarAdminApp');
export const bridge = (): Bridge | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { ZahiAdmin?: Bridge }).ZahiAdmin);
/** Logged out by hand: the app forgets its key, so this phone rings for nobody. */
export const leaveApp = () => { try { bridge()?.loggedOut(); } catch { /* an older app */ } };
