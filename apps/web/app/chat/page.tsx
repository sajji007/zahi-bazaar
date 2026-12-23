'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { ChatList, ChatRoom } from '@/components/Chat';
import { Msg } from '@/components/ui';
import { api, isLoggedIn } from '@/lib/api';
import { useI18n } from '@/lib/i18n';

/** /chat: my conversations. ?id= opens one; ?shop=&p=&t= starts one from a product page. */
function Chat() {
  const q = useSearchParams(), router = useRouter(), ur = useI18n().locale === 'ur', shop = q.get('shop'), id = q.get('id'), p = q.get('p');
  const [ready, setReady] = useState(false), [err, setErr] = useState<string | null>(null), [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!isLoggedIn()) { router.replace(`/login?next=${encodeURIComponent(`/chat?${q.toString()}`)}`); return; }
    if (shop) api<{ id: string }>('/chats', { method: 'POST', body: { storeSlug: shop } }).then((r) => { setOpen(r.id); setReady(true); }).catch((e: Error) => { setErr(e.message); setReady(true); });
    else { setOpen(id); setReady(true); }
  }, [shop, id, q, router]);
  if (!ready) return null;
  return <div className="stack narrow chatpage"><h1 className={open ? 'sr' : ''}>{ur ? 'دکانوں سے بات چیت' : 'Chats with shops'}</h1><Msg error={err} />
    {open ? <ChatRoom key={open} id={open} ur={ur} about={shop && p ? { slug: p, title: q.get('t') ?? p } : null} onBack={() => { if (shop && p) router.push(`/p/${p}`); else router.push('/chat'); }} /> : <ChatList ur={ur} onOpen={(x) => router.push(`/chat?id=${x}`)} />}</div>;
}
export default function Page() { return <Suspense><Chat /></Suspense>; }
