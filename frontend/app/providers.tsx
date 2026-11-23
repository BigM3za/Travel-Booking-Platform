'use client';
// Owner: Member 1. Client-side providers mounted once by the root layout.
import type { ReactNode } from 'react';
import { AuthProvider } from '@/lib/auth/auth-provider';

export function Providers({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
