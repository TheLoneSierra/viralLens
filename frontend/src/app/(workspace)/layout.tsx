import { ProtectedShell } from '@/components/protected-shell';

export default function WorkspaceLayout({ children }: LayoutProps<'/'>) {
  return <ProtectedShell>{children}</ProtectedShell>;
}
