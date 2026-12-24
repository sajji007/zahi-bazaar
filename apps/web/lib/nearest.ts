'use client';
/** The phone's position is used once, here on the phone, to find the nearest town or mohalla. It is not sent anywhere. */
type Place = { latitude?: number | string | null; longitude?: number | string | null };
export const km = (a: { latitude: number; longitude: number }, b: Place) => Math.hypot(Number(b.latitude) - a.latitude, (Number(b.longitude) - a.longitude) * Math.cos(a.latitude * Math.PI / 180)) * 111;
export function nearest<T extends Place>(at: { latitude: number; longitude: number }, list: T[], within: number): T | null {
  const best = list.filter((x) => x.latitude != null && x.longitude != null).map((x) => ({ x, d: km(at, x) })).sort((a, b) => a.d - b.d)[0];
  return best && best.d <= within ? best.x : null;
}
export const whereAmINow = () => new Promise<{ latitude: number; longitude: number } | null>((ok) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition((p) => ok(p.coords), () => ok(null), { timeout: 12_000, maximumAge: 60_000, enableHighAccuracy: true }) : ok(null));
