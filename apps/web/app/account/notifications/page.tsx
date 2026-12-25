'use client';
import { RingSettings } from '@/components/RingSettings';
import { useI18n } from '@/lib/i18n';
export default function Page() { const ur = useI18n().locale === 'ur'; return <div className="stack narrow"><h1>{ur ? 'اطلاعات' : 'Notifications'}</h1><RingSettings app="customer" ur={ur} /></div>; }
