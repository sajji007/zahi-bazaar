'use client';
// Our own link: the next page is fetched when a finger or the mouse is on the link, not for every link on the screen.
// A page with thirty links would otherwise ask the server thirty times for pages nobody opens.
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';
const asked = new Set<string>();
export default function Link({ href, onPointerEnter, onTouchStart, ...rest }: ComponentProps<typeof NextLink>) {
  const router = useRouter(), warm = () => { const h = String(href); if (h.startsWith('/') && !asked.has(h)) { asked.add(h); router.prefetch(h); } };
  return <NextLink href={href} prefetch={false} onPointerEnter={(e) => { onPointerEnter?.(e); warm(); }} onTouchStart={(e) => { onTouchStart?.(e); warm(); }} {...rest} />;
}
