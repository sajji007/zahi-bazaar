'use client';
// Shop location: the phone/PC's own GPS fills the point, nothing else is sent anywhere until the form is saved.
import { useState } from 'react';

export type Point = { latitude: number; longitude: number };
export const mapLink = (p: Point) => `https://www.google.com/maps?q=${p.latitude},${p.longitude}`;

export function MapLink({ p, label = "Open on map" }: { p: { latitude?: number | string | null; longitude?: number | string | null } | null | undefined; label?: string }) {
  const lat = Number(p?.latitude), lng = Number(p?.longitude);
  if (p?.latitude == null || p?.longitude == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return <span className="muted">Location not set yet</span>;
  return <a href={mapLink({ latitude: lat, longitude: lng })} target="_blank" rel="noopener noreferrer">📍 {label} ({lat.toFixed(5)}, {lng.toFixed(5)})</a>;
}

/** "Use my current location" button. Shows the point with a map link once found. */
export function LocationPicker({ value, onChange }: { value: Point | null; onChange: (p: Point | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const find = () => {
    setErr(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setErr('This browser cannot share a location. You can still save the address.'); return; }
    if (!window.isSecureContext) { setErr('Location works only on the secure (https) site.'); return; }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setBusy(false); onChange({ latitude: Math.round(pos.coords.latitude * 1e6) / 1e6, longitude: Math.round(pos.coords.longitude * 1e6) / 1e6 }); },
      (e) => { setBusy(false); setErr(e.code === 1 ? 'Location permission was not given. Allow location for bazaar.zahi.pk in the browser and try again.'
        : 'Could not find the location. Turn on GPS / location and try again (standing at the shop helps).'); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  };
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row">
        <button type="button" className="btn ghost" disabled={busy} onClick={find}>{busy ? 'Finding location…' : '📍 Use my current location'}</button>
        {value && <button type="button" className="btn ghost" onClick={() => onChange(null)}>Clear</button>}
      </div>
      {value && <MapLink p={value} label="Shop location" />}
      {err && <div className="alert err">{err}</div>}
    </div>
  );
}
