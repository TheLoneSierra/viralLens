'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { BookOpen, ChevronRight, CircleHelp, FileStack, LayoutDashboard, LogOut, Menu, MessageSquareText, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/features/auth/auth-provider';
import { useToast } from './toast-provider';
import { BrandMark, initials } from './ui';

const navigation = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/documents', label: 'Document library', icon: FileStack },
  { href: '/chat', label: 'Ask your documents', icon: MessageSquareText },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const toast = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = navigation.find((item) => pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`)));

  async function handleLogout() {
    try { await logout(); router.replace('/login'); }
    catch { toast('We could not end the session. Please try again.', 'error'); }
  }

  return (
    <div className="app-shell">
      {mobileOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-brand"><Link href="/dashboard" aria-label="ViralLens overview"><BrandMark light /></Link><button className="icon-button sidebar-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={16} /></button></div>
        <div className="sidebar-label">Workspace</div>
        <nav className="sidebar-nav">
          {navigation.map(({ href, label, icon: Icon }) => (
            <Link className={`nav-link ${current?.href === href ? 'active' : ''}`} href={href} key={href} onClick={() => setMobileOpen(false)}>
              <Icon size={16} strokeWidth={1.8} /><span>{label}</span>{current?.href === href && <ChevronRight className="nav-current" size={13} />}
            </Link>
          ))}
        </nav>
        <div className="sidebar-label sidebar-label-library">Your space</div>
        <Link className={`nav-link ${pathname === '/documents' ? 'active' : ''}`} href="/documents" onClick={() => setMobileOpen(false)}><BookOpen size={16} strokeWidth={1.8} /><span>All sources</span></Link>
        <div className="sidebar-bottom">
          <div className="sidebar-tip"><div className="sidebar-tip-title"><Sparkles size={13} /> A note on answers</div><p>Every answer points back to the page and passage it came from.</p></div>
          <a className="sidebar-help" href="mailto:support@virallens.app"><CircleHelp size={15} /><span>Help & support</span></a>
          <div className="account-row">
            <span className="avatar">{initials(user?.name ?? 'ViralLens User')}</span>
            <div className="account-copy"><div className="account-name">{user?.name ?? 'Your account'}</div><div className="account-email">{user?.email ?? ''}</div></div>
            <button className="account-logout" title="Sign out" aria-label="Sign out" onClick={() => void handleLogout()}><LogOut size={15} /></button>
          </div>
        </div>
      </aside>
      <section className="workspace">
        <header className="workspace-topbar">
          <button className="icon-button mobile-menu-button" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={18} /></button>
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={13} /><strong>{current?.label ?? 'Overview'}</strong></div>
          <div className="topbar-actions"><span className="secure-note"><ShieldCheck size={14} /> Private to your workspace</span><span className="avatar topbar-avatar" aria-hidden="true">{initials(user?.name ?? 'VL')}</span></div>
        </header>
        <main className="workspace-main">{children}</main>
      </section>
    </div>
  );
}
