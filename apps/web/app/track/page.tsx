'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Track } from '@/components/Track';
function T() { const n = useSearchParams().get('n') ?? undefined; return <Track key={n} n={n} />; }
export default function Page() { return <Suspense><T /></Suspense>; }
