'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, isLoggedIn } from '@/lib/api';
import { useFlagOn } from '@/lib/flags';
import { useI18n } from '@/lib/i18n';
/** Saves a product for later. Asks for a login only when it is pressed. */
export function Heart({ productId, back }: { productId: string; back: string }) {
  const on = useFlagOn('wishlist'), ur = useI18n().locale === 'ur', router = useRouter();
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (on && isLoggedIn()) api<{ items: { id: string }[] }>('/wishlist').then((r) => setSaved(r.items.some((i) => i.id === productId))).catch(() => {}); }, [on, productId]);
  if (!on) return null;
  const press = () => { if (!isLoggedIn()) { router.push(`/login?next=${encodeURIComponent(back)}`); return; } const next = !saved; setSaved(next); api(`/wishlist/${productId}`, { method: next ? 'PUT' : 'DELETE' }).catch(() => setSaved(!next)); };
  return <button type="button" className="btn ghost sm" aria-pressed={saved} onClick={press}>{saved ? '♥' : '♡'} {saved ? (ur ? 'محفوظ ہے' : 'Saved') : (ur ? 'بعد کے لیے رکھیں' : 'Save for later')}</button>;
}
