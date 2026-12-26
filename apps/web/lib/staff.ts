'use client';
import { createContext, useContext } from 'react';
import type { Can } from './admin-nav';
/** What the logged-in staff member may do; pages use it only to leave out what would be refused anyway. */
export const CanCtx = createContext<Can>(null);
export const useCan = () => useContext(CanCtx);
