import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { FileText, FileType2 } from 'lucide-react';
import type { DocumentStatus, ViralDocument } from '@/lib/types';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  icon?: ReactNode;
};

export function Button({ variant = 'primary', icon, className = '', children, ...props }: ButtonProps) {
  return <button className={`button button-${variant} ${className}`} {...props}>{icon}{children}</button>;
}

export function BrandMark({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <span className={`brand-lockup ${light ? 'brand-light' : ''} ${compact ? 'brand-compact' : ''}`}>
      <span className="brand-mark" aria-hidden="true"><span className="brand-lens" /></span>
      {!compact && <span className="brand-word">Viral<span>Lens</span></span>}
    </span>
  );
}

export function FileTypeIcon({ document, size = 'regular' }: { document?: Pick<ViralDocument, 'mimeType' | 'originalName'>; size?: 'regular' | 'small' }) {
  const name = document?.originalName ?? '';
  const mime = document?.mimeType ?? '';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const type = ext === 'pdf' || mime === 'application/pdf' ? 'pdf' : ext === 'docx' || mime.includes('wordprocessingml') ? 'docx' : 'txt';
  const Icon = type === 'docx' ? FileType2 : FileText;
  return <span className={`file-icon ${type} ${size === 'small' ? 'file-icon-small' : ''}`} aria-label={`${type.toUpperCase()} document`}><Icon size={size === 'small' ? 15 : 18} strokeWidth={1.7} /><span className="file-icon-label">{type.toUpperCase()}</span></span>;
}

export function StatusBadge({ status }: { status: DocumentStatus }) {
  return <span className={`status-badge status-${status}`}><i className="status-dot" />{status}</span>;
}

export function PageHeading({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="page-heading reveal">
      <div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>
      {actions && <div className="heading-actions">{actions}</div>}
    </header>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><div><span className="empty-illustration">{icon}</span><h3>{title}</h3><p>{description}</p>{action && <div style={{ marginTop: 16 }}>{action}</div>}</div></div>;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(date: string): string {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return 'Recently added';
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(parsed);
}

export function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || 'VL';
}
