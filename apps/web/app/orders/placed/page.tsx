'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Track } from '@/components/Track';
function Placed() { const n = useSearchParams().get('n') ?? undefined; return <Track n={n} fresh />; }
export default function Page() { return <Suspense><Placed /></Suspense>; }
