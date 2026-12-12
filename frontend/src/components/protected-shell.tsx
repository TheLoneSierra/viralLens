'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LoaderCircle, RotateCw } from 'lucide-react';
import { useAuth } from '@/features/auth/auth-provider';
import { Button } from './ui';
import { AppShell } from './app-shell';

export function ProtectedShell({ children }: { children: React.ReactNode }) {
  const { status, refresh } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);

  if (status === 'checking') return <div className="auth-loading"><BrandMarkInline /><LoaderCircle className="spin" size={20} /><span>Opening your private workspace…</span></div>;
  if (status === 'error') return <div className="auth-loading"><BrandMarkInline /><div className="auth-load-error"><h1>We couldn’t reach your workspace.</h1><p>Check your connection and try again.</p><Button icon={<RotateCw size={15} />} onClick={() => void refresh()}>Try again</Button></div></div>;
  if (status !== 'authenticated') return <div className="auth-loading"><BrandMarkInline /><span>Taking you to sign in…</span></div>;
  return <AppShell>{children}</AppShell>;
}

function BrandMarkInline() {
  return <div className="loading-brand"><span className="brand-mark"><span className="brand-lens" /></span><span className="brand-word">Viral<span>Lens</span></span></div>;
}
